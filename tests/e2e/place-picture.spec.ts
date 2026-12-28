import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { expect, test } from './fixtures.ts';

// The component on a page of its own (#1037): no screen of the app shows a picture yet. The page is
// built as the app is, into a temporary folder, so it never ships.
const root = resolve('tests/e2e/place-picture');
let out: string;
let server: PreviewServer;
let address: string;

test.beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'place-picture-'));
  const config = { configFile: false, root, logLevel: 'error', build: { outDir: out } } as const;
  await build({ ...config, plugins: [react()] });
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

for (const [place, onDesktop, onPhone] of [['court', 'court-1920', 'court-780']] as const) {
  test(
    `${place} asks each screen for its file and fades it in`,
    { tag: '@phone' },
    async ({ page }, info) => {
      await page.goto(`${address}?place=${place}`);
      await expect(picture(page)).toHaveClass('place-picture--in');
      await expect(picture(page)).toHaveCSS('opacity', '1');
      const file = info.project.name === 'phone' ? onPhone : onDesktop;
      expect(await picture(page).evaluate((i: HTMLImageElement) => i.currentSrc)).toContain(file);
      await wordsWork(page);
    },
  );
}
