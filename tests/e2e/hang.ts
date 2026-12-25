// A test failed: did the page stop answering, and where is it stuck? Seen only on GitHub's
// runners (hud.spec.ts, the Notice Board), so CI says it itself (fixtures.ts).
import type { CDPSession, Page } from '@playwright/test';

type Frame = {
  functionName: string;
  url: string;
  location: { scriptId: string; lineNumber: number; columnNumber?: number };
};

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

/** The build is minified: the code around the spot says more than its line and column. */
async function code(
  page: CDPSession,
  { scriptId, lineNumber, columnNumber = 0 }: Frame['location'],
) {
  try {
    const got = await within(1000, page.send('Debugger.getScriptSource', { scriptId }));
    const line = got?.value.scriptSource.split('\n')[lineNumber] ?? '';
    return line.slice(Math.max(0, columnNumber - 80), columnNumber + 80);
  } catch (error) {
    return `(no source: ${String(error)})`;
  }
}

/** CPU seconds each renderer used in a second: the browser process answers when a page can't. */
async function renderers(browser: CDPSession, ms: number) {
  const read = async () => {
    const got = await within(ms, browser.send('SystemInfo.getProcessInfo'));
    return (got?.value.processInfo ?? []).filter((p) => p.type === 'renderer');
  };
  const before = await read();
  await new Promise((done) => setTimeout(done, 1000));
  return (await read()).map((p) => {
    const was = before.find((b) => b.id === p.id)?.cpuTime ?? 0;
    return `renderer ${p.id}: ${(p.cpuTime - was).toFixed(2)} s of CPU in the last second`;
  });
}

/**
 * Null if the page answers within `ms`; its error if it can't; else what can be told about why not. `page` is a CDP
 * session with the debugger enabled before the hang.
 */
export async function hangReport(
  target: Pick<Page, 'evaluate'>,
  page: CDPSession,
  browser: CDPSession | undefined,
  ms = 3000,
): Promise<string | null> {
  // An error is an answer too, but not a healthy one: a crashed page has to read unlike a frozen one.
  const answered = await within(
    ms,
    target
      .evaluate(() => 1)
      .then(
        () => null,
        (error: unknown) => `The page could not answer: ${String(error)}`,
      ),
  );
  if (answered) return answered.value;
  const lines = [`The page did not answer in ${ms / 1000} s.`];
  // Before the pause: a paused page uses no CPU, spinning or not.
  if (browser) {
    const cpu = renderers(browser, ms).catch((error: unknown) => [
      `no CPU figures: ${String(error)}`,
    ]);
    lines.push(...(await cpu));
  }
  const paused = new Promise<Frame[]>((done) =>
    page.once('Debugger.paused', (event) => done(event.callFrames)),
  );
  page
    .send('Debugger.pause')
    .catch((error: unknown) => lines.push(`pause failed: ${String(error)}`));
  const stack = await within(ms, paused);
  if (!stack) lines.push('stuck in native code: no JavaScript to pause');
  for (const frame of stack?.value.slice(0, 15) ?? []) {
    const { lineNumber, columnNumber = 0 } = frame.location;
    lines.push(
      `  at ${frame.functionName || '(anonymous)'} ${frame.url}:${lineNumber + 1}:${columnNumber + 1}`,
      `     ${await code(page, frame.location)}`,
    );
  }
  return lines.join('\n');
}
