import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { deckWord, lessonWord, pathWord, signedIn } from './fake-supabase.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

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
    { lesson: 1 },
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
    await signedIn(page, [], [], { lesson: 1 }, [lessonWord(1, 'باب', 'door', 1)]);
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

/** At 320 and 412: nothing scrolls sideways or sticks out of its card, and no answer's word
    spills or breaks. */
async function fits(page: Page, step: string) {
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: 839 });
    const faults = await page.evaluate(() => {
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
      for (const button of document.querySelectorAll('[class*="__choice"]:is(button)')) {
        if (button.scrollWidth > button.clientWidth) found.push(`spills: ${button.textContent}`);
        const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        for (let node = texts.nextNode(); node; node = texts.nextNode())
          for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
            if (lines.size > 1) found.push(`broken word: ${word[0]}`);
          }
      }
      return found;
    });
    expect.soft(faults, `${step} at ${width}`).toEqual([]);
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
  await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
  await doubled(page);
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
  await signedIn(page, [], [], null, letterWords);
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

test('the Koch keys stand in the middle of a computer’s screen (#997)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await signedIn(page, []);
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  for (const letter of ['K', 'M']) {
    await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
    await page.getByRole('button', { name: 'I’ve got it' }).click();
    for (let i = 1; i <= 10; i++) {
      await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
      await page.getByRole('button', { name: 'K', exact: true }).click();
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

test('the hall’s small title reads at 4.5 to 1 over every painting (#997)', async ({ page }) => {
  test.setTimeout(90_000);
  await signedIn(page, [], [], {}, []);
  for (const path of [
    '/signal-tower?open=koch',
    '/signal-tower?open=radio',
    '/signal-tower?open=trial',
    '/caravanserai?open=write',
    '/caravanserai?open=chat',
  ])
    for (const [width, height] of [
      [1280, 720],
      [900, 900],
      [1280, 520],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      const title = page.locator('.place-screen__title');
      await expect(page.locator('.hall-backdrop img')).toBeVisible();
      await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
      // Where the words are, and their color; then a picture of what lies under them.
      const { color, clip } = await title.evaluate((el: HTMLElement) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        const text = words.getBoundingClientRect();
        // The letters' font box can stand taller than the line: only what is in the title counts.
        const own = el.getBoundingClientRect();
        const x = Math.ceil(text.x);
        const y = Math.ceil(Math.max(text.y, own.y));
        const width = Math.floor(text.right) - x;
        const height = Math.floor(Math.min(text.bottom, own.bottom)) - y;
        const color = getComputedStyle(el).color;
        el.style.color = 'transparent';
        el.style.textShadow = 'none';
        return { color, clip: { x, y, width, height } };
      });
      const under = (await page.screenshot({ clip })).toString('base64');
      const ratio = await page.evaluate(
        async ([png, ink]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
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
          return (light(ink.match(/\d+/g)?.map(Number) ?? []) + 0.05) / (brightest + 0.05);
        },
        [under, color] as const,
      );
      expect.soft(ratio, `${path} at ${width}×${height}`).toBeGreaterThanOrEqual(4.5);
    }
});
