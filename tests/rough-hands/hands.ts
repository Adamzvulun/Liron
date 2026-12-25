import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { expect, fadesDone, test } from '../e2e/fixtures.ts';
import { SCREENS_AND_STATES } from '../e2e/screens.ts';
import { settle } from '../e2e/sweep-measure.ts';
import { differs, isRead, judge, sentTwice, shape, type End, type Press } from './judge.ts';

// The rough hands (#1449): what review and play kept finding one at a time, tried on every
// button and link of a screen. A screen is a line of tests/e2e/screens.ts; one that isn't there
// yet gets a line. It adds to the tests, the review and the play, and stands in for none.

// Each name is checked: a misspelled one must not pass for tried.
const names = (process.env.ROUGH ?? '').split(',');
const wrong = names.filter((n) => !SCREENS_AND_STATES.some((s) => s.name === n));
if (wrong.length)
  throw new Error(`no screen in tests/e2e/screens.ts is named “${wrong.join('”, “')}”`);
const screens = SCREENS_AND_STATES.filter((s) => names.includes(s.name));

const phone = (width: number, height: number): BrowserContextOptions => ({
  viewport: { width, height },
  hasTouch: true,
  isMobile: true,
});
const desktop: BrowserContextOptions = {
  viewport: { width: 1280, height: 800 },
  hasTouch: false,
  isMobile: false,
};

const CONTROLS = 'button, a[href], summary, [role="button"], [role="tab"]';
/** Of buttons that look alike (a row of trophies), this many are tried. */
const ALIKE = 3;

/** The buttons and links a player can reach now, marked with their place in the list. */
const controls = (page: Page) =>
  page.evaluate((selector) => {
    const root = [...document.querySelectorAll('dialog[open], [aria-modal="true"]')].at(-1);
    const found = [...(root ?? document.body).querySelectorAll<HTMLElement>(selector)].filter(
      (el) =>
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        el.getBoundingClientRect().width > 2 &&
        !el.matches(':disabled, [aria-disabled="true"], [target="_blank"], [download]') &&
        !el.getAttribute('href')?.startsWith('mailto:'),
    );
    return found.map((el, i) => {
      el.dataset.rough = String(i);
      return {
        name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' '),
        kind: `${el.tagName} ${el.className}`,
        folds: el.matches('[aria-expanded], [aria-pressed], summary'),
      };
    });
  }, CONTROLS);

/** Tells the test each click that reached the page: one the app’s own guard stops never does. */
function listenForPresses(selector: string) {
  const nodes = new WeakMap<Element, string>();
  const doc = Math.random().toString(36).slice(2);
  let n = 0;
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target instanceof Element ? e.target.closest(selector) : null;
      if (!target) return;
      if (!nodes.has(target)) nodes.set(target, `${doc}-${++n}`);
      const name = target.getAttribute('aria-label') ?? target.textContent ?? '';
      (window as unknown as { roughPress: (p: object) => void }).roughPress({
        node: nodes.get(target),
        name: name.trim().replace(/\s+/g, ' ').slice(0, 60),
        what: `${target.tagName} ${target.getAttribute('href') ?? ''}`,
        url: location.pathname + location.search + location.hash,
      });
    },
    true,
  );
}

/** A fresh browser on the screen, at rest, its presses and what it sends written down. */
async function onScreen(
  browser: Browser,
  options: BrowserContextOptions,
  open: (page: Page) => Promise<void>,
) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const presses: Press[] = [];
  const sent: string[] = [];
  await page.exposeFunction('roughPress', (p: Press) => presses.push(p));
  await page.addInitScript(listenForPresses, CONTROLS);
  await open(page);
  await settle(page);
  await fadesDone(page);
  // Past the app’s own guard after a window opened or a screen changed (useDialogFocus.ts).
  await page.waitForTimeout(600);
  // What opening the screen pressed is not ours.
  presses.length = 0;
  page.on('request', (r) => {
    const { pathname, searchParams } = new URL(r.url());
    if (/^(GET|HEAD|OPTIONS)$/.test(r.method()) || isRead(pathname)) return;
    // The sign-in renewing itself is no press’s doing.
    if (searchParams.get('grant_type') === 'refresh_token') return;
    sent.push(shape(r.method(), pathname, r.postData() ?? ''));
  });
  return { context, page, presses, sent };
}

type Go = (page: Page, at: string) => Promise<boolean>;

/** What is on show, to tell one end from another. */
const shows = (page: Page) =>
  page.evaluate((selector) => {
    const all = `${selector}, h1, h2, h3, dialog[open], [aria-modal="true"], input, select, [role="status"], [role="alert"]`;
    return [...document.querySelectorAll<HTMLInputElement>(all)]
      .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((el) => {
        const name = el.matches('dialog, [aria-modal]')
          ? `window ${el.getAttribute('aria-labelledby') ?? ''}`
          : (el.getAttribute('aria-label') ?? (el.textContent || el.value || el.type || ''));
        const set = ['aria-pressed', 'aria-checked', 'aria-expanded', 'aria-selected']
          .map((a) => el.getAttribute(a))
          .join('');
        return `${name.trim().replace(/\s+/g, ' ').slice(0, 60)}${el.checked ? ' ticked' : ''}${set.includes('true') ? ' on' : ''}`;
      })
      .sort();
  }, CONTROLS);

/** Two taps on one spot, 120 ms apart. False where there is no spot to tap. */
const doubleTap =
  (touch: boolean, times: number): Go =>
  async (page, at) => {
    const el = page.locator(at);
    await el.scrollIntoViewIfNeeded();
    const spot = await el.evaluate((e) => {
      const r = e.getClientRects()[0];
      if (!r) return null;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return e.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    });
    if (!spot) return false;
    // One press or two, the end is looked at the same time after the first.
    for (let i = 0; i < 2; i++) {
      if (i) await page.waitForTimeout(120);
      if (i >= times) continue;
      if (touch) await page.touchscreen.tap(spot.x, spot.y);
      else {
        // As a real double click comes: the second press counts 2, which a window may ignore.
        await page.mouse.move(spot.x, spot.y);
        await page.mouse.down({ clickCount: i + 1 });
        await page.mouse.up({ clickCount: i + 1 });
      }
    }
    return true;
  };

/** How long Enter is held, and how long a plain press is waited after, to be looked at alike. */
const HELD_MS = 400 + 7 * 80;

/** Enter held for about a second, repeating as a real key does. */
const holdEnter =
  (repeats: number): Go =>
  async (page, at) => {
    await page.locator(at).focus();
    await page.keyboard.down('Enter');
    for (let i = 0; i < repeats; i++) {
      await page.waitForTimeout(i ? 80 : 400);
      await page.keyboard.down('Enter');
    }
    await page.keyboard.up('Enter');
    if (!repeats) await page.waitForTimeout(HELD_MS);
    return true;
  };

async function rough(
  browser: Browser,
  screen: (typeof screens)[number],
  device: string,
  options: BrowserContextOptions,
  act: string,
  go: Go,
  plain: Go,
) {
  const note = (type: 'broke' | 'skipped' | 'count', description: string) =>
    test.info().annotations.push({ type, description });
  const where = `${screen.name}, ${device}`;
  const skip = (name: string, why: string) => note('skipped', JSON.stringify([where, why, name]));
  const first = await onScreen(browser, options, screen.open);
  const list = await controls(first.page);
  await first.context.close();
  const alike = new Map<string, number>();
  let broke = 0;
  let tried = 0;

  for (const [i, { name, kind, folds }] of list.entries()) {
    const seen = (alike.get(kind) ?? 0) + 1;
    alike.set(kind, seen);
    const label = `“${name.slice(0, 40)}”`;
    if (seen > ALIKE) {
      skip(label, `more than ${ALIKE} alike`);
      continue;
    }
    const press = async (how: Go) => {
      const on = await onScreen(browser, options, screen.open);
      try {
        await controls(on.page);
        if (!(await how(on.page, `[data-rough="${i}"]`))) return null;
        await on.page.waitForTimeout(1200);
        const end: End = {
          url: on.page.url().replace(new URL(on.page.url()).origin, ''),
          shows: await shows(on.page),
          sent: [...on.sent],
        };
        return { presses: [...on.presses], end };
      } finally {
        await on.context.close();
      }
    };
    try {
      const run = await press(go);
      const [a, ...rest] = run?.presses ?? [];
      if (!run || !a) {
        skip(label, 'covered, or the press didn’t reach it');
        continue;
      }
      const others = new Set<string>();
      for (const b of rest) {
        const verdict = judge(a, b);
        if (verdict === 'other') others.add(`“${b.name.slice(0, 40)}”`);
        if (verdict === 'unsure') skip(label, 'it changed its name and was pressed again');
      }
      const unsure = rest.some((b) => judge(a, b) === 'unsure');
      let repeated = new Set(run.end.sent).size < run.end.sent.length;
      // What opens and shuts asks again each time it opens: not a save sent twice.
      if (repeated && folds) {
        skip(label, 'it opens and shuts, so its requests');
        repeated = false;
      }
      if (!others.size && !repeated) {
        if (!unsure) tried++;
        continue;
      }
      const once = await press(plain);
      if (!once) {
        skip(label, 'no plain press to compare with');
        continue;
      }
      tried++;
      const twice = repeated ? sentTwice(run.end.sent, once.end.sent) : [];
      const end = differs(once.end, run.end);
      if (!(others.size && end) && !twice.length) continue;
      broke++;
      note(
        'broke',
        `${where}: ${act} on ${label}` +
          (others.size ? ` also pressed ${[...others].join(', ')}` : '') +
          (end ? `; you end up ${end}` : `; sent twice: ${twice.join(' and ').slice(0, 120)}`),
      );
    } catch (error) {
      skip(label, String(error).split('\n')[0] ?? '');
    }
  }
  note('count', JSON.stringify([where, tried, list.length - tried]));
  expect(broke, 'see the BROKE lines').toBe(0);
  // A go that judged nothing has not passed.
  expect(tried, list.length ? 'none of its buttons was judged' : 'no button to try').not.toBe(0);
}

for (const screen of screens) {
  for (const [device, options, touch, act] of [
    ['phone 360×640', phone(360, 640), true, 'double tap'],
    ['computer 1280×800', desktop, false, 'double click'],
  ] as const)
    test(`${screen.name}: ${act}`, async ({ browser }) => {
      const go = doubleTap(touch, 2);
      await rough(browser, screen, device, options, act, go, doubleTap(touch, 1));
    });

  test(`${screen.name}: Enter held down`, async ({ browser }) => {
    const [go, plain] = [holdEnter(8), holdEnter(0)];
    await rough(browser, screen, 'keyboard 1280×800', desktop, 'held Enter', go, plain);
  });
}
