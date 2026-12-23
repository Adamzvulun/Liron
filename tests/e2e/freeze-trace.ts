// DRAFT ONLY, never merged: which browser doesn't freeze (#1174). A browser-wide trace, read only
// after a freeze.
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

/** The freeze we know: a commit that never returns, behind a tree that never activated. */
export function signature(events: Event[]) {
  const trees = new Set<string>();
  for (const e of events) {
    if (e.name !== 'PendingTree:waiting') continue;
    const key = `${e.pid} ${e.id ?? e.id2?.local ?? e.id2?.global}`;
    if (e.ph === 'b') trees.add(key);
    else if (e.ph === 'e') trees.delete(key);
  }
  return {
    commit: events.some((e) => e.name === 'LayerTreeHost::WaitForCommitCompletion' && e.ph === 'B'),
    pendingTree: trees.size > 0,
  };
}
