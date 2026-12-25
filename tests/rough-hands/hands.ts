import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { expect, fadesDone, test } from '../e2e/fixtures.ts';
import { SCREENS_AND_STATES } from '../e2e/screens.ts';
import { measureLayout, settle } from '../e2e/sweep-measure.ts';
import { judge, sentTwice, shape, type Press } from './judge.ts';

// The rough hands (#1449): what review and play kept finding one at a time, tried on every
// button and link of a screen. A screen is a line of tests/e2e/screens.ts; one that isn't there
// yet gets a line. It adds to the tests, the review and the play, and stands in for none.

const only = new RegExp(process.env.ROUGH ?? '^$');
const screens = SCREENS_AND_STATES.filter((s) => only.test(s.name));
if (!screens.length) throw new Error(`no screen in tests/e2e/screens.ts matches ${only}`);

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
/** Pictures a player pans by hand: what is off to a side there is meant to be. */
const PANS = '.city__view, .tower__view, .corner__room';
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
    const { pathname } = new URL(r.url());
    if (/^(GET|HEAD|OPTIONS)$/.test(r.method()) || pathname.startsWith('/auth/')) return;
    const body = r.postData() ?? '';
    // A function asked with nothing to say is a read: no save to double.
    if (pathname.startsWith('/rest/v1/rpc/') && (body === '' || body === '{}')) return;
    sent.push(shape(r.method(), pathname, body));
  });
  return { context, page, presses, sent };
}

type Go = (page: Page, at: string) => Promise<boolean>;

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
    for (let i = 0; i < times; i++) {
      if (i) await page.waitForTimeout(120);
      if (touch) await page.touchscreen.tap(spot.x, spot.y);
      else await page.mouse.click(spot.x, spot.y);
    }
    return true;
  };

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
    return true;
  };

async function rough(
  browser: Browser,
  screen: (typeof screens)[number],
  how: string,
  options: BrowserContextOptions,
  go: Go,
  plain: Go,
) {
  const alarms = new Set<string>();
  const skipped = new Set<string>();
  const first = await onScreen(browser, options, screen.open);
  const list = await controls(first.page);
  await first.context.close();
  const alike = new Map<string, number>();
  let tried = 0;

  for (const [i, { name, kind, folds }] of list.entries()) {
    const seen = (alike.get(kind) ?? 0) + 1;
    alike.set(kind, seen);
    const label = `“${name.slice(0, 40)}”`;
    if (seen > ALIKE) {
      skipped.add(`${label}: more than ${ALIKE} alike`);
      continue;
    }
    const press = async (act: Go) => {
      const on = await onScreen(browser, options, screen.open);
      try {
        await controls(on.page);
        if (!(await act(on.page, `[data-rough="${i}"]`))) return null;
        await on.page.waitForTimeout(800);
        return on;
      } finally {
        await on.context.close();
      }
    };
    try {
      const run = await press(go);
      const [a, ...rest] = run?.presses ?? [];
      if (!run || !a) {
        skipped.add(`${label}: covered, or the press didn’t reach it`);
        continue;
      }
      tried++;
      for (const b of rest) {
        const verdict = judge(a, b);
        if (verdict === 'other') alarms.add(`${label} then also pressed “${b.name}” (at ${b.url})`);
        if (verdict === 'unsure')
          skipped.add(`${label}: it became “${b.name}” and was pressed again`);
      }
      const repeated = new Set(run.sent).size < run.sent.length;
      // What opens and shuts asks again each time it opens: not a save sent twice.
      if (repeated && folds) skipped.add(`${label}: it opens and shuts, so its requests`);
      else if (repeated) {
        const once = await press(plain);
        for (const s of sentTwice(run.sent, once?.sent ?? []))
          alarms.add(`${label} sent twice: ${s.slice(0, 120)}`);
      }
    } catch (error) {
      console.log(`not judged: ${label}: ${String(error)}`);
      skipped.add(`${label}: ${String(error).split('\n')[0]}`);
    }
  }
  report(`${screen.name}, ${how}: ${tried} of ${list.length} tried`, alarms, skipped);
}

function report(title: string, alarms: Set<string>, skipped: Set<string>) {
  console.log(
    [
      `\n== ${title}, ${alarms.size} alarms`,
      ...[...alarms].map((a) => `  BROKE: ${a}`),
      ...[...skipped].map((s) => `  not judged: ${s}`),
    ].join('\n'),
  );
  expect(alarms.size, `${title}: see the BROKE lines above`).toBe(0);
}

/** At large text: what a player can’t see whole or press. */
function unreachable({ selector, pans }: { selector: string; pans: string }) {
  const root = [...document.querySelectorAll('dialog[open], [aria-modal="true"]')].at(-1);
  const found: { broke: string[]; skipped: string[] } = { broke: [], skipped: [] };
  for (const el of (root ?? document.body).querySelectorAll<HTMLElement>(selector)) {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    if (el.matches(':disabled') || el.getBoundingClientRect().width <= 2) continue;
    const label = `“${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}”`;
    if (el.closest(pans)) {
      found.skipped.push(`${label}: on a picture that pans`);
      continue;
    }
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getClientRects()[0];
    if (!r) continue;
    if (r.left < -2 || r.right > document.documentElement.clientWidth + 2) {
      found.broke.push(`${label} is partly outside the window`);
      continue;
    }
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!at) found.broke.push(`${label} is outside the window`);
    else if (!el.contains(at) && !(el.closest('label')?.contains(at) ?? false))
      found.broke.push(
        `${label} is under ${at.tagName.toLowerCase()}.${[...at.classList][0] ?? ''} “${(at.textContent ?? '').trim().slice(0, 30)}”`,
      );
  }
  return found;
}

for (const screen of screens) {
  for (const [how, options, touch] of [
    ['double tap at 360×640', phone(360, 640), true],
    ['double click at 1280×800', desktop, false],
  ] as const)
    test(`${screen.name}: ${how}`, async ({ browser }) => {
      await rough(browser, screen, how, options, doubleTap(touch, 2), doubleTap(touch, 1));
    });

  test(`${screen.name}: Enter held down`, async ({ browser }) => {
    await rough(browser, screen, 'Enter held down', desktop, holdEnter(8), holdEnter(0));
  });

  for (const [width, height] of [
    [320, 640],
    [390, 844],
  ] as const)
    test(`${screen.name}: text at 200%, ${width} wide`, async ({ browser }) => {
      const on = await onScreen(browser, phone(width, height), async (page) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
        await screen.open(page);
      });
      const layout = (await on.page.evaluate(measureLayout))
        .filter((f) => f.kind === 'sideways' || f.kind === 'cut')
        .filter((f) => !f.what.startsWith('inside div.corner__room'))
        .map((f) => `${f.kind}: ${f.what}`);
      const { broke, skipped } = await on.page.evaluate(unreachable, {
        selector: CONTROLS,
        pans: PANS,
      });
      await on.context.close();
      report(
        `${screen.name}, text at 200%, ${width} wide`,
        new Set([...layout, ...broke]),
        new Set(skipped),
      );
    });
}
