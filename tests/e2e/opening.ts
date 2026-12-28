import type { Locator, Page, Route } from '@playwright/test';
import { safari } from './engine.ts';
import { expect } from './fixtures.ts';

// What the specs of the opening screen share (#1599: the gold drawing that stands on the wood
// while Waymark opens). Its names are the chosen sample's: `.opening` right after `#root`.

export const LATE = 'This is taking longer than it should.';
export const GATES = 'Opening the gates…';
/** The app's one script and its own stylesheet. */
export const APP_SCRIPT = '**/assets/main-*.js';
export const APP_STYLES = '**/assets/main-*.css';

export const drawing = (page: Page) => page.locator('.opening');
export const again = (page: Page) => page.getByRole('button', { name: 'Try again' });

/** Holds back every request for `url`, for good unless the test lets it through. */
export async function hold(page: Page, url: string) {
  const waiting: Route[] = [];
  // What a new request gets once the test has decided; until then it waits with the others.
  let later: ((route: Route) => Promise<void>) | undefined;
  await page.route(url, async (route) => {
    if (later) await later(route);
    else waiting.push(route);
  });
  const end = async (how: (route: Route) => Promise<void>) => {
    later = how;
    await Promise.all(waiting.splice(0).map(how));
  };
  return {
    asked: () => expect.poll(() => waiting.length, { intervals: [50] }).toBeGreaterThan(0),
    /** New requests get through; what was asked for already never arrives. */
    open: () => {
      later = (route) => route.fallback();
    },
    arrive: () => end((route) => route.fallback()),
    /** Fails what was asked for, and everything asked after it: a page may ask again, late. */
    fail: () => end((route) => route.fulfill({ status: 500, json: { message: 'down' } })),
  };
}

type Box = { left: number; top: number; right: number; bottom: number };
export interface Seen {
  /** The drawing stood over the whole window in some frame. */
  drew: boolean;
  /** The app's waiting lines that a player could see, in any frame. */
  waits: string[];
  /** It was put back after it had been taken out. */
  back: boolean;
  /** `performance.now()` at the first frame with: the square, its picture, the drawing gone. */
  appAt?: number;
  pictureAt?: number;
  goneAt?: number;
  /** The drawing's and the square's places at the last frame that had both: as it leaves. */
  atLast?: { drawn: Box[]; real: Box };
}

/**
 * Notes, frame by frame, what a player could see from the page's first moment on. Each frame is
 * read just after it is painted: before that, the square may not yet have its final place.
 */
export async function watch(page: Page) {
  // On the context, as page.clock.install() is: on WebKit a page's own scripts run after all of the
  // context's, so the frames bound below would be the fake ones.
  await page.context().addInitScript(() => {
    const WAITS =
      /Opening the (gates|doors)…|Lighting the lamps…|Setting out the wares…|Knocking at the door…|Checking your invite…|Reading the notices…/;
    const seen: Seen = { drew: false, waits: [], back: false };
    Object.assign(window, { openingSeen: seen });
    let was = false;
    const box = (e: Element) => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const painted = new MessageChannel();
    // The browser's own frames, also where page.clock.install() comes after and fakes them.
    const nextFrame = window.requestAnimationFrame.bind(window);
    const frame = () => {
      nextFrame(frame);
      painted.port2.postMessage(null);
    };
    const look = () => {
      const opening = document.querySelector('.opening');
      const now = performance.now();
      if (opening && seen.goneAt !== undefined) seen.back = true;
      if (!opening && was) seen.goneAt ??= now;
      was ||= !!opening;
      const style = opening && getComputedStyle(opening);
      const covering =
        !!style &&
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity === '1';
      seen.drew ||= covering && !!opening?.querySelector('.stage')?.getBoundingClientRect().width;
      // Leaving, it no longer hides what comes under it.
      if (!covering || opening.hasAttribute('data-leaving'))
        for (const line of document.querySelectorAll('#root p, #root [role="status"]')) {
          const words = WAITS.exec(line.textContent)?.[0];
          const { width, height } = line.getBoundingClientRect();
          // A line for screen readers alone is 1 px.
          if (
            words &&
            width > 1 &&
            height > 1 &&
            line.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
            !seen.waits.includes(words)
          )
            seen.waits.push(words);
        }
      const real = document.querySelector('.city__stage');
      if (real) seen.appAt ??= now;
      if (document.querySelector('.city .place-picture--in')) seen.pictureAt ??= now;
      place(opening, real);
    };
    const place = (opening: Element | null, real: Element | null) => {
      if (opening && real)
        seen.atLast = { drawn: [...opening.querySelectorAll('.stage')].map(box), real: box(real) };
    };
    // Also as the way out starts: a slow machine can paint no frame between that and its end
    // (WebKit on CI), and the event comes before public/first.js takes the drawing out.
    addEventListener('animationstart', (e) => {
      if (e.animationName === 'opening-gone')
        place(document.querySelector('.opening'), document.querySelector('.city__stage'));
    });
    painted.port1.onmessage = look;
    nextFrame(frame);
  });
}

export const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { openingSeen: Seen }).openingSeen);

/** Whether the drawing's screen lies over every part of the window. */
export const covers = (page: Page) =>
  page.evaluate(() => {
    const at = [0.02, 0.5, 0.98];
    return at.every((x) =>
      at.every(
        (y) => !!document.elementFromPoint(x * innerWidth, y * innerHeight)?.closest('.opening'),
      ),
    );
  });

export async function isUp(page: Page) {
  await expect(drawing(page)).toBeVisible();
  await expect.poll(() => covers(page)).toBe(true);
}

/**
 * It was there, it covered, and it has been taken out of the page. `reloaded`: the page was loaded a
 * second time, when the drawing leaves in the next frame; WebKit can paint its first one later.
 */
export async function hasLeft(page: Page, { reloaded = false } = {}) {
  // First that it was there: a page not yet read has no drawing either.
  if (!(safari && reloaded))
    await expect
      .poll(async () => (await seen(page)).drew, { message: 'the drawing was never on the screen' })
      .toBe(true);
  else await expect(page.locator('#root > *').first()).toBeVisible();
  // WebKit on CI likely paints in software: the 0.4 s way out has taken over 5 s there.
  await expect(drawing(page)).toHaveCount(0, { timeout: safari ? 20_000 : 5_000 });
  expect((await seen(page)).back, 'the drawing came back').toBe(false);
}

/**
 * Opens `path` with the app's script a moment behind, so the drawing is surely up before the page
 * can be; then the script arrives.
 */
export async function openBehindIt(page: Page, path: string) {
  const app = await hold(page, APP_SCRIPT);
  // The page's own load waits for the held script.
  await page.goto(path, { waitUntil: 'commit' });
  await app.asked();
  await isUp(page);
  await app.arrive();
}

/** Puts the drawing's own clock at `ms`, or `on` by it from where each part is: the styles' 10
 * seconds aren't the page clock's. The way out waits, paused, and stays so: jumped to its end, the
 * drawing would be seen through. */
export const skipTo = (page: Page, ms: number, on = false) =>
  page.evaluate(
    ({ ms, on }) => {
      for (const a of document.getAnimations())
        if (a.playState !== 'paused' && (a.effect as KeyframeEffect).target?.closest('.opening'))
          a.currentTime = (on ? Number(a.currentTime) : 0) + ms;
    },
    { ms, on },
  );

/** Painted solid: its own opacity and that of everything around it, which toBeVisible ignores. */
export async function opaque(...parts: Locator[]) {
  for (const part of parts)
    await expect
      .poll(() =>
        part.evaluate((el) => {
          let shows = 1;
          for (let at: Element | null = el; at; at = at.parentElement)
            shows *= Number(getComputedStyle(at).opacity);
          return shows;
        }),
      )
      .toBe(1);
}

/** Nothing more at 9 seconds, and just past 10 the words and the button. */
export async function turnsLate(page: Page) {
  const words = drawing(page).getByText(LATE);
  const button = drawing(page).getByRole('button', { name: 'Try again' });
  await skipTo(page, 9_000);
  await expect(words).toBeHidden();
  await expect(button).toBeHidden();
  await skipTo(page, 10_500);
  await expect(words).toBeVisible();
  await expect(words).toBeInViewport({ ratio: 1 });
  await expect(button).toBeInViewport({ ratio: 1 });
  // The board holds both.
  await opaque(words, button);
}

/**
 * What a screen reader is given, from the browser's own tree (Chromium only): unlike the page's
 * styles, it also knows what is `inert`.
 */
export async function readOut(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const TOLD = ['StaticText', 'status', 'alert', 'button', 'link', 'heading', 'image', 'textbox'];
  return nodes
    .filter((n) => !n.ignored && TOLD.includes(String(n.role?.value)))
    .map((n) => `${String(n.role?.value)} ${String(n.name?.value ?? '')}`.trim());
}

/** Tab never reaches anything under the drawing. */
export async function keyboardStaysOut(page: Page) {
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const reached = await page.evaluate(() => {
      const at = document.activeElement;
      return !at || at === document.body || at.closest('.opening')
        ? ''
        : at.outerHTML.slice(0, 120);
    });
    expect(reached, 'the keyboard reached under the drawing').toBe('');
  }
}

/** From the square to `path` inside the app, as a link does: a direct load waits under the drawing,
 * so a place’s own waiting line shows only to a player who is already inside. */
export async function fromTheSquare(page: Page, path: string) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(drawing(page)).toHaveCount(0);
  await page.evaluate((path) => {
    // In the square’s place in history, so Back goes where it would after a direct load.
    history.replaceState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}
