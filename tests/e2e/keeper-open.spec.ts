// The keeper's Test tab (#1554): every step has a number, one search finds it, and Open goes to
// that very lesson, saving nothing; Back returns to the same list. A player who isn't the keeper
// gets the ordinary hall at the same address.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import {
  deckWord,
  FAKE_SUPABASE_URL,
  listenForMorse,
  morseRuns,
  pathWord,
  signedIn,
  type ContentRow,
  type Extras,
} from './fake-supabase.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { WORD_CHAPTERS } from '../../src/subjects/arabic/core/wordChapters.ts';
import { PHRASE_SETS } from '../../src/subjects/arabic/phrases/sets.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

// ---- the numbers, worked out here from the road's own order (ranks counted) ----------------------

const numbered = (letter: string, road: typeof MORSE_ROAD) => {
  const at = new Map<number, number>();
  return road.map((s) => {
    const n = (at.get(s.chapter) ?? 0) + 1;
    at.set(s.chapter, n);
    return { ...s, number: `${letter}${s.chapter}.${n}` };
  });
};
const MORSE = numbered('M', MORSE_ROAD);
const ARABIC = numbered('A', ARABIC_ROAD);
const ALL = [...MORSE, ...ARABIC];
const stepOf = (id: string) => {
  const step = ALL.find((s) => s.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};
/** What the search finds for text that isn't exactly one step's number. */
const finds = (text: string) => {
  const q = text.toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return ALL.filter(
    (s) =>
      s.number.toLowerCase().startsWith(q) || words.every((w) => s.title.toLowerCase().includes(w)),
  );
};

const KOCH = characters.items.map((i) => i.data.char);
const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));

// ---- the deck: made-up rows, enough for the rooms opened here -------------------------------------

const PHRASE_ROWS = PHRASE_SETS.flatMap((s) => s.items)
  .filter((id) => id.startsWith('pcav:'))
  .map((id) => {
    const n = Number(id.slice('pcav:'.length));
    const row = deckWord(n, `كلمة ${n}`, `phrase ${n}`);
    return { ...row, item_id: id, data: { ...row.data, pronunciation: 'salām' } };
  });
const PAIR_ROWS = [
  ['حسك', 'ɧask'],
  ['حشك', 'ɧašk'],
  ['حسن', 'ɧasan'],
  ['حكم', 'ɧukum'],
  ['حشم', 'ɧašam'],
  ['هسك', 'hask'],
  ['هشك', 'hašk'],
  ['هسن', 'hasan'],
  ['هكم', 'hukum'],
  ['هشم', 'hašam'],
  ['عسك', '3ask'],
  ['عشك', '3ašk'],
  ['أسك', 'ʔask'],
  ['أشك', 'ʔašk'],
].map(([arabic = '', latin], i) => {
  const row = pathWord(i + 1, arabic, `sound ${i + 1}`);
  return { ...row, data: { ...row.data, pronunciation: latin } };
});
const WORD_ROWS = WORD_CHAPTERS.slice(0, 2).flatMap((c, n) =>
  c.words.map((w, i) => ({
    ...deckWord(n * 100 + i + 1, `كلمة${n}${i}`, w.gloss),
    item_id: w.deck,
  })),
);
const ROWS: ContentRow[] = [
  ...// Ids overlap: the later wins, and the sound pairs need their own words.
  new Map([...PHRASE_ROWS, ...WORD_ROWS, ...PAIR_ROWS].map((r) => [r.item_id, r])).values(),
];

// ---- the keeper and the room ----------------------------------------------------------------------

/** Signed in, the keeper unless said otherwise, their own saved progress at the start. */
async function signIn(
  page: Page,
  {
    admin = true,
    state = morseSeed(0) as object,
    extras = {},
  }: { admin?: boolean; state?: object; extras?: Extras } = {},
) {
  await signedIn(page, [], [], state, ROWS, extras);
  // Registered after the fake database's, so these answer first.
  for (const fn of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => route.fulfill({ json: admin }));
  for (const fn of ['admin_messages', 'admin_requests'])
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => route.fulfill({ json: [] }));
}

const tools = (page: Page) => page.getByRole('tabpanel', { name: 'Tools' });
const find = (page: Page) => tools(page).getByLabel('Find a step');
const subject = (page: Page) => tools(page).getByLabel('Subject');
/** The rows of steps: of the list, or of what was found. */
const rows = (page: Page) =>
  tools(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /^Put me here:/ }) });
const rowOf = (page: Page, id: string) =>
  tools(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('button', { name: `Put me here: ${stepOf(id).title}`, exact: true }),
    });
const openOf = (page: Page, id: string) => rowOf(page, id).getByRole('link', { name: /^Open\b/ });

async function toTools(page: Page) {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  await expect(find(page)).toBeVisible();
}

async function search(page: Page, text: string) {
  await find(page).fill(text);
}

// ---- an opened step -------------------------------------------------------------------------------

const OPENED = /Opened from the keeper[’']s room: nothing here is saved\./;
/** The page's own way back, at its top or at the end. Not the purse's “Keeper’s room” key. */
const BACK = /(←\s*|back to )(the )?keeper[’']s room/i;
const wayBack = (page: Page) =>
  page
    .getByRole('button', { name: BACK })
    .or(page.getByRole('link', { name: BACK }))
    .first();
const region = (page: Page, name: string | RegExp) =>
  page.getByRole('region', { name, ...(typeof name === 'string' && { exact: true }) });
/** The hall as any player finds it: its bar, and nothing of the keeper's. */
async function ordinaryHall(page: Page) {
  await expect(page.getByRole('button', { name: /^Chapter \d+: / })).toBeVisible();
  await expect(page.getByText(OPENED)).toHaveCount(0);
  await expect(page.locator('section.lesson')).toHaveCount(0);
}

const lampNo = KOCH.indexOf('=');
const lampRoom = (page: Page) => region(page, `Lesson ${lampNo}`);

/** Back on the list: Tools, the search and the subject as left, that step's Open focused. */
async function atList(page: Page, id: string, text: string, of = 'morse') {
  await expect(openOf(page, id)).toBeFocused();
  await expect(openOf(page, id)).toBeInViewport();
  await expect(page.getByRole('tab', { name: 'Tools' })).toHaveAttribute('aria-selected', 'true');
  await expect(find(page)).toHaveValue(text);
  await expect(subject(page)).toHaveValue(of);
  await expect(page.getByText(OPENED)).toHaveCount(0);
  await pastDoubleTap(page);
}

/** Every request that could have written something: whatever isn't a read, by name. */
function writesOf(page: Page) {
  const reads =
    /\/rpc\/(today_status|todays_contracts|market_today|can_invite|is_content_licensee|is_admin|admin_(listed|overview|progress|requests|messages|players|player_progress|player_history|usage|errors|service_switches|actions_list)|fellowship_(feed|league|quest|requests)|my_[a-z_]+|home_of|set_time_zone)$|\/storage\/v1\/object\/sign\/|\/auth\/v1\/token/;
  const sent: string[] = [];
  page.on('request', (r) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(r.method()) || reads.test(r.url())) return;
    sent.push(`${r.method()} ${new URL(r.url()).pathname} ${r.postData() ?? ''}`);
  });
  return sent;
}

/** The saved progress, as the database holds it now. */
const savedState = (page: Page) =>
  page.evaluate(
    async (url) => ((await (await fetch(url)).json()) as { state: unknown }[])[0]?.state,
    `${FAKE_SUPABASE_URL}/rest/v1/subject_progress?select=state&subject_id=eq.morse`,
  );

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function fits(page: Page, width: number) {
  await page.setViewportSize({ width, height: 740 });
  await fadesDone(page);
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      { message: `sideways at ${width} px` },
    )
    .toBeLessThanOrEqual(0);
  // Nor inside the room, which scrolls by itself.
  const inner = await page
    .locator('.keeper__body')
    .evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
  for (const over of inner) expect(over, `the room at ${width} px`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
    [],
  );
}

// ---- Open -----------------------------------------------------------------------------------------

/** Meets the new letter (Math.random at 0: it is the one asked each time). */
async function meet(page: Page) {
  const kicker = page.getByRole('heading', { name: /^Which one was it\?/ });
  await expect(page.getByRole('heading', { name: 'New sound' })).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'I’ve got it' }).click();
  await expect(kicker).toBeVisible();
  for (let i = 0; i < 20 && (await kicker.isVisible()); i++) {
    const was = (await kicker.textContent()) ?? '';
    await page.getByRole('button', { name: '=', exact: true }).click();
    await expect(page.getByRole('heading', { name: was, exact: true })).toHaveCount(0);
  }
}

test('Open starts an unfinished lesson as a first meeting, to its end, and nothing is written', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, 4);
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await signIn(page);
  await toTools(page);
  await search(page, 'M3.1');
  await expect(openOf(page, 'lamp:=')).toBeVisible();
  const before = await savedState(page);
  const writes = writesOf(page);

  await openOf(page, 'lamp:=').click();
  await expect(lampRoom(page)).toBeVisible();
  await expect(page.getByText(OPENED)).toBeVisible();
  const first = page.getByRole('heading', { name: 'Add the equals sign (=)' });
  await expect(first).toBeVisible();
  // As a first meeting: the start screen still says what lights the next lamp.
  await expect(lampRoom(page)).toContainText('Two runs in a row at 90% light the next lamp.');
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Begin' }).click();
  await meet(page);

  // The run: what is played, typed back.
  await expect(page.locator('.lesson__pad .lesson__key').first()).toBeVisible();
  const last = async () => (await morseRuns(page, 1.2 / 20)).at(-1) ?? [];
  await expect.poll(async () => (await last()).length).toBeGreaterThan(5);
  const run = (await last()).map((c) => BY_CODE.get(c) ?? '?');
  // Time spent, so there are minutes to keep, were any kept.
  await page.clock.fastForward('03:00');
  await page.evaluate((keys) => {
    for (const key of keys)
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, run);

  await expect(page.getByText('Session done', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(wayBack(page)).toBeVisible();
  const again = page.getByRole('button', { name: 'Play again', exact: true });
  await expect(again).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to your journey' })).toHaveCount(0);
  await expect(page.locator('section.lesson')).not.toContainText(
    /\bXP\b|passed|couldn’t be saved|Not saved yet/i,
  );
  await expect(page.getByRole('alert').filter({ hasText: /saved/i })).toHaveCount(0);

  // Again, from its start: the letter is met anew.
  await pastDoubleTap(page);
  await again.click();
  await expect(first).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.getByRole('heading', { name: 'New sound' })).toBeVisible();

  // One Back, from the second time round, is the list.
  await pastDoubleTap(page);
  await wayBack(page).click();
  await atList(page, 'lamp:=', 'M3.1');
  // Whatever was to be sent on leaving has had its moment.
  await page.waitForTimeout(1000);
  expect(writes).toEqual([]);
  expect(await savedState(page)).toStrictEqual(before);
});

test('a step of the other subject, found by search: Put me here writes that subject', async ({
  page,
}) => {
  await signIn(page);
  await toTools(page);
  await page.getByLabel('Subject').selectOption('morse');
  await search(page, stepOf('pass:2').number);
  const sent = page.waitForRequest('**/rest/v1/rpc/save_subject_state');
  await page.getByRole('button', { name: `Put me here: ${stepOf('pass:2').title}` }).click();
  // At the list's end the answer can show where “Put me here” was: a second tap there is guarded.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  expect((await sent).postDataJSON().p_subject).toBe('arabic');
});

test('only the keeper gets the step: anyone else, or an unknown step, gets the ordinary hall', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const lamp = `/signal-tower?step=${encodeURIComponent('lamp:=')}`;
  let answer: 'no' | 'error' | 'never' | 'yes' = 'no';
  let asked = 0;
  let say = () => {};
  let hold: Promise<void> | null = null;
  await signIn(page, { admin: false });
  await page.route('**/rest/v1/rpc/is_admin', async (route) => {
    asked++;
    await hold;
    if (answer === 'never') return;
    if (answer === 'error') return route.fulfill({ status: 500, json: { message: 'boom' } });
    return route.fulfill({ json: answer === 'yes' });
  });

  await test.step('not the keeper', async () => {
    await page.goto(lamp);
    await ordinaryHall(page);
    await page.goto('/caravanserai?step=pass:2');
    await ordinaryHall(page);
  });
  await test.step('the database errs, or says nothing', async () => {
    for (const a of ['error', 'never'] as const) {
      answer = a;
      await page.goto(lamp);
      await ordinaryHall(page);
    }
  });
  await test.step('the keeper, but no such step here', async () => {
    answer = 'yes';
    for (const id of ['lamp:nothing', 'pass:2', 'rank-listener', '']) {
      await page.goto(`/signal-tower?step=${encodeURIComponent(id)}`);
      await ordinaryHall(page);
    }
  });
  await test.step('the keeper: not before the database has said so', async () => {
    hold = new Promise((done) => (say = done));
    const before = asked;
    await page.goto(lamp);
    await expect.poll(() => asked, 'the database is asked').toBeGreaterThan(before);
    await expect(lampRoom(page)).toHaveCount(0);
    say();
    await expect(lampRoom(page)).toBeVisible();
    await expect(page.getByText(OPENED)).toBeVisible();
  });
});

test('a sound pair left after time spent keeps not even the minutes, on a finished road', async ({
  page,
}) => {
  await page.clock.install();
  await signIn(page, { state: arabicSeed(ARABIC.length) as object });
  await toTools(page);
  await search(page, stepOf('the-echo-well').number);
  await expect(openOf(page, 'the-echo-well')).toBeVisible();
  const writes = writesOf(page);
  await openOf(page, 'the-echo-well').click();
  await expect(page.getByText(OPENED)).toBeVisible();
  const card = page.locator('.lesson__card');
  await pastDoubleTap(page);
  await card.getByRole('button', { name: 'Listen', exact: true }).click();
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Which sound? · ${i} of 10`)).toBeVisible();
    await pastDoubleTap(page);
    if (i === 2) await page.clock.fastForward('03:00');
    // Answered, not skipped: a round with no answer saves nothing for any player.
    const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
    await expect(choice).toBeEnabled();
    await choice.press('Enter');
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Next', exact: true }).press('Enter');
  }
  await expect(page.getByText('Session done')).toBeVisible();
  await pastDoubleTap(page);
  await wayBack(page).click();
  // A finished road changes nothing about what Open shows or keeps.
  await atList(page, 'the-echo-well', stepOf('the-echo-well').number);
  await page.waitForTimeout(1000);
  expect(writes).toEqual([]);
});

// ---- a phone, and the keyboard --------------------------------------------------------------------

test(
  'on a phone, and by keyboard alone, from the search to the step and back',
  { tag: '@phone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 });
    await signIn(page);
    await page.goto('/admin');
    const tab = page.getByRole('tab', { name: 'Home' });
    await tabTo(page, tab);
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Log' })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Tools' })).toBeFocused();
    await tabTo(page, find(page));
    await page.keyboard.type('lamp');
    await expect(rows(page)).toHaveCount(finds('lamp').length);
    await fits(page, 390);
    await fits(page, 320);

    await tabTo(page, openOf(page, 'lamp:R'));
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    const room = region(page, `Lesson ${KOCH.indexOf('R')}`);
    await expect(room).toBeVisible();
    await expect(page.getByText(OPENED)).toBeVisible();
    await fits(page, 320);
    await fits(page, 390);
    await tabTo(page, page.getByRole('button', { name: 'Begin' }));
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'New sound' })).toBeVisible();
    await tabTo(page, wayBack(page));
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await atList(page, 'lamp:R', 'lamp');
  },
);
