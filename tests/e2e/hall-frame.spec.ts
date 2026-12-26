import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import react from '@vitejs/plugin-react';
import type { Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { expect, test } from './fixtures.ts';
// The type alone: the module reads JSON as the app's build does, which Node does not.
import type { clearArea as ClearArea } from '../../src/core/hall/layout.ts';

// The halls' frame (#1002, #1005) on a page of its own, as place-picture.spec.ts does, with stand-in
// signs and words. The Signal Tower's own hall is tower-rooms.spec.ts.
const root = resolve('tests/e2e/hall-frame');
let out: string;
let server: PreviewServer;
let address: string;

test.beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'hall-frame-'));
  const config = { configFile: false, root, logLevel: 'error', build: { outDir: out } } as const;
  await build({ ...config, plugins: [react()] });
  server = await preview({ ...config, preview: { port: 0 } });
  address = String(server.resolvedUrls?.local[0]);
});

test.afterAll(async () => {
  await server.close();
  rmSync(out, { recursive: true, force: true });
});

const ROOMS = ['ground', 'lamp', 'court', 'common'];

async function open(page: Page, width: number, height: number, query = 'room=ground') {
  await page.setViewportSize({ width, height });
  await page.goto(`${address}?${query}`);
  await expect(page.locator('.hall-sign, .hall-thing').first()).toBeVisible();
  // A font that arrives late changes what the bars take.
  await page.evaluate(() => document.fonts.ready);
}

/** The text size a player sets in the browser, which `em` in a media query follows. */
async function textSize(page: Page, px: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: px } });
}

/**
 * What covers what: a bar on a sign or a lamp, a sign on a sign or on the picture's band, and
 * anything off the sides. A picture layout is one screen, so there nothing may be below it either.
 */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const flow = !!document.querySelector('.hall-frame--flow');
    const all = (s: string) =>
      [...document.querySelectorAll<HTMLElement>(s)].map((e) => {
        const r = e.getBoundingClientRect();
        // `data-clear`: the share of a cut-out's height, at its top, that its file leaves empty.
        const top = r.top + r.height * Number(e.dataset.clear ?? 0);
        return {
          name: e.dataset.spot ?? (e.innerText.split('\n')[0] || e.className),
          box: new DOMRect(r.left, top, r.width, r.bottom - top),
        };
      });
    type Thing = ReturnType<typeof all>[number];
    const hit = ({ box: a }: Thing, { box: b }: Thing) =>
      a.left < b.right - 0.5 &&
      b.left < a.right - 0.5 &&
      a.top < b.bottom - 0.5 &&
      b.top < a.bottom - 0.5;
    // On an upright phone (#1295) the thing is the button, over the picture: its name tag, or its
    // place on the shelf, is what must be clear.
    const signs = all(
      document.querySelector('.hall-frame--shelf')
        ? '.hall-thing'
        : document.querySelector('.hall-frame--phone')
          ? '.hall-tag'
          : '.hall-sign',
    );
    // The shelf shows a band of the picture, which cuts a lamp with it.
    const lamps = document.querySelector('.hall-frame--shelf') ? [] : all('.cut-out');
    const bars = all('.hall-frame__top .back, .hall-frame__rank, .hall-switch, .hall-next');
    const found: string[] = [];
    for (const a of [...signs, ...lamps])
      for (const b of bars) if (hit(a, b)) found.push(`${a.name} under ${b.name}`);
    signs.forEach((a, i) =>
      signs.slice(i + 1).forEach((b) => hit(a, b) && found.push(`${a.name} on ${b.name}`)),
    );
    bars.forEach((a, i) =>
      bars.slice(i + 1).forEach((b) => hit(a, b) && found.push(`${a.name} on ${b.name}`)),
    );
    if (flow) {
      // The band: every lamp whole inside it, no sign over it.
      const band = all('.hall-room > .place-picture')[0] as Thing;
      for (const s of signs) if (hit(s, band)) found.push(`${s.name} on the picture`);
      for (const l of lamps)
        if (l.box.top < band.box.top - 0.5 || l.box.bottom > band.box.bottom + 0.5)
          found.push(`${l.name} cut off the band`);
    }
    const shelf = !!document.querySelector('.hall-frame--shelf');
    for (const { name, box } of [...signs, ...lamps]) {
      if (box.left < -0.5 || box.right > innerWidth + 0.5) found.push(`${name} off the side`);
      if (!flow && !shelf && (box.top < -0.5 || box.bottom > innerHeight + 0.5))
        found.push(`${name} off the top or bottom`);
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push('scrolls sideways');
    return found;
  });

const isFlow = (page: Page) => page.locator('.hall-frame--flow').count();

// The bars are never over a sign or a lamp. `bigger`: the browser's text size in px, 16 is usual.
for (const [width, height, flow, bigger = 16] of [
  [360, 640, false],
  [412, 839, false],
  [1280, 720, false],
  [1366, 657, false],
  [2560, 1080, false],
  [320, 640, 'shelf'],
  [600, 900, false],
  [640, 360, true], // 1280 × 720 at 200% zoom
  [915, 412, true], // a phone held sideways
  [600, 700, true],
  [412, 839, 'shelf', 32],
  [1280, 720, true, 32],
  [360, 640, 'shelf', 20],
  [360, 640, 'shelf', 32], // a phone with its text at double size
  [768, 1024, true, 24],
  // Narrower than the picture: its sides are cut, but never past a lamp.
  [1280, 800, false],
  [1440, 900, false],
  [1024, 768, false],
  [1180, 820, false],
  // Phones with the browser's bars.
  [390, 664, false],
  [412, 620, false],
  [412, 640, false],
  [412, 690, false],
] as const) {
  test(`nothing is covered at ${width} × ${height}, text ${bigger}px`, async ({ page }) => {
    await textSize(page, bigger);
    for (const room of ROOMS) {
      await open(page, width, height, `room=${room}`);
      expect(await isFlow(page), room).toBe(flow === true ? 1 : 0);
      await expect(page.locator('.hall-frame--shelf')).toHaveCount(flow === 'shelf' ? 1 : 0);
      expect(await collisions(page), room).toEqual([]);
      if (flow !== true) continue;
      // It is a page that scrolls, with every sign's second line on it.
      for (const note of await page.locator('.hall-sign__note').all())
        expect((await note.boundingBox())?.height).toBeGreaterThan(5);
      const cut = await page
        .locator('.hall-sign, .hall-next, .hall-frame__top .btn')
        .evaluateAll((all) =>
          all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
        );
      expect(cut, room).toEqual([]);
    }
  });
}

// What a hall adds to a room stands on the picture as drawn, not on the screen.
for (const [width, height] of [
  [1024, 768],
  [412, 640],
  [2560, 1080],
  [640, 360],
  // Low and wide phones, where the picture is shifted up, and the shelf, which shifts it too.
  [412, 560],
  [430, 570],
  [320, 568],
] as const) {
  test(`a cut-out lands on its point of the picture at ${width} × ${height}`, async ({ page }) => {
    // The ground floor's lamps, the lamp room's door, sign and light, the courtyard's milestones.
    for (const [room, count] of [
      ['ground', 9],
      ['lamp', 3],
      ['court', 8],
    ] as const) {
      await open(page, width, height, `room=${room}`);
      const off = await page.evaluate(() => {
        const picture = document.querySelector('.place-picture img') as HTMLImageElement;
        const img = picture.getBoundingClientRect();
        return [...document.querySelectorAll<HTMLElement>('.cut-out')].map((c) => {
          const box = c.getBoundingClientRect();
          const style = getComputedStyle(c);
          const tall = innerHeight >= innerWidth;
          const x = Number(style.getPropertyValue(tall ? '--tfx' : '--fx'));
          const y = Number(style.getPropertyValue(tall ? '--tfy' : '--fy'));
          const size = Number(style.getPropertyValue(tall ? '--t' : '--w'));
          return Math.max(
            Math.abs(box.left + box.width / 2 - img.left - x * img.width),
            Math.abs(box.top + box.height / 2 - img.top - y * img.height),
            Math.abs(box.width - size * img.width),
          );
        });
      });
      expect(off.length, room).toBe(count);
      expect(Math.max(...off), room).toBeLessThan(1);
    }
  });
}

/** Tab's stops from the top, each with where it stands. */
async function tabStops(page: Page) {
  const stops: { name: string; top: number; left: number; height: number }[] = [];
  for (;;) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      if (e === document.body) return null;
      const r = e.getBoundingClientRect();
      return {
        // A sign's name is its title; a button's, its words, or its label if it has none.
        name: (e.textContent || e.getAttribute('aria-label') || '').split('.')[0] ?? '',
        top: r.top + scrollY,
        left: r.left,
        height: r.height,
      };
    });
    if (!stop || stops.some((s) => s.name === stop.name)) return stops;
    stops.push(stop);
  }
}

test('Tab goes in the order the eye reads, on a phone, a computer and a short screen', async ({
  page,
}) => {
  const RANK = 'Your rank: Ghost of the Ether';
  const ICON = 'Report a problem or send an idea';
  for (const [width, height, start] of [
    [360, 640, ['← Square', 'Ground floor', RANK, ICON, 'Lessons']],
    [1280, 720, ['← Square', 'Ground floor', RANK, ICON, 'Lessons']],
    [
      915,
      412,
      ['← Square', RANK, ICON, 'Ground floor', 'Chapter 2: The Upper Stair', 'Go', 'Lessons'],
    ],
  ] as const) {
    await open(page, width, height);
    const stops = await tabStops(page);
    expect(stops.slice(0, start.length).map((s) => s.name)).toEqual(start);
    if (width === 915) continue;
    // In the picture layout the next step's bar is at the bottom, and comes last.
    expect(stops.slice(-2).map((s) => s.name)).toEqual(['Chapter 2: The Upper Stair', 'Go']);
  }
});

test('the focus stays on its button when zoom changes the layout', async ({ page }) => {
  await open(page, 1280, 720);
  for (const name of ['Go', 'Ghost of the Ether']) {
    const button = page.getByRole('button', { name });
    await button.focus();
    await page.setViewportSize({ width: 640, height: 360 });
    await expect(page.locator('.hall-frame--flow')).toHaveCount(1);
    await expect(button).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.locator('.hall-frame--flow')).toHaveCount(0);
    await expect(button).toBeFocused();
  }
});

test('the switch works by arrows, and each panel takes the focus and gives it back', async ({
  page,
}) => {
  for (const [width, height] of [
    [1280, 720],
    [640, 360],
  ] as const) {
    await open(page, width, height);
    await page.getByRole('tab', { name: 'Ground floor' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Common room' })).toBeFocused();
    await expect(page.getByRole('button', { name: /^Coffee corner/ })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Ground floor' })).toBeFocused();
    for (const opener of [/Your rank/, /Upper Stair/, /^The trial/]) {
      const button = page.getByRole('button', { name: opener });
      await button.press('Enter');
      const close = page.getByRole('dialog').getByRole('button', { name: 'Close' });
      await expect(close).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(button).toBeFocused();
    }
  }
});

test('a long story opens at its top, with Close in sight and in focus', async ({ page }) => {
  await open(page, 360, 640);
  await page.getByRole('button', { name: /Upper Stair/ }).press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('heading')).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate((d) => [d.scrollTop, d.scrollHeight > d.clientHeight])).toEqual([
    0,
    true,
  ]);
  // The arrows read on, and the button stays.
  await page.keyboard.press('PageDown');
  await expect.poll(() => dialog.evaluate((d) => d.scrollTop)).toBeGreaterThan(0);
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
});

test('a double tap on a locked sign leaves its panel open', async ({ page, hasTouch }) => {
  for (const [width, height] of [
    [412, 839],
    [360, 640],
  ] as const) {
    await open(page, width, height, 'room=court');
    const sign = page.getByRole('button', { name: /^Echo well/ });
    await sign.click();
    const close = page.getByRole('dialog').getByRole('button', { name: 'Close' });
    // Where the second tap lands once Close is there.
    const press = () =>
      close.evaluate((b: HTMLElement) => {
        const at = { bubbles: true, detail: 1 };
        b.dispatchEvent(new MouseEvent('click', at));
      });
    await press();
    await expect(page.getByRole('dialog')).toBeVisible();
    // A moment later it closes.
    await page.waitForTimeout(450);
    if (hasTouch) await close.tap();
    else await close.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('the bars keep within clearArea()', async ({ page }) => {
  // The longest rank, a chapter without a story and a next step of about 80 characters.
  for (const [width, height] of [
    [360, 640],
    [412, 839],
    [600, 900],
    [1280, 720],
  ] as const)
    for (const story of ['', '&nostory']) {
      await open(
        page,
        width,
        height,
        `room=ground${story}&chapter=Chapter+7:+The+Long+Watch+over+the+Northern+Water`,
      );
      const real = await page.evaluate(() => ({
        top: Math.max(
          ...[...document.querySelectorAll('.hall-frame__top .btn, .hall-switch')].map(
            (e) => e.getBoundingClientRect().bottom,
          ),
        ),
        bottom:
          innerHeight -
          (document.querySelector('.hall-next') as Element).getBoundingClientRect().top,
      }));
      const { top, bottom } = await page.evaluate(
        (w) => (window as unknown as { clearArea: typeof ClearArea }).clearArea(w),
        width,
      );
      expect(real.top, `top at ${width}${story}`).toBeLessThanOrEqual(top);
      expect(Math.floor(real.bottom), `bottom at ${width}${story}`).toBeLessThanOrEqual(bottom);
    }
});

// A slow connection, or a font that never comes: the fallback takes no more room than our font.
test('with the web fonts blocked, the bars still keep clear', async ({ page }) => {
  /** How wide the next step's words are set, in whatever font the frame ends up with. */
  const measure = () =>
    page.locator('.hall-next__line').evaluate((line) => {
      const words = document.createElement('span');
      words.textContent = line.textContent;
      words.style.whiteSpace = 'nowrap';
      line.append(words);
      const width = words.getBoundingClientRect().width;
      words.remove();
      return width;
    });
  await open(page, 1280, 720);
  const ours = await measure();
  await page.route(/\.woff2?$/, (route) => route.abort());
  for (const [width, height] of [
    [320, 640],
    [360, 640],
    [412, 839],
    [1280, 720],
  ] as const) {
    // The first face is what this machine has; then the wide one alone, a Linux without it.
    for (const only of ['', "'Hall fallback wide'"]) {
      await open(page, width, height);
      if (only) await page.addStyleTag({ content: `.hall-frame { --font-ui: ${only} }` });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.fonts.check('800 16px "Alegreya Sans"'))).toBe(
        false,
      );
      if (width === 1280) expect((await measure()) / ours).toBeLessThan(1.06);
      expect(await collisions(page), `${width} ${only}`).toEqual([]);
      // The shelf is a page of its own: its bar stands under the stations, not over the picture.
      if (await page.locator('.hall-frame--shelf').count()) continue;
      const bar = await page.locator('.hall-next').boundingBox();
      const bottom = await page.evaluate(
        (w) => (window as unknown as { clearArea: typeof ClearArea }).clearArea(w).bottom,
        width,
      );
      expect(Math.floor(height - (bar?.y ?? 0)), `${width} ${only}`).toBeLessThanOrEqual(bottom);
    }
  }
});

test('in high contrast the next step’s sign stands out', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page, 1280, 720, 'room=court');
  const look = (name: RegExp) =>
    page.getByRole('button', { name }).evaluate((b) => {
      const style = (s: string) => getComputedStyle(b.querySelector(s) as Element);
      const board = style('.hall-sign__board');
      return [
        board.borderTopStyle,
        board.borderTopWidth,
        board.borderTopColor,
        style('.hall-sign__title').textDecorationLine,
      ];
    });
  const [next, other] = [await look(/^Scribe/), await look(/^The slate/)];
  expect(next).not.toEqual(other);
  expect(next[3]).toBe('underline');
});

test('axe passes on the picture and on the page that scrolls', async ({ page }) => {
  for (const [width, height] of [
    [1280, 720],
    [360, 640],
    [640, 360],
  ] as const) {
    await open(page, width, height, 'room=court');
    // Half faded in, axe reads the words as standing on the bare ground.
    await expect(page.locator('.place-picture img')).toHaveCSS('opacity', '1');
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      // The frame has no page around it here: the app gives the heading and the landmarks.
      .analyze();
    // axe doesn't see a drawn border (button-main.svg), so it reads the gold buttons' dark words as
    // standing on the ground behind. tests/theme-colors.test.ts holds that pair.
    const found = violations.flatMap((v) =>
      v.nodes
        .map((n) => `${v.id}: ${n.target.join(' ')}`)
        .filter((line) => !/^color-contrast: .*(btn--main|is-next)/.test(line)),
    );
    expect(found).toEqual([]);
  }
});

test('axe reads an open panel’s gold button', async ({ page }) => {
  await open(page, 1280, 720);
  await page.getByRole('button', { name: /Ghost of the Ether/ }).click();
  const dialog = page.getByRole('dialog');
  // Half faded in, axe reads the words as standing on the picture.
  await dialog.evaluate((d) =>
    Promise.all(
      d
        .getAnimations({ subtree: true })
        // Not the strip's edge, which follows the scroll (panel.css) and never finishes.
        .filter((a) => a.timeline === document.timeline)
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
    [],
  );
});

test('a late start stays with its chapter when the hall moves on without remounting (#1009)', async ({
  page,
}) => {
  // Seen: chapter 1's start. So chapter 2's is late, and opens above today's line.
  const KEY = 'waymark:story-seen:tester:test';
  await page.addInitScript((key) => localStorage.setItem(key, '1:intro'), KEY);
  await open(page, 1280, 720, 'room=ground&storyid=2:T');
  const panel = page.getByRole('dialog');
  await expect(panel).toContainText('The opening.');
  // A panel ignores a press for its first 400 ms (Panel.tsx).
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  await page.getByRole('button', { name: 'Go' }).click();
  await page.getByRole('button', { name: /Upper Stair/ }).click();
  await expect(panel).toBeVisible();
  await expect(panel).not.toContainText('The opening.');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(
    '1:intro 2:intro finale:intro',
  );
});
