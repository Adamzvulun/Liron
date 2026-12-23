import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { placesStartup } from '../../vite.config.ts';
import type { Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { expect, test } from './fixtures.ts';

// The component on a page of its own (#1037), apart from any screen. The page is
// built as the app is, into a temporary folder, so it never ships.
const root = resolve('tests/e2e/place-picture');
let out: string;
let server: PreviewServer;
let address: string;

test.beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'place-picture-'));
  const config = { configFile: false, root, logLevel: 'error', build: { outDir: out } } as const;
  await build({ ...config, plugins: [react(), placesStartup] });
  server = await preview({ ...config, preview: { port: 0 } });
  address = String(server.resolvedUrls?.local[0]);
});

test.afterAll(async () => {
  await server.close();
  rmSync(out, { recursive: true, force: true });
});

const picture = (page: Page) => page.locator('.place-picture img');

/** The words are there, and nothing covers the link. */
async function wordsWork(page: Page) {
  await expect(page.getByRole('heading', { name: 'The courtyard' })).toBeVisible();
  await page.getByRole('link', { name: 'The slate' }).click();
  await expect(page).toHaveURL(/#slate$/);
}

for (const [place, onDesktop, onPhone] of [
  ['court', 'court-1920', 'court-780'],
  ['square', 'square-1920', 'square-2560'],
] as const) {
  test(`${place} asks each screen for its file and fades it in`, async ({ page }, info) => {
    await page.goto(`${address}?place=${place}`);
    await expect(picture(page)).toHaveClass('place-picture--in');
    await expect(picture(page)).toHaveCSS('opacity', '1');
    const file = info.project.name === 'phone' ? onPhone : onDesktop;
    expect(await picture(page).evaluate((i: HTMLImageElement) => i.currentSrc)).toContain(file);
    await wordsWork(page);
  });
}

test('with the picture blocked, the ground shows and the words work', async ({ page }) => {
  await page.route('**/*.avif', (route) => route.abort());
  const failed = page.waitForEvent('requestfailed');
  await page.goto(`${address}?place=court`);
  await failed;
  await expect(picture(page)).toHaveCSS('opacity', '0');
  await expect(page.locator('.place-picture')).not.toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
  await wordsWork(page);
});

test('with the picture slow, the words are there first', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/*.avif', async (route) => {
    await held;
    await route.continue();
  });
  // The page's own load waits for the picture.
  await page.goto(`${address}?place=court`, { waitUntil: 'commit' });
  await wordsWork(page);
  await expect(picture(page)).toHaveCSS('opacity', '0');
  arrive();
  await expect(picture(page)).toHaveCSS('opacity', '1');
});
