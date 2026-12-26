// Playing a finished step again (#1532), on a test subject (src/core/road/replay.fixture.tsx): what core
// draws and saves, before any hall offers it.
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import type { Page } from '@playwright/test';
import { expect, pastDoubleTap, doubleTapOnto, test } from './fixtures.ts';

let page_: string;

test.beforeAll(async () => {
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [react()],
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env.VITE_SUPABASE_URL': '""',
    },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('../../src/core/road/replay.fixture.tsx', import.meta.url)),
        formats: ['iife'],
        name: 'fixture',
      },
    },
  });
  const files = [out].flat().flatMap((o) => ('output' in o ? o.output : []));
  const text = (type: 'js' | 'css') =>
    files
      .map((f) =>
        type === 'js'
          ? f.type === 'chunk'
            ? f.code
            : ''
          : f.type === 'asset' && f.fileName.endsWith('.css')
            ? String(f.source)
            : '',
      )
      .join('\n');
  page_ = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Test subject</title><style>${text('css')}</style><div id="root"></div><script>${text('js').replaceAll('</script', '<\\/script')}</script></html>`;
});

const row = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) =>
  page.evaluate(() => (window as unknown as { saved: () => Promise<unknown> }).saved());
const line = (page: Page) => page.getByText('Playing again: your road stays where it is.');

test('play again: the step’s own progress, nothing saved but minutes, and back to it', async ({
  page,
}) => {
  await page.route('**/replay-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: page_ }),
  );
  await page.goto('/replay-fixture');
  await row(page, 'Open the journey').click();
  await pastDoubleTap(page);
  await row(page, 'Chapter 1: One').click();
  const before = await saved(page);
  await pastDoubleTap(page);

  await row(page, 'Play again: Lamp 2').dblclick();
  await expect(line(page)).toBeVisible();
  await expect(page.getByText('Started at {"lamps":2}')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'A lamp' })).toBeFocused();
  await expect(row(page, '← Your journey')).toBeVisible();

  await pastDoubleTap(page);
  await row(page, 'Finish').click();
  await expect(row(page, 'Back to your journey')).toBeVisible();
  await expect(page.locator('.btn--main')).toHaveText(['Back to your journey']);
  await expect(page.getByText('A step of your road')).toHaveCount(0);
  expect(await saved(page)).toEqual({ ...(before as object), minutes: 3 });

  await pastDoubleTap(page);
  await row(page, 'Play again').click();
  await expect(row(page, 'Finish')).toBeVisible();
  await expect(line(page)).toBeVisible();

  for (const back of ['button', 'browser', 'end'] as const) {
    await pastDoubleTap(page);
    if (back === 'button') await row(page, '← Your journey').click();
    else if (back === 'browser') await page.goBack();
    else {
      await row(page, 'Finish').click();
      await pastDoubleTap(page);
      await row(page, 'Back to your journey').dblclick();
    }
    await expect(line(page)).toHaveCount(0);
    await expect(row(page, 'Chapter 1: One')).toHaveAttribute('aria-expanded', 'true');
    await expect(row(page, 'Play again: Lamp 2')).toBeFocused();
    await pastDoubleTap(page);
    if (back !== 'end') await row(page, 'Play again: Lamp 2').click();
  }
  // One back from the journey is the hall: no entry was left behind or taken twice.
  await page.goBack();
  await expect(row(page, 'Open the journey')).toBeVisible();
});

test('the second of a double tap that changes the screen presses nothing on it', async ({
  page,
}) => {
  await page.route('**/replay-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: page_ }),
  );
  await page.goto('/replay-fixture');
  await row(page, 'Open the journey').click();
  await pastDoubleTap(page);
  await row(page, 'Chapter 1: One').click();
  await pastDoubleTap(page);
  const inJourney = async () => {
    await expect(line(page)).toHaveCount(0);
    await expect(row(page, 'Chapter 1: One')).toBeVisible();
  };

  // Into a round: nothing of the round is pressed.
  await doubleTapOnto(page, row(page, 'Play again: Lamp 2'), 'Finish');
  await expect(row(page, 'Finish')).toBeVisible();
  // One deliberate tap a moment later works.
  await pastDoubleTap(page);
  await row(page, 'Finish').click();
  await pastDoubleTap(page);
  // Again from the end: the new round isn't touched.
  await doubleTapOnto(page, row(page, 'Play again'), 'Finish');
  await expect(row(page, 'Finish')).toBeVisible();

  // Out by the way back: nothing of the journey is pressed.
  await pastDoubleTap(page);
  await doubleTapOnto(page, row(page, '← Your journey'), 'Play again: Lamp 1');
  await inJourney();

  // Out by the round’s end.
  await pastDoubleTap(page);
  await row(page, 'Play again: Lamp 2').click();
  await pastDoubleTap(page);
  await row(page, 'Finish').click();
  await pastDoubleTap(page);
  await doubleTapOnto(page, row(page, 'Back to your journey'), 'Play again: Lamp 1');
  await inJourney();
  await pastDoubleTap(page);
  await row(page, 'Play again: Lamp 1').click();
  await expect(line(page)).toBeVisible();
});
