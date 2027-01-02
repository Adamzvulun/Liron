import { basename } from 'node:path';
import { test as base, expect, type CDPSession, type Locator, type Page } from '@playwright/test';
import { safari } from './engine.ts';
import { hangReport } from './hang.ts';
import { forgetRequests, openReport, watchRequests } from './open-requests.ts';
import { PAINTED_SPECS } from './painted.ts';

/**
 * Every spec imports `test` from here, so a page that crashes fails its test even when the
 * screen still looks right: an uncaught error, or a screen or place an error boundary had to
 * catch (src/core/ErrorBoundary.tsx). Before this, a crash on a path no assertion looked at
 * went unseen (review, 2026-11-19).
 *
 * `fakeSupabase` watches each page it sets up, the extra pages of two-player tests included.
 * A test that breaks something on purpose says so with `expectCrash()`.
 */
const CAUGHT = /^Waymark (screen failed|place failed|extra failed|: showing an award failed)/;

let crashes: string[] = [];
let expected = false;

export function watchForCrashes(page: Page) {
  watchRequests(page);
  page.on('pageerror', (e) => crashes.push(`uncaught: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && CAUGHT.test(m.text())) crashes.push(m.text());
  });
}

/** This test makes the page crash on purpose; don't fail it for that. */
export function expectCrash() {
  expected = true;
}

// Only its pixels: the drawing's element, board, taps and way out run as ever (before #1599 these
// tests had no drawing at all). Painted in software, it slowed the suite by over a tenth.
const UNPAINTED = `(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('.opening__view, .opening__wood, .opening__name { display: none !important }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
})()`;

export const test = base.extend<{
  paintOpening: boolean;
  openingPaint: undefined;
  noCrashes: undefined;
  hangWatch: undefined;
}>({
  // Keep first: teardown runs in reverse, so this one reads the crashes after the page has closed.
  noCrashes: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this.
    async ({}, use) => {
      crashes = [];
      expected = false;
      forgetRequests();
      await use(undefined);
      if (!expected) expect(crashes, 'the page crashed').toEqual([]);
    },
    { auto: true },
  ],
  // On CI, a failed test whose page stopped answering prints where it is stuck (hang.ts). The
  // debugger slows JavaScript a little, so not on the tests that time it.
  // Needing `page` gives every test a blank one; pages of a test's own contexts aren't watched.
  hangWatch: [
    async ({ page }, use, testInfo) => {
      watchRequests(page);
      let cdp: CDPSession | undefined;
      // Chromium only: on Safari's engine every test would log that it is off.
      if (process.env.CI && !safari && !testInfo.tags.includes('@timing')) {
        try {
          cdp = await page.context().newCDPSession(page);
          await cdp.send('Debugger.enable');
        } catch (error) {
          console.log(`hang watch off: ${String(error)}`);
        }
      }
      await use(undefined);
      // What a failed test's pages were still waiting for (open-requests.ts).
      if (testInfo.status !== testInfo.expectedStatus)
        console.log(await openReport(testInfo.title));
      if (!cdp || testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
      try {
        // Only for the CPU figures: without it the stack is still printed.
        const browser = await page
          .context()
          .browser()
          ?.newBrowserCDPSession()
          .catch((error: unknown) => void console.log(`no CPU figures: ${String(error)}`));
        const report = await hangReport(page, cdp, browser ?? undefined);
        if (report) console.log(`HANG in "${testInfo.title}"\n${report}`);
      } catch (error) {
        console.log(`hang watch failed: ${String(error)}`);
      }
    },
    { auto: true },
  ],
  paintOpening: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this.
    async ({}, use, testInfo) => {
      await use(PAINTED_SPECS.includes(basename(testInfo.file, '.spec.ts')));
    },
    { option: true },
  ],
  openingPaint: [
    async ({ paintOpening, browser, context }, use) => {
      if (paintOpening) return use(undefined);
      await context.addInitScript(UNPAINTED);
      // A test's own contexts too: a second player's, and `browser.newPage()`.
      const own = browser.newContext;
      browser.newContext = async (options) => {
        const made = await own.call(browser, options);
        await made.addInitScript(UNPAINTED);
        return made;
      };
      await use(undefined);
      browser.newContext = own;
    },
    { auto: true },
  ],
});

export { expect };

/** A press on a button of Nour’s welcome, and the pause in which a second press does nothing. */
export async function press(button: import('@playwright/test').Locator) {
  await button.click();
  await button.page().waitForTimeout(600);
}

/**
 * Plays out a `?run=short` Recognition round (10 s of the page's own timers) without sitting
 * through it. `page.clock.install()` comes before the page is opened.
 */
export const roundOver = (page: Page) => page.clock.runFor(11_000);

/**
 * For a page that is open, after `page.clock.install()`. What it returns waits until the page has
 * set a timer of `ms`: the clock moved before that, the wait is lost (#1864). A request the server
 * has counted may not be answered yet.
 */
export async function watchTimers(page: Page) {
  await page.evaluate(() => {
    const set = window.setTimeout.bind(window);
    const waits: unknown[] = [];
    Object.assign(window, {
      waits,
      setTimeout: (run: TimerHandler, ms?: number, ...args: unknown[]) => {
        waits.push(ms);
        return set(run, ms, ...args);
      },
    });
  });
  return (ms: number) =>
    expect
      .poll(() => page.evaluate(() => (window as never as { waits: number[] }).waits))
      .toContain(ms);
}

/**
 * A line of Morse ends `seconds` after it is asked for, however long it is: every tone is still
 * scheduled, and the app hears the end the way it does a real one. Before the page is opened, and
 * only where the spec isn’t about the listening. A whole line is sat through in morse-lesson.spec.ts
 * (a run).
 */
export const lineEndsSoon = (page: Page, seconds: number) =>
  page.addInitScript((seconds) => {
    const stop = OscillatorNode.prototype.stop;
    OscillatorNode.prototype.stop = function () {
      stop.call(this, this.context.currentTime + seconds);
    };
  }, seconds);

/**
 * A release took these files away while the tab was open (#990): they are 404s until the page is
 * loaded a second time. Says how often the page has loaded and how many files were missed.
 */
export async function removedByRelease(page: Page, files: string | RegExp) {
  const seen = { loads: 0, missed: 0 };
  page.on('request', (r) => {
    if (r.isNavigationRequest()) seen.loads++;
  });
  await page.route(files, async (route) => {
    if (seen.loads > 1) return route.continue();
    await route.fulfill({ status: 404, body: 'Not found' });
    seen.missed++;
  });
  return seen;
}

/** A player’s pause: a tap on the spot just tapped within half a second is a double tap’s second (#1194). */
export async function pastDoubleTap(page: Page) {
  const then = await page.evaluate(() => performance.now());
  await page.waitForFunction((t) => performance.now() - t > 500, then);
}

/**
 * Before axe: a window or a picture still fading in is read half see-through. Waits for the
 * animations running now; endless and scroll-driven ones never end.
 */
export const fadesDone = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.playState === 'running' &&
            a.timeline === document.timeline &&
            a.effect?.getComputedTiming().endTime !== Infinity,
        )
        // Cancelled, as by its element leaving, is ended too.
        .map((a) => a.finished.catch(() => null)),
    ),
  );

/**
 * For a page about to lose its account (#1445): the sign-in screens' file fails once, and the trip
 * to `/` is held until the page has had the chance to ask for it. `drawn()` is every sign-in form
 * and error screen that was ever in the page, however briefly. Call it on the page, off `/`.
 */
export async function leaving(page: Page) {
  const from = page.url();
  await page.evaluate(() => {
    const look = () => {
      for (const h of document.querySelectorAll('h1, h2'))
        if (/^(Sign in|Something went wrong)/.test(h.textContent))
          sessionStorage.setItem('e2e-drawn', h.textContent);
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
  });
  let missed = 0;
  await page.route('**/assets/AuthScreens-*.js', (route) =>
    page.url() === from && !missed++ ? route.abort() : route.fallback(),
  );
  // What the page does about a missing file is to reload: the trip waits for that to be asked.
  const reloaded = page.waitForRequest((r) => r.isNavigationRequest() && r.url() === from);
  reloaded.catch(() => {}); // never asked, when the file never was
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      if (missed) await reloaded;
      // Dropped already where the reload took the page's place.
      await route.fallback().catch((e: unknown) => console.log(`trip dropped: ${String(e)}`));
    },
    { times: 1 },
  );
  return { drawn: () => page.evaluate(() => sessionStorage.getItem('e2e-drawn')) };
}

/**
 * A double tap whose first changes the screen: a tap on `first`, and as soon as a button named
 * `second` is drawn, the other tap, at the same spot, on it. The second is made in the page, so
 * that no round trip outlasts the double tap. Says whether it was made.
 */
export async function doubleTapOnto(page: Page, first: Locator, second: string) {
  await first.scrollIntoViewIfNeeded();
  const box = await first.boundingBox();
  if (!box) throw new Error('the first button is not drawn');
  const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  await page.evaluate(
    ({ at, second }) => {
      const tapped = window as unknown as { secondTap?: boolean };
      tapped.secondTap = false;
      const seen = new MutationObserver(() => {
        const button = [...document.querySelectorAll('button')].find(
          (b) => (b.getAttribute('aria-label') ?? b.textContent) === second,
        );
        if (!button) return;
        seen.disconnect();
        const tap = { ...at, bubbles: true, cancelable: true, detail: 1 };
        button.dispatchEvent(new MouseEvent('mousedown', tap));
        button.dispatchEvent(new MouseEvent('click', tap));
        tapped.secondTap = true;
      });
      seen.observe(document.body, { subtree: true, childList: true });
    },
    { at, second },
  );
  await page.mouse.click(at.clientX, at.clientY);
  await page.waitForFunction(() => (window as unknown as { secondTap?: boolean }).secondTap);
}

/** A tap on a building of the square. */
export async function enter(
  page: Page,
  place: 'Your House' | 'Market' | 'Signal Tower' | 'Caravanserai',
) {
  // An upright view hides a sign that isn't wholly in it (#1011): bring it in first.
  await page
    .locator('.city__plaque', { hasText: place })
    .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
  await page.getByRole('link', { name: new RegExp(`^${place}: `) }).click();
}
