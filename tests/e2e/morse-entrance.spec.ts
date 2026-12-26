import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { FAKE_SUPABASE_URL, listenForMorse, morseRuns, signedIn } from './fake-supabase.ts';
import { hiddenKeys } from './phone-keys.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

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
/** Silence between two letters at each overall speed, letters at 20 wpm (timing.ts). */
const GAP = { 6: 1.29, 10: 0.66, 15: 0.34 } as const;
/** 90% of 30 is 27: one fewer doesn't pass. */
const PASS = 27;
const FAIL = 26;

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
const SAVE = /\/rpc\/(save_session|save_subject_state)$/;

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
async function takeTest(page: Page, rounds: [number, number][], wpm: keyof typeof GAP = 10) {
  let go = button(page, TEST);
  await expect(go).toBeVisible();
  for (const [i, [chapter, right]] of rounds.entries()) {
    if (i) go = await between(page, i + 1);
    const played = await round(page, () => go.click(), right);
    asksAbout(played.letters, chapter);
    expect(played.gap, 'the space the player chose').toBeCloseTo(GAP[wpm], 1);
  }
  await expect(button(page, HERE)).toBeVisible();
  await expect(running(page)).toHaveCount(0);
  await pastDoubleTap(page);
}

// ---- the way in --------------------------------------------------------------------------------

test('a new player finds both ways on lesson 1’s card, from the sign and from the road, and no pop-up', async ({
  page,
}) => {
  const sent = await player(page);
  await page.goto('/signal-tower');
  await expect(rooms(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, OFFER)).toHaveCount(0);

  await press(page, lessonsSign(page));
  await expect(lessonOne(page)).toBeVisible();
  await expect(button(page, BEGINNING)).toBeVisible();
  await expect(button(page, OFFER)).toBeVisible();
  await page.goBack();
  await expect(rooms(page)).toBeVisible();

  await pastDoubleTap(page);
  await press(page, button(page, /^Chapter 1: /));
  await press(page, button(page, /^Next: Hear your first two sounds/));
  await expect(button(page, BEGINNING)).toBeVisible();
  await expect(button(page, OFFER)).toBeVisible();
  expect(sent).toEqual([]);
});

test('the beginning takes one tap, as “Begin” did', async ({ page }) => {
  const sent = await player(page);
  await page.goto('/signal-tower?open=koch');
  await expect(button(page, BEGINNING)).toBeVisible();
  await button(page, BEGINNING).click();
  await expect(page.getByText('This is K.')).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);
  expect(sent).toEqual([]);
});

test('the choice is gone after a first run', async ({ page }) => {
  // K and M met and no run yet: Morse isn't begun.
  await player(page, { unlocked: 2, met: ['K', 'M'] });
  await page.goto('/signal-tower?open=koch&run=short');
  await expect(button(page, OFFER)).toBeVisible();
  // The score shows before the run is saved: a reload now would cut the save off.
  const saved = page.waitForResponse((r) => SAVE.test(r.url()));
  await round(page, () => button(page, BEGINNING).click(), 0);
  await expect(page.locator('.lesson__pct')).toBeVisible();
  await saved;
  await expect(button(page, OFFER)).toHaveCount(0);
  await page.goto('/signal-tower?open=koch&run=short');
  await expect(lessonOne(page)).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);
});

// Green before the change: it keeps the offer out of replays.
test('lesson 1 played again offers no test', async ({ page }) => {
  const sent = await player(page, morseSeed(13) as object);
  await page.goto('/signal-tower?open=journey');
  await press(page, button(page, CHAPTER[0] ?? ''));
  await press(page, button(page, 'Play again: The First Two Sounds'));
  await expect(lessonOne(page)).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);
  expect(sent).toEqual([]);
});

const BEGUN: [string, object][] = [
  ['has one run behind them', { unlocked: 2, met: ['K', 'M'], runs: 1, recent: [0.5] }],
  ['is far along', morseSeed(13) as object],
  ['was placed', { unlocked: 17, placed: 16 }],
  ['passed a trial and went back to lesson 1', { unlocked: 2, met: ['K', 'M'], trials: [1] }],
];
for (const [who, state] of BEGUN)
  test(`someone who ${who} sees no offer, and the test’s door leads back`, async ({ page }) => {
    const sent = await player(page, state);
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

test('the card before the test says what it is, has Medium chosen, and leads back', async ({
  page,
}) => {
  const sent = await player(page);
  await page.goto('/signal-tower');
  await press(page, lessonsSign(page));
  // A hurried double tap opens the test and starts no round.
  await expect(button(page, OFFER)).toBeVisible();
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

  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await pastDoubleTap(page);
  await press(page, lessonsSign(page));
  await expect(button(page, OFFER)).toBeVisible();
  expect(sent).toEqual([]);
});

test('a message sent from the test says so (#1555)', async ({ page }) => {
  await player(page);
  await page.goto('/signal-tower?open=entrance');
  await expect(button(page, TEST)).toBeVisible();
  await press(page, button(page, 'Report a problem or send an idea'));
  await expect(page.getByRole('dialog').locator('strong')).toHaveText(
    'Signal Tower, chapter 1, Show what you know',
  );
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

// ---- the search ---------------------------------------------------------------------------------

interface Path {
  name: string;
  rounds: [number, number][];
  space: 'Wide' | 'Medium' | 'Close';
  wpm: keyof typeof GAP;
  known: number;
  /** What the end says, besides the space. */
  end: RegExp[];
  /** The hall afterwards: its chapter, the Lessons sign, the road's Next. */
  hall?: [string, string, RegExp];
}

const PATHS: Path[] = [
  {
    name: 'passes 2, 4 and 5: the last trial',
    rounds: [
      [2, 30],
      [4, 30],
      [5, 30],
    ],
    space: 'Medium',
    wpm: 10,
    known: 41,
    end: [/trial/i],
  },
  {
    name: 'passes 2 and 4, fails 5: chapter 5',
    rounds: [
      [2, PASS],
      [4, PASS],
      [5, FAIL],
    ],
    space: 'Wide',
    wpm: 6,
    known: 32,
    end: [/lesson\s*32\b/i, /\?|question/i, /chapters?\b[^.]*\b4\b/i],
    hall: [CHAPTER[4] ?? '', 'question', /^Next: .*learn 4\b/],
  },
  {
    name: 'passes 2, fails 4, passes 3: chapter 4',
    rounds: [
      [2, PASS],
      [4, FAIL],
      [3, PASS],
    ],
    space: 'Close',
    wpm: 15,
    known: 24,
    end: [/lesson\s*24\b/i, /\/|slash/i, /chapters?\b[^.]*\b3\b/i],
    hall: [CHAPTER[3] ?? '', 'slash', /^Next: .*learn Q\b/],
  },
  {
    name: 'passes 2, fails 4 and 3: chapter 3',
    rounds: [
      [2, 30],
      [4, 0],
      [3, 0],
    ],
    space: 'Medium',
    wpm: 10,
    known: 16,
    end: [/lesson\s*16\b/i, /=|equals/i, /chapters?\b[^.]*\b2\b/i],
    hall: [CHAPTER[2] ?? '', 'equals', /^Next: .*learn F\b/],
  },
  {
    name: 'fails 2, passes 1: chapter 2',
    rounds: [
      [2, FAIL],
      [1, PASS],
    ],
    space: 'Close',
    wpm: 15,
    known: 8,
    end: [/lesson\s*8\b/i, /\bP\b/, /chapter\s*1\b/i],
    hall: [CHAPTER[1] ?? '', 'Add P\\b', /^Next: .*learn T\b/],
  },
  {
    name: 'fails 2 and 1: starts with K and M, told kindly',
    rounds: [
      [2, 0],
      [1, FAIL],
    ],
    space: 'Wide',
    wpm: 6,
    known: 0,
    end: [/K and M/],
    hall: [CHAPTER[0] ?? '', 'Hear K and M', /^Next: Hear your first two sounds/],
  },
];

for (const path of PATHS)
  test(`a player who ${path.name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const sent = await player(page);
    await page.goto('/signal-tower?open=entrance');
    await press(page, space(page, path.space));
    await chosen(space(page, path.space));
    await takeTest(page, path.rounds, path.wpm);

    for (const words of path.end) await expect(main(page)).toContainText(words);
    if (path.known) {
      // The skipped trials wait, and each pays when passed.
      await expect(main(page)).toContainText(/your journey/i);
      await expect(main(page)).toContainText(/reward|pays?\b|XP|chest/i);
    } else {
      await expect(main(page)).not.toContainText(/your journey|fail|wrong|\d\s*%/i);
    }
    expect(sent, 'nothing is sent before Start here').toEqual([]);

    await press(page, button(page, HERE));
    await expect(rooms(page)).toBeVisible();
    await savedOnce(page, sent, at(path.known, path.wpm));

    if (!path.hall) {
      await expect(button(page, /^Face The Beacon’s Answer/)).toBeVisible();
      return;
    }
    const [chapter, sign, next] = path.hall;
    await expect(button(page, /^Chapter \d+: /)).toHaveText(chapter);
    await press(page, button(page, chapter));
    await expect(button(page, next)).toBeVisible();
    await press(page, button(page, 'Close'));
    await press(page, lessonsSign(page, sign));
    await expect(page.getByLabel(`Koch lesson ${path.known || 1}`)).toBeVisible();
    // Begun now, unless they start at the very beginning.
    if (path.known) await expect(button(page, OFFER)).toHaveCount(0);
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

test('start earlier goes down to the very beginning', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 30],
    [4, 0],
    [3, 0],
  ]);
  await press(page, button(page, EARLIER));
  await startAt(page, theBeginning(page));
  await savedOnce(page, sent, at(0, 10));
  await expect(lessonsSign(page)).toBeVisible();
});

test('a placed player at the road’s end isn’t told every step was walked', async ({ page }) => {
  // Placed at chapter 3 and finished from there: the first two trials were never played.
  await signedIn(page, [], [], {
    ...(morseSeed(MORSE_ROAD.length) as object),
    placed: 16,
    trials: [3, 4, 5],
    // All taken, so no rank card opens over the hall.
    ranks: ['initiate', 'listener', 'keyer', 'operator', 'telegraphist', 'signal-master', 'ghost'],
  });
  await page.goto('/signal-tower');
  await press(page, button(page, /^Chapter \d+: /));
  const count = button(page, /·\s*your journey$/);
  await expect(count).toBeVisible();
  await expect(count).not.toContainText(/all \d+ steps walked/i);
  await press(page, count);
  const journey = page.getByRole('region', { name: 'Your journey' });
  await expect(journey).toContainText('The Silent Beacon');
  await expect(journey).not.toContainText(/all \d+ steps walked/i);
});

test('nothing passed with Medium: “Start here” leaves a new player’s space', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 0],
    [1, 0],
  ]);
  await press(page, button(page, HERE));
  await savedOnce(page, sent, at(0, 10));
});

test('the phone’s Back on “Start earlier” shows the result again, then the hall', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower');
  await press(page, lessonsSign(page));
  await press(page, button(page, OFFER));
  await takeTest(page, [
    [2, 0],
    [1, 30],
  ]);
  await press(page, button(page, EARLIER));
  await expect(theBeginning(page)).toBeVisible();
  await page.goBack();
  await expect(button(page, HERE)).toBeVisible();
  await expect(main(page)).toContainText(/lesson\s*8\b/i);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  expect(sent).toEqual([]);
});

// The two ways off that card: each takes the card’s own history step out before it leaves.
for (const [way, name] of [
  ['“← Tower hall”', /^← /],
  ['a start chosen', /very beginning/i],
] as const)
  test(`${way} on “Start earlier” leads to the hall`, async ({ page }) => {
    test.setTimeout(90_000);
    await player(page);
    await page.goto('/signal-tower');
    await press(page, lessonsSign(page));
    await press(page, button(page, OFFER));
    await takeTest(page, [
      [2, 0],
      [1, 30],
    ]);
    await press(page, button(page, EARLIER));
    // One history step at a time: browsers differ in what two asked for at once come to.
    await page.evaluate(() => {
      const go = history.go.bind(history);
      let under = false;
      addEventListener('popstate', () => (under = false), true);
      history.go = (n) => {
        if (under) document.body.dataset['overlapped'] = 'yes';
        under = true;
        go(n);
      };
    });
    await press(page, button(page, name));
    await expect(rooms(page)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(rooms(page)).toBeVisible();
    await expect(page.locator('body')).not.toHaveAttribute('data-overlapped', 'yes');
    // On the hall’s own history entry, with nothing of the test left over it.
    expect(await page.evaluate(() => [history.state?.station, history.state?.wmStep])).toEqual([
      undefined,
      undefined,
    ]);
  });

// ---- leaving, failing and hurrying -------------------------------------------------------------

test('left between rounds or in one, nothing is sent, and the test can be taken again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower');
  await press(page, lessonsSign(page));
  await press(page, button(page, OFFER));
  await round(page, () => button(page, TEST).click(), 30);
  await between(page, 2);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();

  await pastDoubleTap(page);
  await press(page, lessonsSign(page));
  await press(page, button(page, OFFER));
  // From the start again: the round left behind counts for nothing.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  await button(page, TEST).click();
  await expect(running(page)).toBeVisible();
  await page.getByRole('button', { name: /^← / }).click();
  await expect(rooms(page)).toBeVisible();
  await page.clock.runFor(10_000);
  await page.clock.resume();
  await expect(rooms(page)).toBeVisible();
  expect(sent).toEqual([]);

  await pastDoubleTap(page);
  await press(page, lessonsSign(page));
  await press(page, button(page, OFFER));
  await takeTest(page, [
    [2, 0],
    [1, 30],
  ]);
  await press(page, button(page, HERE));
  await savedOnce(page, sent, at(8, 10));
});

test('a reload in a round or on the result changes nothing', async ({ page }) => {
  test.setTimeout(90_000);
  page.on('dialog', (d) => void d.accept());
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await expect(button(page, TEST)).toBeVisible();
  await button(page, TEST).click();
  await expect(running(page)).toBeVisible();
  await page.reload();
  await expect(button(page, TEST)).toBeVisible();
  await expect(running(page)).toHaveCount(0);

  await takeTest(page, [
    [2, 30],
    [4, 0],
    [3, 0],
  ]);
  await page.reload();
  await expect(button(page, TEST)).toBeVisible();
  await page.goto('/signal-tower?open=koch');
  await expect(lessonOne(page)).toBeVisible();
  await expect(button(page, OFFER)).toBeVisible();
  expect(sent).toEqual([]);
});

test('a save that fails says so, keeps the result, and works on a second try', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 30],
    [4, 0],
    [3, 0],
  ]);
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
  sent.length = 0;
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await savedOnce(page, sent, at(16, 10));
  await expect(button(page, /^Chapter \d+: /)).toHaveText(CHAPTER[2] ?? '');
});

test('a double tap on “Start here”, and another while a slow save is out, save once', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 0],
    [1, 30],
  ]);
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
  await savedOnce(page, sent, at(8, 10));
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

test('a tap meant for a letter key, as the round ends, presses no button of the next card', async ({
  page,
}) => {
  await player(page);
  await page.goto('/signal-tower?open=entrance');
  await expect(button(page, TEST)).toBeVisible();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  await button(page, TEST).click();
  // The line is over; the last moment to type is on the held clock.
  await expect(page.getByRole('heading', { name: 'Run finished' })).toBeVisible();
  const tap = (on: string) =>
    page.locator(on).first().dispatchEvent('click', { detail: 1, clientX: 100, clientY: 100 });
  // Within a double tap of the 1.2 s that round has left.
  await page.clock.runFor(1000);
  await tap('.lesson__key');
  await page.clock.runFor(250);
  await expect(button(page, 'Start round 2')).toBeVisible();
  await tap('main .btn--main');
  await expect(running(page)).toHaveCount(0);
  await expect(button(page, 'Start round 2')).toBeVisible();
});

// ---- keyboard, phone, and the scan -------------------------------------------------------------

/** Tab until the focus is on it. */
async function tabTo(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await to.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(to).toBeFocused();
}
async function enter(page: Page, to: Locator) {
  await tabTo(page, to);
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
}
/** On something that can be seen, not dropped on the page. */
const focusKept = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const on = document.activeElement;
        return !!on && on !== document.body && on.getBoundingClientRect().width > 1;
      }),
    )
    .toBe(true);
/** A screen reader hears it: it has the focus, or it stands in a live region. */
const told = (page: Page, words: RegExp) =>
  expect
    .poll(() =>
      page.evaluate((source) => {
        const heard = [
          ...document.querySelectorAll(
            '[role=status], [role=alert], [aria-live]:not([aria-live=off])',
          ),
        ].map((e) => e.textContent ?? '');
        const on = document.activeElement;
        if (on && on !== document.body && on.tagName !== 'MAIN') heard.push(on.textContent ?? '');
        return heard.some((text) => new RegExp(source, 'i').test(text));
      }, words.source),
    )
    .toBe(true);

test('the whole test by keyboard alone, with each card announced', async ({ page }) => {
  test.setTimeout(120_000);
  const sent = await player(page);
  await page.goto('/signal-tower');
  await enter(page, lessonsSign(page));
  await enter(page, button(page, OFFER));
  await expect(button(page, TEST)).toBeVisible();
  await focusKept(page);

  const wide = space(page, 'Wide');
  if (await wide.and(page.getByRole('radio')).count()) {
    await tabTo(page, space(page, 'Medium'));
    for (let i = 0; i < 2; i++) {
      if (await wide.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press('ArrowLeft');
    }
  } else await tabTo(page, wide);
  await page.keyboard.press('Space');
  await chosen(wide);
  await tabTo(page, button(page, TEST));
  await pastDoubleTap(page);

  for (const [i, [chapter, right]] of (
    [
      [2, PASS],
      [4, FAIL],
      [3, PASS],
    ] as [number, number][]
  ).entries()) {
    if (i) {
      const go = await between(page, i + 1);
      await focusKept(page);
      await told(page, new RegExp(`round\\s*${i + 1}`));
      await tabTo(page, go);
    }
    const played = await round(
      page,
      () => page.keyboard.press('Enter'),
      right,
      () => focusKept(page),
    );
    asksAbout(played.letters, chapter);
  }
  await expect(button(page, HERE)).toBeVisible();
  await focusKept(page);
  await told(page, /lesson\s*24|you copied|you start/);

  await enter(page, button(page, EARLIER));
  await expect(earlierChapter(page, 2)).toBeVisible();
  await focusKept(page);
  await enter(page, earlierChapter(page, 2));
  await pastDoubleTap(page);
  if (await button(page, HERE).isVisible()) await enter(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await focusKept(page);
  await savedOnce(page, sent, at(8, 6));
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
  await player(page);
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
});

test('on a computer, a round with every letter opens at its title and progress bar', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await player(page);
  await page.setViewportSize({ width: 1366, height: 657 });
  await page.goto('/signal-tower?open=entrance');
  let go = button(page, TEST);
  for (const n of [1, 2, 3]) {
    if (n > 1) go = await between(page, n);
    await round(
      page,
      () => go.click(),
      30,
      async () => {
        if (n < 3) return;
        await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(KOCH.length);
        for (const part of [page.locator('.lesson__kicker'), running(page)])
          await expect(part).toBeInViewport({ ratio: 1 });
      },
    );
  }
});

// As accessibility.spec.ts (ADR 0051): on a release and locally.
test('each card of the test passes an accessibility scan', async ({ page }) => {
  test.skip(!!process.env.CI && process.env.PHONE_ALL !== '1', 'on a release, and locally');
  test.setTimeout(120_000);
  await player(page);
  await page.setViewportSize({ width: 320, height: 640 });
  const scan = async (card: string, clockHeld = false) => {
    await fadesDone(page);
    const axe = new AxeBuilder({ page }).withTags([
      'wcag2a',
      'wcag2aa',
      'wcag21a',
      'wcag21aa',
      'wcag22aa',
    ]);
    // axe puts its report together in a page of its own, and stepping the held clock steps that
    // page too, as it closes. Legacy mode stays in this page; all it skips is other-origin frames.
    if (clockHeld) {
      expect(page.frames(), 'no frame to miss').toHaveLength(1);
      axe.setLegacyMode();
    }
    const { violations } = await axe.analyze();
    expect(
      violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
      card,
    ).toEqual([]);
  };

  await page.goto('/signal-tower?open=koch');
  await expect(button(page, OFFER)).toBeVisible();
  await scan('lesson 1’s start card');
  await press(page, button(page, OFFER));
  await expect(button(page, TEST)).toBeVisible();
  await scan('before the test');
  await round(
    page,
    () => button(page, TEST).click(),
    30,
    async () => {
      // The clock is held for the round, and the scanner waits on timers: step it along.
      let done = false;
      const scanned = scan('a round', true).finally(() => (done = true));
      while (!done) await page.clock.runFor(1);
      await scanned;
    },
  );
  const second = await between(page, 2);
  await scan('between rounds');
  await round(page, () => second.click(), 0);
  const third = await between(page, 3);
  await round(page, () => third.click(), 0);
  await expect(button(page, HERE)).toBeVisible();
  await scan('the end');
  await press(page, button(page, EARLIER));
  await expect(theBeginning(page)).toBeVisible();
  await scan('start earlier');

  await page.goto('/signal-tower?open=entrance');
  await takeTest(page, [
    [2, 0],
    [1, 30],
  ]);
  await page.route(SAVE, (route) => route.fulfill({ status: 500, json: { message: 'offline' } }));
  await press(page, button(page, HERE));
  await expect(page.getByRole('alert')).toBeVisible();
  await scan('a save that failed');
  await page.unroute(SAVE);
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await page.goto('/signal-tower?open=entrance');
  await expect(main(page)).toContainText(/test is|for the start|already/i);
  await scan('the door, once Morse is begun');
});
