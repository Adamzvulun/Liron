import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, type Extras } from './fake-supabase.ts';
import { box, player } from './square.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

/*
 * The square's signs at a readable size (#1011, docs/design/redrawn-v0/square-layout.md, rules 1
 * to 3). Names assumed: a sign is .city__plaque (its box and children are the whole sign: badge,
 * .city__board and post) inside its place's link; a friend's name is .city__friend-name.
 */

const onPhone = () => test.info().project.name === 'phone';
const PLACES = [
  ['tower', /^Signal Tower: /, '/signal-tower'],
  ['caravanserai', /^Caravanserai: /, '/caravanserai'],
  ['board', /^Notice Board: /, '/notice-board'],
  ['house', /^Your House: /, '/house'],
  ['market', /^Market: /, '/market'],
  ['arena', 'The Arena', '/arena'],
] as const;

const link = (page: Page, id: string) => page.locator(`a.city__place--${id}`);
const sign = (page: Page, id: string) => link(page, id).locator('.city__plaque');
const bar = (page: Page) => page.getByRole('navigation', { name: 'Next on your road' });

/** The picture, the fonts and the bar's step: the square as it stays. */
async function settled(page: Page) {
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(bar(page)).toBeVisible();
  await expect(page.locator('.city__plaque')).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
}

/** Brings a sign to the middle of an upright view; elsewhere nothing scrolls. */
const bringIn = (page: Page, id: string) =>
  sign(page, id).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));

/** The places whose sign wears a board unlike the others': the gold one. */
const gold = (page: Page) =>
  page.locator('.city__plaque').evaluateAll((signs) => {
    const boards = signs.map((s) =>
      [s, ...s.querySelectorAll('*')]
        .map((e) => getComputedStyle(e).borderImageSource)
        .filter((b) => b !== 'none')
        .join(),
    );
    if (boards.includes('')) return ['a sign with no board'];
    return signs
      .filter((_, i) => boards.filter((b) => b === boards[i]).length === 1)
      .map((s) => /city__place--(\w+)/.exec(s.closest('a')?.className ?? '')?.[1]);
  });

/**
 * Everything wrong with the square as it stands: overlaps, words too small, taps too small.
 * Boxes are the stage's own, so for an upright view they hold wherever it is scrolled to.
 */
const faults = (page: Page) =>
  page.evaluate(() => {
    type Box = { what: string; left: number; top: number; right: number; bottom: number };
    const view = document.querySelector('.city__view') as HTMLElement;
    const upright = !!document.querySelector('.city--pan');
    const sideways = !upright && innerHeight <= 500;
    const out: string[] = [];
    const rect = (what: string, e: Element): Box => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return { what, left, top, right, bottom };
    };
    const meet = (a: Box, b: Box) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    /** Screen pixels per layout pixel: the stage's scale and the sign's or name's own. */
    const zoom = (e: HTMLElement) => e.getBoundingClientRect().width / e.offsetWidth;
    const px = (e: Element) => parseFloat(getComputedStyle(e).fontSize);

    const signs = [...document.querySelectorAll<HTMLElement>('.city__plaque')].map((s) => {
      const what = `the sign “${s.textContent}”`;
      // What is drawn: badge, board and post one by one, so the air beside a post is free.
      const inner = [...s.querySelectorAll('*')].filter(
        (e) => !e.closest('.visually-hidden, .city__new'),
      );
      const parts = (inner.length ? inner : [s])
        .map((e) => rect(what, e))
        .filter((r) => r.right > r.left && r.bottom > r.top);
      const all: Box = {
        what,
        left: Math.min(...parts.map((r) => r.left)),
        top: Math.min(...parts.map((r) => r.top)),
        right: Math.max(...parts.map((r) => r.right)),
        bottom: Math.max(...parts.map((r) => r.bottom)),
      };
      // Words: the name at 14 px, the Arabic line at 12 (rule 1).
      const texts = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
      for (let t = texts.nextNode(); t; t = texts.nextNode()) {
        const el = t.parentElement as HTMLElement;
        if (!t.textContent?.trim() || el.closest('.visually-hidden, .city__new')) continue;
        const size = px(el) * zoom(s);
        if (size < (el.lang === 'ar' ? 11.99 : 13.9)) {
          out.push(`${what}: “${t.textContent}” is ${size.toFixed(1)} px`);
        }
      }
      const width = all.right - all.left;
      const height = all.bottom - all.top;
      if (width < 44 || height < 44) {
        out.push(`${what} is ${Math.round(width)} by ${Math.round(height)} to tap`);
      }
      return { all, parts };
    });

    const figure = (what: string, e: Element) => {
      const r = rect(what, e);
      const w = r.right - r.left;
      const h = r.bottom - r.top;
      // The drawing is 200 by 330: the head starts about 56 down and the feet are at 300.
      const body = { ...r, left: r.left + w * 0.3, right: r.right - w * 0.3 };
      return {
        face: { ...body, what: `${what}’s face`, top: r.top + h * 0.17, bottom: r.top + h * 0.5 },
        body: { ...body, what, top: r.top + h * 0.17, bottom: r.top + (h * 300) / 330 },
      };
    };
    const others = [
      ...[...document.querySelectorAll('.city__friend')].map((f) =>
        figure(`friend “${f.textContent}”`, f.querySelector('svg') as Element),
      ),
      figure('Nour', document.querySelector('.city__nour svg') as Element),
    ];
    const you = figure('you', document.querySelector('.city__figure') as Element);
    const faces = [...others, you].map((f) => f.face);
    const names = [...document.querySelectorAll<HTMLElement>('.city__friend-name')].map((n) => {
      const size = px(n) * zoom(n);
      if (size < 11.9) out.push(`the name “${n.textContent}” is ${size.toFixed(1)} px`);
      return rect(`the name “${n.textContent}”`, n);
    });
    const plots = [...document.querySelectorAll<SVGPolygonElement>('.city__plot polygon')].map(
      (p) => {
        const m = p.getScreenCTM() as DOMMatrix;
        return [...p.points].map((q) => new DOMPoint(q.x, q.y).matrixTransform(m));
      },
    );
    const onPlot = (b: Box) =>
      plots.some((ring) => {
        for (let x = b.left; x <= b.right; x += 2) {
          for (let y = b.top; y <= b.bottom; y += 2) {
            let inside = false;
            ring.forEach((p, i) => {
              const q = ring[(i + 1) % ring.length] as DOMPoint;
              if (p.y > y !== q.y > y && x < p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y)) {
                inside = !inside;
              }
            });
            if (inside) return true;
          }
        }
        return false;
      });

    const nextBar = rect('the Next bar', document.querySelector('.square-next') as Element);
    const top = sideways
      ? [...document.querySelectorAll('.hud__player, .hud__purse, .hud__gear')].map((e) =>
          rect('the top bar', e),
        )
      : [];

    const all = signs.map((s) => s.all);
    signs.forEach((s, i) => {
      const things = [...faces, ...names, nextBar, ...top];
      for (const o of [...signs.slice(i + 1).flatMap((n) => n.parts), ...things]) {
        if (s.parts.some((part) => meet(part, o))) out.push(`${s.all.what} is on ${o.what}`);
      }
      if (s.parts.some(onPlot)) out.push(`${s.all.what} is on a free plot`);
    });
    names.forEach((n, i) => {
      for (const o of [...names.slice(i + 1), ...faces, nextBar]) {
        if (meet(n, o)) out.push(`${n.what} is on ${o.what}`);
      }
    });
    if (onPlot(nextBar)) out.push('the Next bar is on a free plot');
    for (const f of others) {
      if (meet(f.body, nextBar)) out.push(`the Next bar is over ${f.body.what}`);
    }
    // Only the soles of your boots may be behind the bar: measured on what is painted (the shadow
    // is an ellipse, the figure is paths), as the drawing's box has air around it.
    const drawn = [...document.querySelectorAll('.city__figure path')]
      .filter((p) => !p.closest('defs, clipPath, mask'))
      .map((p) => p.getBoundingClientRect())
      .filter((r) => r.height > 0);
    if (!drawn.length) out.push('your figure is not painted');
    const feet = Math.max(...drawn.map((r) => r.bottom));
    const hidden = feet - nextBar.top;
    if (meet({ ...you.body, bottom: feet }, nextBar) && hidden > 3) {
      out.push(`the Next bar is over your legs: ${hidden.toFixed(1)} px`);
    }

    // Nothing runs off the screen. An upright view pans, so there only top and bottom count.
    const seen = upright
      ? view.getBoundingClientRect()
      : new DOMRect(0, 0, innerWidth, innerHeight);
    for (const b of [...all, ...names, ...faces]) {
      const cutX = !upright && (b.left < seen.left - 0.5 || b.right > seen.right + 0.5);
      if (cutX || b.top < seen.top - 0.5 || b.bottom > seen.bottom + 0.5) {
        out.push(`${b.what} runs off the screen`);
      }
    }
    return [...new Set(out)];
  });

/**
 * For the view as it is scrolled now: a sign wholly in it shows and takes a 44 px tap, a cut one
 * hides. Answers what is wrong, and which signs show.
 */
const inView = (page: Page) =>
  page.evaluate(() => {
    const view = (document.querySelector('.city__view') as Element).getBoundingClientRect();
    const upright = !!document.querySelector('.city--pan');
    const wrong: string[] = [];
    const shown: string[] = [];
    for (const s of document.querySelectorAll<HTMLElement>('.city__plaque')) {
      const r = s.getBoundingClientRect();
      const name = s.textContent ?? '';
      const visible = s.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      const whole = r.left >= view.left + 1 && r.right <= view.right - 1;
      const cut = r.left < view.left - 2 || r.right > view.right + 2;
      if (upright && cut && visible) wrong.push(`${name} shows while cut`);
      if ((!upright || whole) && !visible) wrong.push(`${name} is hidden while in view`);
      if (!whole || !visible) continue;
      shown.push(name);
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const missed = [
        [x, y],
        [x, y - 21],
        [x, y + 21],
        [x - 21, y],
        [x + 21, y],
      ].filter(([a = 0, b = 0]) => {
        const at = document.elementFromPoint(a, b);
        // Upright, the picture runs under today's top bar; the new top is #1012.
        return !s.closest('a')?.contains(at) && !(upright && at?.closest('.city__overlay'));
      });
      if (missed.length) wrong.push(`${name} misses a tap at ${missed.length} of 5 points`);
    }
    return { wrong, shown };
  });

const LONG = 'Bartholomew-Maximilian Featherstonehaugh'; // 40 letters, the most a name can have
const FRIENDS = [
  'Christopher Vale',
  LONG,
  'Wilhelmina Stone',
  'Konstantin Weber',
  'Anneliese Martin',
  'Fatima Zahra Noor',
  'Alexandria Reeve',
  'Maximiliane Roth',
].map((name, i) => friendCard(`00000000-0000-0000-0000-0000000000f${i}`, name));

const invites = ARABIC_ROAD.map((s) => s.invite);
const LONGEST = invites.reduce((a, b) => (b.length > a.length ? b : a));
const AT_LONGEST = invites.indexOf(LONGEST);

/** The message icon (#1555) takes its own presses, and lies over no sign or name in view. */
const iconAndPlaces = (page: Page) =>
  page.evaluate(() => {
    const icon = document.querySelector('.message-icon') as HTMLElement;
    const view = document.querySelector('.city__view') as HTMLElement;
    const a = icon.getBoundingClientRect();
    const v = view.getBoundingClientRect();
    const wrong: string[] = [];
    for (const [x, y] of [
      [a.left + 3, a.top + 3],
      [a.right - 3, a.top + 3],
      [a.left + 3, a.bottom - 3],
      [a.right - 3, a.bottom - 3],
    ] as const)
      if (!icon.contains(document.elementFromPoint(x, y))) wrong.push('the icon is covered');
    for (const part of view.querySelectorAll('.city__plaque, .city__friend-name')) {
      const b = part.getBoundingClientRect();
      // Only what shows: the view cuts what is outside it.
      const left = Math.max(b.left, v.left);
      const right = Math.min(b.right, v.right);
      const top = Math.max(b.top, v.top);
      const bottom = Math.min(b.bottom, v.bottom);
      if (left < right && top < bottom && getComputedStyle(part).visibility !== 'hidden')
        if (left < a.right && a.left < right && top < a.bottom && a.top < bottom)
          wrong.push(`the icon lies on ${part.textContent}`);
    }
    return wrong;
  });

/** Everything at its longest: friends, names, the step, the player, the gold and an event. */
const full = (page: Page) =>
  player(
    page,
    { arabic: arabicSeed(AT_LONGEST) as object, practiced: ['arabic'] },
    {
      name: LONG,
      gold: 999999,
      today: { day: '2027-10-22' },
      fellowship: { friends: FRIENDS },
    },
  );

for (const [width, height, mode] of [
  [320, 568, 'upright'],
  [360, 640, 'upright'],
  [390, 664, 'upright'],
  [412, 839, 'upright'],
  [568, 320, 'sideways'],
  [640, 360, 'sideways'],
  [740, 300, 'sideways'],
  [844, 340, 'sideways'],
  [863, 360, 'sideways'],
  [844, 390, 'sideways'],
  [640, 400, 'sideways'],
  [900, 600, 'computer'],
  [900, 700, 'computer'],
  [960, 540, 'computer'],
  [1024, 768, 'computer'],
  [1280, 720, 'computer'],
  [1440, 900, 'computer'],
  [1920, 1080, 'computer'],
  [2560, 1080, 'computer'],
  [3440, 1440, 'computer'],
  [1920, 600, 'computer'],
  [5120, 1440, 'computer'],
  [1920, 540, 'computer'],
  [1920, 455, 'sideways'],
] as const) {
  test(`at ${width}x${height} every sign and name reads, and stands clear`, async ({ page }) => {
    test.skip(onPhone() === (mode === 'computer'), 'each size on its own device');
    await page.setViewportSize({ width, height });
    await full(page);
    await page.goto('/');
    await settled(page);
    await expect(bar(page)).toContainText(LONGEST);
    await expect(page.locator('.city__friend')).toHaveCount(mode === 'sideways' ? 4 : 8);
    await expect.poll(() => faults(page)).toEqual([]);

    // The longest name is cut short on screen and whole to a screen reader.
    const long = page.getByRole('link', { name: `${LONG}, a friend: visit their house` });
    await expect(long).toHaveCount(1);
    const tag = long.locator('.city__friend-name');
    await expect(tag).toHaveCSS('text-overflow', 'ellipsis');
    expect(await tag.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

    // The whole picture, a quarter of the view at a time.
    const view = page.locator('.city__view');
    const [across = 0, wide = 0] = await view.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    // Only an upright view pans; a wider window's cuts the picture's sides and stands still.
    await expect(view).toHaveCSS('overflow-x', mode === 'upright' ? 'auto' : 'visible');
    const found = new Set<string>();
    for (let left = 0; ; left += wide / 4) {
      await view.evaluate((el, x) => (el.scrollLeft = x), left);
      await expect.poll(async () => (await inView(page)).wrong).toEqual([]);
      expect(await iconAndPlaces(page), 'the message icon and the places').toEqual([]);
      (await inView(page)).shown.forEach((s) => found.add(s));
      if (left >= across - wide) break;
    }
    expect([...found], 'every sign shows somewhere').toHaveLength(6);
  });
}

test('a sign cut by an upright view hides, its building still opens, and it comes back', async ({
  page,
}) => {
  test.skip(!onPhone(), 'only an upright view pans');
  await page.setViewportSize({ width: 360, height: 640 });
  await player(page);
  await page.goto('/');
  await settled(page);
  const view = page.locator('.city__view');
  /** Scrolls until the sign's middle is on the view's right edge. */
  const halve = async () => {
    const [s, v] = [await box(sign(page, 'market')), await box(view)];
    await view.evaluate((el, by) => (el.scrollLeft += by), s.x + s.width / 2 - v.right);
  };
  await halve();
  await expect(sign(page, 'market')).toBeHidden();
  // Still a place, by name, and its building takes the tap.
  await expect(page.getByRole('link', { name: /^Market: / })).toHaveCount(1);
  const at = await link(page, 'market').evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let y = r.top + 5; y < r.bottom; y += 10) {
      for (let x = r.left + 5; x < Math.min(r.right, innerWidth); x += 10) {
        if (el.contains(document.elementFromPoint(x, y))) return { x, y };
      }
    }
    return null;
  });
  expect(at, 'some of the Market is in the view').not.toBeNull();
  await page.touchscreen.tap(at?.x ?? 0, at?.y ?? 0);
  await expect(page).toHaveURL(/\/market$/);
  await page.goBack();
  await settled(page);
  for (let i = 0; i < 2; i++) {
    await halve();
    await expect(sign(page, 'market')).toBeHidden();
    await bringIn(page, 'market');
    await expect(sign(page, 'market')).toBeVisible();
  }
});

for (const [width, height] of [
  [360, 640],
  [390, 844],
] as const) {
  test(`at ${width}x${height} 200% text moves the camera no closer`, async ({ page }) => {
    test.skip(!onPhone(), 'only an upright view pans');
    await page.setViewportSize({ width, height });
    await full(page);
    await page.goto('/');
    await settled(page);
    const stage = () =>
      page.locator('.city__stage').evaluate((el) => el.getBoundingClientRect().width);
    const before = await stage();
    expect((width * 1920) / before).toBeCloseTo(1400, -1);
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await expect.poll(stage).toBeCloseTo(before, 0);
    // Where the signs don’t fit, the view slides down too: nothing is at fault at both ends.
    const slid = async () => {
      const to = (y: number) =>
        page.locator('.city__view').evaluate((v, y) => (v.scrollTop = y), y);
      await to(0);
      const top = await faults(page);
      await to(1e6);
      const end = await faults(page);
      await to(0);
      return top.filter((f) => end.includes(f));
    };
    await expect.poll(slid).toEqual([]);
  });
}

/** Whether a sign’s name is the sign’s to press: not under the boards, not out of the view. */
const reached = (page: Page, id: string) =>
  sign(page, id).evaluate((el) => {
    const r = (el.querySelector('.city__board') ?? el).getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return el.closest('a')?.contains(hit) ?? false;
  });

/** Where the view cannot be slid, or the picture ends short of it: both ends, down and up. */
const slides = (page: Page) =>
  page.locator('.city__view').evaluate((view) => {
    const was = view.scrollTop;
    const bare: number[] = [];
    for (const end of [0, view.scrollHeight - view.clientHeight]) {
      view.scrollTop = end;
      const v = view.getBoundingClientRect();
      const p = (view.querySelector('.city__stage .place-picture') ?? view).getBoundingClientRect();
      if (p.top > v.top + 0.5 || p.bottom < v.bottom - 0.5) bare.push(end);
    }
    view.scrollTop = was;
    return {
      far: view.scrollHeight - view.clientHeight,
      drag: getComputedStyle(view).overflowY,
      bare,
    };
  });

for (const [width, height, who] of [
  [360, 640, 'all at its longest'],
  [320, 568, 'all at its longest'],
  [320, 568, 'Adam'],
] as const) {
  test(`at ${width}x${height} with 200% text every sign comes out from under the top, ${who}`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'only an upright view pans');
    await page.setViewportSize({ width, height });
    if (who === 'Adam') await player(page, {}, { name: 'Adam' });
    else await full(page);
    await page.goto('/');
    await settled(page);
    // At normal text the view slides only sideways.
    expect((await slides(page)).far).toBe(0);
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(async () => (await slides(page)).drag).toBe('auto');
    expect((await slides(page)).bare).toEqual([]);
    // A finger slides it there: as near the foot of the view as the ends allow.
    for (const [id] of PLACES) {
      await sign(page, id).evaluate((el) => el.scrollIntoView({ block: 'end', inline: 'center' }));
      // Polled: a sign cut by the edge is hidden until the browser says it is whole again.
      await expect.soft.poll(() => reached(page, id), `${id}, slid to`).toBe(true);
    }
    // A keyboard brings the sign out by itself.
    await page.locator('.city__view').evaluate((view) => view.scrollTo(0, 0));
    await page.getByRole('heading', { name: 'Waymark', level: 1 }).focus();
    const seen = new Set<string>();
    for (let i = 0; i < 40 && seen.size < PLACES.length; i++) {
      await page.keyboard.press('Tab');
      const id = await page.evaluate(
        () => document.activeElement?.className.match(/city__place--(\w+)/)?.[1],
      );
      if (!id) continue;
      seen.add(id);
      await expect.soft.poll(() => reached(page, id), `${id}, focused`).toBe(true);
    }
    expect(seen.size).toBe(PLACES.length);
  });
}

/** How the square stands: stage px across the view, the Tower's name, and any bare side. */
const framed = (page: Page) =>
  page.evaluate(() => {
    const view = (document.querySelector('.city__view') as Element).getBoundingClientRect();
    const stage = (document.querySelector('.city__stage') as Element).getBoundingClientRect();
    const picture = document.querySelector('.city__stage .place-picture img') as Element;
    const p = picture.getBoundingClientRect();
    const name = document.querySelector('.city__plaque--tower .city__board') as HTMLElement;
    return {
      across: Math.round((view.width * 1920) / stage.width),
      name:
        (parseFloat(getComputedStyle(name).fontSize) * name.getBoundingClientRect().width) /
        name.offsetWidth,
      bare: [
        p.left > view.left + 0.5 && 'left',
        p.top > view.top + 0.5 && 'top',
        p.right < view.right - 0.5 && 'right',
        p.bottom < view.bottom - 0.5 && 'bottom',
      ].filter(Boolean),
    };
  });

/*
 * The camera further back on a computer and a phone on its side (#1472): 2400 of the stage across,
 * filled to every side, the names the size they were before, and one file of the picture asked for.
 */
for (const [width, height, name, file] of [
  [1280, 720, 18, 'square-1920'],
  [1440, 900, 22.5, 'square-1920'],
  [1920, 1080, 27, 'square-2560'],
  [1024, 768, 17.55, 'square-1920'],
  [844, 390, 14, 'square-1700'],
] as const) {
  test(`at ${width}x${height} the square stands back, filled, its words as large`, async ({
    page,
  }) => {
    const phone = height <= 500;
    test.skip(onPhone() !== phone, 'each size on its own device');
    await page.setViewportSize({ width, height });
    const asked: string[] = [];
    page.on('request', (r) => {
      const found = /square-(tall-1080|tall|1700|1920|2560)[^/]*\.avif/.exec(r.url())?.[1];
      if (found) asked.push(`square-${found}`);
    });
    await player(page);
    await page.goto('/');
    await settled(page);
    const now = await framed(page);
    expect(now.across).toBeCloseTo(2400, -1);
    expect(now.bare).toEqual([]);
    expect(now.name).toBeCloseTo(name, 0);
    expect(asked).toEqual([file]);
  });
}

// One file per phone, by its size and density, and the same one asked ahead from the House.
for (const [width, height, dense, file] of [
  [667, 375, 2, '1700'],
  [896, 414, 2, '1700'],
  [852, 393, 3, '1700'],
  [360, 640, 1.5, 'tall-1080'],
  [393, 852, 3, 'tall-1080'],
  [600, 960, 2, 'tall'],
] as const) {
  test.describe(`at ${width}x${height} @${dense}`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: dense });
    for (const path of ['/', '/house']) {
      test(`${path} asks for one file of the square`, async ({ page }) => {
        test.skip(!onPhone(), 'phone screens');
        const asked: string[] = [];
        page.on('request', (r) => {
          const found = /square-(tall-1080|tall|1700|1920|2560)[^/]*\.avif/.exec(r.url())?.[1];
          if (found) asked.push(found);
        });
        await player(page);
        await page.goto(path);
        if (path === '/') await settled(page);
        await expect.poll(() => asked).toEqual([file]);
      });
    }
  });
}

/** Stage px across and any bare side, once the view has followed the window to `across`. */
async function follows(page: Page, across: number) {
  await expect.poll(async () => (await framed(page)).across).toBeGreaterThanOrEqual(across - 5);
  await expect.poll(async () => (await framed(page)).across).toBeLessThanOrEqual(across + 5);
  await expect.poll(async () => (await framed(page)).bare).toEqual([]);
}

test('the window resized, the picture still fills it and the signs stand clear', async ({
  page,
}) => {
  test.skip(onPhone(), 'a window that is dragged');
  await player(page);
  await page.goto('/');
  await settled(page);
  // Each with the stage px it shows across: a wider upright window sees the tall picture's 1920.
  for (const [width, height, across] of [
    [1920, 1080, 2400],
    [2560, 1080, 2400],
    [1024, 768, 2400],
    [1024, 1366, 1920],
    [1280, 720, 2400],
  ] as const) {
    await page.setViewportSize({ width, height });
    await follows(page, across);
    await expect.poll(() => faults(page)).toEqual([]);
  }
  await sign(page, 'market').click();
  await expect(page).toHaveURL(/\/market$/);
});

test('a phone turned to its side follows, and a tap goes where it points', async ({ page }) => {
  test.skip(!onPhone(), 'a phone is turned');
  await page.setViewportSize({ width: 390, height: 844 });
  await player(page);
  await page.goto('/');
  await settled(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await follows(page, 2400);
  await expect.poll(() => faults(page)).toEqual([]);
  await sign(page, 'market').tap();
  await expect(page).toHaveURL(/\/market$/);
});

test('a tap on each sign opens its place, and back again', async ({ page }) => {
  test.skip(!onPhone(), 'a finger');
  await player(page);
  await page.goto('/');
  // The first place twice: there and back again.
  for (const [id, , path] of [PLACES[0], ...PLACES]) {
    await settled(page);
    await bringIn(page, id);
    await expect(sign(page, id)).toBeVisible();
    await sign(page, id).tap();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    // Just back, a tap is taken for a second press and does nothing (useDialogFocus): a real pause.
    await page.waitForTimeout(600);
  }
});

test('Enter on each place opens it, with its sign ringed while in focus', async ({ page }) => {
  test.skip(onPhone(), 'no keyboard on the phone');
  await player(page);
  await page.goto('/');
  for (const [id, name, path] of PLACES) {
    await settled(page);
    await expect(sign(page, id).locator('.city__board')).toHaveCSS('outline-style', 'none');
    const place = page.getByRole('link', { name, exact: typeof name === 'string' });
    await place.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(place).toBeFocused();
    await expect(sign(page, id).locator('.city__board')).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.goBack();
  }
});

test('the next step’s place alone has the gold sign, and the gold follows the step', async ({
  page,
}) => {
  const seed = {
    morse: undefined as object | undefined,
    arabic: undefined as object | undefined,
    practiced: [] as string[],
  };
  await player(page, seed);
  await page.goto('/');
  // A new player: the first step is in the tower.
  await settled(page);
  await expect(bar(page)).toContainText('Signal Tower');
  await expect.poll(() => gold(page)).toEqual(['tower']);

  Object.assign(seed, { arabic: arabicSeed(2), practiced: ['arabic'] });
  await page.reload();
  await settled(page);
  await expect(bar(page)).toContainText('Caravanserai');
  await expect.poll(() => gold(page)).toEqual(['caravanserai']);

  // Into a hall and back, with the other road practiced since.
  await bar(page).getByRole('link', { name: 'Go' }).click();
  await expect(page).toHaveURL(/\/caravanserai/);
  Object.assign(seed, { morse: { unlocked: 6, runs: 3 }, practiced: ['morse', 'arabic'] });
  await page.goBack();
  await expect(bar(page)).toContainText('Signal Tower');
  await expect.poll(() => gold(page)).toEqual(['tower']);

  // Every road walked: tonight's line still has its place.
  Object.assign(seed, {
    morse: morseSeed(MORSE_ROAD.length),
    arabic: arabicSeed(ARABIC_ROAD.length),
  });
  await page.reload();
  await settled(page);
  await expect(bar(page)).toContainText('Tonight:');
  await expect.poll(() => gold(page)).toEqual(['tower']);
});

test('the signs stand while the roads load, and when they fail', async ({ page }) => {
  await player(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  let down = false;
  await page.route('**/rest/v1/subject_progress*', async (route) => {
    await held;
    if (down) return route.fulfill({ status: 500, json: { message: 'down' } });
    await route.fallback();
  });
  await page.goto('/');
  await expect(page.locator('.city__plaque')).toHaveCount(6);
  // No step yet, so no gold.
  await expect.poll(() => gold(page)).toEqual([]);
  arrive();
  await settled(page);
  await expect.poll(() => gold(page)).toEqual(['tower']);

  down = true;
  await page.reload();
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.getByLabel('Gold: 31')).toBeAttached();
  for (const [id] of PLACES) {
    await bringIn(page, id);
    await expect(sign(page, id)).toBeVisible();
  }
});

test('with the picture blocked every sign still reads on its board', async ({ page }) => {
  await player(page);
  await page.route(/\/square-[^/]*\.(avif|webp|jpe?g|png)/, (route) => route.abort());
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  await expect(page.locator('.city__stage .place-picture--in')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => gold(page)).toEqual(['tower']);
  await expect
    .poll(async () => (await faults(page)).filter((f) => / px$|to tap/.test(f)))
    .toEqual([]);
  for (const [id] of PLACES) {
    await bringIn(page, id);
    await expect(sign(page, id)).toBeVisible();
  }
  await bringIn(page, 'tower');
  await sign(page, 'tower').click();
  await expect(page).toHaveURL(/\/signal-tower$/);
});

for (const [width, height] of [
  [280, 480],
  [256, 420],
  // A computer's window at 400% zoom and near it: the small set, badges alone.
  [320, 256],
  [500, 300],
  [512, 288],
] as const) {
  test(`at ${width}x${height} a badge takes its whole 44 px tap, with no board over it`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'sizes for the phone; one run is enough');
    await page.setViewportSize({ width, height });
    await player(page);
    await page.goto('/');
    await settled(page);
    // Today's top and a message lie over signs this small (square-layout.md, “Not at zero”): this
    // is about what the signs themselves take from each other.
    await page.addStyleTag({ content: '.lobby__top { display: none }' });
    for (const [id] of PLACES) {
      await bringIn(page, id);
      await expect(sign(page, id).locator('.city__board')).toBeHidden();
      await expect(sign(page, id).locator('.city__badge')).toBeVisible();
      const missed = () =>
        sign(page, id).evaluate((s) => {
          const b = (s.querySelector('.city__badge') as Element).getBoundingClientRect();
          const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
          const out: string[] = [];
          for (const [dx, dy] of [
            [0, 0],
            [-21, 0],
            [21, 0],
            [0, -21],
            [0, 21],
          ] as const) {
            // The picture's edge can cut a badge's margin off the screen.
            if (x + dx < 0 || x + dx >= innerWidth) continue;
            const hit = document.elementFromPoint(x + dx, y + dy);
            if (hit?.closest('a') !== s.closest('a')) {
              out.push(
                `${dx},${dy} is ${hit?.closest('a')?.className ?? hit?.getAttribute('class')}`,
              );
            }
          }
          return out;
        });
      await expect.poll(missed, id).toEqual([]);
    }
  });
}

test('the square never scrolls under a drag or a focus', async ({ page }) => {
  await player(page);
  await page.goto('/');
  await settled(page);
  const top = await page.locator('.city').evaluate((e) => {
    e.scrollTop = 999;
    return e.scrollTop;
  });
  expect(top).toBe(0);
});

test('a keyboard sees where a cut sign is', async ({ page }) => {
  test.skip(!onPhone(), 'only an upright view pans');
  await page.setViewportSize({ width: 360, height: 640 });
  await player(page);
  await page.goto('/');
  await settled(page);
  /** Drags the view until half the Market's sign is past its right edge. */
  const cut = async () => {
    const [s, v] = [await box(sign(page, 'market')), await box(page.locator('.city__view'))];
    await page
      .locator('.city__view')
      .evaluate((el, by) => (el.scrollLeft += by), s.x + s.width / 2 - v.right);
    await expect(sign(page, 'market')).toHaveAttribute('data-cut', '');
  };
  await cut();
  await expect(sign(page, 'market')).toBeHidden();
  // A key first, so that the browser draws the focus. Focus brings the sign into the view.
  await page.keyboard.press('Shift');
  await link(page, 'market').evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  await expect(sign(page, 'market')).not.toHaveAttribute('data-cut');
  // Not 1: a fraction of a pixel is lost to the scale.
  await expect(sign(page, 'market')).toBeInViewport({ ratio: 0.99 });
  // Dragged off again, with the focus still on it: it shows, cut as it is.
  await cut();
  await expect(sign(page, 'market')).toBeVisible();
});

test('a friend in focus wears the ring Nour wears', async ({ page }) => {
  await player(page, {}, { fellowship: { friends: FRIENDS.slice(0, 1) } });
  await page.goto('/');
  await settled(page);
  const friend = page.locator('a.city__friend');
  await expect(friend).toBeVisible();
  // A key first, so that the browser draws the focus.
  await page.keyboard.press('Shift');
  await friend.focus();
  // Part by part: browsers write the `outline` shorthand in different orders.
  await expect(friend).toHaveCSS('outline-color', 'rgb(36, 22, 14)');
  await expect(friend).toHaveCSS('outline-style', 'solid');
  await expect(friend).toHaveCSS('outline-width', '3px');
  await expect(friend).toHaveCSS('box-shadow', 'rgb(255, 211, 107) 0px 0px 0px 8px');
});

/*
 * A press lands where it started (#1546). What is pressed dims (#1143), and a dimmed link stacks
 * differently: whatever then comes over it takes the release, or the whole tap.
 */
const FOUR = ['Basma', 'Chen', 'Samantha', 'Konstantin Weber'].map((name, i) =>
  friendCard(`00000000-0000-0000-0000-0000000000e${i}`, name),
);
/** Sizes pressed with a mouse, and with a finger. */
const MOUSE = [
  [900, 670],
  [1024, 768],
  [1280, 800],
  [1440, 900],
] as const;
const FINGER = [
  [360, 640],
  [390, 844],
  [640, 360],
  [844, 390],
] as const;

const HOUSE_OVER = ['900x670', '1024x768', '640x360'];

interface Point {
  what: string;
  x: number;
  y: number;
}

/** Spots on a box as parts of its width and height, `inset` px in from a named end. */
const spots = (
  on: Locator,
  what: string,
  across: readonly (number | 'left' | 'right')[],
  down: readonly number[],
  inset = 3,
) =>
  on.evaluate(
    (el, { what, across, down, inset }) => {
      const r = el.getBoundingClientRect();
      return down.flatMap((fy) =>
        across.map((fx) => ({
          what: `${what}, ${typeof fx === 'string' ? `${fx} end` : `${fx * 100}% along`}, ${fy * 100}% down`,
          x:
            fx === 'left'
              ? r.left + inset
              : fx === 'right'
                ? r.right - inset
                : r.left + r.width * fx,
          y: r.top + r.height * fy,
        })),
      );
    },
    { what, across, down, inset },
  );

/** From here on a click only says where it went: nothing opens, so the next point can be pressed. */
const onlyRecord = (page: Page) =>
  page.evaluate(() => {
    const press = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      (window as unknown as { landed?: string }).landed =
        (e.target as Element).closest('a')?.getAttribute('href') ?? 'no link';
    };
    window.addEventListener('click', press, true);
  });

/**
 * A real press and release at each point. Answers the points that were not `href`'s to begin with
 * (covered), and those whose click then went elsewhere.
 */
async function pressed(page: Page, href: string, points: Point[]) {
  const wrong: string[] = [];
  for (const { what, x, y } of points) {
    const at = `${what} (${Math.round(x)},${Math.round(y)})`;
    // A finger’s press stays a moment after the tap: the next point is pressed from rest.
    await page.waitForFunction(() => !document.querySelector('a:active'));
    const under = await page.evaluate(
      ({ x, y }) => {
        (window as unknown as { landed?: string }).landed = undefined;
        return document.elementFromPoint(x, y)?.closest('a')?.getAttribute('href') ?? 'no link';
      },
      { x, y },
    );
    if (under !== href) wrong.push(`${at}: covered before the press by ${under}`);
    if (onPhone()) await page.touchscreen.tap(x, y);
    else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.up();
    }
    // A press that is lost still clicks, on whatever holds both ends of it.
    const landed = await page.waitForFunction(
      () => (window as unknown as { landed?: string }).landed,
    );
    const went = await landed.jsonValue();
    if (went !== href) wrong.push(`${at}: the click went to ${went}`);
  }
  return wrong;
}

/** One press that does open: there, back, and there again. */
async function thereAndBack(page: Page, find: () => Promise<Point[]>, path: string) {
  for (let go = 0; go < 2; go++) {
    await page.goto('/');
    await settled(page);
    await expect(page.locator('.city__friend')).toHaveCount(FOUR.length);
    const [point] = await find();
    if (!point) throw new Error('no point to press');
    if (onPhone()) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  }
}

async function squareWithFour(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await player(page, {}, { fellowship: { friends: FOUR } });
  await page.goto('/');
  await settled(page);
  await expect(page.locator('.city__friend')).toHaveCount(FOUR.length);
  await onlyRecord(page);
}

for (const [width, height] of [...MOUSE, ...FINGER]) {
  const finger = width < 900;
  test(`at ${width}x${height} a press anywhere along a friend’s name goes to that friend`, async ({
    page,
  }) => {
    test.skip(onPhone() !== finger, 'each size on its own device');
    await squareWithFour(page, width, height);
    const name = (i: number) => page.locator('.city__friend-name').nth(i);
    const wrong: string[] = [];
    for (const [i, friend] of FOUR.entries()) {
      // An upright view pans: the name to the middle first.
      await name(i).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
      const points = await spots(name(i), friend.name, ['left', 0.4, 0.5, 'right'], [0.5]);
      wrong.push(...(await pressed(page, `/house/visit/${friend.id}`, points)));
    }
    expect.soft(wrong).toEqual([]);

    // And the house itself opens, from 40% along the third name.
    const third = FOUR[2] as (typeof FOUR)[number];
    await thereAndBack(
      page,
      async () => {
        await name(2).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
        return spots(name(2), third.name, [0.4], [0.5]);
      },
      `/house/visit/${third.id}`,
    );
  });
}

// Of eight, the sixth stands by Nour, whose button is drawn after the friends.
for (const [width, height] of MOUSE) {
  test(`at ${width}x${height} the sixth of eight names goes to that friend from its left end`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'a computer seats eight');
    await page.setViewportSize({ width, height });
    await player(page, {}, { fellowship: { friends: FRIENDS } });
    await page.goto('/');
    await settled(page);
    await expect(page.locator('.city__friend')).toHaveCount(FRIENDS.length);
    await onlyRecord(page);
    const sixth = FRIENDS[5] as (typeof FRIENDS)[number];
    const name = page.locator('.city__friend-name').nth(5);
    const points = await spots(name, sixth.name, ['left'], [0.5]);
    expect(await pressed(page, `/house/visit/${sixth.id}`, points)).toEqual([]);
  });
}

// The middle of each sign by finger and by keyboard is proven above (“a tap on each sign…”,
// “Enter on each place…”). This is the rest of the sign, the mouse with it.
for (const [width, height] of [...MOUSE, [1920, 1080] as const, ...FINGER]) {
  const finger = width < 900;
  test(`at ${width}x${height} a press anywhere on a sign opens that sign’s place`, async ({
    page,
  }) => {
    test.skip(onPhone() !== finger, 'each size on its own device');
    await squareWithFour(page, width, height);
    const board = (id: string) => sign(page, id).locator('.city__board');
    const wrong: string[] = [];
    for (const [id, , path] of PLACES) {
      await bringIn(page, id);
      await expect(sign(page, id)).toBeVisible();
      const points = [
        // The badge is round: across its middle only.
        ...(await spots(
          sign(page, id).locator('.city__badge'),
          `${id}’s badge`,
          [0.2, 0.5, 0.8],
          [0.5],
        )),
        ...(await spots(board(id), `${id}’s board`, ['left', 0.5, 'right'], [0.12, 0.5, 0.88])),
      ];
      // In the smaller windows the air around Your House’s sign lies over this one corner of the
      // Notice Board’s board: nothing is drawn there, and the press is the House’s.
      const theirs =
        id === 'board' && HOUSE_OVER.includes(`${width}x${height}`)
          ? points.filter((p) => p.what.endsWith('left end, 12% down'))
          : [];
      wrong.push(...(await pressed(page, '/house', theirs)));
      const own = points.filter((p) => !theirs.includes(p));
      wrong.push(...(await pressed(page, path, own)));
    }
    expect.soft(wrong).toEqual([]);

    // And the Arena itself opens, from the right end of its board.
    await thereAndBack(
      page,
      async () => {
        await bringIn(page, 'arena');
        await expect(sign(page, 'arena')).toBeVisible();
        return spots(board('arena'), 'the Arena', ['right'], [0.5]);
      },
      '/arena',
    );
  });
}

/** Who gets the “New” mark on each sign (guide/introductions.ts, in its order). */
const friend: Extras = { fellowship: { friends: FRIENDS.slice(0, 1) } };
for (const [id, seen, seed, extras] of [
  ['board', [], {}, {}],
  ['house', ['intro:board'], {}, friend],
  ['market', ['intro:board'], {}, { gold: 999 }],
  ['caravanserai', ['intro:board'], { morse: { unlocked: 6, runs: 3 } }, {}],
  ['tower', ['intro:board'], { arabic: arabicSeed(3) as object }, {}],
  [
    'arena',
    ['intro:board', 'intro:fellowship'],
    { morse: morseSeed(5) as object, arabic: arabicSeed(5) as object },
    friend,
  ],
] as const) {
  test(`the “New” mark on the ${id} sign covers no other sign`, async ({ page }) => {
    if (onPhone()) await page.setViewportSize({ width: 320, height: 568 });
    await player(page, seed, { ...extras, guideSeen: ['welcome', ...seen] });
    await page.goto('/');
    await page
      .getByRole('region', { name: 'Nour, the lamplighter' })
      .getByRole('button', { name: 'Got it' })
      .click();
    await settled(page);
    const mark = sign(page, id).locator('.city__new');
    await expect(mark).toHaveCount(1);
    // The window as the project has it, then the two sideways phones.
    const asIs = page.viewportSize() ?? { width: 1280, height: 720 };
    for (const [width, height] of [
      [asIs.width, asIs.height],
      [568, 320],
      [740, 360],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      const at = `${width}×${height}`;
      await bringIn(page, id);
      await expect(mark).toBeVisible();
      const m = await box(mark);
      const covered = await page.evaluate(
        ({ m, id }) =>
          [...document.querySelectorAll('.city__plaque')]
            .filter((s) => !s.closest(`.city__place--${id}`))
            .filter((s) => {
              const texts = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
              for (let t = texts.nextNode(); t; t = texts.nextNode()) {
                if (t.parentElement?.closest('.visually-hidden, .city__new')) continue;
                const words = document.createRange();
                words.selectNodeContents(t);
                const r = words.getBoundingClientRect();
                if (m.x < r.right && m.right > r.left && m.y < r.bottom && m.bottom > r.top) {
                  return true;
                }
              }
              return false;
            })
            .map((s) => s.textContent),
        { m, id },
      );
      expect(covered, `${at}: the mark is over another sign’s words`).toEqual([]);
      // Over its own board, not past its end, where the next sign may stand.
      const own = await box(sign(page, id));
      expect(m.right, at).toBeLessThanOrEqual(own.right + 1);
      expect(m.x, at).toBeGreaterThanOrEqual(own.x - 1);
    }
  });
}
