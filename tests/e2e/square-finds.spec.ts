import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { movesNoButton, payContract } from './contract-paid.ts';
import { deckWord, friendCard, GUIDE_SAID, listenForAudio, signedIn } from './fake-supabase.ts';
import { go } from './play-lesson.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { cantKeep } from './cant-keep.ts';

// Old finds of the full check on the square, the Notice Board, the Guidebook and the monthly check
// (#1594, #1622, #1369, #1414).

const onPhone = () => test.info().project.name === 'phone';
const played = { unlocked: 3, met: ['K', 'M', 'U'], runs: 2 };
/** 200% text, as the browser's own setting makes it: rem and em double, px don't. */
async function doubledText(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
}

// ------------------------------------------------------------------ friends (#1594)

const friendId = (i: number) => `00000000-0000-0000-0000-0000000000f${i}`;
const EIGHT = ['Basma', 'Omar', 'Nadia', 'Karim', 'Salma', 'Yusuf', 'Hala', 'Ziad'].map((n, i) =>
  friendCard(friendId(i), n),
);

async function squareWithFriends(page: Page, width: number, height: number, standing: number) {
  await page.setViewportSize({ width, height });
  await signedIn(page, [], [], played, [], { fellowship: { friends: EIGHT } });
  await page.goto('/');
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.getByRole('navigation', { name: 'Next on your road' })).toBeVisible();
  await expect(page.locator('.city__friend')).toHaveCount(standing);
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Every spot (4 px apart) where a friend is what is painted on top: a press there must be that
 * friend's. "Painted" is asked of the browser with every drawing's empty box switched off.
 */
const stolen = (page: Page) =>
  page.evaluate(() => {
    const off = document.createElement('style');
    off.textContent = `
      .city__place, .city__friend, .city__nour, .city__friend svg, .city__nour svg, .city__plaque
        { pointer-events: none !important; }
      .city__friend svg *, .city__nour svg *, .city__plaque > *, .city__friend-name
        { pointer-events: visiblePainted !important; }
      .city__friend svg .figure-shadow
        { pointer-events: none !important; }`;
    const out: string[] = [];
    for (const friend of document.querySelectorAll('a.city__friend')) {
      const r = (friend.querySelector('svg') as Element).getBoundingClientRect();
      document.head.append(off);
      const drawn: [number, number][] = [];
      for (let x = r.left; x < r.right; x += 4) {
        for (let y = r.top; y < r.bottom; y += 4) {
          if (friend.contains(document.elementFromPoint(x, y))) drawn.push([x, y]);
        }
      }
      off.remove();
      const taken = new Map<string, { n: number; at: string }>();
      for (const [x, y] of drawn) {
        const to = document.elementFromPoint(x, y)?.closest('a, button');
        if (to === friend) continue;
        const who = to?.getAttribute('aria-label')?.split(/[,:]/)[0] ?? 'nothing';
        const seen = taken.get(who) ?? { n: 0, at: `${Math.round(x)},${Math.round(y)}` };
        taken.set(who, { ...seen, n: seen.n + 1 });
      }
      if (!drawn.length) out.push(`${friend.textContent} is drawn nowhere`);
      for (const [who, { n, at }] of taken) {
        out.push(
          `${friend.textContent}: ${n} of ${drawn.length} painted spots open ${who} (${at})`,
        );
      }
    }
    return out;
  });

test('eight friends: a press on any painted spot of each opens that friend (#1594)', async ({
  page,
}) => {
  test.skip(onPhone(), 'the sizes are set here; one run is enough');
  await squareWithFriends(page, 900, 670, 8);
  await expect.poll(() => stolen(page)).toEqual([]);
  // A phone held sideways has four, and Nour beside them.
  await page.setViewportSize({ width: 640, height: 360 });
  await expect(page.locator('.city__friend')).toHaveCount(4);
  await expect.poll(() => stolen(page)).toEqual([]);
});

// ------------------------------------------------------------- monthly check (#1622)

test('the monthly check: words that can’t be loaded are not “Left early” (#1622)', async ({
  page,
}) => {
  await signedIn(page, [], [], played, [], { milestone: { checks: [], saved: [] } });
  const down = { status: 500, json: { message: 'down' } };
  // The Caravanserai’s words never come, nor does the Tower’s line.
  await page.route('**/rest/v1/content_items*', (r) => r.fulfill(down));
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  await check.getByRole('button', { name: 'Take the check' }).click();
  const progress = '**/rest/v1/subject_progress*';
  for (const place of ['Signal Tower', 'Caravanserai']) {
    await expect(check.getByText(`${place}: can you?`)).toBeVisible();
    await expect(check.locator('fieldset')).toHaveCount(6);
    for (const fieldset of await check.locator('fieldset').all()) {
      await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
    }
    if (place === 'Signal Tower') await page.route(progress, (r) => r.fulfill(down));
    else await page.unroute(progress);
    await check.getByRole('button', { name: 'Next: show it' }).click();
  }
  await expect(check.getByRole('button', { name: 'Take it again' })).toBeVisible();
  await expect(check.getByText(/Signal Tower.*Caravanserai/)).toContainText(/load/i);
  await expect(check.getByText(/^Left early/)).toHaveCount(0);
});

// ---------------------------------------------- “Next” and the late fonts (#1369)

test('the Arabic word round: “Next” stays where it is when the fonts arrive (#1369)', async ({
  page,
}) => {
  const words = (pack.items[0]?.data.words ?? []).filter((w) =>
    ['you’re welcome', 'good morning', 'thank you', 'welcome'].includes(w.gloss),
  );
  const rows = words.map((w, i) => ({
    ...deckWord(i + 1, ['عفوا', 'صباح', 'شكرا', 'أهلا'][i] ?? 'كلمة', w.gloss),
    item_id: w.deck,
  }));
  const state = {
    lesson: 8,
    done: true,
    guest: true,
    ranks: ['guest'],
    words: { chapter: 1, met: words.map((w) => w.deck), cards: ['grammar:no-is'] },
  };
  // A phone’s width: there a long answer wraps in the stand-in font and not in the real one.
  await page.setViewportSize({ width: 412, height: 839 });
  const held: (() => Promise<void>)[] = [];
  await page.route(/\.woff2?$/, (route) => void held.push(() => route.continue()));
  await listenForAudio(page);
  await signedIn(page, [], [], state, rows);
  await page.goto('/caravanserai?open=words', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start a session' }).click();
  const choices = page.getByRole('group', { name: 'Choices' });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  // Recall’s choices are Arabic: go on until the choices are meanings.
  for (let i = 0; i < 12; i++) {
    await expect(choices).toBeVisible();
    if (await choices.evaluate((el) => el.classList.contains('is-meanings'))) break;
    await choices.getByRole('button').first().click();
    await next.click();
  }
  await expect(choices).toHaveClass(/is-meanings/);
  await choices.getByRole('button').first().click();
  await expect(next).toBeVisible();
  const where = () =>
    next.evaluate(async (el) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return el.getBoundingClientRect().y;
    });
  const arrived = () =>
    page.evaluate(() =>
      [...document.fonts].some((f) => /Alegreya Sans/.test(f.family) && f.status === 'loaded'),
    );
  expect(await arrived(), 'the fonts are still held').toBe(false);
  const before = await where();
  await Promise.all(held.splice(0).map((release) => release()));
  await expect.poll(arrived).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  const after = await where();
  expect(Math.abs(after - before), `“Next” went from ${before} to ${after}`).toBeLessThanOrEqual(2);
});

test('a round that pays a contract says so on its result (#1414, 99)', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'], runs: 1 });
  // The database pays a finished contract inside the round’s own save, and names it there.
  await payContract(page);
  // Its answer is held until the result is up.
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/rest/v1/rpc/save_session_on', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/');
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  // The line’s place is there before its words, so a screen reader says them as they come.
  const place = page.locator('.lesson__card p[role="status"]:empty');
  await expect(place).toHaveCount(1, { timeout: 20_000 });
  const before = await place.elementHandle();
  answer();
  const said = page.getByText('Daily contract done: +10 gold.');
  await expect(said).toBeVisible();
  expect(await said.evaluate((line, empty) => line === empty, before)).toBe(true);
  await movesNoButton(said);
});

// ------------------------------------------------ the Guidebook and the Notice Board (#1414)

test('the Guidebook: no broken list, and “Take me there” opens the friends list (#1414)', async ({
  page,
}) => {
  await signedIn(page, [], [], played, [], { fellowship: { friends: EIGHT.slice(0, 2) } });
  await page.goto('/guidebook?page=house');
  await expect(page.getByRole('article').locator('.guidebook__parts img').first()).toBeAttached();
  const { violations } = await new AxeBuilder({ page })
    .withRules(['definition-list', 'dlitem'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 80))}`)).toEqual([]);
  await page.goto('/guidebook?page=fellowship');
  await page.getByRole('link', { name: 'Take me there' }).click();
  await expect(page.getByRole('dialog', { name: 'Fellowship' })).toBeVisible();
});

test('the Notice Board: its card grows with 200% text, “Habit contract” is no link to itself (#1414)', async ({
  page,
}) => {
  await signedIn(page, [], [], played, [], {
    guideSeen: GUIDE_SAID.filter((s) => s !== 'card:board'),
  });
  await page.goto('/notice-board');
  await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible();
  const card = () =>
    page.locator('.first-visit').evaluate((el) => {
      const words = el.querySelector('.first-visit__text') as Element;
      return {
        words: parseFloat(getComputedStyle(words).fontSize),
        width: (el as HTMLElement).offsetWidth,
      };
    });
  // The approved look at the usual size: 16 px, never wider than 520.
  const normal = await card();
  expect(normal.words).toBe(16);
  expect(normal.width).toBeLessThanOrEqual(520);
  const giver = page.getByText('Habit contract', { exact: true });
  await expect(giver).toBeVisible();
  // Words, or a way to its own place on the page (as “chests are waiting”, #1451).
  const href = await giver.evaluate((el) => el.closest('a')?.getAttribute('href') ?? null);
  expect(href, 'a press goes nowhere').not.toBe('/notice-board');
  await doubledText(page);
  await expect.poll(async () => (await card()).words).toBeGreaterThanOrEqual(28);
});

test(
  'the unsaved warning and Nour’s card cover nothing (#1414)',
  { tag: '@phone' },
  async ({ page }) => {
    test.skip(!onPhone(), 'only an upright phone gives Nour’s card the bar’s place');
    await page.setViewportSize({ width: 320, height: 568 });
    await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'], runs: 1 }, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    const rpc = '**/rest/v1/rpc/save_session_on';
    // It can’t be kept on the device either, or there would be nothing to warn about (#1698).
    await cantKeep(page);
    // The first round’s report never gets through; a later one does (next-bar.spec.ts).
    let first: string | undefined;
    await page.route(rpc, (route) => {
      // By its own id alone: a later save names this one in `p_on`, as a mark (#1698).
      const { p_session } = route.request().postDataJSON() as { p_session: string };
      first ??= p_session;
      return p_session === first ? route.abort() : route.fallback();
    });
    const round = async () => {
      await page.getByRole('button', { name: 'Begin' }).click();
      const sent = page.waitForRequest(rpc);
      for (const c of 'KMKMKK')
        await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
      await sent;
      // The save’s answer is in before the player moves on.
      await page.waitForTimeout(1500);
    };
    // As next-bar.spec.ts: the roads are read again only after a round since the last visit.
    await page.goto('/signal-tower?open=koch&run=short');
    await round();
    await go(page, '/');
    await go(page, '/signal-tower?open=koch&run=short');
    await round();
    await page.route('**/rest/v1/subject_progress*', (r) =>
      r.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await go(page, '/');
    const card = page.getByRole('region', { name: 'Nour, the lamplighter' });
    await expect(card).toBeVisible();
    const bar = page.locator('.square-next');
    await bar.getByRole('button', { name: 'Reload' }).click();
    const words = bar.getByRole('group', { name: 'Unsaved work' });
    await expect(words).toContainText('a reload would lose it');
    await expect(words).toBeInViewport({ ratio: 1 });
    const [a, b] = [await card.boundingBox(), await bar.boundingBox()];
    expect(
      (a?.y ?? 0) + (a?.height ?? Infinity),
      'the card ends above the warning',
    ).toBeLessThanOrEqual((b?.y ?? 0) + 1);
    // Every button of the two is what a press on it reaches.
    for (const button of await card.or(bar).getByRole('button').all()) {
      await button.click({ trial: true });
    }
  },
);
// ---------------------------------------- the square at 200% text on the narrowest phone (#1414)

/** Each sign’s badge and name, in screen px, and the room between the top boards and the Next bar. */
const signRoom = (page: Page) =>
  page.evaluate(() => {
    const box = (s: string) => (document.querySelector(s) as Element).getBoundingClientRect();
    const view = box('.city__view');
    const top = Math.max(
      ...[...document.querySelectorAll('.lobby__top .hud > *')].map(
        (e) => e.getBoundingClientRect().bottom,
      ),
    );
    const bottom = Math.min(view.bottom, box('.square-next').top);
    const signs = [...document.querySelectorAll('a.city__place')].map((a) => {
      const parts = [...a.querySelectorAll('.city__badge, .city__board')].map((e) =>
        e.getBoundingClientRect(),
      );
      return {
        id: /city__place--(\w+)/.exec(a.getAttribute('class') ?? '')?.[1] ?? '',
        top: Math.min(...parts.map((r) => r.top)),
        bottom: Math.max(...parts.map((r) => r.bottom)),
        left: Math.min(...parts.map((r) => r.left)),
        right: Math.max(...parts.map((r) => r.right)),
      };
    });
    return { top, bottom, left: view.left, right: view.right, signs };
  });

/** What keeps a sign from being wholly in the room, in words. */
async function hidden(page: Page, id: string) {
  const room = await signRoom(page);
  const s = room.signs.find((x) => x.id === id);
  if (!s) return `${id} is missing`;
  return [
    s.top < room.top - 1 && `${Math.round(room.top - s.top)} px under the top boards`,
    s.bottom > room.bottom + 1 && `${Math.round(s.bottom - room.bottom)} px under the Next bar`,
    s.left < room.left - 1 && 'past the left edge',
    s.right > room.right + 1 && 'past the right edge',
  ]
    .filter(Boolean)
    .join(', ');
}

/** A finger drags the square by this much (screen px the signs are to move). */
async function drag(page: Page, x: number, y: number) {
  const view = (await page.locator('.city__view').boundingBox()) as { y: number; height: number };
  // The browser takes the first 15 px of a drag for a tap that shook.
  const past = (d: number) => Math.round(d) + 15 * Math.sign(Math.round(d));
  const cdp = await page.context().newCDPSession(page);
  const from = { x: (page.viewportSize()?.width ?? 0) / 2, y: view.y + view.height / 2 };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', k: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd'
          ? []
          : [{ x: from.x + (past(x) * k) / 10, y: from.y + (past(y) * k) / 10 }],
    });
  await touch('touchStart', 0);
  for (let k = 1; k <= 10; k++) await touch('touchMove', k);
  // The finger rests before it lifts, so no glide goes on under what is measured next.
  await page.waitForTimeout(100);
  await touch('touchEnd', 10);
  await cdp.detach();
}

test(
  '200% text: the name stands on its plate, and no top board hides a sign (#1414)',
  { tag: '@phone' },
  async ({ page }) => {
    test.skip(!onPhone(), 'only an upright view pans');
    await page.setViewportSize({ width: 320, height: 568 });
    await doubledText(page);
    await signedIn(page, [], [], played, [], { fellowship: { friends: EIGHT } });
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await expect(page.getByRole('navigation', { name: 'Next on your road' })).toBeVisible();
    await expect(page.locator('a.city__place .city__plaque')).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    const off = await page.locator('.hud__player').evaluate((plate) => {
      const p = plate.getBoundingClientRect();
      return ['.hud__name', '.hud__level'].flatMap((what) => {
        const r = (plate.querySelector(what) as Element).getBoundingClientRect();
        const by = Math.max(p.top - r.top, r.bottom - p.bottom);
        return by > 1 ? [`${what} stands ${Math.round(by)} px off the plate`] : [];
      });
    });
    expect(off).toEqual([]);
    // As the square opens: nothing starts under the top boards.
    await expect
      .poll(async () => {
        const room = await signRoom(page);
        return room.signs.flatMap((s) =>
          s.top < room.top - 1 ? [`${s.id} by ${Math.round(room.top - s.top)}`] : [],
        );
      })
      .toEqual([]);
    const opened = await signRoom(page);
    // Where the room takes the signs’ whole span, the square opens with all of them in it.
    const span =
      Math.max(...opened.signs.map((s) => s.bottom)) - Math.min(...opened.signs.map((s) => s.top));
    if (span <= opened.bottom - opened.top) {
      for (const { id } of opened.signs) {
        await expect.soft.poll(() => hidden(page, id), `${id}, as it opens`).not.toMatch(/px/);
      }
    }
    // By keyboard, with the view left at its start and at its end.
    for (const end of [0, 1e6]) {
      await page.locator('.city__view').evaluate((view, y) => view.scrollTo(0, y), end);
      await page.getByRole('heading', { name: 'Waymark', level: 1 }).focus();
      const seen = new Set<string>();
      for (let i = 0; i < 40 && seen.size < 6; i++) {
        await page.keyboard.press('Tab');
        const id = await page.evaluate(
          () => document.activeElement?.className.match(/city__place--(\w+)/)?.[1],
        );
        if (!id) continue;
        seen.add(id);
        await expect.soft.poll(() => hidden(page, id), `${id}, focused`).toBe('');
      }
      expect(seen.size).toBe(6);
    }
    // By touch.
    for (const { id } of opened.signs) {
      const room = await signRoom(page);
      const s = room.signs.find((x) => x.id === id) as (typeof room.signs)[number];
      // Across, then up or down: a slanted drag keeps to one of the two.
      await drag(page, (room.left + room.right - s.left - s.right) / 2, 0);
      await drag(page, 0, (room.top + room.bottom - s.top - s.bottom) / 2);
      await expect.soft.poll(() => hidden(page, id), `${id}, dragged to`).toBe('');
    }
  },
);
