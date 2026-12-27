import type { Page } from '@playwright/test';

/**
 * A clock that can be moved on, for what times a straight key (#1574): `page.clock` fakes
 * `performance.now` but not an event's own `timeStamp`, and the key compares the two. This moves
 * both (and a frame's time), and leaves timers real. Before the page is opened.
 */
export const movableClock = (page: Page) =>
  page.addInitScript(() => {
    let ahead = 0;
    const now = performance.now.bind(performance);
    performance.now = () => now() + ahead;
    const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp')?.get;
    Object.defineProperty(Event.prototype, 'timeStamp', {
      configurable: true,
      get(this: Event) {
        return (stamp?.call(this) as number) + ahead;
      },
    });
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => frame((t) => draw(t + ahead));
    Object.assign(window, { moveClock: (ms: number) => void (ahead += ms) });
  });

/** Time passes, all at once; the next frame has been drawn. */
export const moveClock = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    (window as unknown as { moveClock: (ms: number) => void }).moveClock(ms);
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, ms);
