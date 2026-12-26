// Stills of the five samples over the real app, each held at its moment, for sheet.ts.
//   node --experimental-strip-types docs/design/loading-1599/round2/shoot.ts OUT [SAMPLE,…] [MOMENT,…]
// The times are film.ts's. "arrives" is halfway through the way out, over the app's real square.
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { fakeSession } from '../../../../tests/e2e/fake-supabase.ts';
import { database, ROUND2, ROUND3, serve } from '../serve.ts';

const [out = '', only = '', moments = ''] = process.argv.slice(2);
if (!out) throw new Error('Say where to put the stills');
mkdirSync(out, { recursive: true });
const PHONE = { width: 412, height: 915 };
const COMPUTER = { width: 1440, height: 900 };
const NARROW = { width: 320, height: 640 };
const SIDEWAYS = { width: 915, height: 412 };
const SAMPLES = Object.keys({ ...ROUND2, ...ROUND3 }).filter((s) => !only || only.split(',').includes(s));

type Moment = {
  viewport?: { width: number; height: number };
  /** ms since the opening was painted. */
  at?: number;
  /** ms into the way out. */
  leaving?: number;
  path?: string;
  signedOut?: boolean;
  still?: boolean;
  text?: number;
  /** Opened before today (round 3). */
  again?: boolean;
};
const MOMENTS: Record<string, Moment> = {
  early: { at: 350 },
  mid: { at: 1200 },
  arrives: { at: 1750, leaving: 200 },
  square: { at: 1750, leaving: 400 },
  computer: { viewport: COMPUTER, at: 1200 },
  'computer-arrives': { viewport: COMPUTER, at: 1750, leaving: 200 },
  'computer-square': { viewport: COMPUTER, at: 1750, leaving: 400 },
  late: { at: 10_300 },
  'late-computer': { viewport: COMPUTER, at: 10_300 },
  'sign-in': { at: 1200, path: '/login', signedOut: true },
  lesson: { at: 1200, path: '/signal-tower?open=koch' },
  narrow: { viewport: NARROW, at: 1200 },
  'narrow-late-large': { viewport: NARROW, at: 10_300, text: 225 },
  sideways: { viewport: SIDEWAYS, at: 1200 },
  tablet: { viewport: { width: 800, height: 1100 }, at: 1200 },
  still: { at: 1200, still: true },
  soon: { at: 750 },
  leaves: { at: 1750, leaving: 90 },
  long: { at: 6000 },
  again: { at: 250, again: true },
  'again-arrives': { at: 250, leaving: 90, again: true },
  'computer-soon': { viewport: COMPUTER, at: 600 },
};

const stop = [await database()];
const browser = await chromium.launch();

async function open(port: number, m: Moment): Promise<Page> {
  const context = await browser.newContext({
    viewport: m.viewport ?? PHONE,
    deviceScaleFactor: 2,
    ignoreHTTPSErrors: true,
    reducedMotion: m.still ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  page.on('console', (c) => {
    if (/Content Security|Refused/.test(c.text())) console.log('REFUSED', c.text());
  });
  if (!m.signedOut)
    await page.addInitScript((session) => {
      localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
      localStorage.setItem('waymark:first-page-closed', '1');
    }, fakeSession());
  if (m.again)
    await page.addInitScript(() =>
      localStorage.setItem('waymark:opened', new Date().toDateString()),
    );
  // As film.ts sees it as the picture lands: no answer, letters or people yet.
  if (m.leaving !== undefined) {
    await page.route(/:54321\/|\/assets\/[^/]+\.json$/, () => {});
    await page.route(/\.woff2$/, (route) => route.abort());
    // Held where it is until the still is taken.
    await page.addInitScript(() => {
      const hold = () => {
        const s = new CSSStyleSheet();
        s.replaceSync(
          '.opening, .opening * { animation-play-state: paused !important; transition: none !important; visibility: visible } .city__stage { animation-play-state: paused !important } .opening .opening__late { visibility: hidden }',
        );
        document.adoptedStyleSheets = [s];
      };
      document.addEventListener('DOMContentLoaded', hold);
    });
  }
  await page.goto(`https://localhost:${port}${m.path ?? '/'}`, { waitUntil: 'commit' });
  return page;
}

for (const [i, sample] of SAMPLES.entries()) {
  stop.push(await serve(4470 + i, sample), await serve(4480 + i, sample, /\/main-.*\.js$/));
  for (const [name, m] of Object.entries(MOMENTS)) {
    if (moments && !moments.split(',').includes(name)) continue;
    const page = await open((m.leaving === undefined ? 4480 : 4470) + i, m);
    if (m.leaving !== undefined) {
      await page.locator('.city__stage .place-picture--in').waitFor();
      await page.waitForTimeout(500);
    } else {
      await page.locator('.opening').waitFor();
      await page.waitForTimeout(400);
    }
    if (m.text)
      await page.evaluate((t) => (document.documentElement.style.fontSize = `${t}%`), m.text);
    await page.evaluate(
      ({ at = 0, leaving }) => {
        const OUT = /^(opening-out|gate-swing|gate-through|gate-step|paint-runs|square-nears|compass-lands|compass-north)$/;
        for (const a of document.getAnimations()) {
          const el = (a.effect as KeyframeEffect).target;
          if (!el?.closest('.opening, .city__stage')) continue;
          a.pause();
          const isOut = OUT.test((a as CSSAnimation).animationName);
          a.currentTime = isOut ? (leaving ?? 0) : at;
        }
      },
      { at: m.at, leaving: m.leaving },
    );
    await page.screenshot({ path: `${out}/${sample}-${name}.png` });
    await page.context().close();
  }
}
await browser.close();
stop.forEach((s) => s());
process.exit(0);
