// A finished step of the Caravanserai played again (#1533, docs/design/journey.md, “Playing
// again”): exactly that one, and nothing of the road, the cards, XP or gold changes. What core
// does for any replay is replay.spec.ts’s; here it is each kind of Arabic step.
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import {
  deckWord,
  FAKE_SUPABASE_URL,
  lessonWord,
  listenForAudio,
  pathWord,
  played,
  signedIn,
  type ContentRow,
} from './fake-supabase.ts';
import { WORD_CHAPTERS } from '../../src/subjects/arabic/core/wordChapters.ts';
import { PAIRS } from '../../src/subjects/arabic/echo/pairs.ts';
import { inHebrew, LESSONS, lettersOf } from '../../src/subjects/arabic/letters.ts';
import { inHebrewVowelled } from '../../src/subjects/arabic/marks.ts';
import { PHRASE_SETS, phrasesOf, type Phrase } from '../../src/subjects/arabic/phrases/sets.ts';
import { CHAPTER, REGULARS } from '../../src/subjects/arabic/questline.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

const PLAYING = 'Playing again: your road stays where it is.';

// ---- The saved states

const stepNo = (id: string) => ARABIC_ROAD.findIndex((s) => s.id === id) + 1;
/** Standing at step `n`, every step before it done. */
const innAt = (n: number) => arabicSeed(n - 1) as Record<string, unknown>;
const INN_DONE = innAt(ARABIC_ROAD.length + 1);

/** On lesson 3, one good session from passing it: a counted replay would pass it or wipe it. */
const AT_LESSON_3 = { ...innAt(stepNo('lesson:3')), streak: 1, passDay: '2020-01-01' };
/** Far enough that every other kind has a finished step, and everything that counts is close. */
const mid = innAt(stepNo('pass:5')) as { words: object; echo: object };
const MID = {
  ...mid,
  words: { ...mid.words, streak: 1, passDay: '2020-01-01' },
  echo: { ...mid.echo, streak: 19 },
};

// ---- The deck: made-up deck-like rows

const audioOf = (row: ContentRow) => (row.media[0] as { path: string }).path;
const arabicOf = (row: ContentRow) => (row.data as { arabic: string }).arabic;
const bare = (word: string) => word.normalize('NFC').replace(/[\u064b-\u0652]/g, '');

const LETTER_ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'تبن', 'باب', 'بابا', 'بنّ'].map(
  (word, i) => lessonWord(i + 1, word, `word ${i + 1}`),
);

const PHRASE_ROWS = [1, 2, 3].flatMap((set) =>
  (PHRASE_SETS[set - 1]?.items ?? [])
    .filter((id) => !id.startsWith('own:'))
    .map((id) => {
      const n = Number(id.slice('pcav:'.length));
      const row = deckWord(n, `كلمة ${n}`, `phrase ${n}`);
      return { ...row, item_id: id, data: { ...row.data, pronunciation: 'salām' } };
    }),
);
const phrasesIn = (set: number) => {
  const found = PHRASE_SETS[set - 1];
  if (!found) throw new Error(`no phrase set ${set}`);
  const items = PHRASE_ROWS.map((r) => ({ ...r, id: r.item_id }));
  return phrasesOf(found, items as unknown as Parameters<typeof phrasesOf>[1]);
};

/** Words of the first two sound pairs: ḥ or h, then ʿayn or a catch. */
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

const LETTERS = [...'بتنسمكلرهد'];
/** Ten words (one wrong of them is still 90%) of each of the first three word chapters, under the path's own ids. */
const chapterWords = (chapter: number) =>
  (WORD_CHAPTERS[chapter - 1]?.words ?? []).slice(0, 10).map((w, i) => {
    const arabic = `${LETTERS[i] ?? ''}${LETTERS[chapter] ?? ''}و`;
    const row = deckWord((chapter - 1) * 10 + i + 1, arabic, w.gloss);
    return { gloss: w.gloss, arabic, row: { ...row, item_id: w.deck } };
  });
const PATH_ROWS = [1, 2, 3].flatMap((c) => chapterWords(c).map((w) => w.row));
/** The sentences of chapter 2’s grammar card: unread in these states, and no replay shows it. */
const GRAMMAR_ROWS = ['pcav:0216', 'pcav:0215', 'pcav:0086', 'pcav:1046']
  .filter((id) => !PATH_ROWS.some((r) => r.item_id === id))
  .map((id, i) => ({ ...deckWord(100 + i, 'أنا هون', 'I’m here'), item_id: id }));
const WORD_ROWS = [...PATH_ROWS, ...GRAMMAR_ROWS];

const ALL_ROWS = [
  ...new Map(
    [...LETTER_ROWS, ...PHRASE_ROWS, ...PAIR_ROWS, ...WORD_ROWS].map((r) => [r.item_id, r]),
  ).values(),
];

// ---- Playing a lesson, right or wrong

/** By the keyboard: taps this fast would be taken for a double tap's second half. */
async function press(button: Locator) {
  await expect(button).toBeEnabled();
  await button.press('Enter');
}
const lastHeard = async (page: Page) => (await played(page)).at(-1) ?? '';
const choicesOn = (page: Page) => page.getByRole('group', { name: 'Choices' }).getByRole('button');

async function choose(choices: Locator, right: (label: string) => boolean, good: boolean) {
  await expect(choices.first()).toBeEnabled();
  const labels = await choices.allTextContents();
  const i = labels.findIndex((l) => right(l.normalize('NFC').replace(/\u00ad/g, '')) === good);
  expect(i, `a ${good ? 'right' : 'wrong'} one among ${labels.join(', ')}`).toBeGreaterThan(-1);
  await press(choices.nth(i));
}

/** One screen of a lesson, told apart by its kicker; `next` is the press on after an answer. */
type Turn = (page: Page, kicker: string, good: boolean, next: () => Promise<void>) => Promise<void>;

const meetNext = (page: Page) =>
  press(page.getByRole('button', { name: /^(Next|Start practice|Next word|Practice)$/ }));

/** Listen and Read at the scribe’s table (lesson 1) and on the Painted Sign. */
const letterTurn: Turn = async (page, kicker, good, next) => {
  if (kicker.startsWith('Meet')) return meetNext(page);
  if (kicker.startsWith('Listen')) {
    await expect(choicesOn(page).first()).toBeEnabled();
    const path = await lastHeard(page);
    const word = LETTER_ROWS.find((r) => audioOf(r) === path);
    if (!word) throw new Error(`played ${path}, not a word of the test`);
    const known = (LESSONS[0]?.letters ?? []).map((l) => l.letter);
    for (const choice of await choicesOn(page).allTextContents()) expect(known).toContain(choice);
    const first = lettersOf(arabicOf(word))?.[0]?.letter;
    await choose(choicesOn(page), (l) => l === first, good);
  } else {
    expect(kicker).toMatch(/^Read · /);
    const shown = (await page.locator('.arabic__word').textContent()) ?? '';
    const word = LETTER_ROWS.find((r) => bare(arabicOf(r)) === bare(shown));
    if (!word) throw new Error(`shown ${shown}, not a word of the test`);
    const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
    if (await recordings.count()) {
      for (const recording of await recordings.all()) {
        const before = (await played(page)).length;
        await press(recording);
        await expect.poll(async () => (await played(page)).length).toBeGreaterThan(before);
        if (((await lastHeard(page)) === audioOf(word)) === good) break;
      }
      await press(page.getByRole('button', { name: /^This one/ }));
    } else {
      const spelled = [
        inHebrewVowelled(shown),
        inHebrew(lettersOf(shown) ?? []),
        arabicOf(word),
      ].map((s) => s?.normalize('NFC'));
      await choose(choicesOn(page), (l) => spelled.includes(l), good);
    }
  }
  await next();
};

const phraseTurn =
  (phrases: readonly Phrase[]): Turn =>
  async (page, kicker, good, next) => {
    if (kicker.startsWith('Meet')) return meetNext(page);
    if (kicker.startsWith('Say it'))
      return press(page.getByRole('button', { name: good ? 'Close enough' : 'Not yet' }));
    // The set’s own phrases and no other: none due from another set is mixed in.
    expect(kicker).toMatch(new RegExp(`^Understand · \\d+ of ${phrases.length}$`));
    await expect(choicesOn(page).first()).toBeEnabled();
    const path = await lastHeard(page);
    const phrase = phrases.find((p) => p.audio === path);
    if (!phrase) throw new Error(`played ${path}, not a phrase of this set`);
    await choose(choicesOn(page), (l) => l === phrase.meaning, good);
    await next();
  };

const pairTurn: Turn = async (page, kicker, good, next) => {
  expect(kicker).toMatch(/^Which sound\? · /);
  // ḥ or h alone: no other pair is mixed in.
  await expect(choicesOn(page)).toHaveText([/ḥ, strong/, /h, light/]);
  await expect(choicesOn(page).first()).toBeEnabled();
  const path = await lastHeard(page);
  const word = PAIR_ROWS.find((r) => audioOf(r) === path);
  if (!word) throw new Error(`played ${path}, not a word of the test`);
  const right = word.data.pronunciation?.startsWith('ɧ') ? 0 : 1;
  await press(choicesOn(page).nth(good ? right : 1 - right));
  await next();
};

/** The innkeeper’s table and a regular’s trial, on one chapter’s words. */
const wordTurn =
  (chapter: number): Turn =>
  async (page, kicker, good, next) => {
    if (kicker.startsWith('New word')) return meetNext(page);
    expect(kicker).toMatch(/^(Listen|Read|Recall) · /);
    await expect(choicesOn(page).first()).toBeEnabled();
    const listen = kicker.startsWith('Listen');
    const asked = listen
      ? await lastHeard(page)
      : ((await page.locator('.arabic__word, .arabic__word--meaning').first().textContent()) ?? '')
          .replace(/\u00ad/g, '')
          .trim();
    const word = chapterWords(chapter).find((w) =>
      (listen ? [audioOf(w.row)] : [w.arabic, w.gloss]).includes(asked),
    );
    if (!word) throw new Error(`asked a word that isn’t of chapter ${chapter}`);
    const want = kicker.startsWith('Recall') ? word.arabic : word.gloss;
    await choose(choicesOn(page), (l) => l === want, good);
    await next();
  };

/** Every screen up to `end`; `tick` runs once, after the first answer. */
async function playOn(
  page: Page,
  turn: Turn,
  good: boolean,
  end: Locator,
  { tick = async () => {}, screens = 60 } = {},
) {
  const kicker = page.locator('.lesson__card .lesson__kicker').first();
  let ticked = false;
  for (let i = 0; i < screens; i++) {
    await expect(kicker.or(end).first()).toBeVisible();
    if (await end.isVisible()) return;
    const now = (await kicker.textContent()) ?? '';
    await turn(page, now, good, async () => {
      if (!ticked) await tick();
      ticked = true;
      await press(page.getByRole('button', { name: 'Next', exact: true }));
    });
    await expect(page.getByText(now, { exact: true })).toHaveCount(0);
  }
  if (screens === 60) throw new Error('it never ended');
}

// ---- The kinds

interface Kind {
  name: string;
  step: string;
  /** The door the same lesson has in the hall (`?open=`). */
  door: string;
  state: object;
  rows: ContentRow[];
  /** Cards the database calls due. */
  due?: string[];
  /** The lesson’s own first card, and what of the others it must not name. */
  heading: string;
  others: string[];
  /** The end’s one line: from 90%, and under it. */
  lines: [string, string];
  turn: Turn;
}

const LETTER_LINES: [string, string] = [
  'Sharp. Those letters are settling in.',
  'Good practice. The letters you missed are below.',
];
const WORD_LINES: [string, string] = [
  'Sharp. Those words are settling in.',
  'Good practice. What you missed is below.',
];

const lessonKind = (step: string, state: object): Kind => ({
  name: `a letters lesson (${step})`,
  step,
  door: 'lesson',
  state,
  rows: LETTER_ROWS,
  heading: LESSONS[0]?.title ?? '',
  others: LESSONS.slice(1).map((l) => l.title),
  lines: LETTER_LINES,
  turn: letterTurn,
});

const KINDS: Kind[] = [
  lessonKind('lesson:1', AT_LESSON_3),
  {
    name: 'the Painted Sign',
    step: 'trial:1',
    door: 'trial',
    state: MID,
    rows: LETTER_ROWS,
    heading: CHAPTER.trial.name,
    others: [REGULARS[0]?.trial.name ?? ''],
    lines: LETTER_LINES,
    turn: letterTurn,
  },
  {
    name: 'an old phrase set',
    step: 'please-and-thanks',
    door: 'phrases',
    state: MID,
    rows: PHRASE_ROWS,
    // Another set’s phrases are due: they wait for the coffee corner.
    due: phrasesIn(1).map((p) => p.id),
    heading: PHRASE_SETS[1]?.title ?? '',
    others: [PHRASE_SETS[0]?.title ?? '', PHRASE_SETS[6]?.title ?? ''],
    lines: WORD_LINES,
    turn: phraseTurn(phrasesIn(2)),
  },
  {
    name: 'a sound pair',
    step: 'the-echo-well',
    door: 'echo',
    state: MID,
    rows: PAIR_ROWS,
    heading: PAIRS[0]?.title ?? '',
    others: [...PAIRS.slice(1).map((p) => p.title), 'Speak along', 'Hear a sentence'],
    lines: ['Sharp. Those sounds are settling in.', 'Good practice. What you missed is below.'],
    turn: pairTurn,
  },
  {
    name: 'a word chapter',
    step: 'pass:3',
    door: 'words',
    state: MID,
    rows: WORD_ROWS,
    // Due words of the chapters before and after stay at the innkeeper’s table.
    due: [1, 3].flatMap((c) => chapterWords(c).map((w) => `word:${w.row.item_id}`)),
    heading: WORD_CHAPTERS[1]?.title ?? '',
    others: [WORD_CHAPTERS[0]?.title ?? '', WORD_CHAPTERS[3]?.title ?? ''],
    lines: WORD_LINES,
    turn: wordTurn(2),
  },
  {
    name: 'a regular’s trial',
    step: 'trial:2',
    door: 'regular',
    state: MID,
    rows: WORD_ROWS,
    heading: REGULARS[0]?.trial.name ?? '',
    others: [REGULARS[1]?.trial.name ?? '', REGULARS[3]?.trial.name ?? ''],
    lines: WORD_LINES,
    turn: wordTurn(1),
  },
];

// ---- The journey

const journey = (page: Page) => page.getByRole('region', { name: 'Your journey' });
const barChapter = (page: Page) => page.getByRole('button', { name: /^Chapter \d+: / });
const roadLine = (page: Page) => page.getByRole('button', { name: /·\s*your journey$/ });
const wayBack = (page: Page) => page.getByRole('button', { name: '← Your journey' });
const endBack = (page: Page) => page.getByRole('button', { name: 'Back to your journey' });
const playAgain = (page: Page) => page.getByRole('button', { name: 'Play again', exact: true });

async function arrived(page: Page, story = 'The Long Road In') {
  await expect(journey(page).getByText(new RegExp(`${story}\\s*·`))).toBeVisible();
  await pastDoubleTap(page);
}

async function fromHall(page: Page, story?: string) {
  await barChapter(page).click();
  await pastDoubleTap(page);
  await roadLine(page).click();
  await arrived(page, story);
}

async function openJourney(page: Page, state: object, rows: ContentRow[], due: string[] = []) {
  await listenForAudio(page);
  await signedIn(page, [], [], state, rows);
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/review_cards*`, (route) =>
    new URL(route.request().url()).searchParams.get('select') === 'item_id,due'
      ? route.fulfill({ json: due.map((id) => ({ item_id: id, due: '2026-01-01T00:00:00Z' })) })
      : route.fallback(),
  );
  await page.goto('/caravanserai');
  await fromHall(page);
}

async function openRow(page: Page, name: string) {
  const row = journey(page).getByRole('button', { name, exact: true });
  if ((await row.getAttribute('aria-expanded')) !== 'false') return;
  await row.click();
  await pastDoubleTap(page);
}

const titleOf = (id: string) => ARABIC_ROAD.find((s) => s.id === id)?.title ?? id;

/** The step's “Play again”, its chapter opened. */
async function toPlayAgain(page: Page, id: string) {
  const number = ARABIC_ROAD.find((s) => s.id === id)?.chapter;
  const chapter = ARABIC_ROAD_CHAPTERS.find((c) => c.number === number);
  const name = `Chapter ${number}: ${chapter?.title ?? ''}`;
  if (!(await journey(page).getByRole('button', { name, exact: true }).count()))
    await openRow(page, 'Chapters 1 to 10');
  await openRow(page, name);
  const button = journey(page).getByRole('button', {
    name: `Play again: ${titleOf(id)}`,
    exact: true,
  });
  await expect(button).toBeVisible();
  return button;
}

/** Back on the journey, the step's button in sight with the focus. */
async function backAt(page: Page, button: Locator) {
  await arrived(page);
  await expect(page.getByText(PLAYING)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport();
}

// ---- A replay's screens

/** Words of the road that a replay must not say. */
const NOT_HERE =
  /\bXP\b|passe[ds]|\bpass\b|passing|\bopens\b|\bopened\b|\bnext\b|\bearn|\bguest|\brank|\d\s?%\s+(to|or)\b|\bat \d+\s?%|in a row|so far|words met|sessions/i;

/** The lesson’s own first card: what is played, one button to begin, nothing of the road. */
async function firstCard(page: Page, kind: Kind) {
  await expect(page.getByText(PLAYING)).toBeVisible();
  await expect(wayBack(page)).toBeVisible();
  const card = page.locator('.lesson__card');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('heading', { name: kind.heading, exact: true })).toBeVisible();
  for (const other of kind.others) await expect(card).not.toContainText(other);
  await expect(card.getByRole('button')).toHaveCount(1);
  await expect(card.getByRole('link')).toHaveCount(0);
  // A story quoted on it is the story’s own words.
  const words = await card.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    for (const quote of copy.querySelectorAll('blockquote')) quote.remove();
    return copy.textContent;
  });
  expect(words).not.toMatch(NOT_HERE);
}

async function begin(page: Page, kind: Kind) {
  await pastDoubleTap(page);
  const card = page.locator('.lesson__card');
  const was = (await card.locator('.lesson__kicker').first().textContent()) ?? kind.heading;
  await press(card.getByRole('button'));
  await expect(page.getByText(was, { exact: true })).toHaveCount(0);
}

const literal = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** “Session done”, the score, one line, what was missed, the two buttons, and nothing else. */
async function endCard(page: Page, line: string, good: boolean) {
  const card = page.locator('.lesson__card').filter({ has: endBack(page) });
  const score = good ? '(?:100\\s?%|(\\d+)\\s?/\\s?\\1)' : '(?:0\\s?%|0\\s?/\\s?\\d+)';
  // All right, nothing was missed; all wrong, it shows what.
  const missed = good ? '' : '[\\s\\S]*[\\u0600-\\u06ff][\\s\\S]*';
  await expect(card).toHaveText(
    new RegExp(
      `^\\s*Session done\\s*${score}\\s*${literal(line)}${missed}\\s*Back to your journey\\s*Play again\\s*$`,
    ),
  );
  await expect(page.getByText(PLAYING)).toBeVisible();
  await expect(page.locator('.lesson__card')).toHaveCount(1);
  await expect(page.locator('section.lesson').getByRole('button')).toHaveText([
    'Back to your journey',
    'Play again',
  ]);
  await expect(card.locator('a, input')).toHaveCount(0);
  await expect(page.locator('section.lesson .btn--main')).toHaveText(['Back to your journey']);
}

/** A phone's two widths: nothing scrolls sideways, and axe finds nothing. */
async function fitsAPhone(page: Page) {
  const was = page.viewportSize() ?? { width: 390, height: 844 };
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `sideways at ${width} px`).toBeLessThanOrEqual(0);
    // As accessibility.spec.ts (ADR 0051): on a release and locally.
    if (process.env.CI && process.env.PHONE_ALL !== '1') continue;
    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
      [],
    );
  }
  await page.setViewportSize(was);
}

// ---- What is written

/** What the app POSTs on any page load or to sign a recording’s link: no progress in any. */
const AMBIENT =
  /\/rpc\/(today_status|todays_contracts|is_content_licensee|admin_listed|set_time_zone)$|\/storage\/v1\/object\/sign\/|\/auth\/v1\/token/;

/** Every write the page sends from here on, whatever it is. */
function writesOf(page: Page) {
  const writes: { to: string; body: unknown }[] = [];
  page.on('request', (r) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(r.method()) || AMBIENT.test(r.url())) return;
    writes.push({ to: new URL(r.url()).pathname, body: r.postDataJSON() as unknown });
  });
  return writes;
}

/** Practice minutes and nothing with them: no XP, state, review, rating or event. */
const MINUTES = {
  to: '/rest/v1/rpc/record_progress',
  body: { p_subject: 'arabic', p_xp: 0, p_minutes: expect.any(Number) as unknown },
};
function onlyMinutes(writes: readonly unknown[]) {
  for (const write of writes) expect(write).toEqual(MINUTES);
}

/** The saved progress, as the database holds it now. */
const savedState = (page: Page) =>
  page.evaluate(
    async (url) => ((await (await fetch(url)).json()) as { state: unknown }[])[0]?.state,
    `${FAKE_SUPABASE_URL}/rest/v1/subject_progress?select=state&subject_id=eq.arabic`,
  );

test.describe('each kind of step, played again (#1533)', () => {
  for (const kind of KINDS)
    test(`${kind.name}: well, badly and left, and nothing moves but the minutes`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.clock.install();
      await openJourney(page, kind.state, kind.rows, kind.due);
      const row = await toPlayAgain(page, kind.step);
      const writes = writesOf(page);
      const minutes = () => page.clock.fastForward('03:00');

      // A double tap opens it once.
      await row.dblclick();
      await firstCard(page, kind);
      await begin(page, kind);
      await playOn(page, kind.turn, true, endBack(page), { tick: minutes });
      await endCard(page, kind.lines[0], true);
      await expect.poll(() => writes.length, 'the minutes count').toBe(1);
      onlyMinutes(writes);
      const sent = writes[0]?.body as { p_minutes: number };
      expect(sent.p_minutes).toBeGreaterThanOrEqual(3);
      expect(await savedState(page)).toStrictEqual(kind.state);

      // Again from the end, afresh; badly, and the minutes can't be saved.
      const save = '**/rest/v1/rpc/record_progress';
      await page.route(save, (route) => route.fulfill({ status: 500, json: { message: 'down' } }));
      await pastDoubleTap(page);
      await playAgain(page).dblclick();
      await firstCard(page, kind);
      await begin(page, kind);
      await playOn(page, kind.turn, false, endBack(page), { tick: minutes });
      await endCard(page, kind.lines[1], false);
      await expect.poll(() => writes.length).toBeGreaterThan(1);
      await pastDoubleTap(page);
      // At most that the minutes weren't saved, and never that they are kept.
      for (const alert of await page.getByRole('alert').allTextContents())
        if (alert) expect(alert).toMatch(/minutes/i);
      await expect(page.getByText(/\bkept\b|\blater\b|the next one that saves/i)).toHaveCount(0);
      await fitsAPhone(page);
      await page.unroute(save);
      await endBack(page).click();
      await backAt(page, row);
      expect(await savedState(page)).toStrictEqual(kind.state);

      // Left in the middle.
      await row.click();
      await firstCard(page, kind);
      await begin(page, kind);
      await playOn(page, kind.turn, true, endBack(page), { screens: 2 });
      await wayBack(page).click();
      await backAt(page, row);
      onlyMinutes(writes);
      expect(await savedState(page)).toStrictEqual(kind.state);
      // One more Back is the hall: nothing was opened twice.
      await page.goBack();
      await expect(journey(page)).toHaveCount(0);
      await expect(barChapter(page)).toBeVisible();
    });

  for (const kind of KINDS)
    test(`${kind.name}: one wrong, 90% or better, and it is still listed`, async ({ page }) => {
      await openJourney(page, kind.state, kind.rows, kind.due);
      await (await toPlayAgain(page, kind.step)).click();
      await begin(page, kind);
      let missed = false;
      const oneWrong: Turn = (on, kicker, _good, next) => {
        const asked = !/^(Meet|New word|Say it)/.test(kicker);
        const good = !asked || missed;
        missed ||= asked;
        return kind.turn(on, kicker, good, next);
      };
      await playOn(page, oneWrong, true, endBack(page));
      await expect(page.locator('.lesson__card')).toHaveText(
        new RegExp(
          `Session done\\s*(9\\d%|\\d+ / \\d+)\\s*${literal(kind.lines[0])}[\\s\\S]*[\\u0600-\\u06ff]`,
        ),
      );
    });

  test('left by the browser’s Back or by a reload, the journey; then one Back is the hall', async ({
    page,
  }) => {
    const kind = lessonKind('a-few-letters', AT_LESSON_3);
    await openJourney(page, kind.state, kind.rows);
    const row = await toPlayAgain(page, kind.step);
    const writes = writesOf(page);
    for (const leave of ['back', 'reload']) {
      await row.click();
      await firstCard(page, kind);
      await begin(page, kind);
      await playOn(page, kind.turn, true, endBack(page), { screens: 2 });
      // A reload shows the journey too (docs/design/journey.md, “The way in and back”).
      if (leave === 'back') await page.goBack();
      else await page.reload();
      await backAt(page, row);
    }
    onlyMinutes(writes);
    expect(await savedState(page)).toStrictEqual(kind.state);
    await page.goBack();
    await expect(journey(page)).toHaveCount(0);
  });

  test('a round with every question skipped still ends with the way back, and saves nothing', async ({
    page,
  }) => {
    const kind = KINDS.find((k) => k.step === 'the-echo-well') as Kind;
    await openJourney(page, kind.state, kind.rows);
    await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
      route.request().method() === 'GET' ? route.abort() : route.fallback(),
    );
    const row = await toPlayAgain(page, kind.step);
    const writes = writesOf(page);
    await row.click();
    await firstCard(page, kind);
    await begin(page, kind);
    for (let i = 1; i <= 10; i++) {
      await expect(page.getByText(`Which sound? · ${i} of 10`)).toBeVisible();
      await press(page.getByRole('button', { name: 'Skip it' }));
    }
    await expect(endBack(page)).toBeVisible();
    const card = page.locator('.lesson__card');
    await expect(card).toContainText('Session done');
    await expect(card).not.toContainText(NOT_HERE);
    await expect(card.getByRole('button')).toHaveText(['Back to your journey', 'Play again']);
    onlyMinutes(writes);
    expect(await savedState(page)).toStrictEqual(kind.state);
  });

  test('a phrase set with every question skipped says so, with the two buttons, and writes only the minutes', async ({
    page,
  }) => {
    const kind = KINDS.find((k) => k.step === 'please-and-thanks') as Kind;
    await page.clock.install();
    await openJourney(page, kind.state, kind.rows, kind.due);
    await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
      route.request().method() === 'GET' ? route.abort() : route.fallback(),
    );
    // The set’s own lines ship with the app, not from the deck’s store.
    await page.route('**/audio/**', (route) => route.abort());
    const row = await toPlayAgain(page, kind.step);
    const writes = writesOf(page);
    await row.click();
    await begin(page, kind);
    const skipAll: Turn = async (on, kicker) => {
      if (kicker.startsWith('Meet')) return meetNext(on);
      const last = on.getByRole('button', {
        name: kicker.startsWith('Say it') ? 'Not yet' : 'Skip it',
      });
      await press(last);
      // Time spent, so there are minutes to save.
      if (kicker.startsWith('Understand · 1 ')) await on.clock.fastForward('03:00');
    };
    await playOn(page, skipAll, true, endBack(page));
    const card = page.locator('.lesson__card');
    await expect(card).toHaveText(
      /^\s*Session done\s*Nothing was graded by ear: every question was skipped\.\s*Back to your journey\s*Play again\s*$/,
    );
    await expect(card.getByRole('button')).toHaveText(['Back to your journey', 'Play again']);
    await expect.poll(() => writes.length, 'the minutes count').toBe(1);
    onlyMinutes(writes);
    expect(await savedState(page)).toStrictEqual(kind.state);
  });

  test.describe('a double tap on the last “Skip it”, on a phone at 200% text', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('presses neither way on, and a later press does', async ({ page }) => {
      const kind = KINDS.find((k) => k.step === 'the-echo-well') as Kind;
      await openJourney(page, kind.state, kind.rows);
      await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
        route.request().method() === 'GET' ? route.abort() : route.fallback(),
      );
      // 200% text: the root is 112.5% of the browser's size, so twice that is 225%. From before
      // the journey is left, as a player has it: the way back returns to where the page was.
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      const row = await toPlayAgain(page, kind.step);
      await row.click();
      await begin(page, kind);
      const skip = page.getByRole('button', { name: 'Skip it' });
      for (let i = 1; i <= 10; i++) {
        await expect(page.getByText(`Which sound? · ${i} of 10`)).toBeVisible();
        if (i < 10) await press(skip);
      }
      await skip.scrollIntoViewIfNeeded();
      const box = await skip.boundingBox();
      if (!box) throw new Error('no button on screen');
      const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
      await page.touchscreen.tap(...spot);
      await page.waitForTimeout(80);
      await page.touchscreen.tap(...spot);
      await expect(page.getByText('Session done')).toBeVisible();
      await expect(page.getByText(PLAYING)).toBeVisible();
      await pastDoubleTap(page);
      await endBack(page).tap();
      await backAt(page, row);
    });
  });

  test('an account without the deck reads the same words as at the lesson’s own door', async ({
    page,
  }) => {
    await signedIn(page, [], [], MID, ALL_ROWS, { licensee: false });
    for (const kind of KINDS) {
      await page.goto(`/caravanserai?open=${kind.door}`);
      const card = page
        .locator('.lesson__card')
        .filter({ hasText: 'deck this account can’t read' });
      await expect(card).toBeVisible();
      const words = (await card.textContent()) ?? '';
      await page.goto('/caravanserai');
      await fromHall(page);
      const row = await toPlayAgain(page, kind.step);
      await row.click();
      await expect(page.getByText(PLAYING)).toBeVisible();
      await expect(page.getByText(words, { exact: true }), kind.name).toBeVisible();
      await wayBack(page).click();
      await backAt(page, row);
    }
  });
});

test.describe('which steps offer it (#1533)', () => {
  test('a finished road: Play again on each kind, its own first card; Visit again on the rest', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openJourney(page, INN_DONE, ALL_ROWS);
    for (const name of [
      'Chapters 1 to 10',
      `Chapter 1: ${ARABIC_ROAD_CHAPTERS[0]?.title ?? ''}`,
      `Chapter 2: ${ARABIC_ROAD_CHAPTERS[1]?.title ?? ''}`,
    ])
      await openRow(page, name);
    const playedAgain = [
      'a-few-letters',
      'at-the-door',
      'please-and-thanks',
      'counting',
      'the-echo-well',
      'a-catch-in-the-throat',
      'two-rough-sounds',
      'deeper-still',
    ];
    const expected = ARABIC_ROAD.filter((s) => s.chapter <= 2 && s.kind !== 'rank').map(
      (s) =>
        `${playedAgain.includes(s.id) || /^(lesson|pass|trial):/.test(s.id) ? 'Play' : 'Visit'} again: ${s.title}`,
    );
    const names = await journey(page)
      .getByRole('button', { name: / again: / })
      .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    expect(names).toEqual(expected);

    for (const kind of [...KINDS, lessonKind('a-few-letters', INN_DONE)]) {
      const row = await toPlayAgain(page, kind.step);
      await row.click();
      await firstCard(page, kind);
      await pastDoubleTap(page);
      await wayBack(page).click();
      await backAt(page, row);
    }
  });
});

test.describe('the three small remarks (#1533)', () => {
  test('far along, the first Tab lands at “You are here” and its Go', async ({ page }) => {
    await openJourney(page, innAt(141), LETTER_ROWS);
    const title = journey(page).getByRole('heading', { level: 2, name: 'Your journey' });
    const here = journey(page).locator('li[aria-current="step"]');
    const go = here.getByRole('button', { name: 'Go', exact: true });
    await expect(title).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(here).toBeInViewport();
    await expect(page.locator(':focus')).toBeInViewport();
    // At Go, or right beside it.
    if (!(await go.evaluate((el) => el === document.activeElement)))
      await page.keyboard.press('Tab');
    await expect(go).toBeFocused();

    // Shift+Tab still reaches the top.
    await page.goBack();
    await fromHall(page);
    await expect(title).toBeFocused();
    const top = page.getByRole('button', { name: '← Caravanserai', exact: true });
    for (let i = 0; i < 3; i++) {
      if (await top.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press('Shift+Tab');
    }
    await expect(top).toBeFocused();
    await expect(top).toBeInViewport();
  });

  for (const [hall, story, state, steps] of [
    ['signal-tower', 'The Silent Beacon', morseSeed(MORSE_ROAD.length) as object, 75],
    ['caravanserai', 'The Long Road In', INN_DONE, 297],
  ] as const)
    test(`${hall}: a finished road is “All ${steps} steps walked” in the panel and the journey`, async ({
      page,
    }) => {
      await signedIn(page, [], [], state);
      await page.goto(`/${hall}`);
      await barChapter(page).click();
      await expect(roadLine(page)).toHaveAccessibleName(
        new RegExp(`All\\s${steps}\\ssteps\\swalked\\s*·\\s*your journey`),
      );
      await pastDoubleTap(page);
      await roadLine(page).click();
      await arrived(page, story);
      await expect(journey(page).locator('.panel__note').first()).toHaveText(
        new RegExp(`^${story}\\s*·\\s*all\\s${steps}\\ssteps\\swalked$`, 'i'),
      );
    });

  test('“Visit again: In Hassan’s Voice” shows “Shadow sentences” on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openJourney(page, innAt(stepNo('in-hassans-voice') + 1), PAIR_ROWS);
    const visit = journey(page).getByRole('button', {
      name: `Visit again: ${titleOf('in-hassans-voice')}`,
      exact: true,
    });
    await visit.click();
    await expect(page.getByRole('button', { name: 'Shadow sentences' })).toBeInViewport({
      ratio: 1,
    });
  });
});
