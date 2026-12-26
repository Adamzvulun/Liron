import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The Signal Tower's stations on a small phone with large text (#1217).

/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

test('a long title stands whole in its window at 200% text (#1217)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower');
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  await doubled(page);
  await page.getByRole('button', { name: /^Codebook/ }).click();
  const window = page.getByRole('dialog', { name: 'Codebook' });
  await expect(window).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const faults = await window.evaluate((board) => {
    const title = document.createRange();
    title.selectNodeContents(board.querySelector('h2') as HTMLElement);
    const inside = board.getBoundingClientRect();
    const words = [...title.getClientRects()];
    return {
      lines: words.length,
      cut: words.some((w) => w.left < inside.left || w.right > inside.right),
      sideways: board.scrollWidth - board.clientWidth,
    };
  });
  expect(faults).toEqual({ lines: 1, cut: false, sideways: 0 });
});

test('Koch’s 23 letters are whole and apart at 200% text (#1217)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], { unlocked: 23, runs: 9 });
  await page.goto('/signal-tower?open=koch');
  await expect(page.locator('.lesson__letters span')).toHaveCount(23);
  await doubled(page);
  await page.evaluate(() => document.fonts.ready);
  const faults = await page.evaluate(() => {
    const found: string[] = [];
    const speed = document.querySelector('.lesson__speed')?.getBoundingClientRect();
    if (!speed) return ['no speed line'];
    const letters = [...document.querySelectorAll('.lesson__letters span')].map((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return {
        name: el.textContent,
        box: el.getBoundingClientRect(),
        ink: text.getBoundingClientRect(),
      };
    });
    for (const [i, { name, box, ink }] of letters.entries()) {
      if (ink.top < box.top - 1 || ink.bottom > box.bottom + 1) found.push(`spills: ${name}`);
      if (ink.bottom > speed.top) found.push(`into the speed line: ${name}`);
      for (const other of letters.slice(i + 1))
        if (
          ink.left < other.ink.right - 1 &&
          other.ink.left < ink.right - 1 &&
          ink.top < other.ink.bottom - 1 &&
          other.ink.top < ink.bottom - 1
        )
          found.push(`on each other: ${name} ${other.name}`);
    }
    return found;
  });
  expect(faults).toEqual([]);
});

async function codebookWord(page: Page) {
  const met = [...'KMURESNAPTLWI.JZ=FOY,VG5'];
  await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2] });
  await page.goto('/signal-tower?open=words');
  await page.getByRole('button', { name: 'Start a round' }).click();
  await expect(page.getByRole('button', { name: 'Answer' })).toBeVisible();
}

test('AGN, delete and Answer keep one row on a 320 px screen at normal text (#1217)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 839 });
  await codebookWord(page);
  await page.evaluate(() => document.fonts.ready);
  const tops = await page
    .locator('.lesson__aux button')
    .evaluateAll((keys) => keys.map((key) => key.getBoundingClientRect().top));
  expect(tops).toEqual([tops[0], tops[0], tops[0]]);
});

for (const width of [320, 360])
  test(`the Codebook’s keys stay on a ${width} px screen at 200% text (#1217)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 839 });
    await codebookWord(page);
    await doubled(page);
    await page.evaluate(() => document.fonts.ready);
    const faults = await page.evaluate(() => {
      const screen = document.documentElement.clientWidth;
      const found: string[] = [];
      const over = document.documentElement.scrollWidth - screen;
      if (over > 0) found.push(`scrolls sideways by ${over}px`);
      for (const key of document.querySelectorAll('.lesson__key')) {
        const at = key.getBoundingClientRect();
        if (at.left < 0 || at.right > screen) found.push(`cut off: ${key.textContent}`);
        if (key.scrollWidth > key.clientWidth) found.push(`spills: ${key.textContent}`);
      }
      return found;
    });
    expect(faults).toEqual([]);
  });

/** What is wider than the screen, or partly off it (#1251). */
const offScreen = (page: Page, controls: string) =>
  page.evaluate((selector) => {
    const screen = document.documentElement.clientWidth;
    const found: string[] = [];
    const over = document.documentElement.scrollWidth - screen;
    if (over > 0) found.push(`scrolls sideways by ${over}px`);
    for (const el of document.querySelectorAll(selector)) {
      const at = el.getBoundingClientRect();
      if (at.left < 0 || at.right > screen) found.push(`cut off: ${el.textContent}`);
    }
    return found;
  }, controls);

for (const large of [false, true])
  test(`Koch’s three choices are in view on a 320 px screen at ${large ? 200 : 100}% text (#1251)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 839 });
    const met = [...'KMURESNAPTLWI.JZ=FOY,V'];
    await signedIn(page, [], [], { unlocked: 23, met, runs: 9 });
    await page.goto('/signal-tower?open=koch');
    await expect(page.locator('.lesson__letters span')).toHaveCount(23);
    if (large) await doubled(page);
    await page.getByRole('button', { name: 'Begin' }).click();
    // “I’ve got it” comes where Begin was: at once, it is a double tap (#1586).
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'I’ve got it' }).click();
    await expect(page.locator('.lesson__choice')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    expect(await offScreen(page, '.lesson__choice')).toEqual([]);
  });

for (const large of [false, true])
  for (const [letter, times] of [
    ['M', 8],
    ['M', 12],
    ['K', 10],
  ] as const)
    test(`a copy of ${times} ${letter}s stays on a 320 px screen at ${large ? 200 : 100}% text (#1251)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 839 });
      await codebookWord(page);
      if (large) await doubled(page);
      await page.evaluate(() => document.fonts.ready);
      const key = page.locator('.lesson__pad').getByRole('button', { name: letter, exact: true });
      await expect(key).toBeEnabled();
      for (let i = 0; i < times; i++) await key.click();
      await expect(page.getByTestId('copied')).toHaveText(letter.repeat(times));
      expect(await offScreen(page, '.lesson__key, [data-testid="copied"] span')).toEqual([]);
      await page.getByRole('button', { name: 'Answer' }).click();
      await expect(page.locator('.words__answer')).toContainText(letter.repeat(times));
      expect(await offScreen(page, '.words__verdict, .btn')).toEqual([]);
    });

/** A Codebook round of 3 words on a small phone with large text, on its last word, typed. */
async function lastWordTyped(page: Page) {
  await page.setViewportSize({ width: 320, height: 568 });
  // The same three words every time: a long meaning pushes the next button out from under the tap.
  await page.addInitScript(() => (Math.random = () => 0.99));
  const met = [...'KMURESNAPTLWI.JZ=FOY,VG5'];
  await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2] });
  await page.goto('/signal-tower?open=words&run=short');
  await page.getByRole('button', { name: 'Start a round' }).click();
  await doubled(page);
  const key = page.locator('.lesson__pad').getByRole('button', { name: 'M', exact: true });
  for (let word = 1; word <= 3; word++) {
    await expect(page.getByText(`Word ${word} of 3 · type what you heard`)).toBeVisible();
    await key.click();
    if (word < 3) {
      await page.getByRole('button', { name: 'Answer' }).click();
      await page.getByRole('button', { name: 'Next word' }).press('Enter');
    }
  }
}

test('a double tap on the last Answer leaves its answer card (#1251)', async ({ page }) => {
  await lastWordTyped(page);
  // A little shorter, so the next button and Answer share a spot once the card is up.
  await page.setViewportSize({ width: 320, height: 556 });
  const answer = page.getByRole('button', { name: 'Answer' });
  // Scrolled to the end, as a thumb leaves it: there the next button comes up under Answer.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const at = await answer.evaluate((el): [number, number] => {
    const box = el.getBoundingClientRect();
    // Low on the button: the spot that a desk browser and a phone both give the next one.
    return [box.x + box.width / 2, box.y + box.height * 0.8];
  });
  // Two clicks of count 1: a phone does not always say that the second tap is a second one.
  await page.mouse.click(...at);
  await page.mouse.click(...at);
  const next = page.getByRole('button', { name: 'See the round' });
  await expect(page.locator('.words__answer')).toBeVisible();
  // The second tap did land on the next button, so the check above means something.
  expect(
    await page.evaluate(
      ([x, y]: [number, number]) => document.elementFromPoint(x, y)?.textContent,
      at,
    ),
  ).toBe('See the round');
  // A tap of its own, once the card has been up for a moment.
  await page.waitForTimeout(500);
  await next.click();
  await expect(page.getByText('Round finished')).toBeVisible();
});

test('the keyboard goes to the round at once after the last Answer (#1251)', async ({ page }) => {
  await lastWordTyped(page);
  await page.getByRole('button', { name: 'Answer' }).click();
  await page.getByRole('button', { name: 'See the round' }).press('Enter');
  await expect(page.getByText('Round finished')).toBeVisible();
});

test('a long run with no word gap stays on a 320 px screen at 200% text (#1374)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 839 });
  await signedIn(page, [], [], { unlocked: 4, met: [...'KMUR'] });
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  await doubled(page);
  await expect(page.getByRole('button', { name: /Morse key/ })).toBeVisible();
  const sideways = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  // Thirty Es, well apart. The drill asks only K M U R, so each is wrong: it takes its spaces from
  // the line up to the last word, and none after. From the 13th on they are one unbroken run.
  // The space bar keys wherever the desk has moved to. Each press is stamped with its planned
  // time, as in forty-winters.spec.ts, so a slow machine can't stretch a gap.
  const cdp = await page.context().newCDPSession(page);
  const send = async (type: 'keyDown' | 'keyUp', at: number) => {
    const wait = at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      ...(type === 'keyDown' ? { text: ' ' } : {}),
      timestamp: at / 1000,
    });
  };
  let at = Date.now() + 100;
  for (let i = 0; i < 30; i++) {
    await send('keyDown', at);
    at += 100;
    await send('keyUp', at);
    at += 800;
  }
  await expect(page.locator('.send__read-text')).toHaveText(/E{16,}/);
  expect(await sideways()).toBe(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.send__compare')).toContainText(/E{16,}/);
  expect(await sideways()).toBe(0);
});
