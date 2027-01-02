import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';
import places from '../../src/assets/places/places.json' with { type: 'json' };
import { fromTheSquare } from './opening.ts';

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
/** The Gatekeeper waits downstairs, while the road's next step is the key upstairs. */
const TRIAL = { unlocked: 8, met: [...'KMURESNA'], runs: 1 };

type Room = 'Ground floor' | 'Lamp room';
const DOT = /, your next step is here$/;

const tab = (page: Page, name: Room) => page.getByRole('tab', { name: new RegExp(`^${name}`) });
const room = (page: Page) => page.getByRole('tabpanel');
const sign = (page: Page, title: string) =>
  room(page).getByRole('button', { name: new RegExp(`^${title}\\b`) });
const go = (page: Page) => page.getByRole('button', { name: 'Go', exact: true });
const rankButton = (page: Page) => page.getByRole('button', { name: /^Your rank:/ });
const chapterButton = (page: Page) => page.getByRole('button', { name: /^Chapter \d+: / });
const toHall = (page: Page) => page.getByRole('button', { name: '← Tower hall' });
const toSquare = (page: Page) => page.getByRole('link', { name: '← Square', exact: true });
const lamps = (page: Page) => page.getByRole('img', { name: /lamps lit/ });
const dial = (within: Locator) =>
  within.getByRole('group', { name: 'Letter speed in words per minute' });

/** The room is shown and its signs are the chosen tab's. */
async function inRoom(page: Page, name: Room) {
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
}

async function arrive(page: Page, state: object | null = null) {
  await signedIn(page, [], [], state);
  await page.goto('/signal-tower');
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
}

test.describe('the way in, the two rooms and the way back (#1005)', () => {
  test(
    'a new player: both floors, a station of each and back, Go',
    { tag: '@phone' },
    async ({ page }) => {
      await arrive(page);
      await inRoom(page, 'Ground floor');
      await expect(page.getByRole('tablist', { name: 'Rooms' }).getByRole('tab')).toHaveCount(2);
      await expect(tab(page, 'Lamp room')).not.toHaveAccessibleName(DOT);
      await expect(room(page).getByRole('button')).toHaveCount(3);
      await expect(sign(page, 'Pairs')).toHaveAccessibleName(
        /Pairs needs 4 letters\. Learn 2 more in Lessons\..*not open yet$/,
      );
      await expect(sign(page, 'Lessons')).toHaveAccessibleName(
        /Lesson 1\s· Hear K and M.*your next step$/,
      );
      await expect(sign(page, 'Instant Recognition')).toHaveAccessibleName(
        /Name the letter before the lamp fades/,
      );
      await expect(sign(page, 'Instant Recognition')).not.toHaveAccessibleName(/your next step/);
      await expect(lamps(page)).toHaveAccessibleName('2 of 8 lamps lit');
      await expect(rankButton(page)).toContainText('Initiate');
      await expect(chapterButton(page)).toHaveAccessibleName('Chapter 1: Embers');
      await expect(page.getByText('Hear your first two sounds, K and M.')).toBeVisible();
      await expect(go(page)).toBeVisible();
      await expect(toSquare(page)).toBeVisible();
      // Opened by its address, the words for screen readers are still not drawn.
      const hidden = await rankButton(page).getByText('Your rank:').boundingBox();
      expect(hidden?.width ?? 0).toBeLessThanOrEqual(1);

      await test.step('upstairs: three stations, the locked ones saying when', async () => {
        await tab(page, 'Lamp room').click();
        await inRoom(page, 'Lamp room');
        await expect(tab(page, 'Ground floor')).toHaveAccessibleName(DOT);
        await expect(room(page).getByRole('button')).toHaveCount(3);
        await expect(sign(page, 'Codebook')).toHaveAccessibleName(
          /Opens at step 11\s· The Logbook’s Words.*not open yet$/,
        );
        await expect(sign(page, 'Radio Room')).toHaveAccessibleName(/not open yet$/);
        await expect(lamps(page)).toHaveCount(0);
      });

      await test.step('a station of each floor opens and leads back to it', async () => {
        for (const [at, title, heading] of [
          ['Lamp room', 'Sending', 'Send with your own hand'],
          ['Ground floor', 'Instant Recognition', 'Instant Recognition'],
        ] as const) {
          await tab(page, at).click();
          await sign(page, title).click();
          await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
          await expect(page.getByRole('tablist', { name: 'Rooms' })).toHaveCount(0);
          await toHall(page).click();
          await inRoom(page, at);
        }
      });

      await test.step('Go opens the next step, and the way back is its floor', async () => {
        await tab(page, 'Lamp room').click();
        await go(page).click();
        await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
        await toHall(page).click();
        await inRoom(page, 'Ground floor');
      });
    },
  );

  test('by keyboard and screen reader: the switch, a locked sign, the panels, axe', async ({
    page,
  }) => {
    await arrive(page);
    await tab(page, 'Ground floor').focus();
    for (const [key, name] of [
      ['ArrowRight', 'Lamp room'],
      ['ArrowRight', 'Ground floor'],
      ['ArrowLeft', 'Lamp room'],
      ['Home', 'Ground floor'],
      ['End', 'Lamp room'],
    ] as const) {
      await page.keyboard.press(key);
      await inRoom(page, name);
      await expect(tab(page, name)).toBeFocused();
    }
    expect(await problems(page), 'Lamp room').toEqual([]);
    for (const [what, opener, title] of [
      ['a locked sign', sign(page, 'Codebook'), 'Codebook'],
      ['your rank', rankButton(page), 'Initiate'],
      ['the story', chapterButton(page), 'Chapter 1: Embers'],
    ] as const) {
      // A second Enter this soon after the last one would be taken for a double press.
      await pastDoubleTap(page);
      await opener.focus();
      await page.keyboard.press('Enter');
      const panel = page.getByRole('dialog', { name: title });
      await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused();
      expect(await problems(page), what).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });

  test('while the records load it says so, and a failed load can be tried again', async ({
    page,
  }) => {
    await signedIn(page);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    let down = true;
    await page.route('**/rest/v1/subject_progress*', async (route) => {
      // The square’s own reads go through: it is the tower’s that waits.
      if (new URL(page.url()).pathname === '/') return route.fallback();
      await held;
      if (down) await route.fulfill({ status: 500, json: { message: 'down' } });
      else await route.fallback();
    });
    await fromTheSquare(page, '/signal-tower');
    await expect(page.getByText('Lighting the lamps…')).toBeVisible();
    await expect(go(page)).toHaveCount(0);
    release();
    await expect(page.getByText('The tower’s records couldn’t be read.')).toBeVisible();
    await expect(page.getByRole('link', { name: /square/i })).toBeVisible();
    down = false;
    await page.reload();
    await inRoom(page, 'Ground floor');
  });
});

test.describe('trials, lamps and the end of the road (#1005)', () => {
  test('a waiting trial stands at the gate, downstairs, and opens', async ({ page }) => {
    await arrive(page, TRIAL);
    await inRoom(page, 'Ground floor');
    await expect(tab(page, 'Lamp room')).toHaveAccessibleName(DOT);
    await expect(lamps(page)).toHaveAccessibleName('8 of 8 lamps lit');
    await expect(sign(page, 'Lessons')).toHaveAccessibleName(/Practice your letters/);
    // Eight letters take the picture's lamp2 to lamp9: lamp1 is left bare, not the top one.
    const lit = await lamps(page)
      .locator('img')
      .evaluateAll((all: HTMLElement[]) =>
        all.map((e) => [e.style.getPropertyValue('--fx'), e.style.getPropertyValue('--fy')]),
      );
    const [{ width, height, stations }] = places.ground.pictures as [
      (typeof places.ground.pictures)[0],
    ];
    const point = ([x, y]: string[] = []) => [
      Math.round(Number(x) * width),
      Math.round(Number(y) * height),
    ];
    expect(point(lit[0])).toEqual(stations.lamp2);
    expect(point(lit.at(-1))).toEqual(stations.lamp9);
    const gate = sign(page, 'Face the Gatekeeper');
    await expect(gate).toHaveAccessibleName(/Trial\s· Chapter\s1/);
    // The gate stands open: its picture was fetched.
    await expect
      .poll(() =>
        page.evaluate(() =>
          performance.getEntriesByType('resource').some((e) => e.name.includes('/ground-open-')),
        ),
      )
      .toBe(true);
    await tab(page, 'Lamp room').click();
    await expect(sign(page, 'Face the Gatekeeper')).toHaveCount(0);
    await tab(page, 'Ground floor').click();
    await gate.click();
    await expect(page.getByRole('heading', { name: 'The Gatekeeper' })).toBeVisible();
    await expect(page.getByText('50 characters · 90% to pass · +50 XP')).toBeVisible();
    // Said once, not again in the trial's words above it (#1413).
    await expect.soft(page.getByText(/90%/)).toHaveCount(1);
    await page.getByRole('button', { name: 'Face the trial' }).click();
    await expect(page.getByText(/Listening/)).toBeVisible();
    await toHall(page).click();
    await inRoom(page, 'Ground floor');

    await test.step('a rank earned is taken over the hall, and the button carries it', async () => {
      await signedIn(page, [], [], { unlocked: 41, met: [...KOCH], trials: [1, 2, 3, 4, 5] });
      await page.goto('/signal-tower');
      const card = page.getByRole('dialog', { name: 'Listener' });
      await card.getByRole('button', { name: 'Take the rank' }).click();
      await expect(card).toHaveCount(0);
      await expect(rankButton(page)).toContainText('Listener');
    });
  });
});

test.describe('the panels (#1005)', () => {
  test('a speed that can’t be saved says so and the dial goes back; a second try keeps it', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 5, met: [...'KMUR'] });
    let down = true;
    await page.route('**/rest/v1/rpc/save_state_on', (route) =>
      down ? route.fulfill({ status: 500, json: { message: 'offline' } }) : route.fallback(),
    );
    await page.goto('/signal-tower');
    await rankButton(page).click();
    const panel = page.getByRole('dialog');
    await dial(panel).getByRole('button', { name: '18' }).click();
    // In the panel: behind it, the player would never see it.
    await expect(panel.getByRole('alert')).toContainText('Your speed couldn’t be saved.');
    await expect(dial(panel).getByRole('button', { name: '18' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(dial(panel).getByRole('button', { name: 'Auto' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    down = false;
    await dial(panel).getByRole('button', { name: '18' }).click();
    await expect(panel.getByText('letters at 18').first()).toBeVisible();
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await rankButton(page).click();
    await expect(dial(panel).getByRole('button', { name: '18' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

/** Text drawn smaller than 12 px; words only for screen readers don't count. */
const small = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const words = node.textContent?.trim();
      if (!el || !words || !el.checkVisibility({ checkVisibilityCSS: true })) continue;
      // As drawn: the font's size through every scale on the way (a viewBox, a transform).
      let scale = 1;
      let up: Element | null = el;
      if (el instanceof SVGGraphicsElement) {
        const m = el.getCTM();
        if (m) scale = Math.hypot(m.c, m.d);
        up = el.ownerSVGElement;
      }
      for (; up; up = up.parentElement) {
        const { transform, scale: own } = getComputedStyle(up);
        if (transform !== 'none') {
          const m = new DOMMatrix(transform);
          scale *= Math.hypot(m.c, m.d);
        }
        if (own !== 'none') scale *= parseFloat(own.split(' ')[1] ?? own);
      }
      let clipped = false;
      for (let up: Element | null = el; up; up = up.parentElement)
        if (getComputedStyle(up).clip !== 'auto') clipped = true;
      const size = parseFloat(getComputedStyle(el).fontSize) * scale;
      if (!clipped && size < 11.99) found.push(`${words}: ${size}px`);
    }
    return found;
  });

/** Signs that something else is drawn over, at any of a grid of points. */
const covered = (signs: Locator) =>
  signs.evaluateAll((all) =>
    all.flatMap((el) => {
      const r = el.getBoundingClientRect();
      for (const fx of [0.04, 0.5, 0.96])
        for (const fy of [0.04, 0.5, 0.96]) {
          const on = document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy);
          if (!el.contains(on)) return [`${el.textContent} at ${fx},${fy}: ${on?.className}`];
        }
      return [];
    }),
  );

/** The whole screen at 360×640. */
async function laidOut(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(await small(page), 'text under 12 px').toEqual([]);
  const signs = room(page).getByRole('button');
  const boxes = await signs.evaluateAll((all) =>
    all.map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.textContent, x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
        `${a.name} overlaps ${b.name}`,
      ).toBe(true);
  expect(await covered(signs), 'signs under a bar or each other').toEqual([]);
  // The bars stay inside what the frame says they cover (layout.ts's clearArea).
  const clear = { top: 117, bottom: 114 };
  for (const [name, thing] of [
    ['the way back', toSquare(page)],
    ['the switch', page.getByRole('tablist', { name: 'Rooms' })],
    ['the rank', rankButton(page)],
  ] as const) {
    const box = await thing.boundingBox();
    expect((box?.y ?? Infinity) + (box?.height ?? 0), name).toBeLessThanOrEqual(clear.top + 0.5);
  }
  // Go's parent is the bar.
  const bar = await go(page).locator('..').boundingBox();
  expect(bar?.y ?? 0, 'the next step’s bar').toBeGreaterThanOrEqual(640 - clear.bottom - 0.5);

  const over = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    tall: document.documentElement.scrollHeight - innerHeight,
  }));
  expect(over, 'scrolls sideways, or taller than one screen').toEqual({ wide: 0, tall: 0 });
}

// The tightest screen, with the longest next-step line on the road.
test('at 360x640 the signs fit, no text under 12 px, nothing covered', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await arrive(page, morseSeed(MORSE_ROAD.length - 1) as object);
  for (const at of ['Ground floor', 'Lamp room'] as const) {
    await tab(page, at).click();
    await inRoom(page, at);
    await laidOut(page);
  }
  // The square at the same size: it has its own signs and words (#1013).
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Go', exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await small(page), 'the square: text under 12 px').toEqual([]);
});

/** WCAG 2.2 A and AA, as accessibility.spec.ts runs it. */
async function problems(page: Page): Promise<string[]> {
  await page.waitForLoadState('networkidle');
  // Half faded or grown in, axe reads the words as standing on the bare ground.
  await expect(page.locator('.place-picture img')).toHaveCSS('opacity', '1');
  // Not the panel's scroll-driven edge (dialog-more), which never finishes.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline)
        .map((a) => a.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
  );
}
