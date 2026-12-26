import type { Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';
import { wireRelay } from './fake-realtime.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

// The two edges of the keying desk (#1557) that morse-key-in-sight.spec.ts leaves: a wrong last
// letter, which is still asked for though no box is highlighted, and a long reading on a computer.

const DIT = 90;

async function key(page: Page, letter: string) {
  for (const element of codeFor(letter) ?? '') {
    await page.keyboard.down('Space');
    await page.waitForTimeout(element === '.' ? DIT : 3 * DIT);
    await page.keyboard.up('Space');
    await page.waitForTimeout(DIT);
  }
  await page.waitForTimeout(3 * DIT);
}

const listener = {
  unlocked: 6,
  met: [...'KMURES'],
  trials: [],
  sending: { drills: 0, ditMs: DIT },
};

test('a wrong last letter is still brought back into sight after a look back', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 568 });
  await signedIn(page, [], [], listener);
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  const words = page.locator('.send__target');
  const text = ((await words.getAttribute('aria-label')) ?? '')
    .replace('Key: ', '')
    .replaceAll(' ', '');
  for (const c of text.slice(0, -1)) await key(page, c);
  const wrong = text.endsWith('E') ? 'M' : 'E';
  await key(page, wrong);
  const last = page.locator('.send__char').last();
  await expect(last).toHaveClass(/is-wrong/);
  const inWindow = () =>
    last.evaluate((el) => {
      const a = el.getBoundingClientRect();
      const b = (el.closest('.send__target') as HTMLElement).getBoundingClientRect();
      return a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
    });
  await expect.poll(inWindow).toBe(true);
  await words.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
  expect(await inWindow(), 'the text is long enough to leave').toBe(false);
  await key(page, wrong);
  await expect.poll(inWindow).toBe(true);
});

test('a long reading stays one line on a computer, and the desk stays as wide', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await wireRelay().connect(page);
  await signedIn(page, [], [], { ...listener, ranks: ['listener', 'keyer'] }, [], {
    fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000b2', 'Basma')] },
  });
  await page.goto('/signal-tower?open=wire');
  await page.getByRole('button', { name: 'Open a line to Basma' }).click();
  const pad = page.getByRole('button', { name: /Morse key/ });
  const mine = page.locator('.send__desk .send__read-text');
  await expect(mine).toHaveText('…');
  const boxes = async () => ({
    key: await pad.boundingBox(),
    reading: (await mine.boundingBox())?.height,
  });
  const before = await boxes();
  for (let i = 0; i < 45; i++) await key(page, 'E');
  await key(page, 'T');
  await expect(mine).toHaveText(/T$/);
  expect(await boxes()).toEqual(before);
  // The oldest letters have left on the left: the end is what is in sight.
  const hangsLeft = await mine.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left < el.getBoundingClientRect().left;
  });
  expect(hangsLeft).toBe(true);
});

for (const [width, height] of [
  [375, 548],
  [844, 340],
] as const)
  test(`a failed save is seen whole under the desk (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], listener);
    await page.route('**/rest/v1/rpc/save_session', (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/signal-tower?open=sending');
    await page.getByRole('button', { name: 'Sit at the key' }).click();
    await key(page, 'E');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Key another' }).click();
    await expect(page.getByText('Key this')).toBeAttached();
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
  });
