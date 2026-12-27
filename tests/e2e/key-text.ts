import type { Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';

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
  let at = Date.now() + dit;
  for (const word of text.split(' ')) {
    for (const ch of word) {
      for (const el of codeFor(ch) ?? '') {
        await send('keyDown', at);
        at += el === '.' ? dit : dit * 3;
        await send('keyUp', at);
        at += dit;
      }
      at += dit * 2;
    }
    at += dit * 4;
  }
  await cdp.detach();
}
