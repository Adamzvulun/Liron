import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import react from '@vitejs/plugin-react';
import type { Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { expect, test } from './fixtures.ts';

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

/**
 * What covers what: a bar on a sign or a lamp, a sign on a sign, and anything off the sides. A
 * picture layout is one screen, so there nothing may be below it either.
 */
const collisions = (page: Page) =>
  page.evaluate(() => {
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
    const shelf = !!document.querySelector('.hall-frame--shelf');
    for (const { name, box } of [...signs, ...lamps]) {
      if (box.left < -0.5 || box.right > innerWidth + 0.5) found.push(`${name} off the side`);
      if (!shelf && (box.top < -0.5 || box.bottom > innerHeight + 0.5))
        found.push(`${name} off the top or bottom`);
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push('scrolls sideways');
    return found;
  });

// The bars are never over a sign or a lamp: the smallest phone, where the room is a shelf, and
// Adam’s, where the buttons once covered the picture (#1295).
test('nothing is covered on a small phone or on an iPhone with the browser’s bars', async ({
  page,
}) => {
  for (const [width, height, shelf] of [
    [320, 640, 1],
    [390, 664, 0],
  ] as const)
    for (const room of ROOMS) {
      await open(page, width, height, `room=${room}`);
      await expect(page.locator('.hall-frame--shelf')).toHaveCount(shelf);
      expect(await collisions(page), `${room} at ${width}`).toEqual([]);
    }
});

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

test('by keyboard: Tab in the order the eye reads, the switch by arrows, each panel takes the focus and gives it back; axe passes', async ({
  page,
}) => {
  await open(page, 1280, 720);
  const stops = (await tabStops(page)).map((s) => s.name);
  expect(stops.slice(0, 5)).toEqual([
    '← Square',
    'Ground floor',
    'Your rank: Ghost of the Ether',
    'Report a problem or send an idea',
    'Lessons',
  ]);
  // The next step’s bar is at the bottom, and comes last.
  expect(stops.slice(-2)).toEqual(['Chapter 2: The Upper Stair', 'Go']);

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

  await test.step('axe on the picture', async () => {
    await open(page, 1280, 720, 'room=court');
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
  });

  await test.step('axe on an open panel’s gold button', async () => {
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
});
