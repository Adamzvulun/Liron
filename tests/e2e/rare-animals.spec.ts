import type { Browser, Page } from '@playwright/test';
import { aMoment } from './decorating.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { expect, test } from './fixtures.ts';

// The gray mare, the gazelle and the peacock (#1956, docs/design/rare-animals-v0): treasures, not
// sold yet, so the players here already own them. Names assumed: each is drawn under
// `data-wear="<id>"`, on the square inside `.city__view` and in the house inside `.corner__scene`.

const ADAM = '00000000-0000-0000-0000-000000000001';
const BASMA = '00000000-0000-0000-0000-0000000000b2';
const RARE = [
  { id: 'gray-mare', name: 'Gray mare' },
  { id: 'gazelle', name: 'Gazelle' },
  { id: 'peacock', name: 'Peacock' },
] as const;
const ANY_RARE = RARE.map((r) => `[data-wear="${r.id}"]`).join(', ');

const square = (page: Page) => page.locator('.city__view');
const house = (page: Page) => page.locator('.corner__scene');

/** How wide the peacock is drawn, in screen pixels; 0 while it isn't drawn. */
const peacock = (page: Page, scope: '.city__view' | '.corner__scene') =>
  page.evaluate((scope) => {
    const boxes = [...document.querySelectorAll(`${scope} [data-wear="peacock"]`)]
      .map((g) => g.getBoundingClientRect())
      .filter((r) => r.width);
    if (!boxes.length) return 0;
    return Math.max(...boxes.map((r) => r.right)) - Math.min(...boxes.map((r) => r.left));
  }, scope);
/** The open tail is about twice as wide as the folded one (the table in the design). */
const opens = async (page: Page, scope: '.city__view' | '.corner__scene', closed: number) =>
  expect.poll(() => peacock(page, scope), { timeout: 10_000 }).toBeGreaterThan(closed * 1.5);

async function wardrobe(page: Page) {
  const panel = page.getByRole('dialog', { name: 'Wardrobe' });
  await expect(panel).toBeVisible();
  // A panel just opened takes no press.
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  return {
    panel,
    pick: (name: string) =>
      panel.getByRole('group', { name: 'Companion' }).locator('label', { hasText: name }).click(),
    save: async () => {
      await panel.getByRole('button', { name: 'Save my look' }).click();
      await expect(panel.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    },
    back: async () => {
      await panel.getByRole('button', { name: '← Back to the room' }).click();
      await expect(panel).toBeHidden();
      // The way out stands where the way back did: sooner than this it is a double tap’s second.
      await aMoment(page);
    },
  };
}

async function cupboard(page: Page) {
  const list = page
    .getByRole('navigation', { name: 'In this room' })
    .getByRole('button', { name: 'Cupboard: open the wardrobe' });
  await page.getByRole('button', { name: 'In this room', exact: true }).click();
  await list.click();
  return wardrobe(page);
}

/** Basma, Adam’s friend, on a page of her own, on the same wire as Adam’s. */
async function basma(browser: Browser, page: Page) {
  const relay = wireRelay();
  await relay.connect(page);
  const theirs = await (await browser.newContext()).newPage();
  await relay.connect(theirs);
  await signedIn(theirs, [], [], null, [], {
    me: { id: BASMA, name: 'Basma' },
    fellowship: { friends: [friendCard(ADAM, 'Adam')] },
  });
  return theirs;
}

test('a rare animal is chosen in the Wardrobe and goes with you, the peacock opens for a friend, and None takes it off (#1956)', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const updates: { avatar?: { gear?: { pet?: string } } }[] = [];
  const extras: Extras = { owned: RARE.map((r) => r.id), fellowship: { friends: [] } };
  const friend = await basma(browser, page);
  await signedIn(page, updates, [], null, [], extras);
  /** As the database keeps it, for the next time the page is loaded. */
  const kept = () => (extras.avatar = updates.findLast((u) => u.avatar)?.avatar);

  await page.goto('/house#wardrobe');
  let open = await wardrobe(page);
  await test.step('each is whole in the mirror, beside you', async () => {
    const mirror = open.panel.locator('.wardrobe__mirror');
    for (const { id, name } of RARE) {
      await expect(open.panel.getByRole('radio', { name })).toBeAttached();
      await open.pick(name);
      await expect(mirror.locator(`[data-wear="${id}"]`).first()).toBeAttached();
      const past = await mirror.evaluate((m, id) => {
        const box = m.getBoundingClientRect();
        return [...m.querySelectorAll(`[data-wear="${id}"]`)]
          .map((g) => g.getBoundingClientRect())
          .filter((r) => r.width)
          .some(
            (r) =>
              r.left < box.left - 1 ||
              r.right > box.right + 1 ||
              r.top < box.top - 1 ||
              r.bottom > box.bottom + 1,
          );
      }, id);
      expect(past, `${name} runs out of the mirror`).toBe(false);
    }
  });
  await open.save();
  expect(kept()?.gear?.pet).toBe('peacock');

  let closed = 0;
  await test.step('on the square: folded while you are alone, open once a friend stands there', async () => {
    await page.goto('/');
    await expect(square(page).locator('[data-wear="peacock"]').first()).toBeAttached();
    // The small round portrait leaves it out, rather than cutting it.
    await expect(page.locator('.hud__portrait')).toBeVisible();
    await expect(page.locator(`.hud__portrait :is(${ANY_RARE})`)).toHaveCount(0);
    await expect.poll(() => peacock(page, '.city__view')).toBeGreaterThan(0);
    closed = await peacock(page, '.city__view');
    extras.fellowship?.friends?.push(friendCard(BASMA, 'Basma'));
    await page.reload();
    await expect(page.locator('.city__friend')).toHaveCount(1);
    await opens(page, '.city__view', closed);
  });

  await test.step('in the house it opens as the friend comes in, and folds as they go', async () => {
    await page.goto('/house');
    await expect(house(page).locator('[data-wear="peacock"]').first()).toBeVisible();
    await expect(page.locator('.corner__loading')).toHaveCount(0);
    // A friend on your list who isn’t in the room doesn’t open it.
    await expect.poll(() => peacock(page, '.corner__scene')).toBeGreaterThan(0);
    const alone = await peacock(page, '.corner__scene');
    await friend.goto(`/house/visit/${ADAM}`);
    await expect(page.getByText('Basma is here.')).toBeVisible({ timeout: 10_000 });
    await opens(page, '.corner__scene', alone);
    await friend.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page.getByText('Basma is here.')).toBeHidden();
    await expect.poll(() => peacock(page, '.corner__scene')).toBeLessThan(alone * 1.2);
  });

  await test.step('the gray mare walks after you, and None sends her off', async () => {
    open = await cupboard(page);
    await open.pick('Gray mare');
    await open.save();
    await open.back();
    const mare = house(page).locator('[data-wear="gray-mare"]').first();
    await expect(mare).toBeVisible();
    await expect(house(page).locator('[data-wear="peacock"]')).toHaveCount(0);
    const was = await mare.boundingBox();
    const room = page.getByRole('group', { name: /^Your room, seen from the corner/ });
    for (let i = 0; i < 6; i++) await room.press('ArrowRight');
    await expect(house(page)).not.toHaveAttribute('data-walking', /.*/, { timeout: 10_000 });
    await expect.poll(async () => (await mare.boundingBox())?.x).not.toBe(was?.x);

    open = await cupboard(page);
    await open.pick('None');
    await open.save();
    await open.back();
    await expect(house(page).locator(ANY_RARE)).toHaveCount(0);
  });
  await friend.context().close();
});

// Every seat on the square taken, each friend with an animal, and you with the largest.
const FRIENDS = [
  'Christopher Vale',
  'Bartholomew-Maximilian Featherstonehaugh', // 40 letters, the most a name can have
  'Wilhelmina Stone',
  'Konstantin Weber',
  'Anneliese Martin',
  'Fatima Zahra Noor',
  'Alexandria Reeve',
  'Maximiliane Roth',
].map((name, i) =>
  friendCard(`00000000-0000-0000-0000-0000000000f${i}`, name, {
    look: { gear: { pet: RARE[i % RARE.length]?.id } },
  }),
);

/**
 * What is wrong with the animals as the square stands: paint over a name, a sign, a face or Nour,
 * or a shape that takes a press. An animal’s own person is drawn above it, so never counts.
 */
const covering = (page: Page) =>
  page.evaluate((animals) => {
    const view = (document.querySelector('.city__view') as Element).getBoundingClientRect();
    const all = [...document.querySelectorAll(`.city__view :is(${animals})`)];
    const wrong = new Set<string>();
    for (const part of all) {
      const whose = part.closest('.city__friend')?.textContent ?? 'your';
      for (const shape of part.querySelectorAll<SVGGeometryElement>('*')) {
        if (!shape.isPointInFill) continue;
        const kind = part.getAttribute('data-wear');
        if (getComputedStyle(shape).pointerEvents !== 'none') wrong.add(`${kind} takes a press`);
        // Paint order is what is asked, of shapes that take no presses too.
        const before = shape.style.pointerEvents;
        shape.style.pointerEvents = 'visiblePainted';
        const r = shape.getBoundingClientRect();
        const back = (shape.getScreenCTM() as DOMMatrix).inverse();
        for (let i = 1; i < 6; i++) {
          for (let j = 1; j < 6; j++) {
            const x = r.left + (r.width * i) / 6;
            const y = r.top + (r.height * j) / 6;
            if (!shape.isPointInFill(new DOMPoint(x, y).matrixTransform(back))) continue;
            if (y < view.top || y >= Math.min(view.bottom, innerHeight)) continue;
            if (x < Math.max(view.left, 0) || x >= Math.min(view.right, innerWidth)) continue;
            const stack = document.elementsFromPoint(x, y);
            const at = stack.indexOf(shape);
            if (at < 0) continue;
            for (const under of stack.slice(at + 1)) {
              const word = under.closest('.city__plaque, .city__friend-name');
              if (word) wrong.add(`${whose} ${kind} is on “${word.textContent}”`);
              if (under.closest('[data-part="head"]')) wrong.add(`${whose} ${kind} is on a face`);
              if (under.closest('.city__nour')) wrong.add(`${whose} ${kind} is on Nour`);
            }
          }
        }
        shape.style.pointerEvents = before;
      }
    }
    return [...wrong];
  }, ANY_RARE);

test(
  'with every seat on the square taken, no rare animal covers a name, a face, a sign or a press (#1956)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.setTimeout(90_000);
    await signedIn(page, [], [], null, [], {
      owned: ['gray-mare'],
      avatar: { gear: { pet: 'gray-mare' } },
      fellowship: { friends: FRIENDS },
    });
    // The smallest phone, a usual one and one held sideways; on the computer, a laptop.
    const sizes = isMobile
      ? [
          [320, 568],
          [390, 844],
          [844, 390],
        ]
      : [[1280, 720]];
    await page.setViewportSize({ width: sizes[0]?.[0] ?? 0, height: sizes[0]?.[1] ?? 0 });
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await expect(page.locator('.city__friend')).toHaveCount(8);
    for (const [width = 0, height = 0] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      // Yours and all eight are there to be seen.
      await expect
        .poll(() => square(page).locator(ANY_RARE).count(), { timeout: 10_000 })
        .toBeGreaterThanOrEqual(9);
      for (const { id } of RARE) {
        await expect(square(page).locator(`[data-wear="${id}"]`).first()).toBeAttached();
      }
      const view = square(page);
      const [across = 0, wide = 0] = await view.evaluate((el) => [el.scrollWidth, el.clientWidth]);
      for (let left = 0; ; left += wide / 2) {
        await view.evaluate((el, x) => (el.scrollLeft = x), left);
        await expect.poll(() => covering(page), `${width} × ${height}`).toEqual([]);
        if (left >= across - wide) break;
      }
    }
  },
);
