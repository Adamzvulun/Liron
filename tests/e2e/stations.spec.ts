import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  deckWord,
  GREETINGS,
  lessonWord,
  listenForAudio,
  pathWord,
  played,
  signedIn,
} from './fake-supabase.ts';
import { doubleOntoResult, secondTap } from './second-tap.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { tipId } from '../../src/subjects/arabic/chat/innChat.ts';

// Inside a station on a computer the hall's title is one small line, so the work is on the first
// screen (#997).

const met = ['alef', 'beh', 'teh', 'noon', 'yeh'].map((name) => `letter:${name}`);
const sounds = [
  'ɧask',
  'ɧašk',
  'ɧasan',
  'ɧukum',
  'ɧašam',
  'hask',
  'hašk',
  'hasan',
  'hukum',
  'hašam',
];
const pairs = sounds.map((latin, i) => {
  const row = pathWord(i + 1, ['حسك', 'حشك', 'حسن', 'حكم', 'حشم'][i % 5] ?? '', `word ${i}`);
  return { ...row, data: { ...row.data, pronunciation: latin } };
});

for (const [name, path, state, rows] of [
  ['the Koch lesson', '/signal-tower?open=koch', {}, []],
  [
    'the slate',
    '/caravanserai?open=write',
    { lesson: 1, streak: 0, met, done: false, sessions: 1 },
    [lessonWord(1, 'باب', 'door', 1)],
  ],
  ['the echo well', '/caravanserai?open=echo', { lesson: 2 }, pairs],
] as const)
  test(`${name} starts on the first screen of a computer (#997)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await signedIn(page, [], [], state, [...rows]);
    await page.goto(path);
    const first = page.locator('.lesson__card').getByRole('button').first();
    await expect(first).toBeVisible();
    await expect(first).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const title = page.locator('.place-screen__title');
    expect((await title.boundingBox())?.height).toBeLessThanOrEqual(32);
  });

// 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
for (const [name, path, state, rows, letters] of [
  [
    'the letter you meet',
    '/caravanserai?open=lesson',
    { lesson: 1, sessions: 1 },
    [lessonWord(1, 'باب', 'door', 1)],
    '.arabic__big',
  ],
  ['the echo well’s pair', '/caravanserai?open=echo', { lesson: 2 }, pairs, '.arabic__chip'],
] as const)
  test(`${name} stays in its box at 200% text (#997)`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await signedIn(page, [], [], state, [...rows]);
    await page.goto(path);
    await expect(page.locator(letters).first()).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    // How much taller each letter is than its box.
    const spill = await page
      .locator(letters)
      .evaluateAll((boxes) =>
        boxes.map((box) =>
          Math.max(0, parseFloat(getComputedStyle(box).fontSize) - box.clientHeight),
        ),
      );
    expect(spill).toEqual(spill.map(() => 0));
    // Nor does a grown box push the page sideways, down to the narrowest phone.
    for (const width of [412, 320]) {
      await page.setViewportSize({ width, height: 839 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(width);
    }
  });

for (const width of [412, 1280])
  test(`the letter you meet stands in a square box at ${width} px (#997)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 839 });
    await signedIn(page, [], [], { lesson: 1, sessions: 1 }, [lessonWord(1, 'باب', 'door', 1)]);
    await page.goto('/caravanserai?open=lesson');
    const box = page.locator('.arabic__big');
    // A letter first, then (five Nexts later) a vowel mark.
    for (const kicker of ['Meet a letter · 1 of 8', 'Meet a vowel mark · 6 of 8']) {
      await expect(page.getByText(kicker)).toBeVisible();
      const at = await box.boundingBox();
      const words = await page.locator('.arabic__hero > :not(.arabic__big)').boundingBox();
      if (!at || !words) throw new Error('no hero');
      expect.soft(Math.abs(at.width - at.height), `${kicker} square`).toBeLessThanOrEqual(1);
      // On a computer the words stand beside the box, not under it.
      if (width > 560) expect.soft(words.y, `${kicker} beside`).toBeLessThan(at.y + at.height);
      if (kicker.startsWith('Meet a letter'))
        for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next' }).click();
    }
  });

/** At 320 and 412: nothing scrolls sideways or sticks out of its card, and no word of an answer,
    a title or a phrase spills or breaks. A title or a phrase may break at a hyphen (#1186), and so
    may an answer that matches `hyphenates`. `about` keeps only the faults it matches. */
async function fits(page: Page, step: string, about = /./, hyphenates = ':not(*)') {
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: 839 });
    await page.evaluate(() => document.fonts.ready);
    const faults = await page.evaluate((hyphenates) => {
      const found: string[] = [];
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (over > 0) {
        const wide = [...document.querySelectorAll('body *')].filter(
          (el) => el.getBoundingClientRect().right > document.documentElement.clientWidth,
        );
        found.push(`scrolls sideways by ${over}px: ${wide.map((el) => el.className).join()}`);
      }
      for (const card of document.querySelectorAll('.lesson__card')) {
        const own = card.getBoundingClientRect();
        for (const el of card.querySelectorAll('*')) {
          const at = el.getBoundingClientRect();
          if (at.width > 1 && (at.left < own.left - 1 || at.right > own.right + 1))
            found.push(`out of its card: ${el.className} ${el.textContent.slice(0, 30)}`);
        }
      }
      for (const label of document.querySelectorAll('.lesson__bar-pct'))
        if (label.scrollWidth > label.clientWidth) found.push(`spills: ${label.textContent}`);
      for (const box of document.querySelectorAll(
        '[class*="__choice"]:is(button), .lesson__title, .lesson__subtitle, .arabic__phrase > :not(button), .arabic__word',
      )) {
        if (box.scrollWidth > box.clientWidth) found.push(`spills: ${box.textContent}`);
        const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        for (let node = texts.nextNode(); node; node = texts.nextNode())
          for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const rects = [...range.getClientRects()];
            const lines = new Set(rects.map((r) => Math.round(r.top))).size;
            // A hyphen the browser draws has a box of its own: one box a line is a bare cut.
            // Any other answer's word may not be cut even at a hyphen (#997).
            const whole = box.matches('button') && !box.matches(hyphenates);
            if (lines > 1 && (whole || rects.length === lines))
              found.push(`broken word: ${word[0]}`);
          }
      }
      return found;
    }, hyphenates);
    const kept = faults.filter((fault) => about.test(fault));
    expect.soft(kept, `${step} at ${width}`).toEqual([]);
  }
}

/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

const letterWords = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا'].map((w, i) =>
  lessonWord(i + 1, w, ['house', 'figs', 'I', 'girl', 'prophet', 'dad'][i] ?? ''),
);
const wordRows = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
  ...deckWord(
    i + 1,
    ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'][i] ?? '',
    w.gloss,
  ),
  item_id: w.deck,
}));
const sentence = { ...deckWord(9, 'أنا جاهز!', 'I’m ready!'), item_id: 'pcav:4703' };
const guestState = { lesson: 8, done: true, guest: true, ranks: ['guest'] };

test('every step of a letter lesson fits at 200% text (#997)', async ({ page }) => {
  test.setTimeout(120_000);
  await signedIn(page, [], [], null, letterWords);
  await page.goto('/caravanserai?open=lesson');
  const beginning = page.getByRole('button', { name: 'Start from the beginning' });
  await expect(beginning).toBeVisible();
  await doubled(page);
  await fits(page, 'start card');
  await beginning.click();
  for (let i = 1; i <= 8; i++) {
    await expect(page.getByText(new RegExp(`^Meet .* · ${i} of 8$`))).toBeVisible();
    await fits(page, `meet ${i}`);
    await page.getByRole('button', { name: i < 8 ? 'Next' : 'Start practice' }).click();
  }
  const choices = page.getByRole('group', { name: 'Choices' });
  const recordings = page.getByRole('group', { name: 'Recordings' });
  const aloud = page.getByRole('button', { name: '▶ Hear it' });
  for (let i = 1; i <= 30; i++) {
    const done = page.getByText('Session done');
    await expect(done.or(choices).or(recordings).or(aloud).first()).toBeVisible();
    await fits(page, `question ${i}`);
    if (await done.isVisible()) break;
    if (await aloud.isVisible()) {
      await aloud.click();
      await page.getByRole('button', { name: 'I read it right' }).click();
    } else if (await recordings.isVisible()) {
      await recordings.getByRole('button').first().click();
      await page.getByRole('button', { name: /^This one/ }).click();
    } else await choices.getByRole('button').first().click();
    await fits(page, `answer ${i}`);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await expect(page.getByText('Session done')).toBeVisible();
});

test('every step of a word session fits at 200% text (#997)', async ({ page }) => {
  await signedIn(page, [], [], guestState, [...wordRows, sentence]);
  await page.goto('/caravanserai?open=words&run=short');
  const start = page.getByRole('button', { name: 'Start a session' });
  await expect(start).toBeVisible();
  await doubled(page);
  await fits(page, 'start');
  await start.click();
  for (const name of ['Got it', 'Next word', 'Next word', 'Practice']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    await fits(page, `before ${name}`);
    await page.getByRole('button', { name, exact: true }).click();
  }
  for (let i = 1; i <= 3; i++) {
    const first = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
    await expect(page.getByText(new RegExp(`· ${i} of 3$`))).toBeVisible();
    await fits(page, `question ${i}`);
    await first.click();
    await fits(page, `answer ${i}`);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await expect(page.getByText('The innkeeper’s table · done')).toBeVisible();
  await fits(page, 'done');
});

/** How many answers stand on the first row. */
const across = (page: Page) =>
  page
    .getByRole('group', { name: 'Choices' })
    .getByRole('button')
    .evaluateAll((all) => {
      const tops = all.map((b) => Math.round(b.getBoundingClientRect().top));
      return tops.filter((top) => top === tops[0]).length;
    });

test('at normal size a computer shows four letters across (#997)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await signedIn(page, [], [], { sessions: 1 }, letterWords);
  await page.goto('/caravanserai?open=lesson');
  for (let i = 1; i <= 8; i++) {
    await expect(page.getByText(new RegExp(`^Meet .* · ${i} of 8$`))).toBeVisible();
    await page.getByRole('button', { name: i < 8 ? 'Next' : 'Start practice' }).click();
  }
  await expect(page.getByText(/^Listen · 1 of /)).toBeVisible();
  expect(await across(page)).toBe(4);
});

test('at normal size a small phone shows two words across (#997)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], guestState, [...wordRows, sentence]);
  await page.goto('/caravanserai?open=words&run=short');
  for (const name of ['Start a session', 'Got it', 'Next word', 'Next word', 'Practice'])
    await page.getByRole('button', { name, exact: true }).click();
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(new RegExp(`· ${i} of 3$`))).toBeVisible();
    expect(await across(page), `question ${i}`).toBe(2);
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
});

// Opened straight from the hall: no Morse screen has loaded, so only Arabic's own rules apply.
test('an Arabic screen’s long title fits at 200% text (#997)', async ({ page }) => {
  const passed = { ...guestState, words: { chapter: 4, met: [], trials: [2, 3] } };
  await signedIn(page, [], [], passed, [...wordRows, sentence]);
  await page.goto('/caravanserai?open=regular');
  await expect(page.getByRole('heading', { name: 'The Clockmender’s Count' })).toBeVisible();
  await doubled(page);
  await fits(page, 'regular');
});

test('the chat’s start fits at 200% text (#997)', async ({ page }) => {
  const guest = { lesson: 8, done: true, guest: true, ranks: ['guest'], chat: { hebrew: false } };
  await signedIn(page, [], [], guest);
  await page.goto('/caravanserai?open=chat');
  await expect(page.getByRole('heading', { name: 'Who will you sit with?' })).toBeVisible();
  await doubled(page);
  await fits(page, 'chat start');
});

test('Recognition’s start fits at 200% text (#997)', async ({ page }) => {
  await signedIn(page, []);
  await page.goto('/signal-tower?open=recognition');
  await expect(page.getByRole('button', { name: 'Start round' })).toBeVisible();
  await doubled(page);
  await fits(page, 'recognition start');
});

// The first set asks all 15 of its phrases, so our own longest ones are certain to come.
test('the coffee corner’s long phrases fit at 200% text (#1186)', async ({ page }) => {
  test.setTimeout(90_000);
  // One of the deck's ten is a wide word (#1208).
  const rows = GREETINGS.map((row, i) =>
    i === 0 ? { ...row, data: { ...row.data, arabic: 'المايْكْروْويْف' } } : row,
  );
  await signedIn(page, [], [], { phraseSet: 1 }, rows);
  await page.goto('/caravanserai?open=phrases');
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  await doubled(page);
  for (let i = 1; i <= 15; i++) {
    await expect(page.getByText(`Meet a phrase · ${i} of 15`)).toBeVisible();
    await fits(page, `meet ${i}`);
    await page.getByRole('button', { name: i < 15 ? 'Next' : 'Start practice' }).click();
  }
  const answered = page.locator('.arabic__feedback .arabic__phrase-meaning');
  const seen: string[] = [];
  for (let i = 1; i <= 15; i++) {
    await expect(page.getByText(`Understand · ${i} of 15`)).toBeVisible();
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await expect(answered).toBeVisible();
    const meaning = (await answered.textContent()) ?? '';
    seen.push(meaning);
    // A meaning to pick is set to hyphenate.
    await fits(page, `answer ${i}: ${meaning}`, /./, '.is-meanings button');
    // Any of them may be the wrong one: the ✕ it then gets stands clear of its words.
    // Past the narrow layout too: 390 and 412 px.
    for (const width of [320, 390, 412]) {
      await page.setViewportSize({ width, height: 839 });
      const crossed = await page
        .getByRole('group', { name: 'Choices' })
        .getByRole('button')
        .evaluateAll((all) =>
          all.flatMap((button) => {
            const was = button.classList.contains('is-wrong');
            button.classList.add('is-wrong');
            const mark = getComputedStyle(button, '::after');
            const at = button.getBoundingClientRect();
            const right = at.right - button.clientLeft - parseFloat(mark.right);
            const bottom =
              at.top + button.clientTop + parseFloat(mark.top) + parseFloat(mark.height);
            const text = document.createRange();
            text.selectNodeContents(button);
            const hit = [...text.getClientRects()].some(
              (r) =>
                r.right > right - parseFloat(mark.width) && r.left < right && r.top < bottom - 1,
            );
            button.classList.toggle('is-wrong', was);
            return hit ? [button.textContent] : [];
          }),
        );
      expect.soft(crossed, `answer ${i} at ${width}: under the ✕`).toEqual([]);
    }
    await page.setViewportSize({ width: 320, height: 839 });
    // The answered box is no wider than the card holds (#1208): `fits` sees only past its padding.
    const over = await page.locator('.arabic__feedback').evaluate((el) => {
      const card = el.closest('.lesson__card') as HTMLElement;
      const { paddingLeft, paddingRight } = getComputedStyle(card);
      const room = card.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      return el.getBoundingClientRect().width - room;
    });
    expect.soft(over, `answer ${i}: ${meaning}, wider than its card`).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await expect(page.getByText('Say it · 1 of 15')).toBeVisible();
  expect(seen).toContain('Goodbye (to a woman)');
  expect(seen).toContain('And upon you peace (the reply)');
});

// The answered card is as wide as what it holds, so the Arabic must still count there (#1208).
test('an answered phrase keeps its size and its one line at the usual text size (#1208)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await listenForAudio(page);
  await page.setViewportSize({ width: 412, height: 839 });
  await signedIn(page, [], [], { phraseSet: 1 }, GREETINGS);
  await page.goto('/caravanserai?open=phrases');
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  const plays = async () => (await played(page)).length;
  /** The recording of the phrase on screen: asked again, so the newest one is its own. */
  const heard = async (button: string) => {
    const before = await plays();
    await page.getByRole('button', { name: button }).click();
    await expect.poll(plays).toBeGreaterThan(before);
    return (await played(page)).at(-1) ?? '';
  };
  // The deck's ten, by recording, with the meaning the app gives each.
  const deck = new Set(GREETINGS.map((row) => (row.media[0] as { path: string }).path));
  const meanings = new Map<string, string>();
  for (let i = 1; i <= 15; i++) {
    await expect(page.getByText(`Meet a phrase · ${i} of 15`)).toBeVisible();
    const path = await heard('Play the phrase');
    if (deck.has(path))
      meanings.set(path, (await page.locator('.arabic__phrase-meaning').textContent()) ?? '');
    await page.getByRole('button', { name: i < 15 ? 'Next' : 'Start practice' }).click();
  }
  const checked: string[] = [];
  const faults: string[] = [];
  for (let i = 1; i <= 15; i++) {
    await expect(page.getByText(`Understand · ${i} of 15`)).toBeVisible();
    // The right meaning, so no long line widens the card.
    const meaning = meanings.get(await heard('▶ Play it again'));
    const choices = page.getByRole('group', { name: 'Choices' });
    if (meaning) await choices.getByRole('button', { name: meaning, exact: true }).click();
    else await choices.getByRole('button').first().click();
    // The line itself: the old code has nothing inside it.
    const arabic = page.locator('.arabic__feedback .arabic__phrase-ar');
    await expect(arabic).toBeVisible();
    if (meaning) {
      await expect(page.getByText('Right!', { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const [size, lines] = await arabic.evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        const tops = [...words.getClientRects()].map((r) => Math.round(r.top));
        const text = el.firstElementChild ?? el;
        return [getComputedStyle(text).fontSize, new Set(tops).size];
      });
      if (size !== '34px' || lines !== 1) faults.push(`${meaning}: ${size}, ${lines} lines`);
      checked.push(meaning);
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  expect(checked).toHaveLength(GREETINGS.length);
  expect(faults).toEqual([]);
});

// The letter lessons' big word, in the storyteller's round, which asks from every letter.
test('a wide word to read stays in its card at 200% text (#1208)', async ({ page }) => {
  // Wide letters in short words: the Hebrew answers stay narrow, so only the word is measured.
  const rows = ['شششش', 'سسسس', 'صصصص', 'ضضضض', 'شسشس', 'سشسش'].map((w, i) =>
    lessonWord(i + 1, w, `word ${i}`),
  );
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], guestState, rows);
  await page.goto('/caravanserai?open=read');
  await page.getByRole('button', { name: 'Begin' }).click();
  const word = page.locator('.arabic__word');
  await expect(word).toBeVisible();
  await doubled(page);
  await page.evaluate(() => document.fonts.ready);
  // How far its letters reach past the lesson, on either side: a card can grow past it.
  const out = await word.evaluate((el) => {
    const letters = document.createRange();
    letters.selectNodeContents(el);
    const at = letters.getBoundingClientRect();
    const card = (el.closest('.lesson') as Element).getBoundingClientRect();
    return Math.max(0, Math.round(card.left - at.left), Math.round(at.right - card.right));
  });
  expect(out).toBe(0);
});

// The widest words of the lexicon (content/arabic/maknuune-words.json) in the app's Arabic font,
// and the widest one our own lines write, standing in for a longer word of the private deck.
const WIDE = ['فَلَسْطِينِي', 'مُسْتَشْفَى', 'المايْكْروْويْف', 'مُوسِيقَى', 'شَخْصِيِّة', 'مُسَاعَدِة', 'مُسْتَقْبَل', 'مَوْضُوع'];

test('the widest words fit as the big word and as answers at 200% text (#1208)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const rows = wordRows.map((row, i) => ({
    ...row,
    data: { ...row.data, arabic: WIDE[i] ?? '' },
  }));
  const state = { ...guestState, words: { chapter: 1, cards: ['grammar:no-is'] } };
  // A session is shuffled by the clock: this time has the widest word among the answers.
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:01Z'));
  await signedIn(page, [], [], state, rows);
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  // At the usual text size nothing shrinks: 34 px (--arabic-phrase).
  const big = page
    .locator('.arabic__phrase-ar')
    .getByText(/\S/)
    .or(page.locator('.arabic__phrase-ar'));
  await expect(big.last()).toHaveCSS('font-size', '34px');
  await doubled(page);
  const seen = new Set<string>();
  const answers = new Set<string>();
  const next = page.getByRole('button', { name: /^(Next word|Practice|Next)$/ });
  const choices = page.getByRole('group', { name: 'Choices' });
  const done = page.getByRole('button', { name: 'Another session' });
  for (let i = 1; i <= 40; i++) {
    await expect(next.or(choices.getByRole('button').first()).or(done).first()).toBeVisible();
    await fits(page, `step ${i}`);
    if (await done.isVisible()) break;
    if (await next.isVisible()) await next.click();
    else {
      seen.add((await page.locator('.lesson__kicker').textContent())?.split(' ')[0] ?? '');
      for (const word of await choices.getByRole('button').allTextContents()) answers.add(word);
      await choices.getByRole('button').first().click();
    }
  }
  await expect(done).toBeVisible();
  expect([...seen]).toEqual(expect.arrayContaining(['Read', 'Recall']));
  expect([...answers]).toEqual(expect.arrayContaining(WIDE.slice(2, 3)));
});

const morseDone = { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] };
for (const [hall, state, rows, stations] of [
  [
    'caravanserai',
    {
      ...guestState,
      ranks: ['guest', 'storyteller'],
      words: { chapter: 4, met: [], trials: [2, 3] },
      chat: { hebrew: false },
    },
    [...wordRows, sentence, ...GREETINGS, ...pairs],
    [
      ['listen', 'Which letter?'],
      ['read', 'Short words'],
      ['phrases', 'At the door'],
      ['words', 'At the table'],
      ['regular', 'The Clockmender’s Count'],
      ['echo', 'ḥ or h'],
      ['chat', 'Who will you sit with?'],
      ['gate', 'The Stranger at the Gate'],
      ['trial', 'The Painted Sign'],
    ],
  ],
  [
    'signal-tower',
    morseDone,
    [],
    [
      ['koch', 'Practice your letters'],
      ['recognition', 'Instant Recognition'],
      ['sending', 'Send with your own hand'],
      ['lamp', 'The Lamp Signal'],
      ['words', 'The Codebook'],
      ['watch', 'The Night Watch'],
      ['radio', 'The Radio Room'],
      ['far', 'The Far Station'],
      ['wire', 'Key to a friend'],
      ['beacon', 'Forty Winters'],
      ['trial', 'The Keeper of the Lens'],
    ],
  ],
] as const)
  test(`no station’s title in the ${hall} is cut at 200% text (#1186)`, async ({ page }) => {
    test.setTimeout(90_000);
    await signedIn(page, [], [], state, [...rows]);
    // One load, then out to Settings and on to the next station inside the app.
    await page.goto(`/${hall}?open=${stations[0][0]}`);
    await doubled(page);
    for (const [i, [open, title]] of stations.entries()) {
      for (const path of i ? ['/settings', `/${hall}?open=${open}`] : []) {
        await page.evaluate((to) => {
          history.pushState(null, '', to);
          dispatchEvent(new PopStateEvent('popstate'));
        }, path);
        if (path === '/settings')
          await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
      }
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await fits(page, open, /^(broken word|spills)/);
    }
  });

/** Where each letter key stands: how far its middle is from its card's, and how wide it is. */
async function keysFromMiddle(page: Page, card: string) {
  const keys = page.getByLabel('Letter keys').getByRole('button');
  await expect(keys).toHaveText(['K', 'M']);
  const own = await page.locator(card).boundingBox();
  return Promise.all(
    (await keys.all()).map(async (key) => {
      const at = await key.boundingBox();
      if (!own || !at) throw new Error('no keys');
      return [at.x + at.width / 2 - (own.x + own.width / 2), at.width] as const;
    }),
  );
}

for (const width of [412, 1280])
  test(`Recognition’s keys stand as Koch’s do at ${width} px (#1186)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 839 });
    // Both letters met already: Begin goes straight to the run and its keys.
    await signedIn(page, [], [], { met: ['K', 'M'] });
    await page.goto('/signal-tower?open=koch&run=short');
    await page.getByRole('button', { name: 'Begin' }).click();
    const koch = await keysFromMiddle(page, '.lesson__copy');
    await page.goto('/signal-tower?open=recognition');
    await page.getByRole('button', { name: 'Start round' }).click();
    const own = await keysFromMiddle(page, '.ir__stage');
    koch.forEach(([from, wide], i) => {
      const [at, size] = own[i] ?? [0, 0];
      expect
        .soft(Math.abs(at - from), `${'KM'[i]}: ${at} from the middle, Koch’s ${from}`)
        .toBeLessThanOrEqual(2);
      expect
        .soft(Math.abs(size - wide), `${'KM'[i]}: ${size} wide, Koch’s ${wide}`)
        .toBeLessThanOrEqual(2);
    });
  });

test('the Koch keys stand in the middle of a computer’s screen (#997)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await signedIn(page, []);
  await page.clock.install();
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  for (const letter of ['K', 'M']) {
    await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
    await page.getByRole('button', { name: 'I’ve got it' }).click();
    for (let i = 1; i <= 10; i++) {
      await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
      await page.getByRole('button', { name: 'K', exact: true }).click();
      // The pause after each answer, on the page’s clock: past the longer one, after a wrong answer.
      await page.clock.runFor(1200);
    }
  }
  const card = await page.locator('.lesson__copy').boundingBox();
  for (const row of ['.lesson__pad', '.lesson__aux']) {
    const [first, last] = await Promise.all(
      ['first', 'last'].map((end) => page.locator(`${row} > :${end}-child`).boundingBox()),
    );
    if (!card || !first || !last) throw new Error('no keys');
    const left = first.x - card.x;
    const right = card.x + card.width - (last.x + last.width);
    expect.soft(Math.abs(left - right), row).toBeLessThanOrEqual(2);
  }
});

test('every step of a Koch lesson fits at 200% text (#997)', async ({ page }) => {
  test.setTimeout(90_000);
  await signedIn(page, []);
  await page.clock.install();
  await page.goto('/signal-tower?open=koch&run=short');
  await expect(page.getByRole('button', { name: 'Begin' })).toBeVisible();
  await doubled(page);
  await fits(page, 'start');
  await page.getByRole('button', { name: 'Begin' }).click();
  for (const letter of ['K', 'M']) {
    await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
    await fits(page, `meet ${letter}`);
    await page.getByRole('button', { name: 'I’ve got it' }).click();
    await fits(page, `which ${letter}`);
    for (let i = 1; i <= 10; i++) {
      await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
      await page.getByRole('button', { name: 'K', exact: true }).click();
      // The pause after each answer, on the page’s clock: past the longer one, after a wrong answer.
      await page.clock.runFor(1200);
    }
  }
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await fits(page, 'run');
  await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
  await fits(page, 'result');
  // The widest a score gets, whatever this run scored.
  await page
    .locator('.lesson__bar-pct')
    .evaluateAll((all) => all.forEach((el) => (el.textContent = '100%')));
  await fits(page, 'a full score');
});

test('each station’s picture is sharp, screen-wide and dim enough for words (#997, #1043)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signedIn(page, [], [], {}, []);
  // No fade, so a picture is never measured half way in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  /** How `ink` reads on the lightest pixel of a screenshot. */
  const contrast = (png: Buffer, ink: string) =>
    page.evaluate(
      async ([data, color]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (!context) return 0;
        context.drawImage(image, 0, 0);
        const light = (rgb: ArrayLike<number>) =>
          [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => {
            const c = (rgb[i] ?? 0) / 255;
            return sum + share * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
          }, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let brightest = 0;
        for (let i = 0; i < pixels.length; i += 4)
          brightest = Math.max(brightest, light(pixels.subarray(i, i + 3)));
        return (light(color.match(/\d+/g)?.map(Number) ?? []) + 0.05) / (brightest + 0.05);
      },
      [png.toString('base64'), ink] as const,
    );
  for (const [path, hall, place] of [
    ['/signal-tower?open=koch', 'desk', 'desk'],
    ['/signal-tower?open=radio', 'radio', 'radio'],
    ['/signal-tower?open=trial', 'ground', 'ground'],
    ['/caravanserai?open=write', 'court', 'court'],
    ['/caravanserai?open=chat', 'inn', 'inn-table'],
    ['/caravanserai?open=phrases', 'common', 'common'],
  ] as const) {
    await page.goto(path);
    const picture = page.locator(`.hall-backdrop[data-hall="${hall}"] picture img`);
    const title = page.locator('.place-screen__title');
    for (const [width, height] of [
      [1280, 720],
      [900, 900],
      [1280, 520],
      [412, 839],
    ] as const) {
      const at = `${path} at ${width}×${height}`;
      await page.setViewportSize({ width, height });
      // The tall file on an upright screen (a square one counts), the wide one otherwise.
      const file = new RegExp(`/${place}-${height >= width ? 780 : 1920}-[\\w-]+\\.avif$`);
      await expect
        .poll(() => picture.evaluate((i: HTMLImageElement) => (i.complete ? i.currentSrc : '')), {
          message: at,
        })
        .toMatch(file);
      await expect(picture).toHaveClass(/place-picture--in/);
      await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));

      // Held to the screen however far the page is scrolled, and no blur.
      const shown = await picture.evaluate((img) => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const r = img.getBoundingClientRect();
        window.scrollTo(0, 0);
        const backdrop = img.closest('.hall-backdrop') ?? img;
        const layer = getComputedStyle(backdrop, '::after');
        const { clientWidth, clientHeight } = document.documentElement;
        return {
          box: [r.x, r.y, r.width, r.height].map(Math.round),
          screen: [0, 0, clientWidth, clientHeight],
          blur: [img, img.parentElement ?? img, backdrop].map((e) => getComputedStyle(e).filter),
          layer: [layer.backgroundImage, layer.backdropFilter],
        };
      });
      expect.soft(shown.box, at).toEqual(shown.screen);
      expect.soft(shown.blur, at).toEqual(['none', 'none', 'none']);
      expect.soft(shown.layer, at).toEqual(['none', 'none']);

      // Soft cream words anywhere between the cards (the darker cream, so cream passes too):
      // the picture alone, on its lightest pixel.
      const soft = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'));
        probe.style.color = 'var(--cream-soft)';
        const { color } = getComputedStyle(probe);
        probe.remove();
        return color;
      });
      const alone = await page.screenshot({
        scale: 'css',
        style: `body * { visibility: hidden !important }
          body .hall-backdrop, body .hall-backdrop * { visibility: visible !important }`,
      });
      expect.soft(await contrast(alone, soft), `soft cream, ${at}`).toBeGreaterThanOrEqual(4.5);

      // The hall's small title, where it shows: a computer's screen.
      if (width <= 640) continue;
      // Where the words are, and their color; then a picture of what lies under them.
      const { color, clip } = await title.evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        const text = words.getBoundingClientRect();
        // The letters' font box can stand taller than the line: only what is in the title counts.
        const own = el.getBoundingClientRect();
        const x = Math.ceil(text.x);
        const y = Math.ceil(Math.max(text.y, own.y));
        const width = Math.floor(text.right) - x;
        const height = Math.floor(Math.min(text.bottom, own.bottom)) - y;
        return { color: getComputedStyle(el).color, clip: { x, y, width, height } };
      });
      const under = await page.screenshot({
        clip,
        style:
          '.place-screen__title { color: transparent !important; text-shadow: none !important }',
      });
      expect.soft(await contrast(under, color), `title, ${at}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

/** Words of a button that no line holds whole. */
const cut = (page: Page, button: string) =>
  page.locator(button).evaluateAll((all) =>
    all.flatMap((box) => {
      const found: string[] = [];
      if (box.scrollWidth > box.clientWidth) found.push(`spills: ${box.textContent}`);
      const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode())
        for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1)
            found.push(`broken word: ${word[0]}`);
        }
      return found;
    }),
  );

for (const [name, open, state, button] of [
  [
    'the word path’s start',
    'words',
    { ...guestState, words: { chapter: 4, met: [], trials: [2, 3] } },
    '.lesson__start .btn',
  ],
  [
    'the chat’s regulars',
    'chat',
    { ...guestState, chat: { hebrew: false }, words: { chapter: 4, met: [], trials: [2, 3] } },
    '.arabic__chat-who button',
  ],
] as const)
  test(`${name} stay on the page at 200% text (#1186)`, async ({ page }) => {
    await signedIn(page, [], [], state, [...wordRows, sentence]);
    await page.goto(`/caravanserai?open=${open}`);
    await expect(page.locator(button).filter({ hasText: 'Clockmender’s' })).toBeVisible();
    await doubled(page);
    await fits(page, open, /^(scrolls|out of)/);
    await page.setViewportSize({ width: 320, height: 839 });
    expect(await cut(page, button)).toEqual([]);
  });

// The Caravanserai with large text on a small phone, and a double tap on "Next" (#1217).

/** A word too long for any line, made up. */
const ENDLESS = 'والمستشفيـاتـنـاوالمايكرووويفاتكم';
/** Long words as a sentence has them. */
const LONG = 'هاد المايْكْروْويْف والمُسْتَشْفَيَاتْنَا';

/** The browser's text at `percent`: the root is 112.5% of it. */
async function textAt(page: Page, percent: number) {
  await page.addStyleTag({ content: `:root { font-size: ${percent * 1.125}% !important }` });
  await page.evaluate(() => document.fonts.ready);
}

/** What runs out: anything that scrolls sideways (the page, or a list with a scroll of its own),
 * and fitted Arabic or what holds it past the edges of its card or bubble. */
const spills = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll('*')) {
      const scrolls =
        el === document.documentElement || /auto|scroll/.test(getComputedStyle(el).overflowX);
      if (scrolls && !el.matches('input, textarea') && el.scrollWidth > el.clientWidth)
        out.push(`${el.className || el.tagName} scrolls ${el.scrollWidth - el.clientWidth}px`);
    }
    for (const row of document.querySelectorAll('.arabic__chat-mode'))
      if (row.scrollWidth > row.clientWidth) out.push(`${row.className} sticks out`);
    for (const fit of document.querySelectorAll('.arabic__fit')) {
      for (let el: Element = fit; el.parentElement; el = el.parentElement) {
        const box = el.parentElement.closest('.arabic__bubble, .lesson__card');
        if (!box) break;
        const [inner, outer] = [el.getBoundingClientRect(), box.getBoundingClientRect()];
        if (inner.left < outer.left - 1 || inner.right > outer.right + 1)
          out.push(`${el.className || el.tagName} is outside ${box.className}`);
      }
    }
    return out;
  });

for (const percent of [100, 150, 175, 200])
  test(`each letter stays inside its key at ${percent}% text (#1217)`, async ({ page }) => {
    await page.route('**/api/partner', (route) =>
      route.fulfill({ json: { text: 'أهلا', left: 40 } }),
    );
    await signedIn(page, [], [], {
      ...guestState,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    const keys = page.getByRole('group', { name: 'Arabic keyboard' }).getByRole('button');
    await expect(keys.first()).toBeVisible();
    await textAt(page, percent);
    // 340 and 375: where the card was just too wide for one rule and too narrow for the other.
    for (const width of [320, 340, 375, 412, 800, 1280]) {
      await page.setViewportSize({ width, height: 839 });
      // Each letter's ink against its key's room inside the border.
      const out = await keys.evaluateAll((all) => {
        const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
        return all.flatMap((key) => {
          const { fontSize, fontFamily } = getComputedStyle(key);
          pen.font = `${fontSize} ${fontFamily}`;
          const ink = pen.measureText(key.textContent);
          const wide = Math.max(ink.width, ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight);
          return wide > key.clientWidth || key.scrollHeight > key.clientHeight
            ? [key.textContent]
            : [];
        });
      });
      expect.soft(out, `${width} px`).toEqual([]);
      expect.soft(await spills(page), `${width} px`).toEqual([]);
      // Four across on every phone, so your line stays nearer, and no key too small to tap.
      const boxes = await keys.evaluateAll((all) => all.map((key) => key.getBoundingClientRect()));
      expect
        .soft(Math.min(...boxes.flatMap((b) => [b.width, b.height])))
        .toBeGreaterThanOrEqual(24);
      const across = boxes.filter((b) => b.top === boxes[0]?.top).length;
      expect.soft(across, `${width} px`).toBeGreaterThanOrEqual(4);
      // Never five where the narrow layout is, or ⌫ and the space leave a gap.
      if (percent >= 175 && width <= 375) expect.soft(across, `${width} px`).toBe(4);
      // Four across, ⌫ and the space fill their row.
      const [space, del] = boxes.slice(-2);
      const whole = await keys.first().evaluate((key) => key.parentElement?.clientWidth ?? 0);
      if (across === 4 && space && del) {
        expect.soft(del.top, `${width} px`).toBe(space.top);
        expect.soft(space.right - del.left, `${width} px`).toBeGreaterThanOrEqual(whole - 1);
      }
    }
    if (percent === 100 || percent === 200) {
      // The line shows the letters you just typed, or what is left after ⌫.
      const line = page.getByRole('textbox', { name: 'Your line, in Arabic' });
      const seen = () =>
        line.evaluate((input: HTMLInputElement) => ({
          width: input.offsetWidth,
          row: input.form?.clientWidth ?? 0,
          over: input.scrollWidth - input.clientWidth,
          unseen: input.scrollWidth - input.clientWidth - Math.abs(input.scrollLeft),
        }));
      for (const width of [320, 375]) {
        await page.setViewportSize({ width, height: 839 });
        await line.fill('');
        for (let i = 0; i < 20; i++) await keys.nth(i).click();
        const typed = await seen();
        // On a small phone at large text it has a row of its own.
        if (percent === 200) expect.soft(typed.width, `${width} px`).toBe(typed.row);
        expect.soft(typed.over, `${width} px`).toBeGreaterThan(0);
        expect.soft(typed.unseen, `${width} px`).toBeLessThanOrEqual(1);
        await keys.last().click();
        expect.soft((await seen()).unseen, `⌫ at ${width} px`).toBeLessThanOrEqual(1);
      }
    }
  });

/** The first set's phrases, each met, at 200% text on the smallest phone, up to the first question. */
async function toUnderstand(page: Page) {
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], { phraseSet: 1 }, GREETINGS);
  await page.goto('/caravanserai?open=phrases');
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  await textAt(page, 200);
  // Quick paging is no double tap: every press of "Next" is taken.
  for (let i = 1; i <= 15; i++)
    await page.getByRole('button', { name: i < 15 ? 'Next' : 'Start practice' }).click();
  await expect(page.getByText('Understand · 1 of 15')).toBeVisible();
}

for (const touch of [false, true])
  test.describe(touch ? 'a finger' : 'a mouse', () => {
    test.use({ hasTouch: touch });

    test(`a double tap on “Next” answers nothing (#1217)`, async ({ page }) => {
      await toUnderstand(page);
      const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
      const next = page.getByRole('button', { name: 'Next', exact: true });
      for (let i = 1; i <= 5; i++) {
        await choices.first().click();
        await next.scrollIntoViewIfNeeded();
        const at = await next.boundingBox();
        if (!at) throw new Error('no Next');
        const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
        if (touch) {
          await page.touchscreen.tap(x, y);
          await page.touchscreen.tap(x, y);
        } else await page.mouse.dblclick(x, y);
        await expect(page.getByText(`Understand · ${i + 1} of 15`)).toBeVisible();
        await expect(next, `question ${i + 1}`).toHaveCount(0);
      }
      // At a person's pace the same spot is taken: 600 ms after "Next", a tap there answers.
      let answered = false;
      for (let i = 7; i <= 15 && !answered; i++) {
        await choices.first().click();
        await next.scrollIntoViewIfNeeded();
        const at = await next.boundingBox();
        if (!at) throw new Error('no Next');
        const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
        await page.mouse.click(x, y);
        await expect(page.getByText(`Understand · ${i} of 15`)).toBeVisible();
        const onChoice = await page.evaluate(
          ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.arabic__choice'),
          [x, y] as const,
        );
        await page.waitForTimeout(600);
        if (!onChoice) continue;
        await page.mouse.click(x, y);
        await expect(next).toBeVisible();
        await next.click();
        answered = true;
      }
      expect(answered, 'a choice stood where “Next” was').toBe(true);
      // A quick answer somewhere else is taken at once.
      await choices.first().click();
      await next.click();
      await choices.first().click();
      await expect(next).toBeVisible();
    });
  });

const table = { ...guestState, words: { chapter: 1, cards: ['grammar:no-is'] } };

test('the word to read is shown large, not as body text (#1217)', async ({ page }) => {
  // A computer's size: a phone's screen shows it at 52px.
  await page.setViewportSize({ width: 1280, height: 720 });
  await signedIn(page, [], [], table, wordRows);
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  const next = page.getByRole('button', { name: /^(Next word|Practice|Next)$/ });
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const read = page.getByText(/^Read · /);
  for (let i = 1; i <= 40; i++) {
    await expect(next.or(choices.first()).first()).toBeVisible();
    if (await read.isVisible()) break;
    if (await next.isVisible()) await next.click();
    else await choices.first().click();
  }
  await expect(read).toBeVisible();
  await expect(page.locator('.arabic__word')).toHaveCSS('font-size', '64px');
});

test('a long word in a sentence and in the done list fits at 200% text (#1217)', async ({
  page,
}) => {
  const first = (pack.items[0]?.data.words ?? []).find((w) => 'sentence' in w) as
    { deck: string; sentence: string } | undefined;
  const rows = [
    ...wordRows.map((row) =>
      row.item_id === first?.deck ? { ...row, data: { ...row.data, arabic: ENDLESS } } : row,
    ),
    { ...deckWord(20, LONG, 'long one'), item_id: first?.sentence ?? '' },
  ];
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], table, rows);
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await textAt(page, 200);
  const next = page.getByRole('button', { name: /^(Next word|Practice|Next)$/ });
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const done = page.getByRole('button', { name: 'Another session' });
  let sentences = 0;
  for (let i = 1; i <= 40; i++) {
    await expect(next.or(choices.first()).or(done).first()).toBeVisible();
    if (await page.locator('.arabic__sentence-ar').count()) sentences++;
    expect.soft(await spills(page), `step ${i}`).toEqual([]);
    if (await done.isVisible()) break;
    if (await next.isVisible()) await next.click();
    else await choices.first().click();
  }
  expect(sentences).toBeGreaterThan(0);
  await expect(page.locator('.arabic__words')).toContainText(ENDLESS);
  expect(await spills(page), 'the done list').toEqual([]);
});

test('a long word named as the right answer stays in the card at 200% text (#1217)', async ({
  page,
}) => {
  // Every word is too long, and every “which one is it?” is answered wrong: the card names one.
  const rows = wordRows.map((row, i) => ({
    ...row,
    data: { ...row.data, arabic: `${ENDLESS}${'بتجحخدذر'[i]}` },
  }));
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], table, rows);
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await textAt(page, 200);
  const next = page.getByRole('button', { name: /^(Next word|Practice|Next)$/ });
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const meaning = page.locator('.arabic__word--meaning');
  const glosses = (pack.items[0]?.data.words ?? []).map((w) => w.gloss);
  for (let i = 1; i <= 40; i++) {
    await expect(next.or(choices.first()).first()).toBeVisible();
    if (await next.isVisible()) {
      await next.click();
      continue;
    }
    if (!(await meaning.count())) {
      await choices.first().click();
      continue;
    }
    const asked = await meaning.innerText();
    const right = rows[glosses.indexOf(asked)]?.data.arabic ?? '';
    expect(right, asked).not.toBe('');
    await choices.filter({ hasNotText: right }).first().click();
    await expect(page.locator('.arabic__bad')).toContainText(right);
    expect(await spills(page)).toEqual([]);
    return;
  }
  throw new Error('no “which one is it?” came up');
});

test('a tale fits at 200% text (#1217)', async ({ page }) => {
  const trials = Array.from({ length: 60 }, (_, i) => i + 1);
  const state = { ...guestState, words: { chapter: 200, met: [], trials, cards: [] } };
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], state, wordRows);
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: /^Tales ·/ }).click();
  await textAt(page, 200);
  await page.getByRole('button', { name: /Samira measures you/ }).click();
  await expect(page.getByText('Our own tale · no recording')).toBeVisible();
  expect(await spills(page)).toEqual([]);
});

test('a long word in a chat line and in the Coach’s phrase fits at 200% text (#1217)', async ({
  page,
}) => {
  await page.route('**/api/partner', (route) =>
    route.fulfill({ json: { text: `هاد ${ENDLESS}`, left: 40 } }),
  );
  const tip = { said: ENDLESS, better: LONG, why: 'Formal.' };
  const id = tipId(tip.better);
  await signedIn(
    page,
    [],
    [],
    { ...guestState, chat: { name: 'Adam', told: {}, chats: 1, tips: [{ ...tip, id }] } },
    [pathWord(2, 'قهوة', 'coffee')],
  );
  await page.route('**/rest/v1/review_cards*', (route) =>
    route.fulfill({ json: [{ item_id: id, due: '2026-01-01T00:00:00Z' }] }),
  );
  await page.setViewportSize({ width: 320, height: 839 });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: 'The Coach’s phrases · 1' }).click();
  await textAt(page, 200);
  await page.getByRole('button', { name: 'Show' }).click();
  expect.soft(await spills(page), 'the Coach’s phrase').toEqual([]);
  await page.getByRole('button', { name: 'Not yet' }).click();
  await page.getByRole('button', { name: 'Back to the table' }).click();
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await expect(page.locator('.arabic__bubble')).toBeVisible();
  expect.soft(await spills(page), 'chat line').toEqual([]);
});

test('“Congratulations!” stays in its box, cut only at a hyphen, at 200% text (#1217)', async ({
  page,
}) => {
  // Two words that mean it, so one is asked as “What does it mean?” and one as “Which one is it?”.
  const congrats = [pack.items[91]?.data.words?.[18], pack.items[108]?.data.words?.[29]];
  const others = (pack.items[91]?.data.words ?? []).slice(19, 21);
  const rows = [...congrats, ...others].flatMap((w, i) =>
    w
      ? [{ ...deckWord(i + 1, ['مبروك', 'بركة', 'نعم', 'لا'][i] ?? '', w.gloss), item_id: w.deck }]
      : [],
  );
  const words = { chapter: 109, met: others.map((w) => w.deck), trials: [], cards: [] };
  const state = { ...guestState, words };
  // The questions are shuffled by the clock: this time gives both kinds.
  await page.clock.setFixedTime('2026-01-01T13:00:00Z');
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], state, rows);
  await page.goto('/caravanserai?open=words&run=short');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await textAt(page, 200);
  const next = page.getByRole('button', { name: /^(Got it|Next word|Practice|Next)$/ });
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const done = page.getByRole('button', { name: 'Another session' });
  const seen = new Set<string>();
  for (let i = 1; i <= 30; i++) {
    await expect(next.or(choices.first()).or(done).first()).toBeVisible();
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 839 });
      // The Arabic and the English of a word card stay in its dark box.
      const past = await page.locator('.arabic__phrase').evaluateAll((all) =>
        all.flatMap((phrase) => {
          const { left, right } = phrase.getBoundingClientRect();
          return [...phrase.children].flatMap((el) => {
            const text = document.createRange();
            text.selectNodeContents(el);
            const out = [...text.getClientRects()].some(
              (r) => r.left < left - 1 || r.right > right + 1,
            );
            return out ? [el.className] : [];
          });
        }),
      );
      expect.soft(past, `word card at ${width}`).toEqual([]);
      const found = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.arabic__phrase-meaning, .arabic__words li, .arabic__bad, .arabic__choice, ' +
              '.arabic__word--meaning, .arabic__sentence-en',
          ),
        ].flatMap((box) => {
          const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
          for (let node = texts.nextNode(); node; node = texts.nextNode()) {
            const word = /Congratu\u00ad?lations!?/.exec(node.textContent ?? '');
            if (!word) continue;
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const rects = [...range.getClientRects()];
            const lines = new Set(rects.map((r) => Math.round(r.top))).size;
            // Its own box, and inside the card's padding: a box may grow with a long word.
            const card = box.closest('.lesson__card') as Element;
            const inner =
              card.getBoundingClientRect().left +
              card.clientLeft +
              card.clientWidth -
              parseFloat(getComputedStyle(card).paddingRight);
            const right = Math.min(box.getBoundingClientRect().right, inner);
            return [
              {
                box: box.className,
                out: rects.some((r) => r.right > right + 1),
                // A hyphen the browser draws has a box of its own: one box a line is a bare cut.
                bare: lines > 1 && rects.length === lines,
              },
            ];
          }
          return [];
        }),
      );
      for (const { box, out, bare } of found) {
        seen.add(box);
        expect.soft({ out, bare }, `${box} at ${width}`).toEqual({ out: false, bare: false });
      }
    }
    if (await done.isVisible()) break;
    if (await next.isVisible()) await next.click();
    else
      await choices
        .filter({ hasNotText: /Congratu\u00ad?lations|مبروك/ })
        .first()
        .click();
  }
  // The word card and its sentence, both questions, the answer, the verdict and the done list.
  expect([...new Set([...seen].map((c) => c.split(' ')[0]))].sort()).toEqual([
    'arabic__bad',
    'arabic__choice',
    'arabic__phrase-meaning',
    'arabic__sentence-en',
    'arabic__word',
    'is-wrong',
  ]);
});

/** A line of ordinary words, none of them long. */
const WORDY = 'هاد بيت كبير وفيه شباك على البحر من زمان';

for (const [width, percent] of [
  [390, 100],
  [320, 200],
] as const)
  test(`ordinary words wrap in a chat, at ${width} px and ${percent}% text (#1217)`, async ({
    page,
  }) => {
    const tip = { said: WORDY, better: `${WORDY} كمان`, why: 'Formal.' };
    await page.route('**/api/partner', (route) => {
      const ask = route.request().postDataJSON() as { kind: string };
      const text = ask.kind === 'inn-coach' ? JSON.stringify({ tips: [tip] }) : WORDY;
      return route.fulfill({ json: { text, left: 40 } });
    });
    const id = tipId(tip.better);
    await signedIn(
      page,
      [],
      [],
      {
        ...guestState,
        chat: { name: 'Adam', told: {}, chats: 1, hebrew: false, tips: [{ ...tip, id }] },
      },
      [pathWord(2, 'قهوة', 'coffee')],
    );
    await page.route('**/rest/v1/review_cards*', (route) =>
      route.fulfill({ json: [{ item_id: id, due: '2026-01-01T00:00:00Z' }] }),
    );
    await page.setViewportSize({ width, height: 839 });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: 'The Coach’s phrases · 1' }).click();
    await textAt(page, percent);
    await page.getByRole('button', { name: 'Show' }).click();
    expect.soft(await spills(page), 'the Coach’s phrase').toEqual([]);
    // A double tap's second half rates nothing.
    await secondTap(page, page.getByRole('button', { name: 'Not yet' }));
    await page.getByRole('button', { name: 'Not yet' }).click();
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.locator('.arabic__bubble')).toHaveCount(1);
    await page.getByRole('textbox', { name: 'Your line, in Arabic' }).fill(WORDY);
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.locator('.arabic__bubble:not(.arabic__typing)')).toHaveCount(3);
    expect.soft(await spills(page), 'chat lines').toEqual([]);
    await page.locator('.arabic__bubble button').first().click();
    expect.soft(await spills(page), 'with the Hebrew').toEqual([]);
    await page.getByRole('button', { name: 'Leave the table' }).click();
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(page.getByLabel('The Coach')).toBeVisible();
    expect.soft(await spills(page), 'the Coach').toEqual([]);
  });

test('a sentence of ordinary words wraps in a session and its done list at 200% text (#1217)', async ({
  page,
}) => {
  const rows = wordRows.map((row) => ({ ...row, data: { ...row.data, arabic: WORDY } }));
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], table, rows);
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await textAt(page, 200);
  const next = page.getByRole('button', { name: /^(Next word|Practice|Next)$/ });
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const done = page.getByRole('button', { name: 'Another session' });
  for (let i = 1; i <= 40; i++) {
    await expect(next.or(choices.first()).or(done).first()).toBeVisible();
    expect.soft(await spills(page), `step ${i}`).toEqual([]);
    if (await done.isVisible()) break;
    if (await next.isVisible()) await next.click();
    else await choices.first().click();
  }
  await expect(done).toBeVisible();
});

test('long Hebrew answers stay in the card at 200% text (#1217)', async ({ page }) => {
  const rows = ['ضَضَضَضَضَضَ', 'شششششش', 'صصصصصص', 'ظظظظظظ', 'طططططط', 'غغغغغغ'].map((w, i) =>
    lessonWord(i + 1, w, `word ${i}`),
  );
  await page.setViewportSize({ width: 320, height: 839 });
  // A round is shuffled by the clock: at this time it opens with choices to pick from.
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00Z'));
  await signedIn(page, [], [], guestState, rows);
  await page.goto('/caravanserai?open=read');
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.getByRole('group', { name: 'Choices' })).toBeVisible();
  await textAt(page, 200);
  expect(await spills(page)).toEqual([]);
});

/** Whether a button's words leave a mark on or outside its border: what goes when they do. */
async function inkOnBorder(page: Page, button: Locator) {
  await button.scrollIntoViewIfNeeded();
  const at = await button.boundingBox();
  if (!at) throw new Error('no button');
  const room = 30;
  const clip = {
    x: at.x - room,
    y: at.y - room,
    width: at.width + 2 * room,
    height: at.height + 2 * room,
  };
  const shot = async () => (await page.screenshot({ clip })).toString('base64');
  const written = await shot();
  await button.evaluate((el: HTMLElement) => (el.style.color = 'transparent'));
  const blank = await shot();
  await button.evaluate((el: HTMLElement) => (el.style.color = ''));
  return page.evaluate(
    async ([one, two, width, room]) => {
      const pixels = async (png: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, image.width, image.height);
      };
      const [a, b] = [await pixels(one), await pixels(two)];
      const scale = a.width / (width + 2 * room);
      // Inside the 2px border.
      const edge = (room + 2) * scale;
      let marks = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        const x = (i / 4) % a.width;
        const y = Math.floor(i / 4 / a.width);
        const inside = x >= edge && y >= edge && x < a.width - edge && y < a.height - edge;
        if (!inside && Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0)) > 40) marks++;
      }
      return marks;
    },
    [written, blank, at.width, room] as const,
  );
}

test('the song review’s vowel marks stay inside its answers at 200% text (#1217)', async ({
  page,
}) => {
  const video = 'abcdefghijk';
  const lines = ['مُسْتَشْفَى كَبِيِّر جِدًّا', 'إِلِي بِيِّي وِإِمِّي', 'شُبَّاكِي مَفْتُوحِ', 'قَلْبِي عَلَيْكِ'];
  const song = {
    songbook: [{ video_id: video, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
    songbook_lines: [{ video_id: video, line: 0 }],
    songs: [
      {
        video_id: video,
        title: 'Made-up song',
        state: 'ready',
        source: 'lrclib',
        explained: [],
        dialect: null,
        lines: lines.map((ar, i) => ({ start: i * 4, end: i * 4 + 4, ar })),
      },
    ],
    song_fixes: [],
  };
  // No player is needed: the answers show without it.
  await page.route('**/iframe_api', (route) => route.abort());
  await page.setViewportSize({ width: 320, height: 839 });
  const state = { ...guestState, words: { chapter: 6, trials: [2, 3, 4, 5] } };
  await signedIn(page, [], [], state, [], { song });
  await page.goto('/caravanserai?open=song');
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  const choices = page.locator('.arabic__choice');
  await expect(choices).toHaveCount(4);
  await textAt(page, 200);
  for (const choice of await choices.all())
    expect.soft(await inkOnBorder(page, choice), await choice.innerText()).toBe(0);
});

// The last “Next” of a word session stands where the result’s button comes on a phone (#1412).
test.describe('the table’s last “Next”, pressed twice (#1412)', () => {
  test.use({ hasTouch: true, viewport: { width: 412, height: 839 } });

  for (const by of ['finger', 'mouse'])
    test(`by ${by}: the result stays to be read, and a later press goes on`, async ({ page }) => {
      let saves = 0;
      page.on('request', (r) => {
        if (r.url().endsWith('/rpc/save_session_on')) saves++;
      });
      await signedIn(page, [], [], guestState, [...wordRows, sentence]);
      await page.goto('/caravanserai?open=words&run=short');
      for (const name of ['Start a session', 'Got it', 'Next word', 'Next word', 'Practice'])
        await page.getByRole('button', { name, exact: true }).click();
      const next = page.getByRole('button', { name: 'Next', exact: true });
      for (let i = 1; i <= 3; i++) {
        await expect(page.getByText(new RegExp(`· ${i} of 3$`))).toBeVisible();
        await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
        if (i < 3) await next.click();
      }
      const done = page.getByText('The innkeeper’s table · done');
      await doubleOntoResult(page, next, done, by === 'finger');
      await expect(done).toHaveCount(0);
      expect(saves).toBe(1);
    });
});
