import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import {
  deckWord,
  FAKE_SUPABASE_URL,
  listenForAudio,
  played,
  signedIn,
  type ContentRow,
  type Extras,
  type SubjectCall,
} from './fake-supabase.ts';
import { WORD_CHAPTERS } from '../../src/subjects/arabic/core/wordChapters.ts';
import { inHebrew, LESSONS, lettersOf } from '../../src/subjects/arabic/letters.ts';
import { inHebrewVowelled } from '../../src/subjects/arabic/marks.ts';
import { CHAPTER } from '../../src/subjects/arabic/questline.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { REVIEWS } from '../../src/subjects/arabic/words.ts';

// The Arabic entrance test (#1551), the twin of morse-entrance.spec.ts: offered on lesson 1's start
// card, up to three rounds of 8 letter questions, then up to three of 10 words, and the player is
// placed (#1550). Nothing is saved until “Start here”. `known` counts the letter lessons first
// (0 to 8), then the word chapters.

const BEGINNING = 'Start from the beginning';
const OFFER = 'I already know some';
const TEST = 'Start the test';
const HERE = 'Start here';
const EARLIER = 'Start earlier';
const STOP = 'Stop here';
const IDK = /^I don[’']t know$/;
/** 7 of 8 letters and 9 of 10 words pass: one fewer doesn't. */
const L = { pass: 7, fail: 6 };
const W = { pass: 9, fail: 8 };

// ---- The deck: made-up rows under the real ids

const bare = (word: string) => word.normalize('NFC').replace(/[\u064b-\u0652]/g, '');
const audioOf = (row: ContentRow) => (row.media[0] as { path: string }).path;
const arabicOf = (row: ContentRow) => (row.data as { arabic: string }).arabic;
const row = (n: number, id: string, arabic: string) => ({
  ...deckWord(n, arabic, `word ${n}`),
  item_id: id,
});

/** 12 words a letter lesson, each starting with one of its letters and using none taught later. */
const LETTER_IDS = [...new Set(REVIEWS.flatMap((r) => r.words.map((w) => w.deck)))];
const LETTER_ROWS = LESSONS.flatMap((lesson) => {
  const single = (l: { letter: string }) => l.letter.length === 1;
  const own = lesson.letters.filter(single).filter((l) => l.letter !== 'ا');
  const taught = LESSONS.slice(0, lesson.order).flatMap((x) => x.letters.filter(single));
  const at = (list: typeof taught, i: number) => list[i % list.length]?.letter ?? '';
  return Array.from(
    { length: 12 },
    (_, i) => at(own, i) + at(taught, Math.floor(i / own.length)) + at(taught, 2 * i + 1),
  );
}).map((arabic, i) => row(i + 1, LETTER_IDS[i] ?? '', arabic));

/** The first 10 words of each of word chapters 1 to 80, five letters each, so none repeats. */
const TEN = [...'بتنسمكلرهد'];
// A lesson's listed words are left to the letters: under their ids, a row would be a letter question.
const PATH_ROWS = WORD_CHAPTERS.slice(0, 80)
  .flatMap((c) => c.words.filter((w) => !LETTER_IDS.includes(w.deck)).slice(0, 10))
  .map((w, i) => {
    const digits = [...String(i).padStart(4, '0')].map((d) => TEN[Number(d)]).join('');
    return row(1000 + i, w.deck, `و${digits}`);
  });
const ROWS = [...new Map([...PATH_ROWS, ...LETTER_ROWS].map((r) => [r.item_id, r])).values()];

const BY_ID = new Map(ROWS.map((r) => [r.item_id, r]));
/** Every word of the path the deck has, with its chapter and our gloss. */
const PATH = WORD_CHAPTERS.slice(0, 80).flatMap((c) =>
  c.words.flatMap((w) => {
    const r = BY_ID.get(w.deck);
    return r
      ? [{ chapter: c.chapter, gloss: w.gloss, arabic: arabicOf(r), audio: audioOf(r) }]
      : [];
  }),
);

// ---- The app

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const main = (page: Page) => page.getByRole('main');
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const sign = (page: Page, name: RegExp) => page.getByRole('tabpanel').getByRole('button', { name });
const scribe = (page: Page) => sign(page, /The scribe’s table/);
const journey = (page: Page) => page.getByRole('region', { name: 'Your journey' });
const meeting = (page: Page) => page.getByText('Meet a letter · 1 of 8');
/** “Listen · 1 of 8”, as the lessons number their questions. */
const numbered = (page: Page, k: number, of: number) =>
  page.getByText(new RegExp(`· ${k} of ${of}$`));
const chapterName = (n: number) =>
  `Chapter ${n}: ${ARABIC_ROAD_CHAPTERS.find((c) => c.number === n)?.title ?? ''}`;
const titleOfStep = (id: string) => ARABIC_ROAD.find((s) => s.id === id)?.title ?? '';
const wordTitle = (chapter: number) => WORD_CHAPTERS[chapter - 1]?.title ?? '';
const literally = (s: string) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

async function press(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  await to.click();
  await pastDoubleTap(page);
}
/** By Enter: taps this fast would be taken for a double tap's second half. */
async function key(to: Locator) {
  await expect(to).toBeEnabled();
  await to.press('Enter');
}
/** Tab until the focus is on it, then Enter: the keyboard alone. */
async function tabTo(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await to.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(to).toBeFocused();
}
async function enter(page: Page, to: Locator) {
  await expect(to).toBeEnabled();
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

/** Read out: in a live region, or in what the focus moved to. */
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
        return heard.some((t) => new RegExp(source, 'i').test(t));
      }, words.source),
    )
    .toBe(true);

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
async function savedOnce(page: Page, sent: Sent, known: number) {
  // At the very beginning there is nothing to change, so a save may be left out.
  if (known) await expect.poll(() => sent.length).toBeGreaterThan(0);
  // The hall has read the save by now: whatever it would add is out.
  await page.waitForTimeout(1000);
  if (!known && !sent.length) return;
  expect(sent.map((s) => s.path)).toEqual([expect.stringMatching(SAVE)]);
  const body = sent[0]?.body ?? {};
  expect(body['p_state']).toMatchObject({
    lesson: Math.min(known + 1, 8),
    done: known >= 8,
    placed: known,
    sessions: 0,
    met: [],
    guest: false,
    words: { chapter: Math.max(1, known - 7), trials: [], met: [], sessions: 0 },
  });
  expect(
    ['p_xp', 'p_minutes'].map((k) => body[k] ?? 0),
    'the test pays no XP and counts no minutes',
  ).toEqual([0, 0]);
  expect(
    ['p_events', 'p_reviews', 'p_results'].flatMap((k) => (body[k] as unknown[] | null) ?? []),
    'the test sends no events or reviews',
  ).toEqual([]);
}

/** A signed-in player with the deck. Before the page is opened. */
async function player(
  page: Page,
  state: object | null = null,
  content: ContentRow[] = ROWS,
  extras: Extras = {},
) {
  const calls: SubjectCall[] = [];
  await listenForAudio(page);
  await signedIn(page, [], calls, state, content, extras);
  return writes(page);
}

// ---- One question

type Pick = 'right' | 'wrong' | 'unknown';
type Act = (to: Locator) => Promise<void>;
const choicesOn = (page: Page) => page.getByRole('group', { name: 'Choices' }).getByRole('button');
const lastHeard = async (page: Page) => (await played(page)).at(-1) ?? '';
const textOf = async (l: Locator) =>
  ((await l.textContent()) ?? '')
    .normalize('NFC')
    .replace(/\u00ad/g, '')
    .trim();

async function choose(page: Page, right: (label: string) => boolean, how: Pick, act: Act) {
  const choices = choicesOn(page);
  await expect(choices.first()).toBeEnabled();
  const labels = await choices.allTextContents();
  const i = labels.findIndex(
    (l) => right(l.normalize('NFC').replace(/\u00ad/g, '')) === (how === 'right'),
  );
  expect(i, `a ${how} one among ${labels.join(', ')}`).toBeGreaterThan(-1);
  await act(choices.nth(i));
}

/** A letters question: hear a word and name its first letter, or read one. Says what was asked. */
async function answerLetter(page: Page, how: Pick, act: Act) {
  const unknown = button(page, IDK);
  await expect(unknown).toBeVisible();
  const listen = await page
    .getByRole('heading', { name: 'Which letter does it start with?' })
    .isVisible();
  let word: ContentRow | undefined;
  if (listen) {
    await expect(choicesOn(page).first()).toBeEnabled();
    const path = await lastHeard(page);
    word = LETTER_ROWS.find((r) => audioOf(r) === path);
  } else {
    const shown = await textOf(page.locator('.arabic__word'));
    word = LETTER_ROWS.find((r) => bare(arabicOf(r)) === bare(shown));
  }
  if (!word) throw new Error('asked a word the deck hasn’t got');
  const arabic = arabicOf(word);
  const first = lettersOf(arabic)?.[0];
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  if (how === 'unknown') await act(unknown);
  else if (listen) await choose(page, (l) => l === first?.letter, how, act);
  else if (await recordings.count()) {
    for (const recording of await recordings.all()) {
      const before = (await played(page)).length;
      await act(recording);
      await expect.poll(async () => (await played(page)).length).toBeGreaterThan(before);
      if (((await lastHeard(page)) === audioOf(word)) === (how === 'right')) break;
    }
    await act(button(page, /^This one/));
  } else {
    const spelled = [inHebrewVowelled(arabic), inHebrew(lettersOf(arabic) ?? []), arabic].map((s) =>
      s?.normalize('NFC'),
    );
    await choose(page, (l) => spelled.includes(l), how, act);
  }
  return { kind: listen ? 'listen' : 'read', id: word.item_id, at: first?.lesson ?? 0 };
}

/** A words question: listen, read or recall. Says what was asked. */
async function answerWord(page: Page, how: Pick, act: Act) {
  const unknown = button(page, IDK);
  await expect(unknown).toBeVisible();
  const meaning = page.locator('.arabic__word--meaning');
  const written = page.locator('.arabic__word:not(.arabic__word--meaning)');
  const kind = (await meaning.count()) ? 'recall' : (await written.count()) ? 'read' : 'listen';
  await expect(choicesOn(page).first()).toBeEnabled();
  const labels = (await choicesOn(page).allTextContents()).map((l) =>
    l.normalize('NFC').replace(/\u00ad/g, ''),
  );
  const shown =
    kind === 'listen' ? await lastHeard(page) : await textOf(kind === 'recall' ? meaning : written);
  // Two words can mean the same: a recall's is the one whose Arabic is offered.
  const word = PATH.find((w) =>
    kind === 'recall'
      ? w.gloss === shown && labels.includes(w.arabic)
      : (kind === 'listen' ? w.audio : w.arabic) === shown,
  );
  if (!word) throw new Error(`asked a word the deck hasn’t got: ${shown}`);
  if (how === 'unknown') await act(unknown);
  else await choose(page, (l) => l === (kind === 'recall' ? word.arabic : word.gloss), how, act);
  return { kind, id: word.arabic, at: word.chapter };
}

type Asked = Awaited<ReturnType<typeof answerWord>>;

/** After an answer: nothing says whether it was right, and the next card is up. */
async function onward(page: Page, k: number, of: number, act: Act) {
  const next = button(page, 'Next');
  const same = numbered(page, k, of);
  await expect.poll(async () => (await next.isVisible()) || !(await same.isVisible())).toBe(true);
  await expect(page.getByText(/^(Right!|Not quite)/)).toHaveCount(0);
  await expect(page.locator('.is-right, .is-wrong')).toHaveCount(0);
  if (await next.isVisible()) await act(next);
}

/**
 * One round: the first questions are missed, by “I don't know” or a wrong choice in turn, and the
 * last `right` are got right.
 */
async function round(
  page: Page,
  of: 8 | 10,
  right: number,
  act: Act = key,
  seen?: (kind: string) => Promise<unknown>,
) {
  const asked: Asked[] = [];
  for (let k = 1; k <= of; k++) {
    await expect(numbered(page, k, of)).toBeVisible();
    const how: Pick = k > of - right ? 'right' : k % 2 ? 'unknown' : 'wrong';
    if (seen) await seen(of === 8 ? 'letter' : 'word');
    asked.push(await (of === 8 ? answerLetter : answerWord)(page, how, act));
    await onward(page, k, of, act);
  }
  return asked;
}

/** A round asks about the lessons, or chapters, after `from` and up to `to`, no word twice. */
function asksAbout(asked: Asked[], from: number, to: number) {
  const at = asked.map((q) => q.at);
  const heard = `a round about ${from + 1} to ${to} asked about ${at.join(' ')}`;
  expect(
    at.filter((n) => n <= from || n > to),
    heard,
  ).toEqual([]);
  expect(new Set(asked.map((q) => q.id)).size, `${heard}: a word twice`).toBe(asked.length);
  // Spread evenly: as many different ones as the questions allow.
  expect(new Set(at).size, heard).toBe(Math.min(to - from, asked.length));
  if (asked.length === 8)
    expect(asked.filter((q) => q.kind === 'listen').length, 'half by ear').toBe(4);
  else expect(new Set(asked.map((q) => q.kind)).size, 'listen, read and recall').toBe(3);
}

// ---- The cards between

/** A card between rounds: no question and no score on it. Returns the button that goes on. */
async function between(page: Page) {
  const go = page.locator('main .btn--main');
  await expect(button(page, IDK)).toHaveCount(0);
  await expect(go).toHaveCount(1);
  await expect(main(page)).not.toContainText(/\d\s*%|\d+ of \d+ right|you got \d|score/i);
  await pastDoubleTap(page);
  return go;
}

async function atEnd(page: Page) {
  await expect(button(page, HERE)).toBeVisible();
  await expect(button(page, IDK)).toHaveCount(0);
  await pastDoubleTap(page);
}

/** [right answers, asked after this lesson or chapter, up to this one] */
type Round = [number, number, number];

/** From the card before the test through its letter rounds. */
async function takeLetters(page: Page, rounds: Round[]) {
  await press(page, button(page, TEST));
  for (const [i, [right, from, to]] of rounds.entries()) {
    if (i) {
      const go = await between(page);
      await expect(main(page)).toContainText(new RegExp(`round\\s*${i + 1}`, 'i'));
      await press(page, go);
    }
    asksAbout(await round(page, 8, right), from, to);
  }
}

/** The card after the last letters: all done, words come next, or stop. Returns the way on. */
async function wordsNext(page: Page) {
  await expect(button(page, STOP)).toBeVisible();
  await expect(main(page)).toContainText(/letters/i);
  await expect(main(page)).toContainText(/words/i);
  return between(page);
}

async function takeWords(page: Page, rounds: Round[]) {
  let go = await wordsNext(page);
  for (const [i, [right, from, to]] of rounds.entries()) {
    if (i) go = await between(page);
    await press(page, go);
    asksAbout(await round(page, 10, right), from, to);
  }
  await atEnd(page);
}

/** Every letter passed: the two rounds it takes. */
const ALL_LETTERS: Round[] = [
  [L.pass, 0, 4],
  [L.pass, 4, 8],
];
/** Every word round passed: the highest start there is. */
const ALL_WORDS: Round[] = [
  [W.pass, 0, 10],
  [W.pass, 10, 40],
  [W.pass, 40, 80],
];
/** The shortest way to a result: two letter rounds missed and a third passed, lesson 2. */
const LOW: Round[] = [
  [0, 0, 4],
  [0, 0, 2],
  [8, 0, 1],
];

/** The door itself, at the card before the test. */
async function atTheDoor(page: Page) {
  await page.goto('/caravanserai?open=entrance');
  await expect(button(page, TEST)).toBeVisible();
}

/** Where the hall and the road stand for a player placed with `known`. */
async function standsAt(page: Page, known: number) {
  await expect(rooms(page)).toBeVisible();
  const chapter = button(page, /^Chapter \d+: /);
  if (known < 8) {
    await expect(chapter).toHaveText(chapterName(1));
    await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
    await expect(scribe(page)).toContainText(`Lesson ${known + 1}`);
    await press(page, chapter);
    await expect(
      button(
        page,
        known ? new RegExp(`^Next: Pass lesson ${known + 1} `) : /^Next: Sit at the scribe’s table/,
      ),
    ).toBeVisible();
  } else {
    const words = known - 7;
    await expect(chapter).toHaveText(chapterName(words + 1));
    await press(page, page.getByRole('tab', { name: /^Common room/ }));
    await expect(sign(page, /The innkeeper’s table/)).toContainText(wordTitle(words));
    await press(page, chapter);
    await expect(button(page, /^Next: .*innkeeper’s table/)).toBeVisible();
  }
}

/** A way to start earlier: a lesson by its number, a word chapter by its title. */
const earlier = (page: Page, name: RegExp) =>
  page.getByRole('button', { name }).or(page.getByRole('radio', { name }));
const lessonChoice = (page: Page, n: number) => earlier(page, new RegExp(`lesson\\s*${n}\\b`, 'i'));
const chapterChoice = (page: Page, n: number) => earlier(page, literally(wordTitle(n)));
const theBeginning = (page: Page) =>
  earlier(page, /very beginning|from the beginning|lesson\s*1\b/i);
/** Picks a way to start earlier; where that only changes the card, then “Start here”. */
async function startAt(page: Page, option: Locator) {
  await press(page, option);
  if (await button(page, HERE).isVisible()) await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
}

// ---- The way in, and when there is none

test('a new player finds both ways on lesson 1’s card, and the beginning takes one tap', async ({
  page,
}) => {
  const sent = await player(page);
  await page.goto('/caravanserai');
  await expect(rooms(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, OFFER)).toHaveCount(0);

  await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
  await press(page, scribe(page));
  await expect(button(page, BEGINNING)).toBeVisible();
  await expect(button(page, OFFER)).toBeVisible();
  await expect(meeting(page)).toHaveCount(0);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();

  await pastDoubleTap(page);
  await press(page, button(page, chapterName(1)));
  await press(page, button(page, /^Next: Sit at the scribe’s table/));
  await expect(button(page, OFFER)).toBeVisible();
  await button(page, BEGINNING).click();
  await expect(meeting(page)).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);

  // Letters only looked at are not a start: both ways are there again.
  await page.goto('/caravanserai?open=lesson');
  await expect(button(page, OFFER)).toBeVisible();
  expect(sent).toEqual([]);
});

const BEGUN: [string, object][] = [
  ['has met a letter', { met: ['letter:alef'] }],
  ['has a session behind them', { sessions: 1 }],
  ['has met a phrase', { phrasesMet: ['pcav:0001'] }],
  ['has had a chat', { chat: { chats: 1 } }],
  ['has passed the Painted Sign', { guest: true }],
  ['has passed a regular’s trial', { words: { trials: [2] } }],
  ['was placed', { lesson: 4, placed: 3 }],
];
for (const [who, state] of BEGUN)
  test(`someone who ${who} sees no offer, and the test’s door leads back`, async ({ page }) => {
    const sent = await player(page, state);
    await page.goto('/caravanserai?open=entrance');
    await expect(page.getByRole('heading', { name: 'You’ve already started' })).toBeVisible();
    await expect(button(page, TEST)).toHaveCount(0);
    await press(
      page,
      main(page)
        .getByRole('button', { name: /back|caravanserai|inn/i })
        .first(),
    );
    await expect(rooms(page)).toBeVisible();

    await page.goto('/caravanserai?open=lesson');
    await expect(main(page).locator('.lesson__card')).toBeVisible();
    await expect(button(page, OFFER)).toHaveCount(0);
    expect(sent).toEqual([]);
  });

// Green before the change: it keeps the offer out of replays.
test('lesson 1 played again offers no test', async ({ page }) => {
  const lesson1 = ARABIC_ROAD.findIndex((s) => s.id === 'lesson:1') + 1;
  const sent = await player(page, arabicSeed(lesson1 + 1) as object);
  await page.goto('/caravanserai?open=journey');
  // Their own chapter opens by itself.
  await press(page, button(page, `Play again: ${titleOfStep('lesson:1')}`));
  await expect(main(page).locator('.lesson__card')).toBeVisible();
  await expect(button(page, OFFER)).toHaveCount(0);
  expect(sent).toEqual([]);
});

// The “no deck” half is green before the change; the door’s is not.
test('an account without the deck is told so, and offered no test', async ({ page }) => {
  const sent = await player(page, null, ROWS, { licensee: false });
  await page.goto('/caravanserai?open=lesson');
  await expect(main(page)).toContainText(/deck/i);
  await expect(button(page, OFFER)).toHaveCount(0);
  await page.goto('/caravanserai?open=entrance');
  await expect(main(page)).toContainText(/deck/i);
  await expect(button(page, TEST)).toHaveCount(0);
  await press(page, button(page, /^← /));
  await expect(rooms(page)).toBeVisible();
  expect(sent).toEqual([]);
});

test('the card before the test says what it is, and leads back', async ({ page }) => {
  const sent = await player(page);
  await page.goto('/caravanserai?open=lesson');
  // A hurried double tap opens the test and starts no round.
  await expect(button(page, OFFER)).toBeVisible();
  await button(page, OFFER).dblclick();
  await pastDoubleTap(page);
  await expect(button(page, TEST)).toBeVisible();
  await expect(main(page)).toContainText(/round/i);
  await expect(main(page)).toContainText(/letters/i);
  await expect(main(page)).toContainText(/words/i);
  await expect(main(page)).toContainText(
    /nothing (is|gets) saved|nothing .*until|saves nothing until/i,
  );
  await expect(main(page)).toContainText(/leave|stop/i);
  await expect(button(page, IDK)).toHaveCount(0);
  expect(await played(page)).toEqual([]);
  await press(page, button(page, /^← /));
  await expect(rooms(page)).toBeVisible();
  expect(sent).toEqual([]);
});

test('records that can’t be read: it says so, starts no test, and then works', async ({ page }) => {
  const sent = await player(page);
  const progress = '**/rest/v1/subject_progress*';
  await page.route(progress, (route) =>
    route.fulfill({ status: 500, json: { message: 'offline' } }),
  );
  await page.goto('/caravanserai?open=entrance');
  await expect(main(page)).toContainText(/couldn’t be read/i);
  await expect(button(page, TEST)).toHaveCount(0);
  await page.unroute(progress);
  await page.reload();
  await expect(button(page, TEST)).toBeVisible();
  expect(sent).toEqual([]);
});

// ---- The letters' search

const LETTER_PATHS: { name: string; rounds: Round[]; known: number }[] = [
  {
    name: 'misses 4, 2 and 1: starts at lesson 1, still new',
    rounds: [
      [L.fail, 0, 4],
      [L.fail, 0, 2],
      [L.fail, 0, 1],
    ],
    known: 0,
  },
  {
    name: 'misses 4 and 2, passes 1: lesson 2',
    rounds: [
      [L.fail, 0, 4],
      [L.fail, 0, 2],
      [L.pass, 0, 1],
    ],
    known: 1,
  },
  {
    name: 'misses 4, passes 2, misses 3: lesson 3',
    rounds: [
      [L.fail, 0, 4],
      [L.pass, 0, 2],
      [L.fail, 2, 3],
    ],
    known: 2,
  },
  {
    name: 'misses 4, passes 2 and 3: lesson 4',
    rounds: [
      [L.fail, 0, 4],
      [L.pass, 0, 2],
      [L.pass, 2, 3],
    ],
    known: 3,
  },
  {
    name: 'passes 4, misses 8 and 6: lesson 5',
    rounds: [
      [L.pass, 0, 4],
      [L.fail, 4, 8],
      [L.fail, 4, 6],
    ],
    known: 4,
  },
  {
    name: 'passes 4, misses 8, passes 6: lesson 7',
    rounds: [
      [L.pass, 0, 4],
      [L.fail, 4, 8],
      [L.pass, 4, 6],
    ],
    known: 6,
  },
];

for (const path of LETTER_PATHS)
  test(`letters: a player who ${path.name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const sent = await player(page);
    await atTheDoor(page);
    await takeLetters(page, path.rounds);
    await atEnd(page);

    await expect(main(page)).toContainText(new RegExp(`lesson\\s*${path.known + 1}\\b`, 'i'));
    // No trial comes before lesson 8 is passed, so none was skipped and none is said to wait.
    await expect(main(page)).not.toContainText(/trial/i);
    if (!path.known) {
      await expect(main(page)).not.toContainText(/fail|wrong|\d\s*%/i);
      await expect(button(page, EARLIER)).toHaveCount(0);
    }
    expect(sent, 'nothing is sent before Start here').toEqual([]);

    await press(page, button(page, HERE));
    await expect(rooms(page)).toBeVisible();
    await savedOnce(page, sent, path.known);
    await standsAt(page, path.known);
    await page.goto('/caravanserai?open=lesson');
    await expect(main(page).locator('.lesson__card')).toBeVisible();
    // Begun now, unless they start at the very beginning.
    await expect(button(page, OFFER)).toHaveCount(path.known ? 0 : 1);
  });

// ---- The words' search

const WORD_PATHS: { name: string; rounds: Round[]; chapter: number }[] = [
  {
    name: 'misses 1–10, 1–3 and 1: word chapter 1',
    rounds: [
      [W.fail, 0, 10],
      [W.fail, 0, 3],
      [W.fail, 0, 1],
    ],
    chapter: 1,
  },
  {
    name: 'misses 1–10 and 1–3, passes 1: word chapter 2',
    rounds: [
      [W.fail, 0, 10],
      [W.fail, 0, 3],
      [W.pass, 0, 1],
    ],
    chapter: 2,
  },
  {
    name: 'misses 1–10, passes 1–3, misses 4–6: word chapter 4',
    rounds: [
      [W.fail, 0, 10],
      [W.pass, 0, 3],
      [W.fail, 3, 6],
    ],
    chapter: 4,
  },
  {
    name: 'misses 1–10, passes 1–3 and 4–6: word chapter 7',
    rounds: [
      [W.fail, 0, 10],
      [W.pass, 0, 3],
      [W.pass, 3, 6],
    ],
    chapter: 7,
  },
  {
    name: 'passes 1–10, misses 11–40 and 11–20: word chapter 11',
    rounds: [
      [W.pass, 0, 10],
      [W.fail, 10, 40],
      [W.fail, 10, 20],
    ],
    chapter: 11,
  },
  {
    name: 'passes 1–10, misses 11–40, passes 11–20: word chapter 21',
    rounds: [
      [W.pass, 0, 10],
      [W.fail, 10, 40],
      [W.pass, 10, 20],
    ],
    chapter: 21,
  },
  {
    name: 'passes to 40, misses 41–80: word chapter 41',
    rounds: [
      [W.pass, 0, 10],
      [W.pass, 10, 40],
      [W.fail, 40, 80],
    ],
    chapter: 41,
  },
  { name: 'passes all three: word chapter 81', rounds: ALL_WORDS, chapter: 81 },
];

/** The end of a start in the words: the chapter by its title, and the trials that wait. */
async function endsAtChapter(page: Page, chapter: number) {
  await expect(main(page)).toContainText(wordTitle(chapter));
  await expect(main(page)).toContainText(/your journey/i);
  await expect(main(page)).toContainText(/trial/i);
  // At chapter 1 only the Painted Sign was skipped.
  if (chapter === 1) await expect(main(page)).not.toContainText(/\btrials\b/i);
}

for (const path of WORD_PATHS)
  test(`words: a player who ${path.name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const sent = await player(page);
    await atTheDoor(page);
    await takeLetters(page, ALL_LETTERS);
    await takeWords(page, path.rounds);
    await endsAtChapter(page, path.chapter);
    expect(sent, 'nothing is sent before Start here').toEqual([]);

    await press(page, button(page, HERE));
    await expect(rooms(page)).toBeVisible();
    await savedOnce(page, sent, 7 + path.chapter);
    await standsAt(page, 7 + path.chapter);
    if (path.chapter !== 4) return;

    // What was skipped is only before their start, and the one trial to face is the first.
    await page.goto('/caravanserai?open=journey');
    for (const n of [1, 2, 3, 4]) {
      const skipped = journey(page).getByRole('button', { name: chapterName(n), exact: true });
      await expect(skipped).toHaveAccessibleDescription('Before your start');
      await press(page, skipped);
    }
    await expect(button(page, /^Face the trial: /)).toHaveCount(1);
    await expect(button(page, `Face the trial: ${CHAPTER.trial.name}`)).toBeVisible();
    await page.goto('/caravanserai?open=lesson');
    await expect(main(page).locator('.lesson__card')).toBeVisible();
    await expect(button(page, OFFER)).toHaveCount(0);
  });

test('“Stop here” ends at word chapter 1, and offers only lessons to start earlier', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await atTheDoor(page);
  await takeLetters(page, ALL_LETTERS);
  await wordsNext(page);
  await press(page, button(page, STOP));
  await atEnd(page);
  await endsAtChapter(page, 1);
  expect(sent, 'nothing is sent before Start here').toEqual([]);

  await press(page, button(page, EARLIER));
  for (const n of [2, 3, 4, 5, 7]) await expect(lessonChoice(page, n)).toBeVisible();
  await expect(theBeginning(page)).toBeVisible();
  for (const n of [1, 2]) await expect(chapterChoice(page, n)).toHaveCount(0);
  await press(page, button(page, 'Back to your result'));
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await savedOnce(page, sent, 8);
  await standsAt(page, 8);
});

// ---- Starting earlier

test('from the highest start, “Start earlier” offers the places the test can end at', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const sent = await player(page);
  await atTheDoor(page);
  await takeLetters(page, ALL_LETTERS);
  await takeWords(page, ALL_WORDS);
  await press(page, button(page, EARLIER));
  for (const n of [1, 2, 4, 7, 11, 21, 41]) await expect(chapterChoice(page, n)).toBeVisible();
  for (const n of [2, 3, 4, 5, 7]) await expect(lessonChoice(page, n)).toBeVisible();
  await expect(theBeginning(page)).toBeVisible();
  for (const n of [6, 8]) await expect(lessonChoice(page, n)).toHaveCount(0);
  for (const n of [3, 10, 40, 80, 81]) await expect(chapterChoice(page, n)).toHaveCount(0);
  expect(sent).toEqual([]);

  await startAt(page, chapterChoice(page, 11));
  await savedOnce(page, sent, 18);
  await standsAt(page, 18);
});

test('start earlier goes down to the very beginning', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await atTheDoor(page);
  await takeLetters(page, LOW);
  await atEnd(page);
  await press(page, button(page, EARLIER));
  await startAt(page, theBeginning(page));
  await savedOnce(page, sent, 0);
  await standsAt(page, 0);
});

// #1672: a chapter has one number. The hall’s is the one to match; the card may also drop numbers.
test('the last card and “Start earlier” number a chapter as the hall does (#1672)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await player(page);
  await atTheDoor(page);
  await takeLetters(page, ALL_LETTERS);
  await takeWords(page, ALL_WORDS);
  const card = await main(page).locator('.lesson__card').innerText();
  await press(page, button(page, EARLIER));
  // A way to start at the 11th word chapter, which the hall calls chapter 12. A place may go by
  // its words’ title or its road chapter’s.
  const titles = (n: number) => `${wordTitle(n)}|${chapterName(n + 1).replace(/^.*?: /, '')}`;
  const choice = await earlier(page, new RegExp(titles(11))).innerText();
  await press(page, button(page, 'Back to your result'));
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  const bar = button(page, /^Chapter \d+: /);
  await expect(bar).toHaveText(chapterName(82));

  /** Each number written after “chapter” or “chapters”, both ends of a range. */
  const numbered = (text: string) =>
    [...text.matchAll(/chapters?\s+(\d+)(?:\s+(?:and|to)\s+(\d+))?/gi)].flatMap((m) =>
      [m[1], m[2]].filter(Boolean).map(Number),
    );
  const title = card.split('\n').find((l) => l.startsWith('You start at')) ?? '';
  expect(title, 'the card names the place').toMatch(new RegExp(titles(81)));
  expect
    .soft(
      numbered(title).filter((n) => n !== 82),
      `the card’s title: ${title}`,
    )
    .toEqual([]);
  // The chapters they were put past are the hall’s 2 to 81.
  expect
    .soft(
      numbered(card).filter((n) => n < 2 || n > 82),
      `the whole card: ${card}`,
    )
    .toEqual([]);
  expect
    .soft(
      numbered(choice).filter((n) => n !== 12),
      `the choice: ${choice}`,
    )
    .toEqual([]);
});

// Back closes “Start earlier” as it closes a window, and leaving from it lands in the hall.
test('Back on “Start earlier” shows the result again, and every way out reaches the hall', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  // Every step through history, and every arrival.
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { steps: log });
    const go = history.go.bind(history);
    history.go = (n) => (log.push('step'), go(n));
    addEventListener('popstate', () => log.push('landed'), true);
  });
  const steps = () => page.evaluate(() => (window as unknown as { steps: string[] }).steps);
  await page.goto('/caravanserai');
  // On the hall’s own history entry, not only showing the hall over the test’s.
  const inHall = async () => {
    await expect(rooms(page)).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(rooms(page)).toBeVisible();
    const station = () =>
      page.evaluate(() => (history.state as { station?: string } | null)?.station ?? null);
    expect(await station()).toBeNull();
  };
  const toEarlier = async () => {
    await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
    await press(page, scribe(page));
    await press(page, button(page, OFFER));
    await takeLetters(page, LOW);
    await atEnd(page);
    await press(page, button(page, EARLIER));
    await expect(theBeginning(page)).toBeVisible();
  };
  await toEarlier();
  await page.goBack();
  await atEnd(page);
  await press(page, button(page, EARLIER));
  await press(page, button(page, /^← /));
  await inHall();
  expect(sent).toEqual([]);

  await toEarlier();
  const before = (await steps()).length;
  await press(page, theBeginning(page));
  await inHall();
  // The card’s own entry first, and only when that has landed the step to the hall: two at once
  // can land back on the test.
  expect((await steps()).slice(before)).toEqual(['step', 'landed', 'step', 'landed']);
  await savedOnce(page, sent, 0);
});

test('“← Caravanserai” on “Start earlier” asks one history step at a time', async ({ page }) => {
  test.setTimeout(90_000);
  await player(page);
  await atTheDoor(page);
  await takeLetters(page, LOW);
  await atEnd(page);
  await press(page, button(page, EARLIER));
  // Browsers differ in what two steps asked for at once come to.
  await page.evaluate(() => {
    const go = history.go.bind(history);
    const step = history.back.bind(history);
    let under = false;
    addEventListener('popstate', () => (under = false), true);
    const asked = () => {
      if (under) document.body.dataset['overlapped'] = 'yes';
      under = true;
    };
    history.go = (n) => (asked(), go(n));
    history.back = () => (asked(), step());
  });
  await press(page, button(page, /^← /));
  await expect(rooms(page)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(rooms(page)).toBeVisible();
  await expect(page.locator('body')).not.toHaveAttribute('data-overlapped', 'yes');
  expect(await page.evaluate(() => [history.state?.station, history.state?.wmStep])).toEqual([
    undefined,
    undefined,
  ]);
});

// ---- A deck too thin to ask -------------------------------------------------------------------

test('a first round with nothing to ask starts them at lesson 1, not past the letters', async ({
  page,
}) => {
  // One word, of the last lesson’s letters: no round before it can ask anything.
  const last = LESSONS.at(-1)?.letters.find((l) => l.letter.length === 1)?.letter ?? '';
  const sent = await player(page, null, [row(1, LETTER_IDS[0] ?? '', last + last)]);
  await atTheDoor(page);
  await press(page, button(page, TEST));
  await expect(page.getByRole('heading', { name: 'You start at lesson 1' })).toBeVisible();
  await pastDoubleTap(page);
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await savedOnce(page, sent, 0);
});

test('a later round with nothing to ask keeps what was passed', async ({ page }) => {
  test.setTimeout(90_000);
  // No core word of chapters 11 to 40, so the round about them is empty.
  const late = new Set(WORD_CHAPTERS.slice(10, 40).flatMap((c) => c.words.map((w) => w.deck)));
  await player(
    page,
    null,
    ROWS.filter((r) => !late.has(r.item_id)),
  );
  await atTheDoor(page);
  await takeLetters(page, ALL_LETTERS);
  await press(page, await wordsNext(page));
  await round(page, 10, W.pass);
  await press(page, await between(page));
  await atEnd(page);
  await expect(main(page)).toContainText(/word chapter\s*11\b/i);
});

// ---- Leaving, failing and hurrying

test('left between rounds or in one, nothing is sent, and the test starts afresh', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/caravanserai');
  const offer = async () => {
    await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
    await press(page, scribe(page));
    await press(page, button(page, OFFER));
  };
  await offer();
  await takeLetters(page, [[8, 0, 4]]);
  await between(page);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();

  await pastDoubleTap(page);
  await offer();
  await press(page, button(page, TEST));
  for (const k of [1, 2, 3]) {
    await expect(numbered(page, k, 8)).toBeVisible();
    await answerLetter(page, 'right', key);
    await onward(page, k, 8, key);
  }
  await press(page, button(page, /^← /));
  await expect(rooms(page)).toBeVisible();
  expect(sent).toEqual([]);

  // Round 1 again, about lessons 1 to 4: what was left counts for nothing.
  await offer();
  await takeLetters(page, LOW);
  await atEnd(page);
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await savedOnce(page, sent, 1);
});

test('a reload in a round or on the result changes nothing', async ({ page }) => {
  test.setTimeout(90_000);
  page.on('dialog', (d) => void d.accept());
  const sent = await player(page);
  await atTheDoor(page);
  await press(page, button(page, TEST));
  await expect(numbered(page, 1, 8)).toBeVisible();
  await page.reload();
  await expect(button(page, TEST)).toBeVisible();
  await expect(button(page, IDK)).toHaveCount(0);

  await takeLetters(page, LOW);
  await atEnd(page);
  await page.reload();
  await expect(button(page, TEST)).toBeVisible();
  await page.goto('/caravanserai?open=lesson');
  await expect(button(page, OFFER)).toBeVisible();
  expect(sent).toEqual([]);
});

test('a message sent from the middle of the test says so, and the round goes on', async ({
  page,
}) => {
  const sent = await player(page);
  await atTheDoor(page);
  await press(page, button(page, TEST));
  await expect(numbered(page, 1, 8)).toBeVisible();
  await answerLetter(page, 'right', key);
  await onward(page, 1, 8, key);
  await expect(numbered(page, 2, 8)).toBeVisible();
  await pastDoubleTap(page);
  await press(page, button(page, 'Report a problem or send an idea'));
  await expect(page.getByRole('dialog').locator('strong')).toHaveText(
    'Caravanserai, chapter 1, Show what you know',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(numbered(page, 2, 8)).toBeVisible();
  await answerLetter(page, 'right', key);
  await onward(page, 2, 8, key);
  await expect(numbered(page, 3, 8)).toBeVisible();
  expect(sent).toEqual([]);
});

test('a double tap answers one question, and never starts the next round', async ({ page }) => {
  await player(page);
  await atTheDoor(page);
  // Nor does one on “Start the test” answer the first question.
  await button(page, TEST).dblclick();
  await pastDoubleTap(page);
  await expect(numbered(page, 1, 8)).toBeVisible();
  const next = button(page, 'Next');
  for (let k = 1; k <= 8; k++) {
    await expect(numbered(page, k, 8)).toBeVisible();
    await pastDoubleTap(page);
    await button(page, IDK).dblclick();
    await pastDoubleTap(page);
    if (await next.isVisible()) {
      await next.dblclick();
      await pastDoubleTap(page);
    }
  }
  // The round had all its 8, and the card after it waits to be pressed.
  await between(page);
  await expect(main(page)).toContainText(/round\s*2/i);
  await expect(numbered(page, 1, 8)).toHaveCount(0);
});

/** Recordings can't be fetched until the returned function is called. */
async function breakRecordings(page: Page) {
  let broken = true;
  await page.route('**/storage/v1/object/sign/private-media/**', (route: Route) =>
    broken && route.request().method() === 'GET'
      ? route.abort('internetdisconnected')
      : route.fallback(),
  );
  return () => void (broken = false);
}

test('recordings that won’t play are skipped, and count neither way', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  const mend = await breakRecordings(page);
  await atTheDoor(page);
  await press(page, button(page, TEST));
  let skipped = 0;
  for (let k = 1; k <= 8; k++) {
    await expect(numbered(page, k, 8)).toBeVisible();
    await expect(button(page, IDK)).toBeVisible();
    const byEar = await page
      .getByRole('heading', { name: 'Which letter does it start with?' })
      .isVisible();
    if (byEar) {
      await expect(page.getByRole('alert')).toContainText('couldn’t play');
      await key(button(page, 'Skip it'));
      skipped++;
    } else {
      await answerLetter(page, 'right', key);
      await onward(page, k, 8, key);
    }
  }
  expect(skipped).toBe(4);
  // All that was answered was right: passed, though only 4 of 8 were.
  const go = await between(page);
  mend();
  await press(page, go);
  asksAbout(await round(page, 8, 8), 4, 8);
  // Words: the four by ear are skipped, the six others right.
  const mendWords = await breakRecordings(page);
  await press(page, await wordsNext(page));
  skipped = 0;
  for (let k = 1; k <= 10; k++) {
    await expect(numbered(page, k, 10)).toBeVisible();
    const skip = button(page, 'Skip it');
    const shown = page.locator('.arabic__word');
    await expect(skip.or(shown)).toBeVisible();
    if (await shown.count()) {
      await answerWord(page, 'right', key);
      await onward(page, k, 10, key);
    } else {
      await key(skip);
      skipped++;
    }
  }
  expect(skipped).toBe(4);
  // Passed: the next words are from further on.
  const further = await between(page);
  mendWords();
  await press(page, further);
  asksAbout(await round(page, 10, W.fail), 10, 40);
  expect(sent).toEqual([]);
});

test('a save that fails says so, keeps the result, and works on a second try', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await atTheDoor(page);
  await takeLetters(page, LOW);
  await atEnd(page);
  let refused = 0;
  await page.route(SAVE, (route) => {
    refused++;
    return route.fulfill({ status: 500, json: { message: 'offline' } });
  });
  await press(page, button(page, HERE));
  await expect.poll(() => refused).toBeGreaterThan(0);
  await expect(page.getByRole('alert')).toContainText(/couldn’t|not saved|try again|connection/i);
  await expect(main(page)).toContainText(/lesson\s*2\b/i);
  await expect(button(page, HERE)).toBeEnabled();
  await expect(rooms(page)).toHaveCount(0);

  // Left there, they are as new as before: the refused place isn't kept for later.
  await page.unroute(SAVE);
  sent.length = 0;
  await press(page, button(page, /^← /));
  await press(page, page.getByRole('tab', { name: /^Courtyard/ }));
  await press(page, scribe(page));
  await press(page, button(page, OFFER));
  expect(sent).toEqual([]);

  await takeLetters(page, LOW);
  await atEnd(page);
  await page.route(SAVE, (route) => route.fulfill({ status: 500, json: { message: 'offline' } }));
  await press(page, button(page, HERE));
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute(SAVE);
  sent.length = 0;
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await savedOnce(page, sent, 1);
});

test('a double tap on “Start here”, and another while a slow save is out, save once', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await atTheDoor(page);
  await takeLetters(page, LOW);
  await atEnd(page);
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
  await savedOnce(page, sent, 1);
});

test('left while the save is out, the hall shows once it lands, saved once', async ({ page }) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await page.goto('/caravanserai');
  await press(page, scribe(page));
  await press(page, button(page, OFFER));
  await takeLetters(page, LOW);
  await atEnd(page);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(SAVE, async (route) => {
    await held;
    await route.fallback();
  });
  await press(page, button(page, HERE));
  await press(page, button(page, /^← /));
  // The hall waits for the save that is out before it reads where they stand.
  release();
  await expect(rooms(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(rooms(page)).toBeVisible();
  await savedOnce(page, sent, 1);
});

test('begun elsewhere meanwhile: “Start here” says so, on its title, and sends nothing', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const sent = await player(page);
  await atTheDoor(page);
  await takeLetters(page, LOW);
  await atEnd(page);
  await page.route('**/rest/v1/subject_progress*', (route) => {
    const row = { xp: 0, minutes: 0, state: { sessions: 1 } };
    const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? row : [row] });
  });
  await press(page, button(page, HERE));
  await expect(page.getByRole('heading', { name: 'You’ve already started' })).toBeFocused();
  await page.waitForTimeout(1000);
  expect(sent).toEqual([]);
});

// ---- Keyboard, phone, and the scan

test('the whole test by keyboard alone, with the focus kept on every card', async ({ page }) => {
  test.setTimeout(180_000);
  const sent = await player(page);
  const act: Act = (to) => enter(page, to);
  const kept = () => focusKept(page);
  await page.goto('/caravanserai');
  await enter(page, page.getByRole('tab', { name: /^Courtyard/ }));
  await enter(page, scribe(page));
  await enter(page, button(page, OFFER));
  await expect(button(page, TEST)).toBeVisible();
  await kept();
  await enter(page, button(page, TEST));

  asksAbout(await round(page, 8, L.pass, act, kept), 0, 4);
  const second = await between(page);
  await kept();
  await told(page, /round\s*2/);
  await enter(page, second);
  asksAbout(await round(page, 8, L.pass, act, kept), 4, 8);
  const words = await wordsNext(page);
  await kept();
  await told(page, /words/);
  await tabTo(page, button(page, STOP));
  await enter(page, words);
  asksAbout(await round(page, 10, W.fail, act, kept), 0, 10);
  const next = await between(page);
  await kept();
  await enter(page, next);
  asksAbout(await round(page, 10, W.pass, act, kept), 0, 3);
  await enter(page, await between(page));
  asksAbout(await round(page, 10, W.fail, act, kept), 3, 6);
  await atEnd(page);
  await kept();
  await told(page, new RegExp(`chapter\\s*4\\b|${wordTitle(4)}`));

  await enter(page, button(page, EARLIER));
  await expect(chapterChoice(page, 2)).toBeVisible();
  await kept();
  await enter(page, chapterChoice(page, 2));
  await pastDoubleTap(page);
  if (await button(page, HERE).isVisible()) await enter(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await kept();
  await savedOnce(page, sent, 9);
});

/** Nothing to scroll sideways, and every button of the card big enough to tap. */
async function fits(page: Page, card: string) {
  await fadesDone(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    card,
  ).toBeLessThanOrEqual(0);
  const small = await page.locator('main .btn, main .arabic__choice').evaluateAll((all) =>
    all
      .map((el) => ({ name: el.textContent, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1 && (box.height < 44 || box.right > innerWidth))
      .map(({ name }) => name),
  );
  expect(small, card).toEqual([]);
}

test('on a small phone every card fits, and passes an accessibility scan', async ({ page }) => {
  test.setTimeout(180_000);
  await player(page);
  await page.setViewportSize({ width: 320, height: 568 });
  // As accessibility.spec.ts (ADR 0051): the scan on a release and locally; the fit every time.
  const scans = !process.env.CI || process.env.PHONE_ALL === '1';
  const looked = new Set<string>();
  const look = async (card: string) => {
    if (looked.has(card)) return;
    looked.add(card);
    await fits(page, card);
    if (!scans) return;
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
      card,
    ).toEqual([]);
  };
  /** Each kind of question, the first time it comes up. */
  const question = async (part: string) => {
    await expect(button(page, IDK)).toBeVisible();
    const heading = await main(page).locator('h2').first().textContent();
    const shown = await page.locator('.arabic__word--meaning').count();
    await look(`${part} question: ${heading ?? ''}${shown ? ' (recall)' : ''}`);
  };

  await page.goto('/caravanserai?open=lesson');
  await expect(button(page, OFFER)).toBeVisible();
  await look('lesson 1’s start card');
  await press(page, button(page, OFFER));
  await expect(button(page, TEST)).toBeVisible();
  await look('before the test');
  await press(page, button(page, TEST));
  await round(page, 8, 8, key, question);
  const second = await between(page);
  await look('between rounds');
  await press(page, second);
  await round(page, 8, 8, key, question);
  let go = await wordsNext(page);
  await look('words come next');
  for (let i = 0; i < 3; i++) {
    await press(page, go);
    await round(page, 10, 10, key, question);
    if (i < 2) go = await between(page);
    if (i === 0) await look('between word rounds');
  }
  await atEnd(page);
  await look('the end');
  await press(page, button(page, EARLIER));
  await expect(theBeginning(page)).toBeVisible();
  await look('start earlier');
  await press(page, button(page, 'Back to your result'));
  await page.route(SAVE, (route) => route.fulfill({ status: 500, json: { message: 'offline' } }));
  await press(page, button(page, HERE));
  await expect(page.getByRole('alert')).toBeVisible();
  await look('a save that failed');
  await page.unroute(SAVE);
  await press(page, button(page, HERE));
  await expect(rooms(page)).toBeVisible();
  await page.goto('/caravanserai?open=entrance');
  await expect(page.getByRole('heading', { name: 'You’ve already started' })).toBeVisible();
  await look('the door, once Arabic is begun');
});
