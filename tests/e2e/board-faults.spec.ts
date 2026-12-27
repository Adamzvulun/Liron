import type { Locator, Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { CONTRACTS, friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { openQuests } from './quests.ts';
import { fromTheSquare } from './opening.ts';

// Small finds on the Notice Board and in the Arena (#1414: rows 34, 35 with 50, 39, 40, 96).

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const ME = '00000000-0000-0000-0000-000000000001';

/** Oldest first, as the shelf hangs them. */
const CHESTS = [
  { id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' },
  { id: 'c2', kind: 'wooden', source: 'contracts', source_key: '2026-11-01' },
  { id: 'c3', kind: 'jeweled', source: 'milestone', source_key: '1' },
];
const LOCKED = /Finish all three of today’s contracts/;
const RUSH_READY = { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] };

const onPhone = () => test.info().project.name === 'phone';
/** 200% text: the root is 112.5% of the browser's size, so twice that is 225%. */
const doubled = (page: Page) =>
  page.addStyleTag({ content: ':root { font-size: 225% !important }' });

/** All three of today's contracts done, so no locked chest hangs on the shelf. */
const contractsDone = (page: Page) =>
  page.route('**/rest/v1/rpc/todays_contracts', (route) =>
    route.fulfill({
      json: {
        day: '2026-11-02',
        contracts: CONTRACTS.map((c) => ({
          ...c,
          kind: undefined,
          progress: c.target,
          paid: true,
        })),
        paid_now: [],
        gold: 76,
      },
    }),
  );

const quests = (page: Page) => page.getByRole('region', { name: 'Quests' });

function board(page: Page) {
  const shelf = page.getByRole('region', { name: 'Chests' });
  // Something to press, a link or a button.
  const line = (words: string | RegExp) =>
    quests(page).locator('a, button').filter({ hasText: words });
  return {
    shelf,
    opens: shelf.getByRole('button', { name: 'Open' }),
    waiting: line(/chests? (is|are) waiting/),
    goal: line('Practice 15 minutes today'),
    title: page.getByRole('heading', { name: 'Notice Board', level: 1 }),
  };
}

/** Opens the chest whose Open has the focus, and collects, all by keyboard. */
async function openAndCollect(page: Page, open: Locator, key: 'Enter' | 'Escape' = 'Enter') {
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Collect' })).toBeFocused();
  await page.waitForTimeout(400); // in a dialog’s first moment a key presses nothing (#1194)
  await page.keyboard.press(key);
  await expect(dialog).toHaveCount(0);
  // A press in the next half second would be taken for a double tap’s second.
  await pastDoubleTap(page);
}

/** The focus is on this control, its ring drawn, and it is in sight under no bar. */
async function hasKeyboard(target: Locator) {
  await expect(target).toBeFocused();
  expect(
    await target.evaluate((el) => getComputedStyle(el).outlineStyle),
    'a ring shows where the keyboard is',
  ).not.toBe('none');
  await inSight(target);
}

/** Whole in the window, and nothing lies over its middle. */
async function inSight(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    )
    .toBe(true);
}

test.describe('after Collect (find 34)', () => {
  test('the keyboard goes to the next chest’s Open, and to the title after the last', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { chests: CHESTS.slice(0, 2) });
    let down = true;
    await page.route('**/rest/v1/rpc/open_chest', (route) =>
      down ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fallback(),
    );
    await page.goto('/notice-board');
    const { shelf, opens, title } = board(page);
    await expect(opens).toHaveCount(2);

    await test.step('a chest that won’t open keeps the keyboard on its Open', async () => {
      await opens.first().focus();
      await page.keyboard.press('Enter');
      await expect(shelf.getByRole('alert')).toHaveText(/wouldn’t open/);
      await expect(opens.first()).toBeFocused();
      down = false;
    });

    await test.step('collected, with one left: its Open has the keyboard', async () => {
      await openAndCollect(page, opens.first());
      await expect(opens).toHaveCount(1);
      await hasKeyboard(opens);
    });

    await test.step('collected, with none left: the title, as before', async () => {
      await openAndCollect(page, opens, 'Escape');
      await expect(opens).toHaveCount(0);
      // Today's locked chest still hangs there; it has nothing to press.
      await expect(shelf).toContainText(LOCKED);
      await expect(title).toBeFocused();
    });
  });

  test('a chest opened in the middle of the shelf hands on to the one after it', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { chests: CHESTS });
    await page.goto('/notice-board');
    const { shelf, opens } = board(page);
    await expect(opens).toHaveCount(3);
    const openOf = (name: string) =>
      shelf.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Open' });
    await openAndCollect(page, openOf('Wooden chest'));
    await expect(opens).toHaveCount(2);
    await hasKeyboard(openOf('Jeweled chest'));
    // The last on the shelf, with one above it: the keyboard goes to that one.
    await openAndCollect(page, openOf('Jeweled chest'));
    await expect(opens).toHaveCount(1);
    await hasKeyboard(openOf('Brass chest'));
  });
});

test.describe('the Notice Board’s own lines bring the chests into sight (finds 35, 50)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(
      onPhone() ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    );
  });
  const press = (target: Locator) => (onPhone() ? target.tap() : target.click());
  const toTop = (page: Page) =>
    page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      window.scrollTo(0, 0);
      for (const el of document.querySelectorAll('*')) el.scrollTop = 0;
    });
  const enter = async (page: Page, target: Locator) => {
    await toTop(page);
    await target.focus();
    await page.keyboard.press('Enter');
  };

  for (const count of [1, 3])
    test(`${count} waiting: from the square to the board, then the line lands on the first Open`, async ({
      page,
    }) => {
      await signedIn(page, [], [], null, [], { chests: CHESTS.slice(0, count) });
      await page.goto('/');
      const { opens, waiting, goal } = board(page);
      await openQuests(page);
      // On a computer the square's own list has the line, and it leads here as it did.
      if (!onPhone()) await press(waiting);
      await expect(page).toHaveURL(/\/notice-board$/);
      await expect(opens).toHaveCount(count);
      await expect(opens.first()).not.toBeFocused();
      if (onPhone()) await expect(opens.first(), 'below the fold').not.toBeInViewport();

      await test.step('pressed: the first Open is in sight and has the focus', async () => {
        await press(waiting);
        await expect(opens.first()).toBeFocused();
        await inSight(opens.first());
        await expect(page).toHaveURL(/\/notice-board/);
        // A button takes the focus by itself: it is given no tabindex.
        await expect(opens.first()).not.toHaveAttribute('tabindex');
        // What the line names is there, for a click that opens it elsewhere.
        const href = await waiting.getAttribute('href');
        await expect(page.locator(href ?? 'none')).toBeVisible();
      });

      await test.step('again, by Enter', async () => {
        await enter(page, waiting);
        await hasKeyboard(opens.first());
      });

      await test.step('“Daily goal” is words: its chest is paid by itself', async () => {
        await expect(quests(page).getByText('Practice 15 minutes today')).toBeVisible();
        await expect(goal).toHaveCount(0);
      });

      await test.step('one Back, and the square: the presses added no steps', async () => {
        await page.goBack();
        await expect(page).toHaveURL('/');
      });
    });

  /** The chests line with one chest, on the board, scrolled to the top. */
  const oneWaiting = async (page: Page) => {
    await signedIn(page, [], [], null, [], { chests: CHESTS.slice(0, 1) });
    await page.goto('/notice-board');
    await expect(board(page).opens).toHaveCount(1);
  };

  test('a held Enter on the chests line arrives at the Open and opens nothing', async ({
    page,
  }) => {
    await oneWaiting(page);
    const { opens, waiting } = board(page);
    await waiting.focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(opens).toBeFocused();
    // The press would have opened it by now.
    await pastDoubleTap(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a double tap on the chests line opens no chest that lands under it', async ({ page }) => {
    // Short, so the line can be scrolled to where the Open will come to lie.
    await page.setViewportSize({ width: 390, height: 500 });
    await oneWaiting(page);
    const { opens, waiting } = board(page);
    const middle = (target: Locator) =>
      target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
    await opens.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const spot = await middle(opens);
    const line = await middle(waiting);
    await page.evaluate((by) => window.scrollBy(0, by), line.y - spot.y);
    await page.mouse.click(spot.x, spot.y);
    await expect(opens).toBeFocused();
    expect(
      await opens.evaluate((el, at) => el.contains(document.elementFromPoint(at.x, at.y)), spot),
      'the Open now lies where the line was tapped',
    ).toBe(true);
    await page.mouse.click(spot.x, spot.y);
    // The press would have opened it by now.
    await pastDoubleTap(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(opens).toHaveCount(1);
  });

  // No wait for the tab itself: headless Chromium now and then opens none, with a bare link on a
  // page with no script too (4 of 150). Our part is to leave the click to the browser.
  test('Ctrl or Cmd click on the chests line is left to the browser and moves nothing here', async ({
    page,
  }) => {
    await oneWaiting(page);
    const { opens, waiting } = board(page);
    const heard = () => page.evaluate(() => (window as { heard?: unknown }).heard);
    // On the window, so it hears the click after the app has.
    await waiting.evaluate((line) =>
      window.addEventListener('click', (e) => {
        (window as { heard?: unknown }).heard = {
          onLine: line.contains(e.target as Node),
          forUs: e.defaultPrevented,
        };
      }),
    );
    await waiting.click({ modifiers: ['ControlOrMeta'] });
    await expect.poll(heard).toEqual({ onLine: true, forUs: false });
    await expect(opens).not.toBeFocused();
    await expect(page).toHaveURL(/\/notice-board$/);
  });

  test('pressed before the shelf has loaded, the chests line does no harm', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route('**/assets/placeViews-*.js', async (route) => {
      await held;
      await route.fallback();
    });
    const broke: Error[] = [];
    page.on('pageerror', (e) => broke.push(e));
    await signedIn(page, [], [], null, [], { chests: CHESTS.slice(0, 1) });
    await fromTheSquare(page, '/notice-board');
    const { opens, waiting } = board(page);
    await waiting.click();
    await expect(opens).toHaveCount(0);
    release();
    await expect(opens).toHaveCount(1);
    await expect(page).toHaveURL(/\/notice-board$/);
    expect(broke).toEqual([]);
  });

  test('no chest at all: no chests line, and “Daily goal” is words', async ({ page }) => {
    await signedIn(page);
    await contractsDone(page);
    await page.goto('/notice-board');
    const { shelf, waiting, goal } = board(page);
    await expect(page.locator('.hud__quest.is-done')).toHaveCount(3);
    const words = quests(page).getByText('Practice 15 minutes today');
    await expect(words).toBeVisible();
    // Past the roads and the shelf’s code: before that, a chests line or a shelf couldn’t show yet.
    await expect(
      quests(page)
        .getByText(/Step 1 of/)
        .first(),
    ).toBeVisible();
    await expect(page.getByText('Reading the notices…')).toHaveCount(0);
    await expect(goal).toHaveCount(0);
    await expect(shelf).toHaveCount(0);
    await expect(waiting).toHaveCount(0);
    expect(
      await words.evaluate(
        (el) => !!el.closest('a, button, [role=button], [role=link], [tabindex]'),
      ),
    ).toBe(false);
  });
});

/**
 * What cuts the ring around the focused element: the window, a box that clips, or a bar lying
 * over it. The ring is the outline: its offset and width beyond the element.
 */
const ringFaults = (page: Page) =>
  page.evaluate(async () => {
    const el = document.activeElement as HTMLElement;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    // Scrolling to the focus may still be on its way.
    for (let last = NaN, i = 0; i < 120 && last !== el.getBoundingClientRect().top; i++) {
      last = el.getBoundingClientRect().top;
      await frame();
      await frame();
    }
    const s = getComputedStyle(el);
    const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40);
    if (s.outlineStyle === 'none' && s.boxShadow === 'none') return [`${name}: no ring at all`];
    const reach =
      s.outlineStyle === 'none'
        ? 3
        : Math.max(0, parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth));
    const r = el.getBoundingClientRect();
    const ring = {
      left: r.left - reach,
      right: r.right + reach,
      top: r.top - reach,
      bottom: r.bottom + reach,
    };
    const root = document.documentElement;
    const seen = { left: 0, top: 0, right: root.clientWidth, bottom: root.clientHeight };
    for (let a = el.parentElement; a && a !== document.body && a !== root; a = a.parentElement) {
      const c = getComputedStyle(a);
      const b = a.getBoundingClientRect();
      const paint = /paint|strict|content/.test(c.contain);
      if (paint || c.overflowX !== 'visible') {
        const left = b.left + a.clientLeft;
        seen.left = Math.max(seen.left, left);
        seen.right = Math.min(seen.right, left + a.clientWidth);
      }
      if (paint || c.overflowY !== 'visible') {
        const top = b.top + a.clientTop;
        seen.top = Math.max(seen.top, top);
        seen.bottom = Math.min(seen.bottom, top + a.clientHeight);
      }
    }
    const faults = (
      [
        ['left', seen.left - ring.left],
        ['right', ring.right - seen.right],
        ['top', seen.top - ring.top],
        ['bottom', ring.bottom - seen.bottom],
      ] as const
    )
      .filter(([, over]) => over > 0.5)
      .map(([side, over]) => `${name}: ${side} cut by ${over.toFixed(1)} px`);
    for (const bar of document.querySelectorAll<HTMLElement>('body *')) {
      const position = getComputedStyle(bar).position;
      if (position !== 'fixed' && position !== 'sticky') continue;
      if (bar.contains(el) || el.contains(bar) || !bar.checkVisibility()) continue;
      const b = bar.getBoundingClientRect();
      const x = Math.min(ring.right, b.right) - Math.max(ring.left, b.left);
      const y = Math.min(ring.bottom, b.bottom) - Math.max(ring.top, b.top);
      if (x <= 0.5 || y <= 0.5) continue;
      // Only a bar painted above it hides it: a picture behind the page is fixed too.
      const at = document.elementFromPoint(
        Math.max(ring.left, b.left) + x / 2,
        Math.max(ring.top, b.top) + y / 2,
      );
      if (at && bar.contains(at)) faults.push(`${name}: under .${bar.className}`);
    }
    return faults;
  });

/** A board with something on every part of it: chests, a quest and a league to collect. */
const fullBoard = (): Extras => ({
  chests: CHESTS,
  fellowship: {
    friends: [friendCard(BASMA, 'Basma')],
    quest: {
      id: 'inn-talk',
      metric: 'event',
      subject: 'arabic',
      target: 10,
      gold: 40,
      week: '2026-11-02',
      total: 10,
      mine: 3,
      collected: false,
    },
    league: {
      week: '2026-11-02',
      rows: [
        { id: ME, name: 'Adam', xp: 40, me: true },
        { id: BASMA, name: 'Basma', xp: 90, me: false },
      ],
      last_week_mine: 55,
      last_week: { place: 2, gold: 30, collected: false },
    },
  },
});

async function drawn(page: Page) {
  await expect(board(page).opens).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Collect 40 gold' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Collect 30 gold' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the keyboard’s ring on the Notice Board (find 39)', () => {
  for (const [width, height] of [
    [320, 568],
    [1280, 800],
  ] as const)
    test(`shows whole around every control, going down and back up, ${width}x${height}`, async ({
      page,
    }) => {
      test.skip(onPhone(), 'sets its own size; a keyboard walk, once is enough');
      await page.setViewportSize({ width, height });
      await signedIn(page, [], [], null, [], fullBoard());
      await page.goto('/notice-board');
      await drawn(page);
      const faults = new Set<string>();
      let walked = 0;
      for (const key of ['Tab', 'Shift+Tab']) {
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('[data-walked]'))
            el.removeAttribute('data-walked');
        });
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press(key);
          const again = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return false;
            if (el.hasAttribute('data-walked')) return true;
            el.setAttribute('data-walked', '');
            return false;
          });
          if (again) break;
          if (await page.evaluate(() => document.activeElement === document.body)) continue;
          walked++;
          for (const fault of await ringFaults(page)) faults.add(`${key} ${fault}`);
        }
      }
      // Both ways over the whole board: quests, three chests, both rewards and the way back.
      expect(walked).toBeGreaterThan(20);
      expect([...faults]).toEqual([]);
    });
});

/** What makes the page scroll sideways, or leaves words past its edge. */
const sideways = (page: Page) =>
  page.evaluate(() => {
    const edge = document.documentElement.clientWidth;
    const faults: string[] = [];
    for (const el of [document.documentElement, ...document.querySelectorAll('body *')]) {
      const x = getComputedStyle(el).overflowX;
      if (el !== document.documentElement && x !== 'auto' && x !== 'scroll') continue;
      const over = el.scrollWidth - el.clientWidth;
      if (over > 0) faults.push(`${el.tagName}.${el.className} scrolls by ${over} px`);
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const box = node.parentElement;
      if (!node.textContent?.trim() || !box?.checkVisibility() || box.clientWidth === 1) continue;
      range.selectNodeContents(node);
      for (const r of range.getClientRects())
        if (r.right > edge + 0.5 || r.left < -0.5)
          faults.push(`past the edge: ${node.textContent}`);
    }
    return faults;
  });

test.describe('320 px with 200% text (find 40)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
  });

  test('the full board doesn’t scroll sideways', async ({ page }) => {
    await signedIn(page, [], [], null, [], fullBoard());
    await page.goto('/notice-board');
    await drawn(page);
    await doubled(page);
    await expect.poll(() => sideways(page)).toEqual([]);
  });

  test('nor does the bare one, with no chest and no friend', async ({ page }) => {
    await signedIn(page);
    await contractsDone(page);
    await page.goto('/notice-board');
    await expect(page.locator('.hud__quest.is-done')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    await doubled(page);
    await expect.poll(() => sideways(page)).toEqual([]);
  });
});

test.describe('the Arena’s words with no challenge yet (find 96)', () => {
  /** Never both: a score to beat, and nobody winning. */
  const noContradiction = async (page: Page) => {
    await expect(page.getByRole('main')).not.toContainText(/nobody (wins|loses)|win or lose/i);
  };

  test('alone: says whose friend code, and the way to the Fellowship and back', async ({
    page,
  }) => {
    await signedIn(page);
    await page.goto('/arena');
    const way = page.getByRole('link', { name: 'Go to your Fellowship' });
    const told = async () => {
      await expect(way).toBeVisible();
      await noContradiction(page);
      const main = page.getByRole('main');
      await expect(main).not.toContainText('with your friend code');
      // Yours, which you send them; or theirs, which you type in. One sentence says which.
      const sentences = (await main.locator('p').allInnerTexts()).join(' ').split(/(?<=[.!?])\s+/);
      expect(
        sentences.filter(
          (s) =>
            (/\byour (friend )?code\b/i.test(s) && /\b(send|give|share|tell)/i.test(s)) ||
            (/\btheir (friend )?code\b|\btheirs\b|friend’s (friend )?code\b/i.test(s) &&
              /\b(type|enter|add|put)/i.test(s)),
        ),
        sentences.join(' | '),
      ).not.toEqual([]);
    };
    await told();
    await pastDoubleTap(page);
    await way.click();
    await expect(page).toHaveURL(/\/house#fellowship$/);
    await expect(page.getByLabel(/Your friend code/)).toBeVisible();
    // The Fellowship is a window over the room: the first Back shuts it (#1407).
    await page.goBack();
    await expect(page.getByLabel(/Your friend code/)).toBeHidden();
    await expect(page).toHaveURL(/\/house#fellowship$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/arena$/);
    await told();
  });

  for (const [when, road, way] of [
    ['a friend, and a round open', RUSH_READY, 'Start a challenge'],
    ['a friend, and the Codebook still shut', null, 'Go to the Signal Tower'],
  ] as const)
    test(`${when}: no “nobody wins” beside a score to beat`, async ({ page }) => {
      const extras: Extras = { fellowship: { friends: [friendCard(BASMA, 'Basma')] } };
      await signedIn(page, [], [], road, [], extras);
      await page.goto('/arena');
      await expect(page.getByRole('link', { name: way })).toBeVisible();
      await noContradiction(page);
    });
});
