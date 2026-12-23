import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The Signal Tower's stations on a small phone with large text (#1217).

/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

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
