// Stills of every sample over the real app, each held at its moment, for the two sheets (sheet.ts).
//   node --experimental-strip-types docs/design/loading-1599/shoot.ts OUT
// The times are film.ts's; here the line stops where the moment needs it, so a still is sharp.
import { mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium, type Page } from '@playwright/test';
import { fakeSession } from '../../../tests/e2e/fake-supabase.ts';
import { database, packedCss, pageOf, serve, stylesOf } from './serve.ts';

const [out = ''] = process.argv.slice(2);
if (!out) throw new Error('Say where to put the stills');
mkdirSync(out, { recursive: true });
const PHONE = { width: 412, height: 915 };
const COMPUTER = { width: 1440, height: 900 };
const SCRIPT = /\/main-.*\.js$/;
const SAMPLES = ['skeleton', 'painting', 'gate'];

const stop = [await database()];
const browser = await chromium.launch();

type Moment = {
  name: string;
  viewport?: { width: number; height: number };
  /** Where the opening's own animations stand, in ms since it was drawn; absent: the app's screen. */
  at?: number;
  path?: string;
  signedIn?: boolean;
  still?: boolean;
  text?: number;
  /** Held as the picture lands: the database hasn't answered. */
  landing?: boolean;
};
const MOMENTS: Moment[] = [
  { name: '1000', at: 430 },
  { name: '1800', at: 1230 },
  { name: 'landed', landing: true },
  { name: 'computer', viewport: COMPUTER, at: 1230 },
  { name: 'computer-landed', viewport: COMPUTER, landing: true },
  { name: 'late', at: 10_300 },
  { name: 'late-computer', viewport: COMPUTER, at: 10_300 },
  { name: 'out', at: 830, path: '/login', signedIn: false },
  { name: 'lesson', at: 830, path: '/signal-tower?open=koch' },
  { name: 'narrow', at: 1380, viewport: { width: 320, height: 640 } },
  { name: 'narrow-late', at: 10_300, viewport: { width: 320, height: 640 } },
  { name: 'narrow-large', at: 10_300, viewport: { width: 320, height: 640 }, text: 225 },
  { name: 'sideways', at: 1380, viewport: { width: 915, height: 412 } },
  { name: 'sideways-late', at: 10_300, viewport: { width: 915, height: 412 } },
  { name: 'still', at: 1380, still: true },
  { name: 'still-late', at: 10_300, still: true },
];

async function open(port: number, m: Moment): Promise<Page> {
  const context = await browser.newContext({
    viewport: m.viewport ?? PHONE,
    deviceScaleFactor: 2,
    ignoreHTTPSErrors: true,
    reducedMotion: m.still ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  page.on('console', (c) => {
    if (/Content Security|Refused/.test(c.text())) console.log('REFUSED', m.name, c.text());
  });
  if (m.signedIn !== false)
    await page.addInitScript((session) => {
      localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
      localStorage.setItem('waymark:first-page-closed', '1');
    }, fakeSession());
  // As film.ts sees it as the picture lands: no answer, letters or people yet.
  if (m.landing) {
    await page.route(/:54321\/|\/assets\/[^/]+\.json$/, () => {});
    await page.route(/\.woff2$/, (route) => route.abort());
  }
  await page.goto(`https://localhost:${port}${m.path ?? '/'}`, { waitUntil: 'commit' });
  return page;
}

for (const [i, sample] of SAMPLES.entries()) {
  stop.push(await serve(4450 + i, sample), await serve(4460 + i, sample, SCRIPT));
  for (const m of MOMENTS) {
    const page = await open(m.landing ? 4450 + i : 4460 + i, m);
    if (m.landing) {
      await page.locator('.city__stage .place-picture--in').waitFor();
      await page.waitForTimeout(900);
    } else {
      await page.locator('.opening').waitFor();
      await page.waitForTimeout(400);
      if (m.text)
        await page.evaluate((t) => (document.documentElement.style.fontSize = `${t}%`), m.text);
      await page.evaluate((at) => {
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = at;
        }
      }, m.at ?? 0);
    }
    await page.screenshot({ path: `${out}/${sample}-${m.name}.png` });
    await page.context().close();
  }
}

// The place of the picture and the signs, against the app's own, on many windows (px apart, worst).
const spots = (which: string[]) =>
  which.map((q) => {
    const r = document.querySelector(q)?.getBoundingClientRect();
    return r ? [r.x, r.y, r.width, r.height] : [];
  });
const SIGNS = ['arena', 'tower', 'caravanserai', 'house', 'board', 'market'];
const PAIRS: Record<string, [string[], string[]]> = {
  painting: [['.opening__view b'], ['.city__stage .place-picture']],
  skeleton: [
    [
      ...SIGNS.map((_, i) => `.opening__view s:nth-of-type(${i + 1})`),
      ...['.opening__next', '.opening__dock', '.opening u:nth-of-type(1)'],
    ],
    [
      ...SIGNS.map((id) => `.city__plaque--${id} .city__board`),
      ...['.square-next', '.city__dock', '.hud__player'],
    ],
  ],
};
for (const [sample, [ours, real]] of Object.entries(PAIRS))
  for (const [width, height, text] of [
    ...[
      [412, 915],
      [412, 839],
      [360, 640],
      [320, 640],
      [800, 1100],
    ],
    ...[
      [1440, 900],
      [1920, 1080],
      [1024, 768],
      [1280, 620],
      [412, 915, 169],
    ],
  ] as [number, number, number?][]) {
    const m = { name: 'place', viewport: { width, height } };
    const boxes: number[][][] = [];
    for (const [port, q] of [
      [4460, ours],
      [4450, real],
    ] as const) {
      const page = await open(port + SAMPLES.indexOf(sample), m);
      await page.locator(q[0] ?? '').waitFor({ state: 'attached' });
      if (text)
        await page.evaluate((t) => (document.documentElement.style.fontSize = `${t}%`), text);
      await page.locator(q.at(-1) ?? '').waitFor({ state: 'attached' });
      await page.waitForTimeout(700);
      boxes.push(await page.evaluate(spots, q));
      await page.context().close();
    }
    const off = (boxes[0] ?? []).map((b, i) =>
      Math.max(0, ...b.map((v, j) => Math.abs(v - (boxes[1]?.[i]?.[j] ?? NaN)))).toFixed(1),
    );
    console.log(`${sample} ${width}x${height}${text ? ` text ${text}%` : ''}: ${off.join(' ')}`);
  }

// What a sample adds to a first visit, gzipped, as tests/e2e/load-budget.spec.ts counts.
const size = (what: string | Uint8Array) => gzipSync(what).length;
for (const sample of SAMPLES)
  console.log(
    `${sample}: page +${size(pageOf(sample)) - size(pageOf('today'))} B, styles ${size(packedCss(stylesOf(sample)))} B`,
  );
await browser.close();
stop.forEach((s) => s());
process.exit(0);
