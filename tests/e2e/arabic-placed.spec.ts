import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import {
  award,
  deckWord,
  lessonWord,
  listenForAudio,
  played,
  signedIn,
  type ContentRow,
  type SaveSessionArgs,
  type SubjectCall,
} from './fake-supabase.ts';
import { player } from './square.ts';
import { comboBonus } from '../../src/core/progress/combo.ts';
import { wordXp } from '../../src/subjects/arabic/core/coreWords.ts';
import { WORD_CHAPTERS } from '../../src/subjects/arabic/core/wordChapters.ts';
import { PAIRS } from '../../src/subjects/arabic/echo/pairs.ts';
import { inHebrew, LESSONS, lettersOf } from '../../src/subjects/arabic/letters.ts';
import { inHebrewVowelled } from '../../src/subjects/arabic/marks.ts';
import { CHAPTER, REGULARS } from '../../src/subjects/arabic/questline.ts';
import {
  ARABIC_ROAD,
  ARABIC_ROAD_CHAPTERS,
  arabicSeed,
  arabicSkipped,
} from '../../src/subjects/arabic/road.ts';
import { parseProgress } from '../../src/subjects/arabic/progress.ts';

// A player placed further on in the Caravanserai (#1550): the letters and word lessons they knew
// count as known, the trials they skipped wait in Your journey, and there is a way back to lesson 1.
// The same journeys as morse-placed.spec.ts. Nobody can be placed through the app yet (#1551), so
// each test starts from a saved state. `placed` counts the letter lessons first, then the word
// chapters.

/** Knew lessons 1 to 3: starts at lesson 4. */
const IN_LETTERS = { lesson: 4, placed: 3 };
/** Every letter lesson known and no word chapter: the word path is where they start. */
const ALL_LETTERS = { lesson: 8, done: true, placed: 8 };
/** Knew word chapter 1: starts at word chapter 2. Skipped: the Painted Sign and Salim's trial. */
const ONE_CHAPTER = { lesson: 8, done: true, placed: 9, words: { chapter: 2 } };
/** Knew word chapters 1 to 3: starts at word chapter 4, the road's chapter 5. */
const THREE_CHAPTERS = { lesson: 8, done: true, placed: 11, words: { chapter: 4 } };

const BEGINNING = 'Start from the beginning';
const AGAIN = 'Start again from lesson 1';
const KEEP = 'Keep my place';
const FACE = /^Face the trial: /;

const titleOf = (id: string) => ARABIC_ROAD.find((s) => s.id === id)?.title ?? '';
const stepNo = (id: string) => ARABIC_ROAD.findIndex((s) => s.id === id) + 1;
const chapterName = (n: number) =>
  `Chapter ${n}: ${ARABIC_ROAD_CHAPTERS.find((c) => c.number === n)?.title ?? ''}`;
const stepsIn = (n: number) => ARABIC_ROAD.filter((s) => s.chapter === n).length;
const wordChapter = (n: number) => WORD_CHAPTERS[n - 1]?.title ?? '';
const trialName = (road: number) =>
  road === 1 ? CHAPTER.trial.name : (REGULARS.find((r) => r.number === road)?.trial.name ?? '');
const face = (road: number) => `Face the trial: ${trialName(road)}`;

// ---- The deck: made-up deck-like rows

const audioOf = (row: ContentRow) => (row.media[0] as { path: string }).path;
const arabicOf = (row: ContentRow) => (row.data as { arabic: string }).arabic;
const bare = (word: string) => word.normalize('NFC').replace(/[\u064b-\u0652]/g, '');

const LETTER_ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'تبن', 'باب', 'بابا', 'بنّ'].map(
  (word, i) => lessonWord(i + 1, word, `word ${i + 1}`),
);
const LETTERS = [...'بتنسمكلرهد'];
/** Ten words of a word chapter, under the path's own ids. */
const chapterWords = (chapter: number) =>
  (WORD_CHAPTERS[chapter - 1]?.words ?? []).slice(0, 10).map((w, i) => {
    const arabic = `${LETTERS[i] ?? ''}${LETTERS[chapter] ?? ''}و`;
    const row = deckWord(100 * chapter + i + 1, arabic, w.gloss);
    return { gloss: w.gloss, arabic, row: { ...row, item_id: w.deck } };
  });
const ROWS = [
  ...new Map(
    [...LETTER_ROWS, ...[1, 2].flatMap((c) => chapterWords(c).map((w) => w.row))].map((r) => [
      r.item_id,
      r,
    ]),
  ).values(),
];

// ---- The app

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const journey = (page: Page) => page.getByRole('region', { name: 'Your journey' });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const barChapter = (page: Page) => button(page, /^Chapter \d+: /);
const roadLine = (page: Page) => button(page, /·\s*your journey$/);
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const rankButton = (page: Page) => button(page, /^Your rank:/);
const squareBar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });
const sign = (page: Page, name: RegExp) => page.getByRole('tabpanel').getByRole('button', { name });
/** A trial's result, its score in it. */
const result = (page: Page) =>
  page.locator('.lesson__card').filter({ has: page.locator('.arabic__pct') });

/** Every save the page sends, as the database receives it. */
function sessions(page: Page) {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
}
const kinds = (save: SaveSessionArgs | undefined) => (save?.p_events ?? []).map((e) => e.kind);
const trialKinds = (saves: SaveSessionArgs[]) =>
  saves.flatMap(kinds).filter((k) => /^trial-\d+$/.test(k));
const rightOf = (save: SaveSessionArgs | undefined) =>
  (save?.p_results ?? []).map((r) => r['score'] === 1);
/** The saved states, oldest first. */
const states = (calls: SubjectCall[]) =>
  calls
    .filter((c) => c.rpc === 'save_subject_state')
    .map((c) => (c.args as { p_state: Record<string, unknown> }).p_state);

/** The next save’s answer. Asked for before the press; a page loaded again sooner cuts it off. */
const answered = (page: Page, rpc: 'save_session_on' | 'save_state_on') =>
  page.waitForResponse((r) => r.url().endsWith(`/rpc/${rpc}`));

async function press(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  await to.click();
  await pastDoubleTap(page);
}

async function arrived(page: Page) {
  await expect(journey(page).getByText(/The Long Road In\s*·/)).toBeVisible();
  await pastDoubleTap(page);
}

/** From the hall: the chapter's name, then the road line in its panel. */
async function toJourney(page: Page) {
  await press(page, barChapter(page));
  await roadLine(page).click();
  await arrived(page);
}

async function openRow(page: Page, chapter: number) {
  const row = journey(page).getByRole('button', { name: chapterName(chapter), exact: true });
  await expect(row).toBeVisible();
  if ((await row.getAttribute('aria-expanded')) !== 'true') await press(page, row);
}

async function openRank(page: Page) {
  await press(page, rankButton(page));
  await expect(page.getByText('House of the Crossing').first()).toBeVisible();
}

// ---- Playing a trial or a round

/** By the keyboard: taps this fast would be taken for a double tap's second half. */
async function key(target: Locator) {
  await expect(target).toBeEnabled();
  await target.press('Enter');
}
const lastHeard = async (page: Page) => (await played(page)).at(-1) ?? '';
const choicesOn = (page: Page) => page.getByRole('group', { name: 'Choices' }).getByRole('button');

async function choose(choices: Locator, right: (label: string) => boolean, good: boolean) {
  await expect(choices.first()).toBeEnabled();
  const labels = await choices.allTextContents();
  const i = labels.findIndex((l) => right(l.normalize('NFC').replace(/\u00ad/g, '')) === good);
  expect(i, `a ${good ? 'right' : 'wrong'} one among ${labels.join(', ')}`).toBeGreaterThan(-1);
  await key(choices.nth(i));
}

/** One question of a letters round or of the Painted Sign, answered. */
async function answerLetters(page: Page, kicker: string, good: boolean) {
  if (kicker.startsWith('Listen')) {
    await expect(choicesOn(page).first()).toBeEnabled();
    const path = await lastHeard(page);
    const word = ROWS.find((r) => audioOf(r) === path);
    if (!word) throw new Error(`played ${path}, not a word of the test`);
    const first = lettersOf(arabicOf(word))?.[0]?.letter;
    return choose(choicesOn(page), (l) => l === first, good);
  }
  const shown = (await page.locator('.arabic__word').textContent()) ?? '';
  const word = ROWS.find((r) => bare(arabicOf(r)) === bare(shown));
  if (!word) throw new Error(`shown ${shown}, not a word of the test`);
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  if (await recordings.count()) {
    for (const recording of await recordings.all()) {
      const before = (await played(page)).length;
      await key(recording);
      await expect.poll(async () => (await played(page)).length).toBeGreaterThan(before);
      if (((await lastHeard(page)) === audioOf(word)) === good) break;
    }
    return key(button(page, /^This one/));
  }
  const spelled = [inHebrewVowelled(shown), inHebrew(lettersOf(shown) ?? []), arabicOf(word)].map(
    (s) => s?.normalize('NFC'),
  );
  return choose(choicesOn(page), (l) => spelled.includes(l), good);
}

/** One question of a regular's trial on that word chapter, answered. */
const answerWords = (chapter: number) => async (page: Page, kicker: string, good: boolean) => {
  // Every row of the chapter: the lessons' own words are on the path too.
  const asking = (WORD_CHAPTERS[chapter - 1]?.words ?? []).flatMap((w) => {
    const row = ROWS.find((r) => r.item_id === w.deck);
    return row ? [{ row, arabic: arabicOf(row), gloss: w.gloss }] : [];
  });
  await expect(choicesOn(page).first()).toBeEnabled();
  const listen = kicker.startsWith('Listen');
  const asked = listen
    ? await lastHeard(page)
    : ((await page.locator('.arabic__word, .arabic__word--meaning').first().textContent()) ?? '')
        .replace(/\u00ad/g, '')
        .trim();
  const word = asking.find((w) =>
    (listen ? [audioOf(w.row)] : [w.arabic, w.gloss]).includes(asked),
  );
  if (!word) throw new Error(`asked a word that isn’t of chapter ${chapter}`);
  const want = kicker.startsWith('Recall') ? word.arabic : word.gloss;
  await choose(choicesOn(page), (l) => l === want, good);
};

/** Every screen up to `end`; a letters round may show the letters first. */
async function playOn(
  page: Page,
  answer: (page: Page, kicker: string, good: boolean) => Promise<void>,
  good: boolean,
  end: Locator,
) {
  const kicker = page.locator('.lesson__card .lesson__kicker').first();
  for (let i = 0; i < 60; i++) {
    await expect(kicker.or(end).first()).toBeVisible();
    if (await end.isVisible()) return;
    const now = (await kicker.textContent()) ?? '';
    if (now.startsWith('Meet')) await key(button(page, /^(Next|Start practice)$/));
    else if (/^(Listen|Read|Recall) · /.test(now)) {
      await answer(page, now, good);
      await key(button(page, 'Next'));
    } else await key(button(page, /^(Practice|Begin)$/));
    await expect(page.getByText(now, { exact: true })).toHaveCount(0);
  }
  throw new Error('it never ended');
}

async function sitSign(page: Page, good: boolean) {
  await press(page, button(page, 'Read the sign'));
  await playOn(page, answerLetters, good, page.locator('.arabic__pct'));
}
async function sitRegular(page: Page, chapter: number) {
  await press(page, button(page, 'Begin the trial'));
  await playOn(page, answerWords(chapter), true, page.locator('.arabic__pct'));
}

async function signedInPlaced(page: Page, state: object, calls: SubjectCall[] = []) {
  await listenForAudio(page);
  await signedIn(page, [], calls, state, ROWS);
}

// ---- Placed in the letters

test('placed in the letters: the road goes on at their lesson, on the square and in the hall', async ({
  page,
}) => {
  await player(page, { arabic: IN_LETTERS, practiced: ['arabic'] });
  await page.goto('/');
  await expect(squareBar(page)).toContainText('Pass lesson 4 at the scribe’s table.');

  await page.goto('/caravanserai');
  await expect(barChapter(page)).toHaveText(chapterName(1));
  await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
  await expect(sign(page, /The scribe’s table/)).toContainText('Lesson 4');
  // Their own chapter's trial is still ahead of them.
  await expect(sign(page, /The Painted Sign/)).toHaveCount(0);
  await press(page, barChapter(page));
  await expect(roadLine(page)).toHaveText(
    new RegExp(`Step ${stepNo('lesson:4')} of ${ARABIC_ROAD.length}`),
  );
  await expect(button(page, /^Next: Pass lesson 4 /)).toBeVisible();
});

test('placed in the letters: Your journey claims nothing that wasn’t played', async ({ page }) => {
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedInPlaced(page, IN_LETTERS, calls);
  await page.goto('/caravanserai');
  await toJourney(page);
  await expect(journey(page)).toContainText(`step ${stepNo('lesson:4')} of`);
  await expect(
    journey(page).getByRole('button', { name: chapterName(1), exact: true }),
  ).toHaveAccessibleDescription(`0 of ${stepsIn(1)} steps done · you are here`);
  await openRow(page, 1);
  for (const name of [
    `Play: ${titleOf('lesson:1')}`,
    `Play: ${titleOf('lesson:3')}`,
    `Play: ${titleOf('at-the-door')}`,
  ])
    await expect(button(page, name)).toBeVisible();
  await expect(journey(page).getByRole('button', { name: /again/i })).toHaveCount(0);
  await expect(journey(page)).not.toContainText(CHAPTER.milestones[0] ?? '');
  await expect(button(page, FACE)).toHaveCount(0);

  // A skipped step opens to be played, and Back leaves everything as it was.
  await press(page, button(page, `Play: ${titleOf('lesson:1')}`));
  await press(page, button(page, '← Your journey'));
  await expect(button(page, `Play: ${titleOf('lesson:1')}`)).toBeFocused();
  expect(sent).toEqual([]);
  expect(states(calls)).toEqual([]);
});

// ---- Every letter known, and the word chapters

test('every letter known: the word path is open and the Painted Sign waits in Your journey', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedInPlaced(page, ALL_LETTERS, calls);
  await page.goto('/caravanserai');
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await expect(sign(page, /The innkeeper’s table/)).toContainText(wordChapter(1));
  await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
  // Skipped, so it is not at the gate.
  await expect(sign(page, /The Painted Sign/)).toHaveCount(0);
  await press(page, barChapter(page));
  await expect(button(page, /^Next: .*innkeeper’s table/)).toBeVisible();
  await roadLine(page).click();
  await arrived(page);
  await expect(
    journey(page).getByRole('button', { name: chapterName(1), exact: true }),
  ).toHaveAccessibleDescription('Before your start');
  await openRow(page, 1);
  await expect(button(page, FACE)).toHaveCount(1);
  await expect(button(page, face(1))).toBeVisible();
  await expect(journey(page).getByRole('button', { name: /again/i })).toHaveCount(0);
  // Opening the hall and reading the journey paid and saved nothing.
  expect(sent).toEqual([]);
  expect(states(calls)).toEqual([]);

  await page.goto('/caravanserai?open=words');
  await expect(button(page, 'Start a session')).toBeVisible();
});

test('placed at word chapter 4: the hall, the square and the journey stand there', async ({
  page,
}) => {
  await player(page, { arabic: THREE_CHAPTERS, practiced: ['arabic'] });
  const next = `Pass “${wordChapter(4)}” at the innkeeper’s table.`;
  await page.goto('/');
  await expect(squareBar(page)).toContainText(next);

  await page.goto('/caravanserai');
  await expect(barChapter(page)).toHaveText(chapterName(5));
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await expect(sign(page, /The innkeeper’s table/)).toContainText(wordChapter(4));
  // No skipped trial stands at the table or the gate.
  for (const road of [2, 3, 4])
    await expect(sign(page, new RegExp(trialName(road)))).toHaveCount(0);
  await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
  await expect(sign(page, /The Painted Sign/)).toHaveCount(0);

  await toJourney(page);
  await expect(journey(page)).toContainText('chapter 5 of');
  for (const chapter of [1, 2, 3, 4]) {
    await expect(
      journey(page).getByRole('button', { name: chapterName(chapter), exact: true }),
    ).toHaveAccessibleDescription('Before your start');
    await openRow(page, chapter);
  }
  // One skipped trial has a button, the first; the regulars' after it have none yet.
  await expect(button(page, FACE)).toHaveCount(1);
  await expect(button(page, face(1))).toBeVisible();
  // Chapter 4’s word lesson bears its trial’s name, so it has a button of its own to count.
  for (const road of [2, 3, 4])
    await expect(
      button(page, new RegExp(`(Play|Visit)( again)?: .*${trialName(road)}`)),
    ).toHaveCount(
      ARABIC_ROAD.filter((s) => s.kind !== 'trial' && s.title.includes(trialName(road))).length,
    );
  await press(page, journey(page).getByRole('button', { name: chapterName(5), exact: true }));
  await expect(journey(page).getByRole('button', { name: /again/i })).toHaveCount(0);
});

test('a folded ten of chapters says only what was done in it', async ({ page }) => {
  const far = { lesson: 8, done: true, placed: 22, words: { chapter: 15 } };
  const tenOf = ARABIC_ROAD.filter((s) => s.chapter <= 10);
  const ten = journey(page).getByRole('button', { name: 'Chapters 1 to 10', exact: true });
  await signedInPlaced(page, far);
  await page.goto('/caravanserai?open=journey');
  await expect(ten).toHaveAccessibleDescription('Before your start');

  // Salim’s trial passed since: it is told of, and the rest still isn’t claimed.
  const passed = { ...far, words: { chapter: 15, trials: [2] } };
  const did = tenOf.filter((s) => !arabicSkipped(s, parseProgress(passed))).length;
  expect(did).toBeGreaterThan(0);
  expect(did).toBeLessThan(tenOf.length);
  await signedInPlaced(page, passed);
  await page.reload();
  await expect(ten).toHaveAccessibleDescription(
    `${did} of ${tenOf.length} steps done · the rest before your start`,
  );
});

test('the song corner opens when its chapter is within what they knew, and not before', async ({
  page,
}) => {
  const state = { ...THREE_CHAPTERS };
  await signedInPlaced(page, state);
  await page.goto('/caravanserai');
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await expect(sign(page, /The singer’s corner/)).toContainText('Opens after chapter 5');

  await page.unrouteAll();
  await signedInPlaced(page, { ...state, placed: 12, words: { chapter: 5 } });
  await page.reload();
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await expect(sign(page, /The singer’s corner/)).toContainText('Your songbook');
  await press(page, sign(page, /The singer’s corner/));
  await expect(page.getByRole('heading', { name: /songbook/i })).toBeVisible();
});

test('the first round after being placed sends no trial, and earns its own', async ({ page }) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedInPlaced(page, ALL_LETTERS, calls);
  await page.goto('/caravanserai?open=listen');
  await playOn(page, answerLetters, true, page.getByText('Session done'));
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0]).filter((k) => /^(trial|rank)-/.test(k))).toEqual([]);
  const right = rightOf(sent[0]);
  expect(right.length).toBeGreaterThan(0);
  expect(sent[0]?.p_xp).toBe(2 * right.filter(Boolean).length + comboBonus(right));
  await expect.poll(() => states(calls).length).toBeGreaterThan(0);
  expect(states(calls).at(-1)).toMatchObject({ ...ALL_LETTERS, guest: false });
});

// ---- The skipped trials

test('the skipped trials, passed from the journey in order: each pays once, the lessons stay put', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedInPlaced(page, ONE_CHAPTER, calls);
  await page.goto('/caravanserai');
  await toJourney(page);
  await openRow(page, 1);

  // A hurried double tap opens the trial and starts nothing.
  await expect(button(page, face(1))).toBeVisible();
  await button(page, face(1)).dblclick();
  await expect(heading(page, trialName(1))).toBeVisible();
  await pastDoubleTap(page);
  await expect(button(page, 'Read the sign')).toBeVisible();
  await expect(page.getByText(/^(Listen|Read) · \d/)).toHaveCount(0);

  await page.reload();
  await expect(heading(page, trialName(1))).toBeVisible();
  await expect(journey(page)).toHaveCount(0);

  await sitSign(page, true);
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0])).toContain('trial-1');
  expect(kinds(sent[0])).not.toContain('trial-2');
  const right = rightOf(sent[0]);
  expect(sent[0]?.p_xp, 'the Sign’s own XP and the round’s').toBe(
    2 * right.length + comboBonus(right) + CHAPTER.trial.xp,
  );
  expect(states(calls).at(-1)).toMatchObject({
    lesson: 8,
    placed: 9,
    guest: true,
    words: { chapter: 2, trials: [] },
  });
  await expect(page.locator('main')).not.toContainText(/new chapter begins/i);

  await pastDoubleTap(page);
  await press(page, button(page, '← Your journey'));
  await arrived(page);
  await openRow(page, 1);
  // Played now, so it is played “again”.
  await expect(button(page, `Play again: ${titleOf('trial:1')}`)).toBeVisible();
  await openRow(page, 2);
  await expect(button(page, FACE)).toHaveCount(1);
  await press(page, button(page, face(2)));
  await expect(heading(page, trialName(2))).toBeVisible();

  await sitRegular(page, 1);
  await expect.poll(() => sent.length).toBe(2);
  expect(kinds(sent[1])).toContain('trial-2');
  expect(sent[1]?.p_xp, 'Salim’s own XP and the round’s').toBe(
    wordXp(
      rightOf(sent[1]).map((r) => ({ right: r })),
      false,
    ) + (REGULARS[0]?.trial.xp ?? 0),
  );
  expect(states(calls).at(-1)).toMatchObject({
    lesson: 8,
    placed: 9,
    words: { chapter: 2, trials: [2] },
  });

  // Finished: no skipped trial is left, and one Back from the journey is the hall.
  await pastDoubleTap(page);
  await press(page, button(page, '← Your journey'));
  await arrived(page);
  await openRow(page, 1);
  await openRow(page, 2);
  await expect(button(page, FACE)).toHaveCount(0);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await expect(journey(page)).toHaveCount(0);
});

test('a failed skipped trial changes nothing, and can be tried again', async ({ page }) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedInPlaced(page, ONE_CHAPTER, calls);
  await page.goto('/caravanserai?open=skipped');
  await expect(heading(page, trialName(1))).toBeVisible();

  await sitSign(page, false);
  await expect.poll(() => sent.length).toBe(1);
  expect(trialKinds(sent)).toEqual([]);
  expect(sent[0]?.p_xp).toBe(0);
  expect(states(calls).at(-1)).toMatchObject({
    placed: 9,
    guest: false,
    lesson: 8,
    words: { chapter: 2, trials: [] },
  });
  await expect(button(page, 'Try again')).toBeVisible();
  await expect(result(page)).not.toContainText(/\bgate\b|new chapter/i);

  await pastDoubleTap(page);
  await button(page, 'Try again').click();
  await expect(page.getByText(/^(Listen|Read) · 1 of /)).toBeVisible();
});

// ---- By keyboard: the focus goes with the cards (#1621)

/** `answer`, on a card whose heading has the focus. */
const focused =
  (answer: typeof answerLetters) => async (page: Page, kicker: string, good: boolean) => {
    await expect(page.locator('.lesson__card h2')).toBeFocused();
    await answer(page, kicker, good);
  };

/** Sits a trial from its start button by the keyboard alone, to its result’s heading. */
async function enterTrial(
  page: Page,
  start: string,
  answer: typeof answerLetters,
  good: boolean,
  title: string,
) {
  await key(button(page, start));
  await playOn(page, focused(answer), good, page.locator('.arabic__pct'));
  await expect(result(page).getByRole('heading', { name: title, exact: true })).toBeFocused();
}

test('a skipped Painted Sign by keyboard keeps the focus, and so does Try again', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signedInPlaced(page, ONE_CHAPTER);
  await page.goto('/caravanserai?open=skipped');
  await expect(heading(page, trialName(1))).toBeVisible();

  await enterTrial(page, 'Read the sign', answerLetters, false, 'Not this time');
  await pastDoubleTap(page);
  await enterTrial(page, 'Try again', answerLetters, true, 'Trial passed');
});

test('a regular’s skipped trial by keyboard keeps the focus', async ({ page }) => {
  test.setTimeout(90_000);
  await signedInPlaced(page, { ...ONE_CHAPTER, guest: true });
  await page.goto('/caravanserai?open=skipped');
  await expect(heading(page, trialName(2))).toBeVisible();

  await enterTrial(page, 'Begin the trial', answerWords(1), true, 'Trial passed');
});

test('their own Painted Sign by keyboard keeps the focus', async ({ page }) => {
  test.setTimeout(90_000);
  await signedInPlaced(page, { lesson: 8, done: true });
  await page.goto('/caravanserai?open=trial');
  await expect(heading(page, trialName(1))).toBeVisible();

  await enterTrial(page, 'Read the sign', answerLetters, true, trialName(1));
});

test('a regular’s own trial by keyboard keeps the focus', async ({ page }) => {
  test.setTimeout(90_000);
  await signedInPlaced(page, { ...ONE_CHAPTER, words: { chapter: 3 } });
  await page.goto('/caravanserai');
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await press(page, sign(page, new RegExp(trialName(3))));
  await expect(heading(page, trialName(3))).toBeVisible();

  await enterTrial(page, 'Begin the trial', answerWords(2), true, trialName(3));
});

test('their own trial passed first: the reward is told of, and sent again once the skipped are passed', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  // Placed at word chapter 2, and passed it since: Umm Khalil's trial is at the table.
  await signedInPlaced(page, { ...ONE_CHAPTER, words: { chapter: 3 } }, calls);
  await page.goto('/caravanserai');
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await press(page, sign(page, new RegExp(trialName(3))));
  await expect(heading(page, trialName(3))).toBeVisible();
  const own = answered(page, 'save_session_on');
  await sitRegular(page, 2);
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0])).toContain('trial-3');
  expect(states(calls).at(-1)).toMatchObject({ placed: 9, words: { trials: [3] } });
  await expect(result(page)).toContainText(/chest|reward/i);
  await expect(result(page)).toContainText(/journey/i);

  await own;
  await page.goto('/caravanserai?open=skipped');
  await expect(heading(page, trialName(1))).toBeVisible();
  const sign1 = answered(page, 'save_session_on');
  await sitSign(page, true);
  await expect.poll(() => sent.length).toBeGreaterThan(1);
  await sign1;
  await page.goto('/caravanserai?open=skipped');
  await expect(heading(page, trialName(2))).toBeVisible();
  await sitRegular(page, 1);

  // The database counts a trial only after the one before it: 3 goes again, after 1 and 2.
  await expect
    .poll(() => {
      const after = trialKinds(sent.slice(1));
      const one = after.indexOf('trial-1');
      const two = after.indexOf('trial-2', one + 1);
      return one >= 0 && two > one && after.indexOf('trial-3', two + 1) > two;
    })
    .toBe(true);
  // Its XP was paid the day it was passed, and isn't paid with the event again.
  const salim = sent.find((s) => kinds(s).includes('trial-2'));
  expect(salim?.p_xp).toBe(
    wordXp(
      rightOf(salim).map((r) => ({ right: r })),
      false,
    ) + (REGULARS[0]?.trial.xp ?? 0),
  );
  expect(states(calls).at(-1)).toMatchObject({
    words: { trials: expect.arrayContaining([2, 3]) as unknown },
  });
});

test('with more trials waiting than one save takes, every one of them is sent', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = sessions(page);
  const later = Array.from({ length: 67 }, (_, i) => i + 3);
  // Placed at word chapter 2, the Sign passed, and 67 chapters passed since with their trials.
  await signedInPlaced(page, {
    ...ONE_CHAPTER,
    guest: true,
    ranks: ['guest'],
    words: { chapter: 69, trials: later },
  });
  await page.goto('/caravanserai?open=skipped');
  await expect(heading(page, trialName(2))).toBeVisible();
  await sitRegular(page, 1);
  await expect
    .poll(() => {
      const got = new Set(trialKinds(sent));
      return later.filter((n) => !got.has(`trial-${n}`));
    })
    .toEqual([]);
  for (const save of sent) expect(save.p_events?.length ?? 0).toBeLessThanOrEqual(50);
  // Each after the one before it, or the database drops it.
  const first = [...new Set(trialKinds(sent))].map((k) => Number(k.slice('trial-'.length)));
  expect(first.filter((n) => n >= 2)).toEqual([2, ...later]);
});

// ---- The way back

/** A placed player with something of everything behind them. */
const PLAYED = {
  lesson: 8,
  done: true,
  streak: 1,
  passDay: '2026-12-20',
  placed: 11,
  guest: true,
  ranks: ['guest'],
  met: (LESSONS[0]?.letters ?? []).map((l) => l.id),
  written: (LESSONS[0]?.letters ?? []).map((l) => l.id),
  sessions: 12,
  phraseSet: 3,
  only: { listen: 2, read: 1 },
  spelled: 2,
  echo: { heard: [PAIRS[0]?.id ?? ''], streak: 3, rounds: 4, shadowed: 1 },
  chat: { name: 'Adam', chats: 2, best: 3 },
  words: {
    chapter: 5,
    streak: 1,
    passDay: '2026-12-20',
    met: chapterWords(4).map((w) => w.row.item_id),
    sessions: 6,
    cards: ['grammar:no-is'],
    trials: [2],
  },
};

test('back to the beginning: asked once more, then lesson 1, with everything earned kept', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedInPlaced(page, PLAYED, calls);
  await page.goto('/caravanserai');
  await openRank(page);

  // A double tap asks the question and answers nothing.
  await expect(button(page, BEGINNING)).toBeVisible();
  await button(page, BEGINNING).dblclick();
  await pastDoubleTap(page);
  await expect(button(page, AGAIN)).toBeVisible();
  const asking = page.getByRole('dialog');
  await expect(asking).toContainText(/lessons start again/i);
  await expect(asking).toContainText(/trials|ranks|records|earned/i);
  // Morse’s letters are not said here.
  await expect(asking).not.toContainText(/K\s+and\s+M/);
  expect(states(calls)).toEqual([]);

  await press(page, button(page, KEEP));
  await expect(button(page, AGAIN)).toHaveCount(0);
  await expect(button(page, BEGINNING)).toBeVisible();
  expect(states(calls)).toEqual([]);

  await press(page, button(page, BEGINNING));
  const saved = answered(page, 'save_state_on');
  await press(page, button(page, AGAIN));
  await expect.poll(() => states(calls).length).toBe(1);
  await saved;
  expect(states(calls)[0]).toMatchObject({
    ...PLAYED,
    lesson: 1,
    done: false,
    streak: 0,
    passDay: null,
    placed: 0,
    words: { ...PLAYED.words, chapter: 1, streak: 0, passDay: null },
  });
  // Going back pays and costs nothing.
  for (const save of sent) expect([save.p_xp, kinds(save)]).toEqual([0, []]);
  await expect(button(page, BEGINNING)).toHaveCount(0);

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    else await page.keyboard.press('Escape');
    await pastDoubleTap(page);
    await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
    await expect(sign(page, /The scribe’s table/)).toContainText('Lesson 1');
  }
  await openRank(page);
  await expect(button(page, BEGINNING)).toHaveCount(0);
});

test('a way back that can’t be saved says so and moves nothing; then it works', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  // A word session played and no trial passed: the table stays theirs by the session alone.
  await signedInPlaced(
    page,
    { ...THREE_CHAPTERS, words: { chapter: 4, sessions: 1, cards: ['grammar:no-is'] } },
    calls,
  );
  await page.goto('/caravanserai');
  await openRank(page);
  const saves = /\/rpc\/(save_session_on|save_state_on)$/;
  let refused = 0;
  let release = () => {};
  const slow = new Promise<void>((done) => (release = done));
  await page.route(saves, async (route) => {
    // The second is the old place being written back: held, so nothing is offered before it ends.
    if (++refused === 2) await slow;
    return route.fulfill({ status: 500, json: { message: 'offline' } });
  });
  await press(page, button(page, BEGINNING));
  await press(page, button(page, AGAIN));
  await expect.poll(() => refused).toBe(2);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(button(page, BEGINNING)).toHaveCount(0);
  release();
  await expect(page.getByRole('alert')).toContainText(/couldn’t|not saved|try again|connection/i);
  await page.keyboard.press('Escape');
  await expect(barChapter(page)).toHaveText(chapterName(5));
  // Behind the doors too, without a reload: the app keeps a refused save for the next one.
  await press(page, rooms(page).getByRole('tab', { name: 'Common room' }));
  await press(page, sign(page, /The innkeeper’s table/));
  await expect(button(page, 'Start a session')).toBeVisible();
  await expect(page.getByText(wordChapter(4)).first()).toBeVisible();
  await press(page, button(page, /Caravanserai$/));

  await page.unroute(saves);
  await pastDoubleTap(page);
  await openRank(page);
  await press(page, button(page, BEGINNING));
  const saved = answered(page, 'save_state_on');
  await press(page, button(page, AGAIN));
  await expect
    .poll(() => states(calls).at(-1))
    .toMatchObject({ lesson: 1, placed: 0, words: { chapter: 1, sessions: 1 } });
  await saved;
  await page.keyboard.press('Escape');
  await expect(barChapter(page)).toHaveText(chapterName(1));
  await page.goto('/caravanserai?open=words');
  await expect(button(page, 'Start a session')).toBeVisible();
});

// ---- Never placed

test('a player who was never placed sees no way back, and the journey as before', async ({
  page,
}) => {
  // Played to the third chapter: the Sign and Salim's trial passed.
  await signedInPlaced(page, arabicSeed(stepNo('pass:3') - 1) as object);
  await page.goto('/caravanserai');
  await openRank(page);
  await expect(button(page, BEGINNING)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  await toJourney(page);
  for (const chapter of [1, 2]) {
    await expect(
      journey(page).getByRole('button', { name: chapterName(chapter), exact: true }),
    ).toHaveAccessibleDescription(new RegExp(`All ${stepsIn(chapter)} steps done`));
    await openRow(page, chapter);
  }
  for (const id of ['lesson:1', 'trial:1', 'trial:2'])
    await expect(button(page, `Play again: ${titleOf(id)}`)).toBeVisible();
  await expect(button(page, FACE)).toHaveCount(0);
  await expect(button(page, /^(Play|Visit): /)).toHaveCount(0);
  await expect(journey(page)).not.toContainText(/before your start/i);
});

// ---- Keyboard, phone, accessibility

/** Tab until the focus is on it. */
async function tabTo(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  for (let i = 0; i < 80; i++) {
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
        const at = document.activeElement;
        return !!at && at !== document.body && at.getBoundingClientRect().width > 1;
      }),
    )
    .toBe(true);

test('by keyboard alone: face a skipped trial and come back, then go to the beginning', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signedInPlaced(page, THREE_CHAPTERS);
  await page.goto('/caravanserai');
  await enter(page, barChapter(page));
  await enter(page, roadLine(page));
  await expect(journey(page).getByText(/The Long Road In\s*·/)).toBeVisible();
  await enter(page, journey(page).getByRole('button', { name: chapterName(1), exact: true }));
  await enter(page, button(page, face(1)));
  await expect(heading(page, trialName(1))).toBeVisible();
  await focusKept(page);
  await enter(page, button(page, '← Your journey'));
  await expect(button(page, face(1))).toBeFocused();
  await enter(page, button(page, '← Caravanserai'));
  await expect(rooms(page)).toBeVisible();

  await enter(page, rankButton(page));
  await enter(page, button(page, BEGINNING));
  await expect(button(page, AGAIN)).toBeVisible();
  await focusKept(page);
  // Not already on the answer that moves them: a second Enter must not be enough.
  await expect(button(page, AGAIN)).not.toBeFocused();
  await enter(page, button(page, KEEP));
  await expect(button(page, BEGINNING)).toBeFocused();
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await enter(page, button(page, AGAIN));
  await expect(button(page, BEGINNING)).toHaveCount(0);
  await focusKept(page);
});

// As accessibility.spec.ts (ADR 0051): on a release and locally.
test('the question and the skipped chapters pass an accessibility scan and fit 320 px', async ({
  page,
}) => {
  test.skip(!!process.env.CI && process.env.PHONE_ALL !== '1', 'on a release, and locally');
  await page.setViewportSize({ width: 320, height: 640 });
  const problems = async (within?: string) => {
    await fadesDone(page);
    const scan = new AxeBuilder({ page }).withTags([
      'wcag2a',
      'wcag2aa',
      'wcag21a',
      'wcag21aa',
      'wcag22aa',
    ]);
    const { violations } = await (within ? scan.include(within) : scan).analyze();
    return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
  };
  const sideways = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  await signedInPlaced(page, THREE_CHAPTERS);
  await page.goto('/caravanserai');
  await openRank(page);
  await press(page, button(page, BEGINNING));
  for (const name of [AGAIN, KEEP]) {
    const answer = button(page, name);
    await answer.scrollIntoViewIfNeeded();
    await expect(answer).toBeInViewport({ ratio: 1 });
    expect((await answer.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  // The panel alone: at 320 px axe also reads the hall's Go button, dimmed behind it.
  expect(await problems('[role="dialog"]')).toEqual([]);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await press(page, button(page, KEEP));
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  await toJourney(page);
  await openRow(page, 1);
  await openRow(page, 2);
  await expect(button(page, face(1))).toBeVisible();
  expect(await problems()).toEqual([]);
  expect(await sideways()).toBeLessThanOrEqual(0);
});

test('a placed player sits with the regular of their own chapter at the inn', async ({ page }) => {
  await signedInPlaced(page, ONE_CHAPTER);
  await page.goto('/caravanserai?open=chat');
  const who = (road: number) => REGULARS.find((r) => r.number === road)?.who.split(',')[0] ?? '';
  await expect(page.getByText(who(3)).first()).toBeVisible();
  await expect(page.getByText(who(2))).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/Painted Sign first/);
});

/** Past the singer’s corner, its trial not passed. */
const PAST_SONGS = { ...THREE_CHAPTERS, placed: 12, words: { chapter: 5 } };

test('going back keeps the singer’s corner open, with no song there to ask after', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  await signedInPlaced(page, PAST_SONGS, calls);
  page.on('request', (r) => expect(r.url()).not.toContain('/rest/v1/songbook'));
  await page.goto('/caravanserai');
  await openRank(page);
  await press(page, button(page, BEGINNING));
  await press(page, button(page, AGAIN));
  await expect.poll(() => states(calls).at(-1)).toMatchObject({ placed: 0, songKept: true });
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  await press(page, page.getByRole('tab', { name: /^Common room/ }));
  await expect(sign(page, /The singer’s corner/)).toContainText('Your songbook');
});

test('going back on a slow line: the scribe’s table opened at once waits, then has lesson 1', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  await signedInPlaced(page, PAST_SONGS, calls);
  let save = () => {};
  const held = new Promise<void>((done) => (save = done));
  await page.route(/\/rpc\/save_state_on$/, async (route) => {
    await held;
    return route.fallback();
  });
  await page.goto('/caravanserai');
  await openRank(page);
  await press(page, button(page, BEGINNING));
  await press(page, button(page, AGAIN));
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
  await press(page, sign(page, /The scribe’s table/));
  await expect(page.getByText('Lighting the lamps…')).toBeVisible();
  save();
  // Nothing is left of being placed, so lesson 1’s start card, then its first card.
  await press(page, button(page, 'Start from the beginning'));
  await expect(page.getByText('ألف · alif')).toBeVisible();
  await playOn(page, answerLetters, true, page.locator('.arabic__pct'));
  await expect.poll(() => states(calls).length).toBeGreaterThan(1);
  expect(states(calls).at(-1)).toMatchObject({ lesson: 1, placed: 0 });
});

// ---- What being placed opens, and what it waits for

test('placed past the letters: the slate and Spell it are theirs to use', async ({ page }) => {
  await signedInPlaced(page, ALL_LETTERS);
  await page.goto('/caravanserai?open=write');
  await expect(heading(page, 'What will you write?')).toBeVisible();
  await expect(button(page, 'Spell it')).toBeVisible();
  await button(page, 'Spell it').click();
  await expect(page.getByText(/Spell it · word 1 of/)).toBeVisible();
});

test('placed in the letters: the slate offers the letters of the lessons they knew', async ({
  page,
}) => {
  await signedInPlaced(page, IN_LETTERS);
  await page.goto('/caravanserai?open=write');
  await expect(heading(page, 'Trace the letter')).toBeVisible();
});

test('a rank behind a skipped trial names it, and says where it is', async ({ page }) => {
  const at = arabicSeed(stepNo('rank-traveler') - 1) as object;
  await signedInPlaced(page, { ...at, placed: 9, guest: false, ranks: [] });
  await page.goto('/caravanserai');
  await press(page, rankButton(page));
  await expect(page.getByRole('dialog')).toContainText(
    `Next: Guest · 1 of 2 · Pass ${trialName(1).replace(/^The /, 'the ')}`,
  );
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  const line = `Guest waits: Pass ${trialName(1).replace(/^The /, 'the ')}. It’s in Your journey.`;
  await press(page, barChapter(page));
  await expect(page.getByText(line)).toBeVisible();
  await roadLine(page).click();
  await arrived(page);
  await expect(journey(page).locator('[aria-current="step"]')).toContainText(line);
});

test('a skipped trial’s result says the contract its save paid (#1414, 99)', async ({ page }) => {
  test.setTimeout(120_000);
  await signedInPlaced(page, ONE_CHAPTER);
  await page.route('**/rest/v1/rpc/save_session_on', (route) =>
    route.fulfill({
      json: {
        duplicate: false,
        award: award(0, 1),
        contracts_paid: ['habit-sessions'],
        state_kept: true,
        save_id: route.request().postDataJSON().p_session,
      },
    }),
  );
  await page.goto('/caravanserai?open=skipped');
  await enterTrial(page, 'Read the sign', answerLetters, false, 'Not this time');
  await expect(page.getByText('Daily contract done: +10 gold.')).toBeVisible();
});
