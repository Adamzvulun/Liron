// DRAFT ONLY, never merged: what the frozen page waits for (#1174). A browser-wide trace, the
// kernel's view and gdb's stacks of every process of the browser, and the last calls the page made.
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { CDPSession, Page } from '@playwright/test';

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

const root = process.getuid?.() === 0;
const run = (cmd: string, args: string[], seconds: number) =>
  new Promise<string>((done) => {
    const all = ['timeout', '-k', '5', String(seconds), cmd, ...args];
    const [head, ...rest] = root ? all : ['sudo', '-n', ...all];
    execFile(head!, rest, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
      done(`${stdout}${error ? `\n(${cmd}: ${error.message.split('\n')[0]}) ${stderr}` : ''}`),
    );
  });

/** Playwright's globalSetup: gdb, once, before any test, on CI only. */
export default function installGdb() {
  if (!process.env.CI) return;
  try {
    execFileSync(
      'sh',
      [
        '-c',
        'command -v gdb || sudo apt-get install -y gdb || { sudo apt-get update && sudo apt-get install -y gdb; }',
      ],
      { stdio: 'inherit', timeout: 150_000 },
    );
  } catch (error) {
    console.log(`no gdb: ${String(error)}`);
  }
}

// ---------- what the page did last (base only) ----------

/** console.debug leaves a page even if it blocks on the very next line (checked). */
export async function watchCalls(page: Page): Promise<string[]> {
  const seen: string[] = [];
  page.on('console', (m) => {
    if (m.text().startsWith('call ')) seen.push(m.text());
  });
  await page.addInitScript(() => {
    const say = (what: string) => console.debug(`call ${performance.now().toFixed(1)} ${what}`);
    const wrap = (on: object, name: string, label: string, once = false) => {
      const real = (on as Record<string, (...a: unknown[]) => unknown>)[name]!;
      let told = false;
      (on as Record<string, unknown>)[name] = function (this: unknown, ...args: unknown[]) {
        if (once && told) return real.apply(this, args);
        told = true;
        say(`before ${label} ${typeof args[0] === 'string' ? args[0] : ''}`);
        const result = real.apply(this, args);
        say(`after ${label}`);
        return result;
      };
    };
    wrap(Storage.prototype, 'getItem', 'localStorage.getItem');
    wrap(Storage.prototype, 'setItem', 'localStorage.setItem');
    wrap(history, 'pushState', 'history.pushState');
    wrap(AudioContext.prototype, 'resume', 'AudioContext.resume');
    wrap(AudioScheduledSourceNode.prototype, 'start', 'first source.start', true);
    wrap(OscillatorNode.prototype, 'start', 'first oscillator.start', true);
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        say('before new AudioContext');
        super(options);
        say(`after new AudioContext ${this.state}`);
      }
    };
  });
  return seen;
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

const THREADS =
  /CrRendererMain|^Compositor|TileWorker|Audio|audio|ChildIOThread|VizCompositor|CrGpuMain|CrBrowserMain|Chrome_IOThread|MemoryInfra|ThreadPoolForeg/;

/** Per thread of the given processes: what is still open, then the last events. */
export function printTrace(events: Event[], pids: Map<number, string>) {
  if (!events.length) return;
  const names = new Map<string, string>();
  for (const e of events)
    if (e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, String(e.args?.name));
  const timed = events.filter((e) => e.ph !== 'M').sort((a, b) => a.ts - b.ts);
  const click = timed.findLast((e) => JSON.stringify(e.args ?? '').includes('freeze-click'))?.ts;
  const zero = click ?? timed.at(-1)?.ts ?? 0;
  console.log(
    `TRACE: ${events.length} events; times are ms from ${click ? 'the click' : 'the last event'}; ` +
      `the last is at ${(((timed.at(-1)?.ts ?? 0) - zero) / 1000).toFixed(1)}`,
  );
  const line = (e: Event) => {
    const args = e.args && Object.keys(e.args).length ? ` ${JSON.stringify(e.args)}` : '';
    const dur = e.dur === undefined ? '' : ` ${(e.dur / 1000).toFixed(2)}ms`;
    return `    ${((e.ts - zero) / 1000).toFixed(1)} ${e.ph} [${e.cat}] ${e.name}${dur}${args.slice(0, 200)}`;
  };
  for (const [pid, label] of pids) {
    const threads = new Map<number, Event[]>();
    for (const e of timed) {
      if (e.pid !== pid) continue;
      if (!threads.has(e.tid)) threads.set(e.tid, []);
      threads.get(e.tid)!.push(e);
    }
    console.log(`TRACE ${label} ${pid}: ${threads.size} threads with events`);
    const async = new Map<string, Event>();
    for (const [tid, list] of threads) {
      const thread = names.get(`${pid}:${tid}`) ?? '?';
      const open: Event[] = [];
      for (const e of list) {
        const key = `${e.cat}|${e.name}|${e.id ?? e.id2?.local ?? e.id2?.global}`;
        if (e.ph === 'B') open.push(e);
        else if (e.ph === 'E') open.pop();
        else if (e.ph === 'b') async.set(key, e);
        else if (e.ph === 'e') async.delete(key);
      }
      if (!open.length && !THREADS.test(thread)) continue;
      const main = /CrRendererMain|CrGpuMain|Audio|audio/.test(thread);
      console.log(`  thread ${thread} (${tid}): ${open.length} open`);
      for (const e of open) console.log(`  OPEN${line(e)}`);
      for (const e of list.slice(main ? -80 : -12)) console.log(line(e));
    }
    const pending = [...async.values()].slice(-30);
    console.log(`  ${async.size} async slices never ended; the last ${pending.length}:`);
    for (const e of pending) console.log(line(e));
  }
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

const PROC = `for t in /proc/$1/task/*; do echo "\${t##*/} $(cat $t/comm) $(grep ^State $t/status | cut -f2) wchan=$(cat $t/wchan) syscall=$(cat $t/syscall)"; done 2>&1
echo "-- code mappings"; grep -E 'r-xp.*(chrom|headless|libc[.]|libpthread)' /proc/$1/maps`;

export async function nativeDump(pid: number, label: string) {
  console.log(`PROC ${label} ${pid}\n${await run('sh', ['-c', PROC, 'sh', String(pid)], 15)}`);
  const stacks = await run(
    'gdb',
    [
      ...['-nx', '-batch', '-iex', 'set debuginfod enabled off', '-p', String(pid)],
      ...['-ex', 'set pagination off', '-ex', 'thread apply all bt 25'],
    ],
    60,
  );
  console.log(`GDB ${label} ${pid}\n${stacks.replace(/^\[New LWP .*\n/gm, '')}`);
}
