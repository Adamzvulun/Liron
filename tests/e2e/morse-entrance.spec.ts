import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { FAKE_SUPABASE_URL, listenForMorse, morseRuns, signedIn } from './fake-supabase.ts';
import { hiddenKeys } from './phone-keys.ts';

// The Morse entrance test (#1549): a player who hasn't started is offered it on lesson 1's start
// card, copies up to three rounds of 30 letters, and is placed (#1548). Nothing is saved until
// “Start here”. A round is answered from what the page plays (listenForMorse), its line cut short.

const KOCH = characters.items.map((i) => i.data.char);
const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));
/** How many letters are open by the end of each chapter. */
const ENDS = [8, 16, 24, 32, 41];
const CHAPTER = [
  'Chapter 1: Embers',
  'Chapter 2: The Upper Stair',
  'Chapter 3: The Lantern Room',
  'Chapter 4: The Far Voice',
  'Chapter 5: The Beacon Speaks',
];
const DIT = 1.2 / 20; // seconds: letters at 20 wpm
/** Silence between two letters at the overall speed the player chose, letters at 20 wpm (timing.ts). */
const GAP = 0.66; // Medium, the one a player is offered: 10 wpm

const BEGINNING = 'Start from the beginning';
const OFFER = 'I already know some';
const TEST = 'Start the test';
const HERE = 'Start here';
const EARLIER = 'Start earlier';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const main = (page: Page) => page.getByRole('main');
const running = (page: Page) => page.getByRole('progressbar', { name: 'Run', exact: true });
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const lessonsSign = (page: Page, note = 'Hear K and M') =>
  button(page, new RegExp(`Lessons.*${note}`));
const lessonOne = (page: Page) => page.getByRole('heading', { name: 'Hear K and M' });
/** The choice of space between letters: radios or pressed buttons. */
const space = (page: Page, name: 'Wide' | 'Medium' | 'Close') => {
  const starts = new RegExp(`^${name}\\b`);
  return page.getByRole('radio', { name: starts }).or(page.getByRole('button', { name: starts }));
};
const chosen = (option: Locator) =>
  expect
    .poll(() =>
      option.evaluate(
        (el) =>
          (el as HTMLInputElement).checked === true ||
          el.getAttribute('aria-pressed') === 'true' ||
          el.getAttribute('aria-checked') === 'true',
      ),
    )
    .toBe(true);
/** A way to start earlier, by what it is called. */
const earlier = (page: Page, name: RegExp) =>
  page.getByRole('button', { name }).or(page.getByRole('radio', { name }));
const earlierChapter = (page: Page, n: number) =>
  earlier(page, new RegExp((CHAPTER[n - 1] ?? '').replace(': ', '\\b|')));
const theBeginning = (page: Page) =>
  earlier(page, /very beginning|from the beginning|lesson 1\b|K and M/i);

async function press(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  await to.click();
  await pastDoubleTap(page);
}

/** Everything the page sends that writes. Reads are left out by name, so a new write shows up. */
function writes(page: Page) {
  const reads =
    /^(today_status|todays_contracts|market_today|can_invite|is_content_licensee|admin_listed|fellowship(_[a-z]+)?|my_[a-z_]+|home_of|set_time_zone)$/;
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(FAKE_SUPABASE_URL) || ['GET', 'HEAD', 'OPTIONS'].includes(r.method()))
      return;
    const path = new URL(r.url()).pathname;
    if (reads.test(path.replace('/rest/v1/rpc/', '')) || path === '/auth/v1/token') return;
    if (path.startsWith('/storage/v1/object/sign/')) return;
    sent.push({ path, body: (r.postDataJSON() ?? {}) as Record<string, unknown> });
  });
  return sent;
}
type Sent = ReturnType<typeof writes>;
const SAVE = /\/rpc\/(save_session_on|save_state_on)$/;

/** One save, of the place, and nothing paid, reviewed or counted with it. */
async function savedOnce(page: Page, sent: Sent, place: Record<string, unknown>) {
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  // The hall has read the save by now: whatever it would add is out.
  await page.waitForTimeout(1000);
  expect(sent.map((s) => s.path)).toEqual([expect.stringMatching(SAVE)]);
  const body = sent[0]?.body ?? {};
  expect(body['p_state']).toMatchObject({ ...place, runs: 0, trials: [] });
  expect(
    ['p_xp', 'p_minutes'].map((k) => body[k] ?? 0),
    'the test pays no XP and counts no minutes',
  ).toEqual([0, 0]);
  expect(
    ['p_events', 'p_reviews', 'p_results'].flatMap((k) => (body[k] as unknown[] | null) ?? []),
    'the test sends no events or reviews',
  ).toEqual([]);
}
const at = (known: number, effWpm: number) => ({
  unlocked: known ? Math.min(41, known + 1) : 2,
  placed: known,
  // At the very beginning they are a new player: the space they tried isn’t kept.
  effWpm: known ? effWpm : 6,
});

/** A signed-in player whose rounds can be heard. Before the page is opened. */
async function player(page: Page, state: object | null = null) {
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, 1);
  await signedIn(page, [], [], state);
  return writes(page);
}

/** The silence between two letters of the latest line. */
const letterGap = (page: Page) =>
  page.evaluate((dit) => {
    const keys = (window as unknown as { __keys: { ups: number[]; downs: number[] }[] }).__keys;
    const last = keys.filter((k) => k.ups.length >= 5).at(-1) ?? { ups: [], downs: [] };
    const silences = last.ups.slice(1).map((up, i) => up - (last.downs[i] ?? up));
    return Math.min(...silences.filter((gap) => gap > 2 * dit));
  }, DIT);

/**
 * Starts a round with `go`, types its first `right` letters and leaves the rest, and waits for
 * the round to be gone. Returns what played.
 */
async function round(
  page: Page,
  go: () => Promise<unknown>,
  right: number,
  during?: () => Promise<unknown>,
) {
  const before = (await morseRuns(page, DIT)).length;
  // Held from here: the pause after the line, when the last keys still count, ends when this says.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  await go();
  await expect(running(page)).toBeVisible();
  await expect.poll(async () => (await morseRuns(page, DIT)).length).toBeGreaterThan(before);
  const letters = ((await morseRuns(page, DIT)).at(-1) ?? []).map((c) => BY_CODE.get(c) ?? '?');
  const gap = await letterGap(page);
  await during?.();
  for (const letter of letters.slice(0, right)) await page.keyboard.press(letter);
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(running(page)).toHaveCount(0, { timeout: 100 });
  }).toPass({ intervals: [100], timeout: 20_000 });
  await page.clock.resume();
  return { letters, gap };
}

/**
 * A round asks about one chapter: 30 letters, mostly that chapter's, each of them at least twice,
 * the rest from the chapters before it.
 */
function asksAbout(letters: string[], chapter: number) {
  const end = ENDS[chapter - 1] ?? 0;
  const own = KOCH.slice(ENDS[chapter - 2] ?? 0, end);
  const heard = `round about chapter ${chapter}, played ${letters.join('')}`;
  expect(letters, heard).toHaveLength(30);
  expect(
    letters.filter((c) => !KOCH.slice(0, end).includes(c)),
    heard,
  ).toEqual([]);
  expect(
    own.filter((c) => letters.filter((l) => l === c).length < 2),
    `${heard}: heard less than twice`,
  ).toEqual([]);
  const mine = letters.filter((c) => own.includes(c)).length;
  expect(mine, heard).toBeGreaterThan(15);
  if (chapter > 1) expect(mine, `${heard}: nothing from before`).toBeLessThan(30);
}

/** The card between two rounds: it says which comes next, without a score. Returns its button. */
async function between(page: Page, next: number) {
  await expect(main(page)).toContainText(new RegExp(`round\\s*${next}`, 'i'));
  await expect(running(page)).toHaveCount(0);
  await expect(main(page)).not.toContainText(/\d\s*%|\d+ of \d+ right|you (copied|got) \d|score/i);
  const go = page.locator('main .btn--main');
  await expect(go).toHaveCount(1);
  await pastDoubleTap(page);
  return go;
}

/** From the card before the test to its end: each round as [chapter asked, letters copied]. */
async function takeTest(page: Page, rounds: [number, number][]) {
  let go = button(page, TEST);
  await expect(go).toBeVisible();
  for (const [i, [chapter, right]] of rounds.entries()) {
    if (i) go = await between(page, i + 1);
    const played = await round(page, () => go.click(), right);
    asksAbout(played.letters, chapter);
    expect(played.gap, 'the space the player chose').toBeCloseTo(GAP, 1);
  }
  await expect(button(page, HERE)).toBeVisible();
  await expect(running(page)).toHaveCount(0);
  await pastDoubleTap(page);
}

test('a new player takes the test: offered on lesson 1, three rounds, and “Start here” saves their place once', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const sent = await player(page);
  await page.goto('/signal-tower');
  await expect(rooms(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await press(page, lessonsSign(page));
  await expect(lessonOne(page)).toBeVisible();
  await expect(button(page, BEGINNING)).toBeVisible();

  await test.step('the card before the test says what it is, with Medium chosen', async () => {
    // A hurried double tap opens the test and starts no round.
    await button(page, OFFER).dblclick();
    await pastDoubleTap(page);
    await expect(button(page, TEST)).toBeVisible();
    await expect(main(page)).toContainText(/(3|three) rounds/i);
    await expect(main(page)).toContainText(/30 letters/i);
    await expect(main(page)).toContainText(/(3|three) minutes/i);
    await expect(main(page)).toContainText(
      /nothing (is|gets) saved|nothing .*until|saves nothing until/i,
    );
    await expect(main(page)).toContainText(/leave|stop/i);
    for (const name of ['Wide', 'Medium', 'Close'] as const)
      await expect(space(page, name)).toBeVisible();
    await chosen(space(page, 'Medium'));
    await expect(running(page)).toHaveCount(0);
    expect(await morseRuns(page, DIT)).toEqual([]);
  });

  await takeTest(page, [
    [2, 30],
    [4, 0],
    [3, 0],
  ]);
  for (const words of [/lesson\s*16\b/i, /=|equals/i, /chapters?\b[^.]*\b2\b/i, /your journey/i])
    await expect(main(page)).toContainText(words);
  // The skipped trials wait, and each pays when passed.
  await expect(main(page)).toContainText(/reward|pays?\b|XP|chest/i);

  await test.step('the phone’s Back on “Start earlier” shows the result again', async () => {
    await press(page, button(page, EARLIER));
    await expect(theBeginning(page)).toBeVisible();
    await page.goBack();
    await expect(button(page, HERE)).toBeVisible();
    await pastDoubleTap(page);
  });
  expect(sent, 'nothing is sent before Start here').toEqual([]);

  await test.step('a save that fails says so and keeps the result', async () => {
    let refused = 0;
    await page.route(SAVE, (route) => {
      refused++;
      return route.fulfill({ status: 500, json: { message: 'offline' } });
    });
    await press(page, button(page, HERE));
    await expect.poll(() => refused).toBeGreaterThan(0);
    await expect(page.getByRole('alert')).toContainText(/couldn’t|not saved|try again|connection/i);
    await expect(main(page)).toContainText(/lesson\s*16\b/i);
    await expect(button(page, HERE)).toBeEnabled();
    await expect(rooms(page)).toHaveCount(0);
    await page.unroute(SAVE);
  });

  // A double tap, and another while the slow save is out.
  sent.length = 0;
  await page.route(SAVE, async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.fallback();
  });
  await button(page, HERE).dblclick();
  await pastDoubleTap(page);
  // Still there while the save is out, if the card waits for it.
  if (await button(page, HERE).isVisible())
    await button(page, HERE).click({ force: true, timeout: 500 });
  await expect(rooms(page)).toBeVisible({ timeout: 10_000 });
  await savedOnce(page, sent, at(16, 10));

  await expect(button(page, /^Chapter \d+: /)).toHaveText(CHAPTER[2] ?? '');
  await press(page, button(page, CHAPTER[2] ?? ''));
  await expect(button(page, /^Next: .*learn F\b/)).toBeVisible();
  await press(page, button(page, 'Close'));
  await press(page, lessonsSign(page, 'equals'));
  await expect(page.getByLabel('Lesson 16', { exact: true })).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);
});

// ---- starting earlier --------------------------------------------------------------------------

/** Picks a way to start earlier; where that only changes the card, then “Start here”. */
async function startAt(page: Page, option: Locator) {
  await press(page, option);
  if (await button(page, HERE).isVisible()) await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
}

test('start earlier offers the chapters before, and takes one of them', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 30],
    [4, 30],
    [5, 0],
  ]);
  await press(page, button(page, EARLIER));
  for (const n of [2, 3, 4]) await expect(earlierChapter(page, n)).toBeVisible();
  await expect(earlierChapter(page, 5)).toHaveCount(0);
  await expect(theBeginning(page)).toBeVisible();
  expect(sent).toEqual([]);

  await startAt(page, earlierChapter(page, 2));
  await savedOnce(page, sent, at(8, 10));
  await expect(button(page, /^Chapter \d+: /)).toHaveText(CHAPTER[1] ?? '');
});

// Begun already: a placement would write over their place.
test('someone with a run behind them sees no offer, and the test’s door leads back', async ({
  page,
}) => {
  const sent = await player(page, { unlocked: 2, met: ['K', 'M'], runs: 1, recent: [0.5] });
  await page.goto('/signal-tower?open=entrance');
  await expect(main(page)).toContainText(
    /test is (only )?for|for (the start|players who|someone who)|only (at|for) the (start|beginning)|already (begun|started)/i,
  );
  await expect(button(page, TEST)).toHaveCount(0);
  await press(
    page,
    main(page)
      .getByRole('button', { name: /back|hall|tower/i })
      .first(),
  );
  await expect(rooms(page)).toBeVisible();

  await page.goto('/signal-tower?open=koch');
  await expect(page.locator('.lesson__title')).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);
  expect(sent).toEqual([]);
});

test('records that can’t be read: it says so, starts no test, and then works', async ({ page }) => {
  const sent = await player(page);
  const progress = '**/rest/v1/subject_progress*';
  await page.route(progress, (route) =>
    route.fulfill({ status: 500, json: { message: 'offline' } }),
  );
  await page.goto('/signal-tower?open=entrance');
  await expect(main(page)).toContainText(/couldn’t be read/i);
  await expect(button(page, TEST)).toHaveCount(0);
  await page.unroute(progress);
  await page.reload();
  await expect(button(page, TEST)).toBeVisible();
  expect(sent).toEqual([]);
});

test('begun elsewhere meanwhile: “Start here” says so, on its title, and sends nothing', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 0],
    [1, 30],
  ]);
  await page.route('**/rest/v1/subject_progress*', (route) => {
    const row = { xp: 0, minutes: 0, state: { unlocked: 13, runs: 1 } };
    const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? row : [row] });
  });
  await press(page, button(page, HERE));
  await expect(page.getByRole('heading', { name: 'You’ve already started' })).toBeFocused();
  await page.waitForTimeout(1000);
  expect(sent).toEqual([]);
});

/** Nothing to scroll sideways, and every button of the card big enough to tap. */
async function fits(page: Page) {
  await fadesDone(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const small = await page.locator('main .btn').evaluateAll((all) =>
    all
      .map((el) => ({ name: el.textContent, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1 && (box.height < 44 || box.right > innerWidth))
      .map(({ name }) => name),
  );
  expect(small).toEqual([]);
}

test('on a small phone every card fits, and the longest round’s keys are all in reach', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const sent = await player(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/signal-tower?open=koch');
  await expect(button(page, OFFER)).toBeVisible();
  await fits(page);
  await press(page, button(page, OFFER));
  await expect(button(page, TEST)).toBeVisible();
  await fits(page);

  await round(page, () => button(page, TEST).click(), 30);
  const second = await between(page, 2);
  await fits(page);
  await round(page, () => second.click(), 30);
  const third = await between(page, 3);
  const last = await round(
    page,
    () => third.click(),
    0,
    async () => {
      await expect(page.locator('.lesson__pad .lesson__key')).toHaveText(KOCH);
      expect(await hiddenKeys(page)).toEqual([]);
    },
  );
  asksAbout(last.letters, 5);
  await expect(button(page, HERE)).toBeVisible();
  await fits(page);
  await press(page, button(page, EARLIER));
  await expect(theBeginning(page)).toBeVisible();
  await fits(page);
  // The very beginning is a new player’s place: the space they tried isn’t kept.
  await startAt(page, theBeginning(page));
  await savedOnce(page, sent, at(0, 10));
});
