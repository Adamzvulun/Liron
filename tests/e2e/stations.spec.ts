import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { deckWord, GREETINGS, signedIn } from './fake-supabase.ts';
import { doubleOntoResult } from './second-tap.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// The Caravanserai’s stations on the smallest phone, and a double tap on “Next” there.

/** At 320: nothing scrolls sideways or sticks out of its card, and no word of an answer, a title or
    a phrase spills or breaks. A title or a phrase may break at a hyphen (#1186). */
async function fits(page: Page, step: string) {
  const width = 320;
  await page.setViewportSize({ width, height: 839 });
  await page.evaluate(() => document.fonts.ready);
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
          // An answer’s word may not be cut even at a hyphen (#997).
          const whole = box.matches('button');
          if (lines > 1 && (whole || rects.length === lines)) found.push(`broken word: ${word[0]}`);
        }
    }
    return found;
  });
  expect.soft(faults, `${step} at ${width}`).toEqual([]);
}

/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

const wordRows = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
  ...deckWord(
    i + 1,
    // The widest words of the lexicon, as the big word and as answers (#1208).
    ['فَلَسْطِينِي', 'مُسْتَشْفَى', 'المايْكْروْويْف', 'مُوسِيقَى', 'شَخْصِيِّة', 'مُسَاعَدِة', 'مُسْتَقْبَل', 'مَوْضُوع'][i] ?? '',
    w.gloss,
  ),
  item_id: w.deck,
}));
const sentence = { ...deckWord(9, 'أنا جاهز!', 'I’m ready!'), item_id: 'pcav:4703' };
const guestState = { lesson: 8, done: true, guest: true, ranks: ['guest'] };

test('every step of a word session fits at 200% text (#997)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 839 });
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

test('the chat’s Arabic keys hold their letters, and the line shows what you type, at 200% text (#1217)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 839 });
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
  await textAt(page, 200);

  // Each letter's ink against its key's room inside the border.
  const out = await keys.evaluateAll((all) => {
    const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    return all.flatMap((key) => {
      const { fontSize, fontFamily } = getComputedStyle(key);
      pen.font = `${fontSize} ${fontFamily}`;
      const ink = pen.measureText(key.textContent);
      const wide = Math.max(ink.width, ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight);
      return wide > key.clientWidth || key.scrollHeight > key.clientHeight ? [key.textContent] : [];
    });
  });
  expect.soft(out, '320 px').toEqual([]);
  expect.soft(await spills(page), '320 px').toEqual([]);
  // Four across on every phone, so your line stays nearer, and no key too small to tap.
  const boxes = await keys.evaluateAll((all) => all.map((key) => key.getBoundingClientRect()));
  expect.soft(Math.min(...boxes.flatMap((b) => [b.width, b.height]))).toBeGreaterThanOrEqual(24);
  const across = boxes.filter((b) => b.top === boxes[0]?.top).length;
  expect.soft(across, '320 px').toBeGreaterThanOrEqual(4);

  // The line shows the letters you just typed, or what is left after ⌫.
  const line = page.getByRole('textbox', { name: 'Your line, in Arabic' });
  const seen = () =>
    line.evaluate((input: HTMLInputElement) => ({
      width: input.offsetWidth,
      row: input.form?.clientWidth ?? 0,
      over: input.scrollWidth - input.clientWidth,
      unseen: input.scrollWidth - input.clientWidth - Math.abs(input.scrollLeft),
    }));
  await line.fill('');
  for (let i = 0; i < 20; i++) await keys.nth(i).click();
  const typed = await seen();
  // On a small phone at large text it has a row of its own.
  expect.soft(typed.width, '320 px').toBe(typed.row);
  expect.soft(typed.over, '320 px').toBeGreaterThan(0);
  expect.soft(typed.unseen, '320 px').toBeLessThanOrEqual(1);
  await keys.last().click();
  expect.soft((await seen()).unseen, '⌫').toBeLessThanOrEqual(1);
});

/** The first set's phrases, each met, at 200% text on the smallest phone, up to the first question. */
async function toUnderstand(page: Page) {
  await page.setViewportSize({ width: 320, height: 839 });
  // One of the deck’s ten is a wide word (#1208).
  const rows = GREETINGS.map((row, i) =>
    i === 0 ? { ...row, data: { ...row.data, arabic: 'المايْكْروْويْف' } } : row,
  );
  await signedIn(page, [], [], { phraseSet: 1 }, rows);
  await page.goto('/caravanserai?open=phrases');
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  await textAt(page, 200);
  // Quick paging is no double tap: every press of "Next" is taken.
  for (let i = 1; i <= 15; i++) {
    await expect(page.getByText(`Meet a phrase · ${i} of 15`)).toBeVisible();
    await fits(page, `meet ${i}`);
    await page.getByRole('button', { name: i < 15 ? 'Next' : 'Start practice' }).click();
  }
  await expect(page.getByText('Understand · 1 of 15')).toBeVisible();
}

test.describe('a finger', () => {
  test.use({ hasTouch: true });

  test('a double tap on “Next” answers nothing (#1217)', async ({ page }) => {
    await toUnderstand(page);
    const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
    const next = page.getByRole('button', { name: 'Next', exact: true });
    for (let i = 1; i <= 5; i++) {
      await choices.first().click();
      await next.scrollIntoViewIfNeeded();
      const at = await next.boundingBox();
      if (!at) throw new Error('no Next');
      const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
      await page.touchscreen.tap(x, y);
      await page.touchscreen.tap(x, y);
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

// The last “Next” of a word session stands where the result’s button comes on a phone (#1412).
test.describe('the table’s last “Next”, pressed twice (#1412)', () => {
  test.use({ hasTouch: true, viewport: { width: 412, height: 839 } });

  test('by finger: the result stays to be read, saved once, and a later press goes on', async ({
    page,
  }) => {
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
    await doubleOntoResult(page, next, done, true);
    await expect(done).toHaveCount(0);
    expect(saves).toBe(1);
  });
});
