import type { CDPSession } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { hangReport } from './e2e/hang.ts';

const never = () => new Promise<never>(() => {});

/** A CDP session whose debugger pauses on `frames`, or never does. */
function debuggerWith(frames?: object[]) {
  let paused: (event: object) => void = () => {};
  return {
    once: (...args: [string, typeof paused]) => (paused = args[1]),
    send: async (method: string) => {
      if (method === 'Debugger.getScriptSource') return { scriptSource: 'x\nfor(;;){}' };
      if (frames) paused({ callFrames: frames });
      return {};
    },
  } as unknown as CDPSession;
}

describe('hangReport', () => {
  it('says nothing when the page answers', async () => {
    const page = { evaluate: async () => 1 as never };
    expect(await hangReport(page, debuggerWith(), undefined, 20)).toBeNull();
  });

  it('names the function and its code when the page is stuck in JavaScript', async () => {
    const frame = {
      functionName: 'spin',
      url: 'app.js',
      location: { scriptId: '1', lineNumber: 1, columnNumber: 0 },
    };
    const report = await hangReport({ evaluate: never }, debuggerWith([frame]), undefined, 20);
    expect(report).toContain('at spin app.js:2:1');
    expect(report).toContain('for(;;){}');
  });

  it('says so when there is no JavaScript to pause', async () => {
    const report = await hangReport({ evaluate: never }, debuggerWith(), undefined, 20);
    expect(report).toContain('stuck in native code');
  });

  it('reads each renderer’s CPU before it pauses the page', async () => {
    let cpu = 0;
    const calls: string[] = [];
    const browser = {
      send: async () => {
        calls.push('cpu');
        return { processInfo: [{ type: 'renderer', id: 7, cpuTime: cpu++ }] };
      },
    } as unknown as CDPSession;
    const page = debuggerWith();
    const send = page.send.bind(page);
    page.send = ((method: 'Debugger.pause') => (calls.push(method), send(method))) as typeof send;
    const report = await hangReport({ evaluate: never }, page, browser, 20);
    expect(calls).toEqual(['cpu', 'cpu', 'Debugger.pause']);
    expect(report).toContain('renderer 7: 1.00 s of CPU');
  });

  it('gives the error of a page that could not answer', async () => {
    const page = { evaluate: () => Promise.reject(new Error('Target crashed')) };
    expect(await hangReport(page, debuggerWith(), undefined, 20)).toContain('Target crashed');
  });

  it('keeps the stack when the CPU figures fail', async () => {
    const browser = { send: () => Promise.reject(new Error('gone')) } as unknown as CDPSession;
    const report = await hangReport({ evaluate: never }, debuggerWith(), browser, 20);
    expect(report).toContain('no CPU figures: Error: gone');
    expect(report).toContain('stuck in native code');
  });
});
