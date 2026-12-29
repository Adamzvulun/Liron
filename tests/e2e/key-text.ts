import type { Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';

/** The key’s edges for `text` with a dot of `dit` ms: each one’s type and its time, from 0. */
function edges(text: string, dit: number) {
  const out: ['keydown' | 'keyup', number][] = [];
  let at = 0;
  for (const word of text.split(' ')) {
    for (const ch of word) {
      for (const el of codeFor(ch) ?? '') {
        out.push(['keydown', at]);
        at += el === '.' ? dit : dit * 3;
        out.push(['keyup', at]);
        at += dit;
      }
      at += dit * 2;
    }
    at += dit * 4;
  }
  return out;
}

/**
 * Keys `text` on the space bar at 20 wpm: a dot of 60 ms. Each press and release is stamped with
 * its time on an exact schedule (the keyer reads `event.timeStamp`), and sent once that time has
 * come. Playwright's own keyboard waits for the page to take each key, so a busy moment on the
 * page stretched a dot into a dash and the reply read wrong (2026-11-22, twice at 22.8 s).
 */
export async function keyText(page: Page, text: string) {
  const dit = 60;
  const cdp = await page.context().newCDPSession(page);
  const send = async (type: 'keyDown' | 'keyUp', at: number) => {
    const wait = at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      ...(type === 'keyDown' ? { text: ' ' } : {}),
      timestamp: at / 1000,
    });
  };
  const start = Date.now() + dit;
  for (const [type, at] of edges(text, dit))
    await send(type === 'keydown' ? 'keyDown' : 'keyUp', start + at);
  await cdp.detach();
}

/**
 * Keys `text` on the space bar all at once, with a dot of exactly `dit` ms: the events are made
 * in the page and each carries the time a hand would have given it (the keyer reads
 * `event.timeStamp`), ending a second ago. For lengths a millisecond matters in (#1703).
 */
export async function keyExact(page: Page, text: string, dit: number) {
  await page.evaluate(
    (keys) => {
      const start = performance.now() - (keys.at(-1)?.[1] ?? 0) - 1_000;
      for (const [type, at] of keys) {
        const event = new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true });
        Object.defineProperty(event, 'timeStamp', { value: start + at });
        window.dispatchEvent(event);
      }
    },
    edges(text, dit),
  );
}
