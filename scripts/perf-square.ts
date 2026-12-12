/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-non-null-assertion -- a probe over untyped trace JSON */
// The square on a throttled phone (docs/research/square-phone-perf-2026-12.md, #786, #806).
// Run: VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e npm run build
//      node --experimental-strip-types scripts/perf-square.ts [runs]
// Builds nothing itself: it serves ./dist with `vite preview`, loads `/` signed in against the
// fake Supabase of the e2e tests (Pixel 7, CPU 4x slower), idles 5 s and prints, per run, the
// long tasks, the longest main-thread task, `city:paint`, and the layout tasks that script forced.
import { spawn } from 'node:child_process';
import { chromium, devices } from 'playwright';
import { signedIn } from '../tests/e2e/fake-supabase.ts';

const PORT = 4174;
const runs = Number(process.argv[2] ?? 3);
const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore',
});
const ms = (us: number) => Math.round(us / 1000);

type Ev = { name: string; ph: string; dur?: number; ts: number; tid: number; args?: any };

async function run(browser: import('playwright').Browser) {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await signedIn(page);
  await page.addInitScript(() => {
    const w = window as any;
    w.longs = [];
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => w.longs.push(Math.round(e.duration))),
    ).observe({
      type: 'longtask',
    });
  });
  await browser.startTracing(page, {
    categories: [
      'devtools.timeline',
      'disabled-by-default-devtools.timeline.stack',
      'v8.execute',
      'disabled-by-default-devtools.timeline',
    ],
  });
  const t0 = Date.now();
  await page.goto(`http://localhost:${PORT}/`);
  await page.locator('a.city__place').first().waitFor();
  const drawn = Date.now() - t0;
  await page.waitForTimeout(5000);
  const events: Ev[] = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
  const longs: number[] = await page.evaluate(() => (window as any).longs);
  const paint: number = await page.evaluate(() =>
    Math.round(performance.getEntriesByName('city:paint').at(0)?.duration ?? -1),
  );
  await context.close();
  // The renderer's main thread is the one that ran the most tasks.
  if (process.env.DUMP) console.log([...new Set(events.map((e) => e.name + ':' + e.ph))].join(' '));
  const tasks = events.filter((e) => e.name === 'RunTask' && e.ph === 'X' && e.dur);
  const mainTid = events.find((e) => e.name === 'EvaluateScript')!.tid;
  const main = tasks.filter((e) => e.tid === mainTid);
  // Exclusive time per event name inside one task: its time minus its children's (a stack walk).
  const breakdown = (task: Ev) => {
    const own: Record<string, number> = {};
    const open: Ev[] = [];
    const inTask = events
      .filter(
        (e) =>
          e.tid === task.tid &&
          e.ph === 'X' &&
          e.dur &&
          e.ts >= task.ts &&
          e.ts + e.dur <= task.ts + task.dur!,
      )
      .sort((x, y) => x.ts - y.ts || y.dur! - x.dur!);
    for (const e of inTask) {
      while (open.length && open.at(-1)!.ts + open.at(-1)!.dur! <= e.ts) open.pop();
      own[e.name] = (own[e.name] ?? 0) + e.dur!;
      if (open.length) own[open.at(-1)!.name]! -= e.dur!;
      open.push(e);
    }
    return Object.entries(own)
      .map(([k, v]) => [k, ms(v)] as const)
      .filter(([, v]) => v >= 8)
      .sort((x, y) => y[1] - x[1]);
  };
  const top = [...main].sort((x, y) => y.dur! - x.dur!).slice(0, 2);
  const longest = top[0]!;
  const layouts = events.filter((e) => e.name === 'Layout' && e.ph === 'X' && e.tid === mainTid);
  const widest = layouts.reduce((a, b) => ((b.dur ?? 0) > (a.dur ?? 0) ? b : a), layouts[0]!);
  const forced = (e: Ev) => !!e.args?.beginData?.stackTrace?.length;
  console.log(
    JSON.stringify({
      drawnMs: drawn,
      longTasks: longs,
      startupTaskMs: ms(longest.dur!),
      cityPaintMs: paint,
      tasks: top.map((t) => ({ ms: ms(t.dur!), ownTimeByEvent: Object.fromEntries(breakdown(t)) })),
      widestLayoutMs: ms(widest?.dur ?? 0),
      widestLayoutForcedByScript: widest ? forced(widest) : null,
      widestLayoutFrame: widest?.args?.beginData?.stackTrace?.[0],
      layoutsOver10ms: layouts.filter((e) => e.dur! > 10_000).map((e) => [ms(e.dur!), forced(e)]),
    }),
  );
}

try {
  await new Promise((r) => setTimeout(r, 2500));
  const browser = await chromium.launch();
  for (let i = 0; i < runs; i++) await run(browser);
  await browser.close();
} finally {
  preview.kill();
}
