// DRAFT ONLY, never merged: what the frozen page waits for (#1174). A browser-wide trace.
import { readFileSync } from 'node:fs';
import type { CDPSession } from '@playwright/test';

/** The promise's value, or null after `ms` without one. */
export async function within<T>(ms: number, promise: Promise<T>): Promise<{ value: T } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.then((value) => ({ value })),
      new Promise<null>((done) => (timer = setTimeout(() => done(null), ms))),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// ---------- which screen is up ----------

/** Marks in the trace when each screen on the path first shows, and two frames after. */
export function markScreens() {
  const screens = {
    board: '.hall-backdrop[data-hall="board"]',
    'lamps (Lighting the lamps)': '.lesson__loading',
    'tower room': '.tower__stage',
  };
  const up = new Set<string>();
  new MutationObserver(() => {
    for (const [name, selector] of Object.entries(screens)) {
      if (!!document.querySelector(selector) === up.has(name)) continue;
      const what = up.has(name) ? 'gone' : 'up';
      if (up.has(name)) up.delete(name);
      else up.add(name);
      performance.mark(`dom ${name} ${what}`);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => performance.mark(`dom ${name} ${what} +2 frames`)),
      );
    }
  }).observe(document, { childList: true, subtree: true });
}

// ---------- the browser-wide trace ----------

const CATEGORIES = [
  'toplevel',
  'toplevel.flow',
  'ipc',
  'mojom',
  'cc',
  'blink',
  'blink.user_timing',
  'viz',
  'gpu',
  'audio',
  'media',
  'webaudio',
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-cc.debug.scheduler',
];

export async function startTrace(browser: CDPSession) {
  await browser.send('Tracing.start', {
    traceConfig: {
      recordMode: 'recordContinuously',
      traceBufferSizeInKb: 60_000,
      includedCategories: CATEGORIES,
    },
    transferMode: 'ReturnAsStream',
  });
}

type Event = {
  name: string;
  cat: string;
  ph: string;
  pid: number;
  tid: number;
  ts: number;
  dur?: number;
  id?: string;
  id2?: { local?: string; global?: string };
  args?: Record<string, unknown>;
};

/** Ends the trace. `keep` false: thrown away unread. */
export async function endTrace(browser: CDPSession, keep: boolean): Promise<Event[]> {
  const complete = new Promise<{ stream?: string; dataLossOccurred: boolean }>((done) =>
    browser.once('Tracing.tracingComplete', done),
  );
  await browser.send('Tracing.end');
  const got = await within(30_000, complete);
  const stream = got?.value.stream;
  if (!stream) {
    console.log('TRACE: nothing arrived in 30 s');
    return [];
  }
  let json = '';
  if (keep) {
    if (got.value.dataLossOccurred) console.log('TRACE: the ring buffer wrapped (old events lost)');
    for (;;) {
      const part = await within(10_000, browser.send('IO.read', { handle: stream, size: 1 << 20 }));
      if (!part) {
        console.log(`TRACE: the stream stopped after ${json.length} bytes`);
        break;
      }
      json += part.value.base64Encoded
        ? Buffer.from(part.value.data, 'base64').toString()
        : part.value.data;
      if (part.value.eof) break;
    }
  }
  await browser.send('IO.close', { handle: stream });
  if (!keep) return [];
  try {
    const parsed = JSON.parse(json) as Event[] | { traceEvents: Event[] };
    return Array.isArray(parsed) ? parsed : parsed.traceEvents;
  } catch (error) {
    console.log(`TRACE: ${json.length} bytes that don't parse: ${String(error)}`);
    return [];
  }
}

/**
 * The stuck renderer: when each screen showed and each frame was committed and drawn, what is
 * still open, then every compositor and raster event of the second after the stuck frame began.
 */
export function printTrace(events: Event[], pids: Map<number, string>) {
  if (!events.length) return;
  const names = new Map<string, string>();
  for (const e of events)
    if (e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, String(e.args?.name));
  const timed = events.filter((e) => e.ph !== 'M').sort((a, b) => a.ts - b.ts);
  const click = timed.findLast((e) => JSON.stringify(e.args ?? '').includes('freeze-click'))?.ts;
  const zero = click ?? 0;
  const ms = (e: Event) => ((e.ts - zero) / 1000).toFixed(1);
  const line = (e: Event, length = 300) => {
    const args = e.args && Object.keys(e.args).length ? ` ${JSON.stringify(e.args)}` : '';
    return `    ${ms(e)} ${e.ph} [${names.get(`${e.pid}:${e.tid}`) ?? e.tid}] ${e.name}${args.slice(0, length)}`;
  };
  const stuck = timed.findLast((e) => e.name === 'LayerTreeHost::WaitForCommitCompletion');
  const renderer = stuck?.pid ?? [...pids].find(([, label]) => label === 'renderer')?.[0];
  console.log(`TRACE: ${events.length} events; times are ms from the click; renderer ${renderer}`);
  const own = timed.filter((e) => e.pid === renderer);

  console.log('FRAMES: screens, commits and pending trees, click to 1 s');
  for (const e of own)
    if (
      e.ts >= zero - 50_000 &&
      e.ts < zero + 1_000_000 &&
      /^dom |WaitForCommitCompletion|^PendingTree:waiting$|^ScheduledTasks$|ReadyToActivate$|ActivateSyncTree$/.test(
        e.name,
      ) &&
      e.ph !== 'f' &&
      e.ph !== 's'
    )
      console.log(line(e, 80));

  // Slices begun and never ended: B without E per thread, b without e per id.
  const open = new Map<number, Event[]>();
  const pending = new Map<string, Event>();
  for (const e of own) {
    const key = `${e.cat}|${e.name}|${e.id ?? e.id2?.local ?? e.id2?.global}`;
    if (e.ph === 'B') open.set(e.tid, [...(open.get(e.tid) ?? []), e]);
    else if (e.ph === 'E') open.get(e.tid)?.pop();
    else if (e.ph === 'b') pending.set(key, e);
    else if (e.ph === 'e') pending.delete(key);
  }
  console.log('OPEN');
  for (const [tid, list] of open)
    if (!/Perfetto/.test(names.get(`${renderer}:${tid}`) ?? ''))
      for (const e of list) console.log(line(e));
  console.log('NEVER ENDED');
  for (const e of pending.values()) console.log(line(e));

  const tree = [...pending.values()].find((e) => e.name === 'PendingTree:waiting');
  const from = (tree?.ts ?? stuck?.ts ?? zero) - 5000;
  const work = own.filter(
    (e) =>
      e.ts >= from &&
      e.ts < from + 1_000_000 &&
      /^Compositor|TileWorker|ThreadPool/.test(names.get(`${renderer}:${e.tid}`) ?? '') &&
      !/toplevel|mojom|ipc|wakeup/.test(e.cat) &&
      !'sf'.includes(e.ph),
  );
  console.log(
    `WORK: ${work.length} compositor and worker events from ${((from - zero) / 1000).toFixed(1)} ms`,
  );
  // A run of the same event on one thread is one line with its count.
  let lines = 0;
  for (let i = 0, n = 1; i < work.length && lines < 700; i += n, lines++) {
    const first = work[i];
    if (!first) break;
    for (n = 1; work[i + n]?.name === first.name && work[i + n]?.tid === first.tid; n++);
    console.log(`${line(first, 400)}${n > 1 ? ` (x${n})` : ''}`);
  }
  // Which tiles and pictures were drawn or decoded, against the number scheduled.
  console.log('TASKS: from the stuck tree on, by name');
  const counts = new Map<string, number>();
  for (const e of work)
    if (
      /RunTask$|RasterTask|DecodeTask|ScheduleTasks|InsertNodeForTask|DidFinishRunning|CheckForCompleted|NotifyTileStateChanged|ReadyToActivate/.test(
        e.name,
      )
    )
      counts.set(e.name.slice(0, 80), (counts.get(e.name.slice(0, 80)) ?? 0) + 1);
  for (const [name, n] of counts) console.log(`    ${n} ${name}`);
  console.log('PICTURES: every image or filter the renderer painted or decoded since the click');
  for (const e of own)
    if (
      e.ts >= zero &&
      /Decode Image|ImageDecodeTask|DecodeImageInTask|PaintImage|Filter/.test(e.name)
    )
      console.log(line(e, 250));
}

// ---------- the native side ----------

/** The browser's processes: it answers when a page can't. */
export async function processes(browser: CDPSession): Promise<Map<number, string>> {
  const got = await within(3000, browser.send('SystemInfo.getProcessInfo'));
  return new Map(
    (got?.value.processInfo ?? []).map((p) => {
      let sub = '';
      try {
        sub =
          /--utility-sub-type=([^\0 ]+)/.exec(readFileSync(`/proc/${p.id}/cmdline`, 'utf8'))?.[1] ??
          '';
      } catch (error) {
        sub = `(${String(error)})`;
      }
      return [p.id, `${p.type} ${sub}`.trim()];
    }),
  );
}
