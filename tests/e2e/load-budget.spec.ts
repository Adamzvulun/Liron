import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

// The speed budget (#137, #315; the numbers and how to read them are in docs/process/CI.md).
// Five things a player feels, each with a ceiling: how soon the square is drawn, how soon a
// place can be clicked, how fast the square comes back from a hall, how much script the first
// load downloads and how much the first visit downloads in all. Times are taken on a phone-sized
// window with the CPU slowed 4×, like the frame budget (city-speed.spec.ts), and compared with a
// fixed piece of work timed on the same page in the same minutes, because a shared runner can be
// slow for a whole test.

/**
 * The ceilings (CI.md has the table):
 * - The first load's script, gzipped (1 kB = 1000 bytes): the entry script and every script
 *   index.html preloads with it, so a file the build moves out of the entry still counts.
 *   175.6 kB on 2026-12-23 (the entry is 121.2 of it; #1055), plus 5%. The database library's
 *   live connection and file storage load when first needed (ADR 0072).
 * - The first visit in all: 829.0 kB on a desktop and 843.5 on a phone, which takes the larger
 *   picture of the square (2026-12-23), plus 5%.
 * - Drawn and clickable, as multiples of the page's own yardstick (`yardstick()` below):
 *   1.9-2.2× over four runs on 2026-11-17 (best rounds 694-752 ms against 348-366 ms). Places
 *   are links, so the square can be clicked the moment it is drawn; both are still measured.
 * - Back from a hall: 1.6-1.9× (606-637 ms).
 * A timed figure still moves by about a sixth from run to run on the same code, so "plus 15%"
 * would fail at random. The time ceilings are about a third above the slowest reading: they
 * catch a real slowdown (half as slow again as usual) and not the weather.
 */
const FIRST_LOAD_KB = 184;
const FIRST_VISIT_KB = { desktop: 870, phone: 885 };
const DRAWN = 3;
const CLICKABLE = 3;
const RETURN = 2.6;

/** Marks, in the page's own clock, the moment the square is drawn and a place can be clicked. */
async function watchSquare(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { square: { drawn?: number; clickable?: number } };
    w.square = {};
    const look = () => {
      if (
        w.square.drawn === undefined &&
        document.querySelector('.city__stage .place-picture--in')
      ) {
        w.square.drawn = performance.now();
      }
      if (w.square.clickable === undefined && document.querySelector('a.city__place')) {
        w.square.clickable = performance.now();
      }
    };
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      attributeFilter: ['class'],
    });
  });
}

/**
 * A fixed piece of work (sorting and joining), timed on this page: best of five, in ms. It is
 * long (about 350 ms slowed) because Chrome slows the CPU in time slices: a 70 ms task caught
 * them unevenly and swung by a third between rounds (2026-11-17).
 */
const yardstick = (page: Page) =>
  page.evaluate(() => {
    let best = Infinity;
    for (let round = 0; round < 5; round++) {
      const start = performance.now();
      let seed = 7;
      const numbers = Array.from({ length: 200_000 }, () => (seed = (seed * 16807) % 2147483647));
      numbers.sort((a, b) => a - b);
      if (numbers.join(',').length === 0) throw new Error('no work done');
      best = Math.min(best, performance.now() - start);
    }
    return best;
  });

test('the first visit downloads no more script than the budget', () => {
  test.skip(test.info().project.name === 'phone', 'it reads files from dist; once is enough');
  const html = readFileSync('dist/index.html', 'utf8');
  expect(html).toMatch(/<script type="module"[^>]* src="/);
  const scripts = [
    ...html.matchAll(
      /<(?:script type="module"|link rel="modulepreload")[^>]* (?:src|href)="([^"]+)"/g,
    ),
  ].map((match) => match[1]);
  // The entry alone would mean the preloads were not found.
  expect(scripts.length).toBeGreaterThan(1);
  const kb = scripts.reduce((sum, s) => sum + gzipSync(readFileSync(`dist${s}`)).length, 0) / 1000;
  console.log(`first load ${kb.toFixed(1)} kB gzipped in ${scripts.length} scripts`);
  expect(kb).toBeLessThanOrEqual(FIRST_LOAD_KB);
});

// What the first visit to the signed-in square downloads from our own site (#1055): every file
// the page asks for until it goes quiet, text (HTML, script, styles, SVG) gzipped as a server
// sends it and pictures and fonts as they are. Left out: the database and its service, the headers,
// the tab icons (the browser asks for them itself) and anything asked for after the page is quiet.
test('the first visit downloads no more in all than the budget', async ({
  page,
  baseURL,
}, info) => {
  const sizes = new Map<string, Promise<number>>();
  page.on('requestfinished', (request) => {
    const url = request.url();
    if (!url.startsWith(`${baseURL}/`)) return;
    sizes.set(
      url.slice(baseURL?.length),
      request.response().then(async (response) => {
        if (!response) throw new Error(`no response for ${url}`);
        const body = await response.body();
        const type = response.headers()['content-type'] ?? '';
        return /text|javascript|json|svg/.test(type) ? gzipSync(body).length : body.length;
      }),
    );
  });
  await signedIn(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.city__stage .place-picture--in').waitFor();
  await page.evaluate(() => document.fonts.ready);

  const files = await Promise.all(
    [...sizes].map(async ([file, size]) => [file, await size] as const),
  );
  // Nothing counted would pass any limit.
  expect(files.some(([file]) => file.endsWith('.avif'))).toBe(true);
  // An ordinary player never asks for the keeper's sample store (#1319), found by what it says.
  const samples = readdirSync('dist/assets').filter(
    (f) =>
      f.endsWith('.js') &&
      readFileSync(`dist/assets/${f}`, 'utf8').includes('what was tried on couldn’t be read'),
  );
  expect(samples).toHaveLength(1);
  expect(files.map(([file]) => file)).not.toContain(`/assets/${samples[0]}`);
  const kb = files.reduce((sum, [, size]) => sum + size, 0) / 1000;
  console.log(
    `first visit ${kb.toFixed(1)} kB: ${files
      .map(([f, n]) => `${f} ${(n / 1000).toFixed(1)}`)
      .sort()
      .join(', ')}`,
  );
  expect(kb).toBeLessThanOrEqual(
    FIRST_VISIT_KB[info.project.name === 'phone' ? 'phone' : 'desktop'],
  );
});

test(
  'the square is drawn, clickable and back from a hall within the budget',
  { tag: '@timing' },
  async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the budget is for a phone; one viewport is enough');
    // Tests running beside it slow the page far more than the yardstick (17× against 9× alone,
    // 2026-11-17), so the timings are taken only on one worker: CI runs the @timing tests alone.
    test.skip(
      info.config.workers > 1,
      'timings need a quiet machine: run with --workers 1 (CI does)',
    );
    test.setTimeout(180_000);
    await watchSquare(page);
    // Five friends stand in the square (task 3.3: the budget holds "with five friends"). They are
    // read after the square's first paint, so each round waits for them before going on.
    const friends = [1, 2, 3, 4, 5].map((n) =>
      friendCard(`00000000-0000-0000-0000-00000000000${n}`, `Friend ${n}`, {
        look: { hair: n % 2 ? 'long' : 'curly', gear: { torso: 'tunic', pet: 'sand-cat' } },
      }),
    );
    await signedIn(page, [], [], undefined, [], { fellowship: { friends } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    // Noise only ever adds time, so each figure is the best of four rounds, and so is the
    // yardstick: the fastest each could go on this machine in these minutes.
    const best = { drawn: Infinity, clickable: Infinity, back: Infinity, unit: Infinity };
    const raw: string[] = [];
    for (let round = 0; round < 4; round++) {
      await page.goto('/');
      await page.locator('.city__stage .place-picture--in').waitFor();
      await expect(page.locator('.city__friend')).toHaveCount(5);
      const unit = await yardstick(page);
      const marks = await page.evaluate(
        () => (window as unknown as { square: { drawn: number; clickable: number } }).square,
      );

      await page.goto('/signal-tower');
      const back = page.getByRole('link', { name: '← Square', exact: true });
      await back.waitFor();
      await page.waitForLoadState('networkidle');
      const returned = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const link = [...document.querySelectorAll('a')].find(
              (a) => a.textContent === '← Square',
            );
            if (!link) throw new Error('no way back');
            const start = performance.now();
            new MutationObserver((_, o) => {
              // The links are there before the picture: the square is back once it shows.
              if (!document.querySelector('.city__stage .place-picture--in')) return;
              o.disconnect();
              // Counted when the square has been painted, not only built.
              requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - start)));
            }).observe(document, {
              childList: true,
              subtree: true,
              attributeFilter: ['class'],
            });
            link.click();
          }),
      );
      raw.push(
        `drawn ${Math.round(marks.drawn)} ms, clickable ${Math.round(marks.clickable)} ms, back ${Math.round(returned)} ms, yardstick ${unit.toFixed(1)} ms`,
      );
      best.drawn = Math.min(best.drawn, marks.drawn);
      best.clickable = Math.min(best.clickable, marks.clickable);
      best.back = Math.min(best.back, returned);
      best.unit = Math.min(best.unit, unit);
    }
    const drawn = best.drawn / best.unit;
    const clickable = best.clickable / best.unit;
    const back = best.back / best.unit;
    console.log(
      `load budget: ${raw.join(' | ')} => drawn ${drawn.toFixed(1)}×, clickable ${clickable.toFixed(1)}×, back ${back.toFixed(1)}×`,
    );
    expect(drawn).toBeLessThanOrEqual(DRAWN);
    expect(clickable).toBeLessThanOrEqual(CLICKABLE);
    expect(back).toBeLessThanOrEqual(RETURN);
  },
);
