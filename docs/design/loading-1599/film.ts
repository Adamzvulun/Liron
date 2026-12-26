// The first visit on a slow phone, filmed: what stands on the screen, and when.
//   node --experimental-strip-types docs/design/loading-1599/film.ts OUT ROUNDS SAMPLE[@PATH[@out]]...
// "gate@/login@out" is a signed-out visit to the sign-in page.
// Pixel 7, CPU 4x, 1.6 Mbps, 150 ms (docs/process/CI.md, "On a slow phone"); needs a build in ./dist
// made with the end-to-end tests' VITE_SUPABASE_* values (scripts/perf-square.ts says which).
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, devices, type Browser } from '@playwright/test';
import { fakeSession } from '../../../tests/e2e/fake-supabase.ts';
import { database, serve } from './serve.ts';

// AGAIN=1 films the second visit of the same day instead, with what the first one kept.
// LINE="9 70" films a faster line instead (Mbps, ms).
const [mbps = 1.6, latency = 150] = (process.env.LINE ?? '').split(' ').filter(Boolean).map(Number);
const [out = '', rounds = '1', ...samples] = process.argv.slice(2);
if (!samples.length) throw new Error('Say where to put the film, how many rounds, and the samples');

async function visit(browser: Browser, port: number, path: string, out: boolean) {
  const context = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency,
    downloadThroughput: (mbps * 1e6) / 8,
    uploadThroughput: 0.75e6 / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(
    (session) => {
      if (session) localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
      localStorage.setItem('waymark:first-page-closed', '1');
      const w = window as unknown as { seen: Record<string, number> };
      w.seen = {};
      const mark = (name: string, there: unknown) => {
        if (there) w.seen[name] ??= Math.round(performance.now());
      };
      new MutationObserver(() => {
        mark('place', document.querySelector('.place-screen, .gate, form, .landing'));
        mark('gates line', document.querySelector('.app__loading'));
        mark('signs', document.querySelector('.city__plaque'));
        mark('square', document.querySelector('.city__stage .place-picture--in'));
        mark('next bar', document.querySelector('.square-next.is-in'));
      }).observe(document, { childList: true, subtree: true, attributeFilter: ['class'] });
    },
    out ? null : fakeSession(),
  );
  const frames: { at: number; data: string }[] = [];
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ at: (f.metadata.timestamp ?? 0) * 1000, data: f.data });
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
  if (process.env.AGAIN) {
    await page.goto(`https://localhost:${port}${path}`);
    await page.locator('.city__stage .place-picture--in').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(3000);
    await page.goto('about:blank');
    frames.length = 0;
  }
  await page.goto(`https://localhost:${port}${path}`, { waitUntil: 'commit' });
  if (path === '/' && !out)
    await page.locator('.city__stage .place-picture--in').waitFor({ timeout: 20_000 });
  await page.waitForTimeout(3500);
  const seen = await page.evaluate(() => ({
    origin: performance.timeOrigin,
    marks: {
      paint: Math.round(performance.getEntriesByName('first-paint')[0]?.startTime ?? 0),
      words: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0),
      ...(window as unknown as { seen: Record<string, number> }).seen,
    } as Record<string, number>,
    files: performance
      .getEntriesByType('resource')
      .map((r) => r as PerformanceResourceTiming)
      .map((r) => [r.name.split('/').pop(), Math.round(r.responseEnd), r.encodedBodySize]),
  }));
  await context.close();
  return { ...seen, frames };
}

const stop = [await database()];
const browser = await chromium.launch();
const all: Record<string, Record<string, number>[]> = {};
for (const [i, spec] of samples.entries())
  stop.push(await serve(4440 + i, spec.split('@')[0] ?? ''));
// In turns, so a slow minute falls on every sample.
for (let round = 0; round < Number(rounds); round++)
  for (const [i, spec] of samples.entries()) {
    const [, path = '/', out_] = spec.split('@');
    const { origin, marks, files, frames } = await visit(browser, 4440 + i, path, out_ === 'out');
    const sample = spec.replace(/\W+/g, '-');
    (all[sample] ??= []).push(marks);
    if (round) continue;
    mkdirSync(`${out}/${sample}`, { recursive: true });
    for (let t = 200; t <= 5000; t += 200) {
      const frame = frames.findLast((f) => f.at - origin <= t);
      if (frame)
        writeFileSync(`${out}/${sample}/${String(t).padStart(4, '0')}.jpg`, frame.data, 'base64');
    }
    writeFileSync(`${out}/${sample}/files.json`, JSON.stringify(files, null, 1));
  }
for (const [sample, marks] of Object.entries(all)) {
  const names = [...new Set(marks.flatMap((m) => Object.keys(m)))];
  const middle = (n: string) => {
    const v = marks.map((m) => m[n] ?? NaN).sort((a, b) => a - b);
    return `${n} ${v[Math.floor(v.length / 2)]} (${v[0]}-${v.at(-1)})`;
  };
  console.log(`${sample}: ${names.map(middle).join(', ')}`);
}
await browser.close();
stop.forEach((s) => s());
process.exit(0);
