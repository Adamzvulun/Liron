// The keeper's Test tab (#1554): every step has a number, one search finds it, and Open goes to
// that very lesson, saving nothing; Back returns to the same list. A player who isn't the keeper
// gets the ordinary hall at the same address.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, pastDoubleTap, roundOver, test } from './fixtures.ts';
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
import { noHistory } from './keeper.ts';
import { messageServer } from './message-server.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { WORD_CHAPTERS } from '../../src/subjects/arabic/core/wordChapters.ts';
import { PAIRS } from '../../src/subjects/arabic/echo/pairs.ts';
import { PHRASE_SETS } from '../../src/subjects/arabic/phrases/sets.ts';
import { ARABIC_CHECKS, ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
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
const hallOf = (id: string) => (MORSE.some((s) => s.id === id) ? '/signal-tower' : '/caravanserai');
/** What the search finds for text that isn't exactly one step's number. */
const finds = (text: string) => {
  const q = text.toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return ALL.filter(
    (s) =>
      s.number.toLowerCase().startsWith(q) || words.every((w) => s.title.toLowerCase().includes(w)),
  );
};
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** “M3.10 The List of Stations”, whatever stands between the two. */
const withNumber = (id: string) =>
  new RegExp(`${literal(stepOf(id).number)}\\D{0,4}${literal(stepOf(id).title)}`);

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
const putMe = (page: Page) => tools(page).getByRole('button', { name: /^Put me here:/ });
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

/** The step's titles among what is shown, however they are ordered. */
const shown = async (page: Page) =>
  (await putMe(page).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? '')))
    .map((label) => label.replace('Put me here: ', ''))
    .sort();
const titles = (steps: readonly { title: string }[]) => steps.map((s) => s.title).sort();

async function search(page: Page, text: string) {
  await find(page).fill(text);
}

/** From the room's list to the step, by its Open. */
async function open(page: Page, id: string) {
  await search(page, stepOf(id).number);
  await openOf(page, id).click();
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
const lampRoom = (page: Page) => region(page, `Koch lesson ${lampNo}`);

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

// ---- the list -------------------------------------------------------------------------------------

test('every step has its number, and Open on all but the ranks', async ({ page }) => {
  await signIn(page);
  await toTools(page);
  // The roads as the design has them: if these move, the examples below move too.
  expect(stepOf('lamp:=').number).toBe('M3.1');
  expect(stepOf('list-of-stations').number).toBe('M3.10');
  await expect(rows(page)).toHaveText(MORSE.map((s) => withNumber(s.id)));
  await expect(rows(page).getByRole('link', { name: /^Open\b/ })).toHaveCount(
    MORSE.filter((s) => s.kind !== 'rank').length,
  );
  const rank = rowOf(page, 'rank-listener');
  await expect(rank).toContainText('Given in the hall');
  await expect(rank.getByRole('link')).toHaveCount(0);
  for (const id of ['first-sounds', 'lamp:=', 'forty-winters']) {
    const href = (await openOf(page, id).getAttribute('href')) ?? '';
    const to = new URL(href, page.url());
    expect([to.pathname, to.searchParams.get('step')]).toEqual([hallOf(id), id]);
  }

  await subject(page).selectOption('arabic');
  await expect(rows(page)).toHaveCount(ARABIC.length);
  await expect(rowOf(page, 'a-few-letters')).toContainText(withNumber('a-few-letters'));
  await expect(rowOf(page, 'rank-guest')).toContainText('Given in the hall');
  const to = new URL((await openOf(page, 'pass:2').getAttribute('href')) ?? '', page.url());
  expect([to.pathname, to.searchParams.get('step')]).toEqual(['/caravanserai', 'pass:2']);
});

test('one search finds a step by number or title, across both stories', async ({ page }) => {
  const calls: unknown[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_subject_state')) calls.push(r.postDataJSON());
  });
  await signIn(page);
  await toTools(page);
  const counted = (n: number) =>
    expect(
      tools(page)
        .getByRole('status')
        .filter({ hasText: new RegExp(`\\b${n}\\b`) }),
    ).toBeVisible();

  // A whole number is that step alone: never M3.10 with M3.1, nor A1.10 to A1.19 with A1.1.
  for (const [text, id] of [
    ['m3.1', 'lamp:='],
    ['M3.10', 'list-of-stations'],
    ['M3.4', 'lamp:Y'],
    ['a1.1', 'a-few-letters'],
  ] as const) {
    await search(page, text);
    await expect(putMe(page)).toHaveCount(1);
    await expect(rows(page)).toContainText(withNumber(id));
    await counted(1);
  }

  // A number begun is all that begin with it.
  await search(page, 'm3.');
  const chapter = MORSE.filter((s) => s.chapter === 3);
  expect(chapter.length).toBeGreaterThan(9);
  await expect(putMe(page)).toHaveCount(chapter.length);
  expect(await shown(page)).toEqual(titles(chapter));
  await counted(chapter.length);

  // Words of a title, in any order and any case.
  await search(page, 'STATIONS list');
  await expect(putMe(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(withNumber('list-of-stations'));

  // Every story at once, whatever Subject says, and grouped by story and chapter.
  await expect(subject(page)).toHaveValue('morse');
  await search(page, 'trial: the');
  const trials = finds('trial: the');
  expect(trials.some((s) => s.number.startsWith('M'))).toBe(true);
  expect(trials.some((s) => s.number.startsWith('A'))).toBe(true);
  await expect(putMe(page)).toHaveCount(trials.length);
  expect(await shown(page)).toEqual(titles(trials));
  await counted(trials.length);
  for (const story of [/Signal Tower/, /Caravanserai/])
    await expect(tools(page).getByRole('heading', { name: story }).first()).toBeVisible();

  // None.
  await search(page, 'zzzz');
  await expect(putMe(page)).toHaveCount(0);
  await expect(
    tools(page)
      .getByRole('status')
      .filter({ hasText: /no step|nothing|none|\b0\b/i }),
  ).toBeVisible();

  // Put me here from a result is for that result's own story, and asks first.
  await search(page, stepOf('pass:2').number);
  const put = putMe(page);
  await put.click();
  await expect(tools(page).getByText(/can’t be undone/)).toContainText(stepOf('pass:2').title);
  await tools(page).getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(put).toBeFocused();
  expect(calls).toHaveLength(0);
  await pastDoubleTap(page);
  await put.click();
  await tools(page).getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Done: you’re at/ })).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ p_subject: 'arabic' });
  await expect(find(page)).toHaveValue(stepOf('pass:2').number);

  // Cleared: the chosen subject's list again.
  await search(page, '');
  await expect(rows(page)).toHaveCount(MORSE.length);
});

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
    /\bXP\b|passed|couldn’t be saved|isn’t saved yet/i,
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

test('Back by the page, by the browser and after a reload finds the list as it was', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signIn(page);
  await toTools(page);
  await subject(page).selectOption('arabic');
  // A long list, so the place in it matters; the step is far down it, and of the other story.
  await search(page, 'lamp');
  await expect(rows(page)).toHaveCount(finds('lamp').length);
  const id = 'lamp:X';
  const room = region(page, `Koch lesson ${KOCH.indexOf('X')}`);
  const openIt = async () => {
    await pastDoubleTap(page);
    await openOf(page, id).click();
    await expect(room).toBeVisible();
    await expect(page.getByText(OPENED)).toBeVisible();
  };

  await openIt();
  await pastDoubleTap(page);
  await wayBack(page).click();
  await atList(page, id, 'lamp', 'arabic');

  await openIt();
  await page.goBack();
  await atList(page, id, 'lamp', 'arabic');

  // A reload keeps the step on screen, and both ways back still work.
  for (const leave of ['page', 'browser']) {
    await openIt();
    await page.reload();
    await expect(room).toBeVisible();
    await expect(page.getByText(OPENED)).toBeVisible();
    await pastDoubleTap(page);
    if (leave === 'page') await wayBack(page).click();
    else await page.goBack();
    await atList(page, id, 'lamp', 'arabic');
  }

  // A double tap opens it once: one Back is the list.
  await openOf(page, id).dblclick();
  await expect(room).toBeVisible();
  await page.goBack();
  await atList(page, id, 'lamp', 'arabic');

  // And an empty search keeps the subject's own list.
  await search(page, '');
  await openOf(page, 'the-slate').click();
  await expect(region(page, 'The slate')).toBeVisible();
  await page.goBack();
  await atList(page, 'the-slate', '', 'arabic');
});

test('from the purse on the square, Open and Back return to the room', async ({ page }) => {
  await signIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  await page.getByRole('tab', { name: 'Tools' }).click();
  await open(page, 'lamp:=');
  await expect(lampRoom(page)).toBeVisible();
  await page.goBack();
  await atList(page, 'lamp:=', 'M3.1');
  // The room closes as it did before: onto the square, not into the lesson.
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  await expect(page.getByRole('dialog', { name: 'Keeper’s room' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test('the address alone, as in a new tab, opens the step and leads back to the room', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/signal-tower?step=${encodeURIComponent('lamp:=')}`);
  await expect(lampRoom(page)).toBeVisible();
  await expect(page.getByText(OPENED)).toBeVisible();
  await pastDoubleTap(page);
  await wayBack(page).click();
  await expect(page.getByRole('dialog', { name: 'Keeper’s room' })).toBeVisible();
  await expect(find(page)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Tools' })).toHaveAttribute('aria-selected', 'true');
});

test('a visit, a drill, a set, a pair, a trial, a chat and a finale each open', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page);
  await page.route('**/api/services', (route) =>
    route.fulfill({ json: { say: true, talk: true, radio: true, voice: false } }),
  );
  await toTools(page);
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const set = PHRASE_SETS[(ARABIC_CHECKS.counting?.set ?? 0) - 1]?.title ?? '';
  const pair = PAIRS[(ARABIC_CHECKS['a-catch-in-the-throat']?.pair ?? 0) - 1]?.title ?? '';
  const kinds: [string, Locator][] = [
    ['the-slate', region(page, 'The slate')],
    ['warm-key', region(page, 'Sending practice')],
    ['own-call', region(page, 'The Radio Room')],
    ['counting', region(page, 'Coffee corner').getByRole('heading', { name: set, exact: true })],
    [
      'a-catch-in-the-throat',
      region(page, 'The echo well').getByRole('heading', { name: pair, exact: true }),
    ],
    ['pass:2', region(page, 'The innkeeper’s table')],
    ['trial:3', region(page, /^Trial: /)],
    ['sit-with-salim', region(page, /^(Sit and talk|Talking with )/)],
    ['forty-winters', heading('Forty Winters')],
  ];
  for (const [id, seen] of kinds) {
    await test.step(`${stepOf(id).number} ${stepOf(id).title}`, async () => {
      await open(page, id);
      await expect(seen).toBeVisible();
      await expect(page.getByText(OPENED)).toBeVisible();
      await pastDoubleTap(page);
      await wayBack(page).click();
      await atList(page, id, stepOf(id).number);
    });
  }
});

test('on a phone the sending desk still has the whole screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto(`/signal-tower?step=warm-key`);
  await expect(page.getByText(OPENED)).toBeVisible();
  // send.css sizes main’s own child: a box round the lesson loses the column (Play again too).
  await pastDoubleTap(page);
  await page.locator('section.lesson').getByRole('button').first().click();
  await expect(page.locator('.send__desk')).toBeVisible();
  await expect(page.locator('main > .lesson')).toHaveCSS('display', 'flex');
});

test('the message icon stands by the way back, and its form names the opened step', async ({
  page,
}) => {
  // The keeper stands at the start of chapter 1; the step is far ahead, in chapter 3.
  await signIn(page);
  await messageServer(page);
  await page.goto('/signal-tower?step=lamp:=');
  const heading = page.getByRole('heading', { name: 'Add the equals sign (=)' });
  await expect(heading).toBeVisible();
  const icon = page.locator('.message-icon');
  const [a, b] = [await icon.boundingBox(), await wayBack(page).boundingBox()];
  if (!a || !b) throw new Error('not drawn');
  expect(a.y, 'in the way back’s row').toBeLessThan(b.y + b.height);
  expect(b.y).toBeLessThan(a.y + a.height);
  await pastDoubleTap(page);
  await icon.click();
  const form = page.getByRole('dialog', { name: 'Report a problem or send an idea' });
  const step = stepOf('lamp:=');
  await expect(form.locator('strong')).toHaveText(
    `Signal Tower, chapter ${step.chapter}, ${step.title}`.slice(0, 60),
  );
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(icon).toBeFocused();
  await expect(heading).toBeVisible();
  await expect(page.getByText(OPENED)).toBeVisible();
});

test('a rush under Open claims no best', async ({ page }) => {
  test.setTimeout(60_000);
  // The same calls every time, so the second rush can copy what the first one sent.
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await signIn(page);
  await page.goto(`/signal-tower?step=words-by-ear&run=short`);
  await expect(page.getByText(OPENED)).toBeVisible();
  const rush = async (calls: string[]) => {
    for (let i = 1; i <= 3; i++) {
      await expect(page.getByText(new RegExp(`^Call ${i} of 3 .* type the call$`))).toBeVisible();
      await page.keyboard.type(calls[i - 1] ?? 'K5');
      await page.keyboard.press('Enter');
    }
    await expect(page.getByText('Rush finished')).toBeVisible();
  };
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Start the rush' }).click();
  await rush([]);
  const sent = await page.locator('.words__list strong').allTextContents();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Rush again' }).click();
  await rush(sent);
  await expect(page.getByText(/^Score [1-9]\d* · /)).toBeVisible();
  await expect(page.locator('.words__result')).not.toContainText(/new best|your best/i);
});

test('a recognition round under Open claims no best', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.clock.install();
  await signIn(page);
  await page.goto('/signal-tower?step=lamp-fades&run=short');
  await expect(page.getByText(OPENED)).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page.getByLabel('Letter keys').getByRole('button', { name: 'K', exact: true }).click();
  await roundOver(page);
  await expect(page.locator('.lesson__score .lesson__keys')).toHaveText(/^\+\d+ XP$/);
});

test('a step the account can’t use says why, with the way back', async ({ page }) => {
  await test.step('the partner is switched off', async () => {
    await signIn(page);
    await page.route('**/api/services', (route) =>
      route.fulfill({ json: { say: true, talk: false, radio: true, voice: false } }),
    );
    await toTools(page);
    await open(page, 'sit-with-salim');
    await expect(
      page.getByText(
        /nobody is at the table|partner.*(off|switched|set up)|(isn’t|not) (set up|switched on)/i,
      ),
    ).toBeVisible();
    await expect(region(page, /^(Sit and talk|Talking with )/)).toHaveCount(0);
    await pastDoubleTap(page);
    await wayBack(page).click();
    await atList(page, 'sit-with-salim', stepOf('sit-with-salim').number);
  });

  await test.step('the account can’t read the deck', async () => {
    await page.route('**/rest/v1/rpc/is_content_licensee', (route) =>
      route.fulfill({ json: false }),
    );
    await toTools(page);
    await open(page, 'pass:2');
    await expect(page.getByText(/can’t read/).first()).toBeVisible();
    await expect(region(page, 'The innkeeper’s table')).toHaveCount(0);
    await pastDoubleTap(page);
    await wayBack(page).click();
    await atList(page, 'pass:2', stepOf('pass:2').number);
  });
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

// ---- a phone, and the keyboard --------------------------------------------------------------------

test('on a phone, and by keyboard alone, from the search to the step and back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await signIn(page);
  await page.goto('/admin');
  const tab = page.getByRole('tab', { name: 'Home' });
  await tabTo(page, tab);
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Tools' })).toBeFocused();
  await tabTo(page, find(page));
  await page.keyboard.type('lamp');
  await expect(rows(page)).toHaveCount(finds('lamp').length);
  await fits(page, 390);
  await fits(page, 320);

  await tabTo(page, openOf(page, 'lamp:R'));
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  const room = region(page, `Koch lesson ${KOCH.indexOf('R')}`);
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
});

// ---- the players ----------------------------------------------------------------------------------

test('the step beside a player carries its number; Finished and Not started stay', async ({
  page,
}) => {
  await signIn(page);
  const noa = {
    id: '00000000-0000-0000-0000-00000000000a',
    name: 'Noa',
    email: 'noa@example.com',
    created_at: '2027-01-02T10:00:00Z',
    last_day: '2027-03-04',
    level: 3,
    gold: 5,
    gems: 1,
    banned: false,
  };
  const sami = {
    ...noa,
    id: '00000000-0000-0000-0000-00000000000b',
    name: 'Sami',
    email: 'sami@example.com',
  };
  const walking = [
    { subject_id: 'morse', state: morseSeed(30), last_day: '2027-03-02' },
    { subject_id: 'arabic', state: arabicSeed(26), last_day: '2027-03-04' },
  ];
  const done = [{ subject_id: 'morse', state: morseSeed(MORSE.length), last_day: '2027-03-02' }];
  await page.route('**/rest/v1/rpc/admin_players', (route) => route.fulfill({ json: [noa, sami] }));
  await page.route('**/rest/v1/rpc/admin_player_history', (route) =>
    route.fulfill({ json: noHistory() }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => {
    const { p_id } = route.request().postDataJSON() as { p_id: string };
    return route.fulfill({ json: p_id === noa.id ? walking : done });
  });
  await page.route('**/rest/v1/rpc/admin_progress', (route) => route.fulfill({ json: walking }));

  // Where players stand, on Home.
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Home' }).click();
  await expect(
    page.getByRole('table', { name: /Morse/ }).getByRole('row', {
      name: withNumber('list-of-stations'),
    }),
  ).toBeVisible();

  // A player's own page: where they are, and the roads.
  await page.getByRole('tab', { name: 'People' }).click();
  const people = page.getByRole('tabpanel', { name: 'People' });
  await page.getByRole('button', { name: 'Noa' }).click();
  await expect(people.getByRole('heading', { name: 'Noa' })).toBeVisible();
  for (const id of ['list-of-stations', 'pass:2']) {
    await expect(people.getByText(withNumber(id)).first()).toBeVisible();
    await expect(people.getByText(new RegExp(`now: ${withNumber(id).source}`))).toBeVisible();
  }

  await page.getByRole('button', { name: '‹ People' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Sami' }).click();
  await expect(people.getByRole('heading', { name: 'Sami' })).toBeVisible();
  await expect(people.getByText('All ' + String(MORSE.length) + ' steps done')).toBeVisible();
  await expect(people).toContainText(/Morse road\s*Finished/);
  await expect(people).toContainText(/Arabic road\s*Not started/);
  await expect(people.getByText(/[MA]\d+\.\d+/)).toHaveCount(0);
});
