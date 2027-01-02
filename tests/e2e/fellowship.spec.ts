import type { Locator, Page, Route } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { pixels, ratio } from './contrast.ts';
import { doublePress, heldEnter } from './second-tap.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { floorPoint } from '../../src/core/home/corner/grid.ts';

// The Fellowship in Your House (task 3.1, #326) and a friend's house (tasks 3.2 and 7.9, #327, #444).
// docs/game/fellowship.md, docs/game/fellowship-build.md §5–6.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const CHEN = '00000000-0000-0000-0000-0000000000c3';

const withFellowship = (fellowship: NonNullable<Extras['fellowship']>) =>
  ({ fellowship }) satisfies Extras;

/** The one answer on the board: only the newest shows, in one of its places. */
const said = (panel: Locator) => panel.getByRole('status').filter({ hasText: /\S/ });

/** The focus is in the open window, on something drawn: not dropped to the page. */
const focusInSight = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    return !!at?.closest('[aria-modal="true"]') && at.checkVisibility();
  });

test.describe('the Fellowship in Your House', () => {
  test('a player with no name is told friends see “A traveler” until they choose one', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { name: '' });
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel).toContainText('Friends see you as “A traveler”');
    // Named, it says nothing of it.
    await signedIn(page);
    await page.reload();
    await expect(panel.getByLabel(/Your friend code/)).toBeVisible();
    await expect(panel).not.toContainText('A traveler');
  });

  test('a request can be accepted, and the friend joins the list', async ({ page }) => {
    const extras = withFellowship({ requests: [{ id: BASMA, name: 'Basma', look: {} }] });
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel).toContainText('Basma would like to join your Fellowship.');
    await panel.getByRole('button', { name: 'Accept' }).click();
    await expect(said(panel)).toHaveText('Basma joined your Fellowship.');
    const friends = panel.getByRole('list', { name: 'Your friends' });
    await expect(friends.getByRole('heading', { name: 'Basma' })).toBeVisible();
    expect(extras.fellowship.calls).toContainEqual({
      fn: 'answer_friend',
      args: { p_other: BASMA, p_accept: true },
    });
  });

  test('a friend’s code is sent however it was typed, and the answer says nothing of it', async ({
    page,
  }) => {
    const extras = withFellowship({});
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    const send = panel.getByRole('button', { name: 'Send a request' });
    await panel.getByLabel('Add a friend').fill('abcd');
    await expect(send).toBeDisabled();
    await panel.getByLabel('Add a friend').fill('abcd-efgh');
    // With no friends it says how codes work.
    await expect(panel).toContainText('No friends here yet. Give a friend your code below');
    await expect(panel.getByLabel('Your friend code: K 7 Q M 4 R X A')).toHaveText('K7QM-4RXA');
    await expect(panel.getByRole('list', { name: 'Your friends' })).toHaveCount(0);
    await expect(panel.getByRole('list', { name: 'Requests for you' })).toHaveCount(0);
    await send.click();
    await expect(said(panel)).toHaveText(
      'Sent. If that code is right, they’ll see your request, and you’ll be friends when they accept.',
    );
    expect(extras.fellowship.calls).toContainEqual({
      fn: 'ask_friend',
      args: { p_code: 'ABCDEFGH' },
    });
    await expect(panel.getByLabel('Add a friend')).toHaveValue('');
    // And nothing social shows in the square.
    await page.goto('/');
    await expect(page.locator('a.city__place').first()).toBeVisible();
    await expect(page.getByText(/Fellowship|friend/i)).toHaveCount(0);
  });

  test('a friend shows what §3 shares, and can be removed after a second press', async ({
    page,
  }) => {
    const extras = withFellowship({
      friends: [
        friendCard(BASMA, 'Basma', {
          title: 'Keyer',
          level: 5,
          streak: 12,
          ranks: ['morse:rank-listener'],
          achievements: ['first-light'],
        }),
      ],
    });
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const friend = page.getByRole('list', { name: 'Your friends' }).getByRole('listitem').first();
    await expect(friend).toContainText('Level 5 · Keyer');
    await expect(friend).toContainText('12 days in a row · 1 achievement');
    await expect(friend.getByRole('list', { name: 'Basma’s ranks' })).toHaveText('Listener');
    await friend.getByRole('button', { name: 'Remove' }).click();
    await friend.getByRole('button', { name: 'Cancel' }).click();
    await friend.getByRole('button', { name: 'Remove' }).click();
    await friend.getByRole('button', { name: 'Yes, remove Basma' }).click();
    await expect(page.getByText('Basma has left your Fellowship.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Your friends' })).toHaveCount(0);
  });

  test('a name with markup in it is shown as plain text', async ({ page }) => {
    const evil = '<img src=x onerror=alert(1)>';
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, evil)] }),
    );
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: evil })).toBeVisible();
    await expect(panel.locator('img')).toHaveCount(0);
  });

  test('fits a 320-pixel screen', { tag: '@phone' }, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
    await page.setViewportSize({ width: 320, height: 700 });
    const extras = withFellowship({
      friends: [friendCard(BASMA, 'Basma', { title: 'Keyer', ranks: ['morse:rank-listener'] })],
      requests: [{ id: CHEN, name: 'Chen', look: {} }],
    });
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: 'Basma' })).toBeVisible();
    const box = await panel.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 320).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    if (process.env.SHOT) await panel.screenshot({ path: process.env.SHOT });

    // The code box shows its example, and a code as it is typed, whole (#1411): on a computer and
    // a phone at normal and larger text, and on the smallest phone with text at 200% (the root is
    // 112.5% of the browser's size, so 225%).
    const input = panel.getByLabel('Add a friend');
    for (const [width, text] of [
      [1280, 100],
      [320, 100],
      [360, 130],
      [390, 150],
      [412, 160],
      [320, 200],
    ]) {
      await page.setViewportSize({ width, height: 568 });
      await page.evaluate(
        (size) => (document.documentElement.style.fontSize = size),
        `${1.125 * text}%`,
      );
      await page.evaluate(() => document.fonts.ready);
      for (const code of ['ABCD-EFGH', 'K7QM-4RXA', 'WWWW-MMMM']) {
        await input.fill(code);
        // Wider than its box, it is cut, and slides under the caret.
        const cut = await input.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect.soft(cut, `${width}, ${text}%, ${code}: pixels out of sight`).toBeLessThanOrEqual(0);
      }
    }

    // Sent from the bottom edge, the answer is brought into sight, and the focus stays (#1411).
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await page.setViewportSize({ width: 320, height: 568 });
    const send = panel.getByRole('button', { name: 'Send a request' });
    await send.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await send.click();
    const line = said(panel);
    await expect(line).toContainText('Sent.');
    await expect(line).toBeInViewport({ ratio: 1 });
    // A refusal too, sent with Enter from the box, which keeps the focus.
    extras.fellowship.refuse = { ask_friend: 'daily-limit' };
    await input.fill('ABCD-EFGH');
    await send.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await expect(line).not.toBeInViewport({ ratio: 1 });
    await input.press('Enter');
    await expect(line).toContainText('That’s enough for today');
    await expect(line).toBeInViewport({ ratio: 1 });
    await expect(input).toBeFocused();
  });

  test(
    'each answer is said in sight of the press, 320x568 with text at 200% (#1411)',
    { tag: '@phone' },
    async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 568 });
      const names = ['Basma', 'Dara', 'Eli', 'Farid'];
      const extras = withFellowship({
        friends: names.map((name, i) => friendCard(`${BASMA.slice(0, -1)}${i + 3}`, name)),
        requests: [
          { id: CHEN, name: 'Chen', look: {} },
          { id: BASMA, name: 'Gil', look: {} },
        ],
      });
      await signedIn(page, [], [], undefined, [], extras);
      await page.goto('/house#fellowship');
      const panel = page.getByRole('region', { name: 'Fellowship' });
      await expect(panel.getByRole('heading', { name: 'Farid' })).toBeVisible();
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
      // The root is 112.5% of the browser's size, so text at 200% is 225%.
      await page.evaluate(() => (document.documentElement.style.fontSize = '225%'));
      await page.evaluate(() => document.fonts.ready);

      const button = (name: string) => panel.getByRole('button', { name, exact: true });
      const friend = (name: string) =>
        panel
          .getByRole('list', { name: 'Your friends' })
          .getByRole('listitem')
          .filter({ has: page.getByRole('heading', { name, exact: true }) });
      /** The player scrolls to a button and presses it, a moment after their last press. */
      const press = async (on: Locator) => {
        await pastDoubleTap(page);
        await on.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await on.click();
      };
      /** Holds back the next call of a function until the returned one is run. */
      const hold = async (rpc: string) => {
        let come = () => {};
        const held = new Promise<void>((resolve) => (come = resolve));
        await page.route(
          `**/rest/v1/rpc/${rpc}`,
          async (route: Route) => {
            await held;
            await route.fallback();
          },
          { times: 1 },
        );
        return come;
      };
      /** One status says it, and it stands whole in the window with no scrolling. */
      const answered = async (words: string | RegExp) => {
        const said = panel.getByRole('status').filter({ hasText: words });
        await expect(said).toHaveCount(1);
        await expect.soft(said, `“${words}” in sight`).toBeInViewport({ ratio: 1, timeout: 2000 });
        // Nor under the way back, stuck at the top of the window.
        const clear = () =>
          said.evaluate((el) => {
            const { left, top } = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(left + 2, top + 2));
          });
        await expect.soft.poll(clear, { message: `“${words}” uncovered` }).toBe(true);
      };

      // Accept, by keyboard: the request goes, and the focus is not dropped to the page.
      await button('Accept').first().focus();
      await page.keyboard.press('Enter');
      await expect(friend('Chen')).toBeVisible();
      await answered('Chen joined your Fellowship.');
      await expect
        .configure({ soft: true, timeout: 2000 })
        .poll(() => focusInSight(page), { message: 'the focus after Accept' })
        .toBe(true);

      // The list comes late, and the player has scrolled away by then: the page stays there.
      const list = await hold('fellowship');
      await press(button('Decline'));
      await answered('You declined Gil.');
      const line = said(panel);
      await button('Send a request').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await expect(line).not.toBeInViewport();
      // Still held back: the request is there yet.
      await expect(panel.getByRole('list', { name: 'Requests for you' })).toHaveCount(1);
      list();
      await expect(panel.getByRole('list', { name: 'Requests for you' })).toHaveCount(0);
      // Two frames: whatever the new list sets off has happened.
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );
      await expect(line).not.toBeInViewport();

      /** Presses “Yes” for one friend and, before the answer, “Remove” for the next. */
      const removeThenAsk = async (name: string, next: string) => {
        const come = await hold('remove_friend');
        await press(button(`Yes, remove ${name}`));
        await press(friend(next).getByRole('button', { name: 'Remove', exact: true }));
        come();
      };
      /** The answer stands where the card of its own press is or was, and the question stays. */
      const stands = async (after: string, next: string) => {
        const top = async (on: Locator) => (await on.boundingBox())?.y ?? NaN;
        const at = await top(said(panel));
        expect.soft(at, `under ${after}`).toBeGreaterThan(await top(friend(after)));
        expect.soft(at, `above ${next}`).toBeLessThan(await top(friend(next)));
        await expect.soft(button(`Yes, remove ${next}`)).toBeVisible();
      };

      // Refused: the friend stays, and why is said by their card.
      extras.fellowship.refuse = { remove_friend: 'failed' };
      await press(friend('Dara').getByRole('button', { name: 'Remove', exact: true }));
      await removeThenAsk('Dara', 'Eli');
      await answered('Couldn’t reach Waymark just now. Try again in a moment.');
      await stands('Dara', 'Eli');
      extras.fellowship.refuse = {};

      // Removed: its answer takes the card’s place, not the place of the one asked about since.
      await removeThenAsk('Eli', 'Farid');
      await expect(friend('Eli')).toHaveCount(0);
      await answered('Eli has left your Fellowship.');
      await stands('Dara', 'Farid');

      /** Answers a “Yes”: the answer is by that card, so the page moves less than a window. */
      const remove = async (name: string) => {
        await press(friend(name).getByRole('button', { name: 'Remove', exact: true }));
        await pastDoubleTap(page);
        await button(`Yes, remove ${name}`).evaluate((el) =>
          el.scrollIntoView({ block: 'center' }),
        );
        const title = panel.getByRole('heading', { name: 'Fellowship', exact: true });
        const from = (await title.boundingBox())?.y ?? 0;
        await button(`Yes, remove ${name}`).click();
        await expect(button(`Yes, remove ${name}`)).toHaveCount(0);
        return async () =>
          expect
            .soft(
              Math.abs(((await title.boundingBox())?.y ?? Infinity) - from),
              `moved after ${name}`,
            )
            .toBeLessThan(568);
      };
      // The first of five: its answer stands where its card was, not at the foot of the list.
      const stayedBasma = await remove('Basma');
      await expect(friend('Basma')).toHaveCount(0);
      await answered('Basma has left your Fellowship.');
      await stayedBasma();

      await press(button('Make a new code'));
      await press(button('Yes, make a new code'));
      await expect(button('Yes, make a new code')).toHaveCount(0);
      await answered('You have a new code. The old one no longer works.');

      // Hana has just asked you: your request makes you friends at once, and her card comes in
      // above the answer. With scroll anchoring off, as in a browser without it, nothing but the
      // second scroll keeps the answer in sight.
      await page.addStyleTag({ content: '* { overflow-anchor: none !important }' });
      const input = panel.getByLabel('Add a friend');
      await input.fill('ABCD-EFGH');
      extras.fellowship.friends?.push(friendCard(`${BASMA.slice(0, -1)}9`, 'Hana'));
      await pastDoubleTap(page);
      await button('Send a request').evaluate((el) => el.scrollIntoView({ block: 'end' }));
      await input.press('Enter');
      await expect(friend('Hana')).toHaveCount(1);
      await answered(/^Sent\./);
      await expect(input).toBeFocused();
    },
  );
});

// The question takes the place of the button that asked, so a second press lands on “Yes” (#1456).
test.describe('removing a friend and making a new code take a press of their own', () => {
  const KEEP = /^(Cancel|Keep\b)/;
  const ASKS = [
    {
      ask: 'Remove',
      yes: 'Yes, remove Basma',
      sends: 'remove_friend',
      done: 'Basma has left your Fellowship.',
    },
    {
      ask: 'Make a new code',
      yes: 'Yes, make a new code',
      sends: 'new_friend_code',
      done: 'You have a new code. The old one no longer works.',
    },
  ];

  async function open(page: Page) {
    const extras = withFellowship({ friends: [friendCard(BASMA, 'Basma')] });
    await page.setViewportSize(
      test.info().project.name === 'phone'
        ? { width: 360, height: 640 }
        : { width: 1280, height: 800 },
    );
    await signedIn(page, [], [], undefined, [], extras);
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByLabel(/Your friend code/)).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    const button = (name: string | RegExp) =>
      panel.getByRole('button', { name, exact: typeof name === 'string' });
    const sent = (fn: string) => (extras.fellowship.calls ?? []).filter((c) => c.fn === fn).length;
    return { panel, button, sent };
  }

  for (const { ask, yes, sends, done } of ASKS) {
    test(
      `a double press on ${ask}: only the question`,
      { tag: '@phone' },
      async ({ page, hasTouch }) => {
        const { panel, button, sent } = await open(page);
        await doublePress(page, button(ask), hasTouch);
        expect(sent(sends), 'a later press answered the question').toBe(0);
        await expect(button(yes)).toBeVisible();
        await expect(button(KEEP)).toBeVisible();
        // The last friend’s answer comes in the status that was there, empty, beforehand.
        const slot =
          ask === 'Remove'
            ? await panel.locator('.fellowship__slot > [role=status]').elementHandle()
            : null;
        // A press of its own, over half a second later, still answers.
        await (hasTouch ? button(yes).tap() : button(yes).click());
        await expect(said(panel)).toHaveText(done);
        if (slot) expect(await slot.textContent()).toBe(done);
        expect(sent(sends)).toBe(1);
      },
    );

    if (ask === 'Remove')
      test(`Enter held down on ${ask} only asks`, async ({ page }) => {
        const { panel, button, sent } = await open(page);
        await heldEnter(page, button(ask));
        expect(sent(sends), 'the key answered the question').toBe(0);
        await expect(button(yes)).toBeVisible();
        await expect(button(KEEP)).toBeVisible();
        expect(await focusInSight(page)).toBe(true);
        await button(yes).press('Enter');
        await expect(said(panel)).toHaveText(done);
        expect(sent(sends)).toBe(1);
      });
  }
});

test.describe('a friend’s house (task 3.2)', () => {
  test('their room as they arranged it: walk, sit, see their shelf, change nothing, go home', async ({
    page,
  }) => {
    const rpcs: string[] = [];
    page.on('request', (r) => {
      const name = /\/rpc\/(\w+)$/.exec(r.url())?.[1];
      if (name) rpcs.push(name);
    });
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({
        friends: [
          friendCard(BASMA, 'Basma', {
            title: 'Keyer',
            level: 5,
            ranks: ['morse:rank-listener'],
            achievements: ['first-light'],
            look: { gear: { pet: 'sand-cat' } },
            cozy: 7,
          }),
        ],
        homes: {
          [BASMA]: {
            ...STARTER,
            pieces: [...STARTER.pieces, { id: 'home-chair', at: [6, 1], facing: 'left' }],
          },
        },
      }),
    );
    await page.goto('/house#fellowship');
    await page.getByRole('link', { name: 'Visit Basma’s house' }).click();
    await expect(page).toHaveURL(new RegExp(`/house/visit/${BASMA}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Basma’s house');
    // Her room as she arranged it (task 7.9): her chair is there, and she stands by the window.
    const room = page.getByRole('group', { name: /^Basma’s room/ });
    const stage = page.locator('.corner__scene');
    await expect(room).toBeVisible();
    await expect(stage).toHaveAttribute('data-at', '0,4');
    await expect(stage).toHaveAttribute('data-host', 'still:6,0');
    await expect(stage.locator('g[data-friend="Basma"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Decorate' })).toHaveCount(0);
    const say = page.locator('.corner__said');
    const use = async (name: string) => {
      await page.getByRole('button', { name: 'In this room', exact: true }).click();
      await page
        .getByRole('navigation', { name: 'In this room' })
        .getByRole('button', { name })
        .click();
    };
    // Her cupboard and desk say a line and open nothing.
    for (const [piece, line] of [
      ['Cupboard', 'Their clothes, and the mirror. Not yours to open.'],
      ['Desk', 'Their ledger lies open. It’s theirs to read.'],
    ]) {
      await use(`${piece}: look`);
      await expect(say).toHaveText(line);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    // Her shelf shows her card.
    await use('Shelf: see their trophies');
    const shelf = page.getByRole('dialog', { name: 'Basma’s trophies' });
    await expect(shelf).toContainText('Level 5 · Keyer');
    await expect(shelf).toContainText('Their room: Snug');
    await expect(shelf.getByRole('region', { name: 'Trophies' })).toContainText('Listener');
    await expect(shelf).toContainText('First Light');
    await expect(shelf.getByRole('heading', { name: 'Gear' })).toHaveCount(0);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
    await shelf.getByRole('button', { name: 'Back to the room' }).click();
    // Her letterbox takes a note from the set (task 8.1): one a day, and a new one replaces it.
    await use('Letterbox: leave a note');
    const letterbox = page.getByRole('dialog', { name: 'Basma’s letterbox' });
    await letterbox.getByRole('button', { name: /The tea is very hot/ }).click();
    await expect(letterbox.getByRole('status')).toHaveText('Your note is in Basma’s letterbox.');
    await letterbox.getByRole('button', { name: /73.*Best regards/ }).click();
    await expect(letterbox.getByRole('button', { name: /73/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(letterbox.getByRole('button', { name: /The tea/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await letterbox.getByRole('button', { name: 'Back to the room' }).click();
    // Sit in her chair, put her lantern out (for you only), and greet her.
    await use('Lantern: light or put out');
    await expect(stage.locator('[data-piece="home:lantern"]')).toHaveCount(1);
    await expect(stage.locator('[data-piece="home:lantern"][data-state="lit"]')).toHaveCount(0);
    await use('Chair: sit down');
    await expect(stage).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
    // Her chair is on its saved square, [6, 1]: you got there from a square beside it.
    const [col = 0, row = 0] = ((await stage.getAttribute('data-at')) ?? '').split(',').map(Number);
    expect(Math.abs(col - 6) + Math.abs(row - 1)).toBeLessThanOrEqual(1);
    // Tap where she stands: the square under the window.
    const [x, y] = floorPoint(6.5, 0.5);
    const [sx, sy] = await stage.evaluate(
      (el, [px, py]) => {
        const to = (el as SVGSVGElement).getScreenCTM() as DOMMatrix;
        const p = new DOMPoint(px, py).matrixTransform(to);
        return [p.x, p.y] as const;
      },
      // At the chest, where her figure is painted.
      [x, y - 60] as const,
    );
    await page.mouse.click(sx, sy);
    await expect(say).toHaveText('Basma is glad you came by.');
    // Nothing of hers was saved; only the notes were sent, to her letterbox.
    expect(rpcs.filter((r) => r === 'save_home')).toEqual([]);
    expect(rpcs.filter((r) => r === 'leave_note')).toEqual(['leave_note', 'leave_note']);
    await page.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page).toHaveURL(/\/house$/);
    await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  });

  test('notes friends left are in your letterbox, and the feed says who stopped by', async ({
    page,
  }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({
        friends: [friendCard(BASMA, 'Basma')],
        notes: [
          { id: 2, from: BASMA, name: 'Basma', note: 'tea', day: '2026-11-02' },
          // A note this build doesn't know is left out, not shown as a code.
          { id: 1, from: BASMA, name: 'Basma', note: 'retired', day: '2026-11-01' },
        ],
        feed: [
          {
            id: -2,
            who: BASMA,
            name: 'Basma',
            me: false,
            kind: 'visit',
            detail: 'tea',
            day: '2026-11-02',
          },
        ],
      }),
    );
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: 'Notes in your letterbox' })).toBeVisible();
    const slips = panel.locator('.notes__slip');
    await expect(slips).toHaveCount(1);
    await expect(slips.first()).toContainText('Basma');
    await expect(slips.first().locator('bdi[lang="ar"]')).toHaveText('الشّاي سُخُن كْتير.');
    await expect(slips.first()).toContainText('The tea is very hot.');
    await page.goto('/notice-board');
    await expect(page.locator('.party-feed__line')).toHaveText(
      'Basma stopped by your room and left a note: الشّاي سُخُن كْتير. (The tea is very hot.)',
    );
    // A note you left today is remembered, and her letterbox says so.
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')], left: { [BASMA]: 'cul' } }),
    );
    // An old link to the corner view opens the same house.
    await page.goto(`/house/visit/${BASMA}?view=corner`);
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    const letterbox = page.getByRole('dialog', { name: 'Basma’s letterbox' });
    await expect(letterbox.getByRole('status')).toHaveText(
      'Today you left Basma a note: See you later',
    );
    await expect(letterbox.getByRole('button', { name: /CUL/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('someone who isn’t a friend finds the door closed', async ({ page }) => {
    await signedIn(page);
    await page.goto(`/house/visit/${CHEN}`);
    await expect(page.getByText('This door is closed.')).toBeVisible();
    await expect(page.getByRole('link', { name: '← Back to your house' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^← / })).toHaveCount(1);
  });
});

// The answer to a pressed phrase stands at that phrase, in the window (#1397).
test.describe('leaving a note says in sight what became of it', () => {
  const nth = (held: Route[], i: number): Route => {
    const route = held[i];
    if (!route) throw new Error(`no try ${i}`);
    return route;
  };

  const SENDING = 'Sending…';
  const SENT = 'Your note is in Basma’s letterbox.';
  const SILENT = 'Your note may not have been sent. Check your connection and try again.';
  const PHONE = { width: 390, height: 844, text: 100 };
  const TIGHT = { width: 320, height: 568, text: 200 };

  /** Her letterbox, open, with `leave_note` answered by the test. */
  async function letterboxAt(
    page: Page,
    size: typeof PHONE,
    answer: (route: Route) => unknown,
    name = 'Basma',
    left: Record<string, string> = {},
  ) {
    await page.clock.install();
    const extras = withFellowship({ friends: [friendCard(BASMA, name)], left });
    await signedIn(page, [], [], undefined, [], extras);
    await page.route('**/rest/v1/rpc/leave_note', answer);
    await page.setViewportSize(size);
    await page.goto(`/house/visit/${BASMA}`);
    await expect(page.locator('.corner__scene')).toBeVisible();
    if (size.text !== 100) {
      await page.addStyleTag({ content: `:root { font-size: ${size.text}% !important; }` });
    }
    await page.getByRole('button', { name: 'In this room', exact: true }).click();
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    const box = page.getByRole('dialog', { name: `${name}’s letterbox` });
    // Just opened, it takes no press for half a second (panels.tsx).
    await expect(box.locator('.notes__pick').first()).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    return { box, phrases: box.locator('.notes__pick') };
  }

  /** `words` are wholly in the window, straight under `phrase`, with nothing on top. */
  async function seenAt(box: Locator, phrase: Locator, words: string) {
    const line = box.getByText(words, { exact: true }).filter({ visible: true }).first();
    await expect(line).toBeInViewport({ ratio: 1 });
    const [a, b] = [await phrase.boundingBox(), await line.boundingBox()];
    if (!a || !b) throw new Error('not drawn');
    expect(b.y - (a.y + a.height)).toBeGreaterThanOrEqual(0);
    expect(b.y - (a.y + a.height)).toBeLessThan(16);
    expect(
      await line.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    ).toBe(true);
    await expect(box.getByRole('status')).toHaveText(words);
  }

  const rect = (of: Locator) => of.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);

  const shot = async (page: Page, name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  };

  test('sent: the first and last phrase, at 390x844, 100% text', async ({ page }) => {
    let release = () => {};
    const { box, phrases } = await letterboxAt(page, PHONE, async (route) => {
      await new Promise<void>((r) => (release = r));
      await route.fulfill({ json: null });
    });
    for (const phrase of [phrases.first(), phrases.last()]) {
      await phrase.click();
      await seenAt(box, phrase, SENDING);
      await shot(page, 'sending');
      release();
      await seenAt(box, phrase, SENT);
      await expect(phrase).toBeFocused();
      await shot(page, 'sent');
    }
  });

  test(`no answer: on the tightest screen, the first and last phrase`, async ({ page }) => {
    const { box, phrases } = await letterboxAt(page, TIGHT, () => {});
    for (const phrase of [phrases.first(), phrases.last()]) {
      await phrase.click();
      await seenAt(box, phrase, SENDING);
      await page.clock.fastForward(10_000);
      await seenAt(box, phrase, SILENT);
      await expect(phrase).not.toHaveAttribute('aria-disabled', 'true');
      await expect(phrase).toBeEnabled();
    }
  });

  test(
    'the status line is there to be heard before a note is pressed',
    { tag: '@phone' },
    async ({ page }) => {
      let release = () => {};
      const { box, phrases } = await letterboxAt(page, PHONE, async (route) => {
        await new Promise<void>((r) => (release = r));
        await route.fulfill({ json: null });
      });
      // A screen reader reads out changes to a status it already has, not one that arrives with them.
      await expect(box.getByRole('status')).toHaveCount(1);
      await expect(box.getByRole('status')).toHaveText('');
      await phrases.first().click();
      await expect(box.getByRole('status')).toHaveText(SENDING);
      release();
      await expect(box.getByRole('status')).toHaveText(SENT);
    },
  );

  test('a keyboard sees where it is on the pressed phrase', async ({ page, isMobile }) => {
    // Its pixel counts at a phone’s scale ran past the 30 seconds under load.
    test.skip(isMobile, 'no keyboard on the phone');
    const { box, phrases } = await letterboxAt(page, PHONE, (route) =>
      route.fulfill({ json: null }),
    );
    /** Phrase `i` and around it, with the keyboard’s focus on it and without. */
    const shots = async (i: number) => {
      const phrase = phrases.nth(i);
      const focus = async () => {
        await phrases.nth(i - 1).focus();
        await page.keyboard.press('Tab');
        await expect(phrase).toBeFocused();
      };
      await focus();
      await page.mouse.move(0, 0);
      const r = await rect(phrase);
      const clip = { x: r.x - 16, y: r.y - 16, width: r.width + 32, height: r.height + 32 };
      const on = await pixels(phrase, clip);
      // The dialog keeps the focus, so it is sent to the way back, far from the phrase.
      await box
        .locator('.room-panel__close')
        .evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
      const off = await pixels(phrase, clip);
      const scale = on.width / clip.width;
      /** The pixels of a 1px line around it. */
      const line = 2 * (r.width + r.height) * scale * scale;
      return { on, off, line };
    };
    /** Pixels that change by 3:1 as the keyboard’s focus comes, in lines of 1px around it. */
    const ringOn = async (i: number) => {
      const { on, off, line } = await shots(i);
      let changed = 0;
      for (let p = 0; p < on.data.length; p += 4) {
        if (ratio(on.data.slice(p, p + 3), off.data.slice(p, p + 3)) >= 3) changed++;
      }
      return changed / line;
    };
    // The measure itself: a phrase not pressed shows its focus today.
    expect(await ringOn(3)).toBeGreaterThanOrEqual(1);
    await phrases.nth(1).focus();
    await page.keyboard.press('Enter');
    await seenAt(box, phrases.nth(1), SENT);
    expect(await ringOn(1)).toBeGreaterThanOrEqual(1);
    // High contrast drops the brass: focus still adds a line of its own, and doesn’t only move
    // the pressed phrase’s ring further out (#1411).
    await page.emulateMedia({ forcedColors: 'active' });
    const { on, off, line } = await shots(1);
    /** Pixels that stand 3:1 from the ground, which this scheme paints white. */
    const ink = ({ data }: typeof on) => {
      let n = 0;
      for (let p = 0; p < data.length; p += 4) {
        if (ratio(data.slice(p, p + 3), [255, 255, 255]) >= 3) n++;
      }
      return n;
    };
    expect((ink(on) - ink(off)) / line, 'lines of 1px that focus adds').toBeGreaterThanOrEqual(1);
  });

  const reopen = async (page: Page, box: Locator) => {
    await box.getByText('← Back to the room').click();
    await expect(box).toHaveCount(0);
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    await expect(box.locator('.notes__pick').first()).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  };

  // A phrase at the foot of the window, whole or only its top: the line scrolls the list.
  test('a second tap on the same spot never sends another phrase', async ({ page }) => {
    const sent: unknown[] = [];
    const { box, phrases } = await letterboxAt(page, PHONE, (route) => {
      sent.push(route.request().postDataJSON().p_note);
      return route.fulfill({ json: null });
    });
    const phrase = phrases.nth(5);
    await phrase.evaluate((el, px) => {
      el.scrollIntoView({ block: 'end' });
      const hidden = Math.max(0, el.getBoundingClientRect().height - px);
      const panel = el.closest('.room-panel');
      if (panel) panel.scrollTop -= hidden;
    }, 16);
    const at = await rect(phrase);
    const [x, y] = [at.x + at.width / 2, Math.min(at.y + at.height, 844) - 3];
    await page.mouse.click(x, y);
    await seenAt(box, phrase, SENT);
    expect((await rect(phrase)).y).toBeLessThan(at.y);
    // What is under the finger now: this phrase, its line or nothing, never another phrase.
    expect(
      await phrase.evaluate(
        (el, [px, py]) => {
          const under = document.elementFromPoint(px, py)?.closest('.notes__pick');
          return !under || under === el;
        },
        [x, y] as const,
      ),
    ).toBe(true);
    await page.mouse.click(x, y);
    await seenAt(box, phrase, SENT);
    expect(new Set(sent).size).toBe(1);
  });

  test(
    `a double tap at the end of the list sends one note, at 390x844, 200% text`,
    { tag: '@phone' },
    async ({ page, hasTouch }) => {
      const NAME = 'Christopher Robinson';
      const sent: unknown[] = [];
      const held: Route[] = [];
      let hold = false;
      const { box, phrases } = await letterboxAt(
        page,
        { width: 390, height: 844, text: 200 },
        (route) => {
          if (hold) return void held.push(route);
          sent.push(route.request().postDataJSON().p_note);
          return route.fulfill({ json: null });
        },
        NAME,
        { [BASMA]: 'window' },
      );
      await expect(box.getByRole('status')).toHaveText(
        `Today you left ${NAME} a note: I sat a while by your window.`,
      );
      await box.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await doublePress(page, phrases.filter({ hasText: 'I liked your room.' }), hasTouch);
      await expect(box.getByRole('status')).toHaveText(`Your note is in ${NAME}’s letterbox.`);
      expect([...new Set(sent)]).toEqual(['liked']);
      // Back to the room and in again while a note is on its way, it still says Sending.
      hold = true;
      await phrases.nth(1).click();
      await expect.poll(() => held.length).toBe(1);
      await reopen(page, box);
      await expect(box.getByRole('status')).toHaveText(SENDING);
      await nth(held, 0).fallback();
      await expect(box.getByRole('status')).toContainText(NAME);
      await expect(box.getByRole('status')).not.toHaveText(SENDING);
      await expect(phrases.nth(1)).toHaveAttribute('aria-pressed', 'true');
    },
  );
});

test.describe('the party feed and sharing (task 3.3)', () => {
  const ME = '00000000-0000-0000-0000-00000000000a';
  const feed = [
    {
      id: 3,
      who: BASMA,
      name: 'Basma',
      me: false,
      kind: 'rank',
      detail: 'morse:rank-keyer',
      day: '2026-11-02',
    },
    { id: 2, who: ME, name: 'Adam', me: true, kind: 'streak', detail: '7', day: '2026-11-01' },
    {
      id: 1,
      who: BASMA,
      name: 'Basma',
      me: false,
      kind: 'achievement',
      detail: 'first-light',
      day: '2026-10-28',
    },
  ];

  test('friends’ milestones are pinned on the Notice Board, newest first', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')], feed }),
    );
    await page.goto('/notice-board');
    const news = page.getByRole('region', { name: 'Word in the square' });
    await expect(news.getByRole('listitem')).toHaveText([
      'Basma took the rank of Keyer at the Signal Tower.Today',
      'You kept a 7-day streak.Yesterday',
      'Basma earned First Light.Oct 28',
    ]);
    // With no friends there is no feed and no sharing switch.
    await signedIn(page, [], [], undefined, [], withFellowship({ feed }));
    await page.reload();
    await expect(page.locator('.notice-board .hud__quests')).toBeVisible();
    await expect(news).toHaveCount(0);
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('slider', { name: 'Clicks and chimes' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Share my milestones' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Friends' })).toHaveCount(0);
  });

  test('a player with a friend can stop sharing their milestones', async ({ page }) => {
    const profileUpdates: unknown[] = [];
    await signedIn(
      page,
      profileUpdates,
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma')] }),
    );
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    const share = page.getByRole('switch', { name: 'Share my milestones' });
    await expect(share).toBeChecked();
    await share.click();
    await expect(share).not.toBeChecked();
    await expect.poll(() => profileUpdates).toContainEqual({ share_milestones: false });
  });
});

test.describe('friends in the square (task 3.3)', () => {
  test('friends stand in the square, and each one is a way to their house', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'phone', 'on a phone the square pans; one viewport is enough');
    await signedIn(
      page,
      [],
      [],
      undefined,
      [],
      withFellowship({ friends: [friendCard(BASMA, 'Basma'), friendCard(CHEN, 'Chen')] }),
    );
    await page.goto('/');
    const basma = page.getByRole('link', { name: 'Basma, a friend: visit their house' });
    await expect(basma).toBeVisible();
    await expect(page.locator('.city__friend')).toHaveCount(2);
    await basma.click();
    await expect(page).toHaveURL(new RegExp(`/house/visit/${BASMA}$`));
  });
});
