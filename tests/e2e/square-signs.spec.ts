import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard } from './fake-supabase.ts';
import { player } from './square.ts';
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

    const all = signs.map((s) => s.all);
    signs.forEach((s, i) => {
      const things = [...faces, ...names, nextBar];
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

const PARASOL = { gear: { hand: 'parasol' } };

/** What is painted of each parasol (#1955) over its holder’s upper half, point by point: never over
    a name, a sign or another’s head, cut only by the view, and what is held up takes no press. It
    may itself be hidden, by any of them, a neighbor, the bar or the top. */
const parasols = (page: Page) =>
  page.evaluate(() => {
    const view = (document.querySelector('.city__view') as Element).getBoundingClientRect();
    // Not the top bar’s portrait, which is cut round on purpose.
    const all = [
      ...document.querySelectorAll(
        ':is(.city__friend, .city__figure, .city__aloft--you) [data-wear="parasol"]',
      ),
    ];
    const wrong = new Set<string>();
    for (const part of all) {
      const svg = part.closest('svg') as SVGSVGElement;
      const whose = svg.closest('.city__friend')?.textContent ?? 'your';
      const box = (
        svg.closest('.city__friend')?.querySelector('svg') ?? svg
      ).getBoundingClientRect();
      const half = box.top + box.height / 2;
      for (const shape of part.querySelectorAll<SVGGeometryElement>('*')) {
        if (!shape.isPointInFill) continue;
        if (svg.matches('.city__aloft, .city__aloft--you')) {
          if (getComputedStyle(shape).pointerEvents !== 'none') {
            wrong.add(`${whose} parasol takes a press`);
          }
        }
        // Paint order is what is asked, of shapes that take no presses too.
        const before = shape.style.pointerEvents;
        shape.style.pointerEvents = 'visiblePainted';
        const r = shape.getBoundingClientRect();
        const back = (shape.getScreenCTM() as DOMMatrix).inverse();
        for (let i = 1; i < 6; i++) {
          for (let j = 1; j < 6; j++) {
            const x = r.left + (r.width * i) / 6;
            const y = r.top + (r.height * j) / 6;
            if (y > half || !shape.isPointInFill(new DOMPoint(x, y).matrixTransform(back)))
              continue;
            if (y < view.top || y >= Math.min(view.bottom, innerHeight)) continue;
            if (x < Math.max(view.left, 0) || x >= Math.min(view.right, innerWidth)) continue;
            const stack = document.elementsFromPoint(x, y);
            // Within half a pixel of the window's edge nothing at all answers.
            if (!stack.length) continue;
            const at = stack.indexOf(shape);
            if (at < 0) {
              wrong.add(`${whose} parasol is clipped`);
              continue;
            }
            for (const under of stack.slice(at + 1)) {
              const word = under.closest('.city__plaque, .city__friend-name');
              if (word) wrong.add(`${whose} parasol is on “${word.textContent}”`);
              if (under.closest('[data-part="head"]')) wrong.add(`${whose} parasol is on a face`);
            }
          }
        }
        shape.style.pointerEvents = before;
      }
    }
    const people = new Set(all.map((p) => p.closest('.city__friend') ?? 'you'));
    return { worn: people.size, wrong: [...wrong] };
  });

/** Everything at its longest: friends, names, the step, the player, the gold and an event. */
const full = (page: Page, look?: typeof PARASOL) =>
  player(
    page,
    { arabic: arabicSeed(AT_LONGEST) as object, practiced: ['arabic'] },
    {
      name: LONG,
      gold: 999999,
      today: { day: '2027-10-22' },
      fellowship: { friends: look ? FRIENDS.map((f) => ({ ...f, look })) : FRIENDS },
      ...(look && { avatar: look, owned: ['parasol'] }),
    },
  );

for (const [width, height, mode] of [
  [320, 568, 'upright'],
  [1280, 720, 'computer'],
] as const) {
  test(
    `at ${width}x${height} every sign and name reads, and stands clear`,
    { tag: mode === 'upright' ? '@phone' : [] },
    async ({ page }) => {
      test.skip(onPhone() === (mode === 'computer'), 'each size on its own device');
      await page.setViewportSize({ width, height });
      // Everyone under a parasol, taller than their own box: it hides nothing and is whole (#1955).
      await full(page, PARASOL);
      await page.goto('/');
      await settled(page);
      await expect(bar(page)).toContainText(LONGEST);
      await expect(page.locator('.city__friend')).toHaveCount(8);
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
        await expect.poll(() => parasols(page)).toEqual({ worn: 9, wrong: [] });
        expect(await iconAndPlaces(page), 'the message icon and the places').toEqual([]);
        (await inView(page)).shown.forEach((s) => found.add(s));
        if (left >= across - wide) break;
      }
      expect([...found], 'every sign shows somewhere').toHaveLength(6);

      if (mode === 'upright') {
        await page.setViewportSize({ width: 390, height: 844 });
        await settled(page);
        await expect.poll(() => faults(page)).toEqual([]);
        for (const left of [0, 195, 390, 100_000]) {
          await view.evaluate((el, x) => (el.scrollLeft = x), left);
          await expect.poll(() => parasols(page)).toEqual({ worn: 9, wrong: [] });
        }
      }
    },
  );
}

test('a tap on each sign opens its place, and back again', { tag: '@phone' }, async ({ page }) => {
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

/*
 * A press lands where it started (#1546). What is pressed dims (#1143), and a dimmed link stacks
 * differently: whatever then comes over it takes the release, or the whole tap.
 */
const FOUR = ['Basma', 'Chen', 'Samantha', 'Konstantin Weber'].map((name, i) =>
  friendCard(`00000000-0000-0000-0000-0000000000e${i}`, name),
);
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
    // The next point is pressed from rest.
    await page.waitForFunction(() => !document.querySelector('a:active'));
    const under = await page.evaluate(
      ({ x, y }) => {
        (window as unknown as { landed?: string }).landed = undefined;
        return document.elementFromPoint(x, y)?.closest('a')?.getAttribute('href') ?? 'no link';
      },
      { x, y },
    );
    if (under !== href) wrong.push(`${at}: covered before the press by ${under}`);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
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
    await page.mouse.click(point.x, point.y);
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

test('at 900x670 a press on a friend’s name, or a sign’s end, goes where it started (#1546)', async ({
  page,
}) => {
  test.skip(onPhone(), 'a mouse');
  await squareWithFour(page, 900, 670);
  const name = (i: number) => page.locator('.city__friend-name').nth(i);
  const wrong: string[] = [];
  for (const [i, friend] of FOUR.entries()) {
    // An upright view pans: the name to the middle first.
    await name(i).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
    const points = await spots(name(i), friend.name, ['left', 0.4, 0.5, 'right'], [0.5]);
    wrong.push(...(await pressed(page, `/house/visit/${friend.id}`, points)));
  }
  // The two ends of each sign’s board too: a pressed sign dims as a friend does.
  for (const [id, , path] of PLACES) {
    await bringIn(page, id);
    await expect(sign(page, id)).toBeVisible();
    const board = sign(page, id).locator('.city__board');
    const ends = await spots(board, `${id}’s board`, ['left', 'right'], [0.5]);
    wrong.push(...(await pressed(page, path, ends)));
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
