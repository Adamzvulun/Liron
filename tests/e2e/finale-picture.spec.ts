import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Locator, Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { expect, test } from './fixtures.ts';

// The picture on a finale's card (#1043, #1044) on a page of its own: reaching a finale takes a
// long exchange in real time, so forty-winters.spec.ts only sees the light come on.
const root = resolve('tests/e2e/finale-picture');
let out: string;
let server: PreviewServer;
let address: string;

test.beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'finale-picture-'));
  const config = { configFile: false, root, logLevel: 'error', build: { outDir: out } } as const;
  await build({ ...config, plugins: [react()] });
  server = await preview({ ...config, preview: { port: 0 } });
  address = String(server.resolvedUrls?.local[0]);
});

test.afterAll(async () => {
  await server.close();
  rmSync(out, { recursive: true, force: true });
});

const picture = (page: Page) => page.locator('.finale__scene img:not(.finale__light)');
const light = (page: Page) => page.locator('.finale__light');
const beacon = () => `${address}?place=beacon&light=light`;

const loaded = (image: Locator) =>
  expect
    .poll(() => image.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0))
    .toBe(true);

/** An image inside its frame: where it is drawn, its own shape, and the file it shows. */
const drawn = (image: Locator) =>
  image.evaluate((i: HTMLImageElement) => {
    const r = i.getBoundingClientRect();
    return {
      box: [r.x, r.y, r.width, r.height],
      shape: r.width / r.height,
      own: i.naturalWidth / i.naturalHeight,
      file: i.currentSrc,
    };
  });

/** Counts the times the light starts to fade in. */
const countFades = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { fades: number };
    w.fades = 0;
    addEventListener('animationstart', () => (w.fades += 1), true);
  });
const fades = (page: Page) => page.evaluate(() => (window as unknown as { fades: number }).fades);

const goOn = async (page: Page) => {
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(page.getByText('On we go')).toBeVisible();
};

test('the beacon is whole, and its light fades in over it in the same box', async ({
  page,
}, info) => {
  await countFades(page);
  await page.goto(beacon());
  await expect(light(page)).toHaveClass(/finale__light--on/);
  await expect(light(page)).toHaveCSS('opacity', '1');
  await expect.poll(() => fades(page)).toBe(1);
  await expect(page.getByRole('img')).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'The picture' })).toBeVisible();
  await loaded(picture(page));
  await loaded(light(page));
  const [under, over] = [await drawn(picture(page)), await drawn(light(page))];
  // 3 by 2 on a computer, 4 by 5 on a phone, and nothing cut off.
  const phone = info.project.name === 'phone';
  const width = phone ? 640 : 1200;
  expect(under.file).toMatch(new RegExp(`/beacon-${width}-[\\w-]+\\.avif$`));
  expect(over.file).toMatch(new RegExp(`/beacon-light-${width}-[\\w-]+\\.avif$`));
  expect(under.shape).toBeCloseTo(phone ? 0.8 : 1.5, 2);
  expect(under.own).toBeCloseTo(phone ? 0.8 : 1.5, 2);
  over.box.forEach((v, i) =>
    expect(Math.abs(v - (under.box[i] ?? 0)), 'the light fits the room').toBeLessThanOrEqual(1),
  );
  // Seen, not only there: taking the light away changes the picture on the screen.
  const lit = await picture(page).screenshot();
  const unlit = await picture(page).screenshot({
    style: '.finale__light { visibility: hidden !important }',
  });
  expect(lit.equals(unlit), 'the light shows').toBe(false);
});

test('with motion turned down, the beacon is lit at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await countFades(page);
  await page.goto(beacon());
  await expect(light(page)).toHaveClass(/finale__light--on/);
  await expect(light(page)).toHaveCSS('opacity', '1');
  expect(await fades(page)).toBe(0);
});

for (const [name, held] of [
  ['the room', /\/beacon-(1200|640)-/],
  ['the light', /\/beacon-light-/],
] as const)
  test(`the light waits while ${name} is still on the way`, async ({ page }) => {
    let arrive = () => {};
    const wait = new Promise<void>((done) => (arrive = done));
    await page.route(held, async (route) => {
      await wait;
      await route.continue();
    });
    await page.goto(beacon(), { waitUntil: 'commit' });
    await loaded(name === 'the room' ? light(page) : picture(page));
    await expect(light(page)).not.toHaveClass(/--on/);
    await expect(light(page)).toHaveCSS('opacity', '0');
    arrive();
    await expect(light(page)).toHaveClass(/--on/);
  });

test('with no light to show, the room stays dark and the card works', async ({ page }) => {
  await page.route('**/beacon-light-*', (route) => route.abort());
  const failed = page.waitForEvent('requestfailed');
  await page.goto(beacon());
  await failed;
  await loaded(picture(page));
  await expect(light(page)).not.toHaveClass(/--on/);
  await expect(light(page)).toHaveCSS('opacity', '0');
  await expect(page.getByRole('img')).toHaveCount(1);
  await goOn(page);
});

test('the Stranger’s table is whole, with nothing over it', async ({ page }, info) => {
  await page.goto(`${address}?place=stranger-table`);
  await loaded(picture(page));
  const file = info.project.name === 'phone' ? 640 : 1200;
  const shown = await picture(page).evaluate((i: HTMLImageElement) => {
    i.scrollIntoView({ block: 'center' });
    const r = i.getBoundingClientRect();
    return {
      file: i.currentSrc,
      cut: r.width / r.height - i.naturalWidth / i.naturalHeight,
      onTop: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === i,
      filter: getComputedStyle(i).filter,
    };
  });
  expect(shown.file).toMatch(new RegExp(`/stranger-table-${file}-[\\w-]+\\.avif$`));
  expect(Math.abs(shown.cut)).toBeLessThan(0.01);
  expect(shown).toMatchObject({ onTop: true, filter: 'none' });
  await expect(page.getByRole('img')).toHaveCount(1);
  await goOn(page);
});
