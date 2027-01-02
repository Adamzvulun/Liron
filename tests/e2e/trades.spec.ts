import type { Locator, Page } from '@playwright/test';
import { NO_ANSWER } from '../../src/core/progress/store.ts';
import { enter, expect, pastDoubleTap, test } from './fixtures.ts';
import {
  FAKE_SUPABASE_URL,
  fakeSession,
  friendCard,
  signedIn,
  type Extras,
} from './fake-supabase.ts';
import { doublePress, heldEnter } from './second-tap.ts';

// Trading a thing for a thing with a friend, in your Fellowship (#1948). The database's half
// (#1947) is answered here, by its contract.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const ME = fakeSession().user.id;
const DAY = 86_400_000;
/** As `LATE_AFTER_MS` in PlaceWait.tsx, which a spec can’t import. */
const LATE_AFTER_MS = 10_000;
const SOON = new Date(new Date(Date.now() + 7 * DAY).setUTCHours(12, 0, 0, 0));
const UNTIL = `Open until ${SOON.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;

interface Offer {
  id: string;
  from: string;
  to: string;
  name: string;
  give: string;
  want: string;
  at: string;
  until: string;
  state: 'open' | 'yes' | 'no' | 'back';
  why: string | null;
}

const offer = (n: number, give: string, want: string, more: Partial<Offer> = {}): Offer => ({
  id: `00000000-0000-0000-0000-00000000070${n}`,
  from: BASMA,
  to: ME,
  name: 'Basma',
  give,
  want,
  at: new Date().toISOString(),
  until: SOON.toISOString(),
  state: 'open',
  why: null,
  ...more,
});

type Fn = 'offer_trade' | 'answer_trade' | 'withdraw_trade';

/**
 * Signs in as a friend of Basma’s with the contract’s five functions answering. What is owned is
 * the fake’s own (`extras`), so the Wardrobe, the Market and the room follow a yes once the app
 * reads it again. `offers` is what waits, newest first; `asked` is every call that changes
 * something; `wait` holds an answer back (the database has done it already); `refuse` is the next
 * refusal.
 */
async function trading(page: Page, offers: Offer[] = []) {
  const extras: Extras & { owned: string[] } = {
    gold: 130,
    owned: ['turban', 'robe', 'home-chair', 'home-stove', 'home-plant'],
    avatar: { gear: { torso: 'robe' } },
    fellowship: { friends: [friendCard(BASMA, 'Basma')] },
  };
  await signedIn(page, [], [], null, [], extras);
  const db = {
    offers: [...offers],
    why: { robe: 'worn', 'home-plant': 'placed' } as Record<string, string>,
    theirs: ['oud', 'tarboosh', 'home-clock'],
    asked: [] as { fn: Fn; args: Record<string, unknown> }[],
    wait: {} as Partial<Record<Fn, () => Promise<void>>>,
    refuse: {} as Partial<Record<Fn, { hint: string; details?: string }>>,
    keys: new Map<unknown, Offer>(),
  };
  const calls = (fn: Fn) => db.asked.filter((a) => a.fn === fn);
  const rpc = (name: string) => `${FAKE_SUPABASE_URL}/rest/v1/rpc/${name}`;

  await page.route(rpc('trade_things'), (route) =>
    route.fulfill({
      json: {
        mine: extras.owned.map((id) => ({ id, why: db.why[id] ?? null })),
        theirs: db.theirs.filter((id) => !extras.owned.includes(id)).map((id) => ({ id })),
      },
    }),
  );
  await page.route(rpc('my_trades'), (route) => route.fulfill({ json: db.offers }));

  const changing = (fn: Fn, run: (args: Record<string, unknown>) => Offer) =>
    page.route(rpc(fn), async (route) => {
      const args = route.request().postDataJSON() as Record<string, unknown>;
      db.asked.push({ fn, args });
      const refusal = db.refuse[fn];
      if (refusal) {
        db.refuse[fn] = undefined;
        return route.fulfill({
          status: 400,
          json: { code: 'P0001', message: refusal.hint, ...refusal },
        });
      }
      const done = { ...run(args) };
      await db.wait[fn]?.();
      return route.fulfill({ json: done });
    });
  await changing('offer_trade', (args) => {
    const had = db.keys.get(args.p_key);
    if (had) return had;
    const made = offer(db.offers.length + 1, String(args.p_give), String(args.p_want), {
      from: ME,
      to: String(args.p_friend),
    });
    db.keys.set(args.p_key, made);
    db.offers.unshift(made);
    return made;
  });
  await changing('answer_trade', (args) => {
    const o = db.offers.find((x) => x.id === args.p_id) as Offer;
    if (o.state !== 'open') return o;
    o.state = args.p_yes ? 'yes' : 'no';
    if (args.p_yes) extras.owned = [...extras.owned.filter((id) => id !== o.want), o.give];
    return o;
  });
  await changing('withdraw_trade', (args) => {
    const o = db.offers.find((x) => x.id === args.p_id) as Offer;
    o.state = 'back';
    return o;
  });
  return { db, calls, extras };
}

/** Holds each answer of one function until the test lets it go, oldest first. */
function hold(db: Awaited<ReturnType<typeof trading>>['db'], fn: Fn) {
  const waiting: (() => void)[] = [];
  db.wait[fn] = () => new Promise<void>((go) => waiting.push(go));
  return { count: () => waiting.length, answer: () => waiting.shift()?.() };
}

const panel = (page: Page) => page.getByRole('region', { name: 'Fellowship', exact: true });
const said = (page: Page, line: string) =>
  panel(page).getByRole('status').filter({ hasText: line });
const opener = (page: Page) => panel(page).getByRole('button', { name: /^Offer a trade/ });
const picker = (page: Page) => panel(page).getByRole('group', { name: 'Offer Basma a trade' });
const giving = (page: Page) => picker(page).getByRole('group', { name: 'What will you give?' });
const asking = (page: Page) =>
  picker(page).getByRole('group', { name: 'What will you ask Basma for?' });
const thing = (group: Locator, name: string) =>
  group.getByRole('button', { name: new RegExp(`^${name}`) });
const send = (page: Page) => picker(page).getByRole('button', { name: 'Send the offer' });
const waiting = (page: Page) =>
  panel(page).getByRole('list', { name: 'Offers waiting for you' }).getByRole('listitem');
const mine = (page: Page) =>
  panel(page).getByRole('list', { name: 'Your offers' }).getByRole('listitem');
const yes = (within: Page | Locator) => within.getByRole('button', { name: 'Yes, trade' });
const no = (within: Page | Locator) => within.getByRole('button', { name: 'No, thanks' });

/** Opens the offer, and picks one of yours and one of hers. */
async function choose(page: Page, give: string, want: string) {
  await expect(opener(page)).toBeVisible();
  await opener(page).click();
  await pastDoubleTap(page);
  await thing(giving(page), give).click();
  await pastDoubleTap(page);
  await thing(asking(page), want).click();
  await pastDoubleTap(page);
}

const inRoom = async (page: Page, what: string) => {
  await page.getByRole('button', { name: 'In this room', exact: true }).click();
  await page.getByRole('button', { name: what }).click();
};

test.describe('trading with a friend (#1948)', () => {
  test('an offer is noticed and said yes to; one is made, looked over and taken back', async ({
    page,
  }) => {
    const { db, calls } = await trading(page, [offer(1, 'tarboosh', 'home-chair')]);
    await page.goto('/house');

    // Noticed from the room: there is mail in the letterbox, with no note in it.
    await expect(page.locator('.corner__scene image[data-piece="home:letterbox"]')).toHaveAttribute(
      'href',
      /\.mail\b/,
    );
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await inRoom(page, 'Letterbox: open the Fellowship');

    // It stands at the top: who, what for what, until when.
    const theirs = waiting(page);
    await expect(theirs).toHaveCount(1);
    for (const words of ['Basma', 'You give', 'Chair', 'You get', 'Red tarboosh', UNTIL])
      await expect(theirs).toContainText(words);
    const [top, friends] = await Promise.all([
      theirs.boundingBox(),
      panel(page).getByRole('list', { name: 'Your friends' }).boundingBox(),
    ]);
    expect(top && friends && top.y < friends.y, 'above the friends').toBe(true);

    // An offer of your own, and the way back before anything is sent.
    await pastDoubleTap(page);
    await opener(page).click();
    await pastDoubleTap(page);
    await picker(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(picker(page)).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    await pastDoubleTap(page);

    await opener(page).click();
    await pastDoubleTap(page);
    // What is worn or stands in the house is shown, off, with why; each with its drawing.
    for (const [name, why] of [
      ['Scholar’s robe', 'You’re wearing it.'],
      ['Plant', 'It’s in your house.'],
    ] as const) {
      await expect(thing(giving(page), name)).toBeDisabled();
      await expect(giving(page).getByRole('listitem').filter({ hasText: name })).toContainText(why);
    }
    await expect(thing(giving(page), 'Scholar’s turban').locator('svg, img').first()).toBeVisible();
    await thing(giving(page), 'Scholar’s turban').click();
    await pastDoubleTap(page);
    await expect(thing(asking(page), 'Oud').locator('svg, img').first()).toBeVisible();
    await thing(asking(page), 'Oud').click();
    await pastDoubleTap(page);

    const give = picker(page).getByRole('group', { name: 'You give', exact: true });
    const get = picker(page).getByRole('group', { name: 'You get', exact: true });
    await expect(give).toContainText('Scholar’s turban');
    await expect(get).toContainText('Oud');
    const [left, right] = await Promise.all([give.boundingBox(), get.boundingBox()]);
    expect(left && right && left.x + left.width <= right.x + 1, 'side by side').toBe(true);
    expect(calls('offer_trade'), 'nothing is sent before the press').toHaveLength(0);

    await send(page).click();
    await expect(said(page, 'Your offer is on its way to Basma.')).toBeVisible();
    await expect(picker(page)).toHaveCount(0);
    expect(calls('offer_trade')[0]?.args).toMatchObject({
      p_friend: BASMA,
      p_give: 'turban',
      p_want: 'oud',
    });
    for (const words of ['Basma', 'You give', 'Scholar’s turban', 'You get', 'Oud', UNTIL])
      await expect(mine(page)).toContainText(words);
    await pastDoubleTap(page);
    await mine(page).getByRole('button', { name: 'Take it back' }).click();
    await expect(said(page, 'You took your offer back.')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Take it back' })).toHaveCount(0);

    // Yes: what you got, and where it is.
    await pastDoubleTap(page);
    await yes(waiting(page)).click();
    await expect(said(page, 'You got the Red tarboosh. It’s in your wardrobe.')).toBeVisible();
    await expect(yes(panel(page))).toHaveCount(0);
    // Nothing presses a player.
    await expect(panel(page)).not.toContainText(/(hours?|days?) left|last chance|hurry|ends in/i);

    // The Wardrobe, the Market and the room know it, with no reload.
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Back to the room' }).click();
    // A press just after a panel closes is held back.
    await pastDoubleTap(page);
    await inRoom(page, 'Cupboard: open the wardrobe');
    await expect(page.getByRole('radio', { name: 'Red tarboosh' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to the room' }).click();
    // A press just after a panel closes is held back.
    await pastDoubleTap(page);
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await enter(page, 'Market');
    const wares = page.getByRole('region', { name: 'Today’s wares' }).getByRole('listitem');
    await expect(
      wares.filter({ hasText: 'Red tarboosh' }).getByText('Yours', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Buy Chair for 60 gold/ })).toBeEnabled();
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await enter(page, 'Your House');
    await page.getByRole('button', { name: 'Decorate', exact: true }).click();
    await expect(page.locator('.deco__tray [data-id="home-stove"]')).toBeVisible();
    await expect(page.locator('.deco__tray [data-id="home-chair"]')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
      true,
    );
    expect(db.offers.map((o) => o.state).sort()).toEqual(['back', 'yes']);
  });

  test(
    'a double tap or a held Enter sends one offer and says yes once',
    { tag: '@phone' },
    async ({ page, hasTouch }) => {
      test.skip(test.info().project.name !== 'phone', 'a finger’s double tap: one run is enough');
      const two = () => [offer(1, 'tarboosh', 'home-chair'), offer(2, 'home-clock', 'home-stove')];
      const { db, calls } = await trading(page, two());
      await page.goto('/house#fellowship');

      await choose(page, 'Scholar’s turban', 'Oud');
      await doublePress(page, send(page), hasTouch);
      await expect(said(page, 'Your offer is on its way to Basma.')).toBeVisible();
      expect(calls('offer_trade')).toHaveLength(1);
      expect(calls('withdraw_trade'), 'the second tap took nothing back').toHaveLength(0);

      // Held down, one more offer and no more.
      await pastDoubleTap(page);
      await choose(page, 'Scholar’s turban', 'Red tarboosh');
      await heldEnter(page, send(page));
      expect(calls('offer_trade')).toHaveLength(2);
      expect(calls('withdraw_trade')).toHaveLength(0);

      // A double tap on the first yes: the card goes, and the next one’s yes is not pressed.
      await pastDoubleTap(page);
      await doublePress(page, yes(waiting(page).first()), hasTouch);
      await expect(said(page, 'You got the Red tarboosh.')).toBeVisible();
      expect(calls('answer_trade')).toHaveLength(1);
      await expect(waiting(page)).toHaveCount(1);

      // A slow answer, and a tap just as the next card moves up under the finger: nothing.
      db.offers.unshift(offer(9, 'oud', 'turban'));
      await page.reload();
      await expect(waiting(page)).toHaveCount(2);
      const held = hold(db, 'answer_trade');
      const next = await yes(waiting(page).nth(1)).elementHandle();
      await pastDoubleTap(page);
      await yes(waiting(page).first()).tap();
      await expect.poll(held.count).toBe(1);
      await pastDoubleTap(page);
      await page.evaluate((button) => {
        const b = button as HTMLButtonElement;
        const seen = new MutationObserver(() => {
          if (!document.body.textContent.includes('You got the Oud.')) return;
          seen.disconnect();
          Object.assign(window, { tappedOn: b.isConnected });
          const at = { bubbles: true, cancelable: true, detail: 1 };
          b.dispatchEvent(new MouseEvent('mousedown', at));
          b.dispatchEvent(new MouseEvent('click', at));
        });
        seen.observe(document.body, { subtree: true, childList: true, characterData: true });
      }, next);
      held.answer();
      await expect(said(page, 'You got the Oud.')).toBeVisible();
      await page.waitForTimeout(600);
      expect(
        await page.evaluate(() => (window as unknown as { tappedOn?: boolean }).tappedOn),
        'the tap landed on the next card’s button',
      ).toBe(true);
      expect(calls('answer_trade'), 'one yes each time').toHaveLength(2);
    },
  );

  test('no answer, then a late one: pressing again sends no second offer', async ({ page }) => {
    const { db, calls } = await trading(page);
    await page.clock.install();
    const held = hold(db, 'offer_trade');
    await page.goto('/house#fellowship');
    await choose(page, 'Scholar’s turban', 'Oud');

    await send(page).click();
    await expect.poll(held.count).toBe(1);
    await page.clock.runFor(LATE_AFTER_MS + 500);
    await expect(said(page, NO_ANSWER)).toBeVisible();

    await pastDoubleTap(page);
    await send(page).click();
    await expect.poll(held.count).toBe(2);
    const keys = calls('offer_trade').map((c) => c.args.p_key);
    expect(keys[1], 'the same try').toBe(keys[0]);

    // The first answer, late, counts.
    held.answer();
    await expect(said(page, 'Your offer is on its way to Basma.')).toBeVisible();
    await expect(picker(page)).toHaveCount(0);
    await expect(mine(page)).toHaveCount(1);
    await expect(said(page, NO_ANSWER)).toHaveCount(0);
    held.answer();
    await expect(said(page, 'Your offer is on its way to Basma.')).toBeVisible();
    await expect(mine(page)).toHaveCount(1);
  });

  test('a thing that is gone is refused in plain words, and the list is read again', async ({
    page,
  }) => {
    const { db, calls, extras } = await trading(page, [offer(1, 'tarboosh', 'home-chair')]);
    await page.goto('/house#fellowship');
    await choose(page, 'Scholar’s turban', 'Oud');

    // Her oud went while you were choosing.
    db.theirs = ['tarboosh', 'home-clock'];
    db.refuse.offer_trade = { hint: 'gone', details: 'theirs' };
    await send(page).click();
    await expect(said(page, 'Basma doesn’t have that any more.')).toBeVisible();
    await expect(mine(page)).toHaveCount(0);
    await expect(thing(asking(page), 'Red tarboosh')).toBeVisible();
    await expect(thing(asking(page), 'Oud')).toHaveCount(0);
    await pastDoubleTap(page);
    await picker(page).getByRole('button', { name: 'Cancel' }).click();

    // And her tarboosh is gone by the time you say yes: nothing moves, and the card says so.
    db.refuse.answer_trade = { hint: 'gone', details: 'theirs' };
    (db.offers[0] as Offer).why = 'gone';
    await pastDoubleTap(page);
    await yes(waiting(page)).click();
    await expect(said(page, 'Basma doesn’t have that any more.')).toBeVisible();
    await expect(yes(waiting(page))).toBeDisabled();
    await expect(no(waiting(page))).toBeEnabled();
    await expect(panel(page)).not.toContainText('You got');
    expect(extras.owned).toContain('home-chair');
    expect(calls('answer_trade')).toHaveLength(1);
  });

  test('by keyboard: offered, taken back and said no to, the focus never lost', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a keyboard: one run is enough');
    const { db } = await trading(page, [offer(1, 'tarboosh', 'home-chair')]);
    await page.goto('/house#fellowship');
    const onPage = () => page.evaluate(() => document.activeElement !== document.body);
    /** Reaches it with Tab, as a player does, and presses Enter. */
    const press = async (to: Locator) => {
      await expect(to).toBeVisible();
      await pastDoubleTap(page);
      for (let i = 0; i < 60 && !(await to.evaluate((el) => el === document.activeElement)); i++)
        await page.keyboard.press('Tab');
      await expect(to).toBeFocused();
      await page.keyboard.press('Enter');
    };

    await press(opener(page));
    await expect(picker(page)).toBeVisible();
    await expect.poll(onPage).toBe(true);
    await press(thing(giving(page), 'Scholar’s turban'));
    await expect.poll(onPage).toBe(true);
    await press(thing(asking(page), 'Oud'));
    await expect.poll(onPage).toBe(true);
    await press(send(page));
    await expect(said(page, 'Your offer is on its way to Basma.')).toBeVisible();
    await expect.poll(onPage).toBe(true);

    await press(mine(page).getByRole('button', { name: 'Take it back' }));
    await expect(said(page, 'You took your offer back.')).toBeVisible();
    await expect.poll(onPage).toBe(true);

    await press(no(waiting(page)));
    await expect(said(page, 'You said no to Basma.')).toBeVisible();
    await expect(waiting(page)).toHaveCount(0);
    await expect.poll(onPage).toBe(true);
    expect(db.offers.map((o) => o.state).sort()).toEqual(['back', 'no']);
  });

  test(
    'fits a 320-pixel phone with text at 200%, every button big enough',
    { tag: '@phone' },
    async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 568 });
      await trading(page, [offer(1, 'tarboosh', 'home-chair')]);
      await page.goto('/house#fellowship');
      await expect(waiting(page)).toHaveCount(1);
      // The root is 112.5% of the browser's size, so this is its 200%.
      await page.evaluate(() => (document.documentElement.style.fontSize = '225%'));
      await page.evaluate(() => document.fonts.ready);

      const fits = async (state: string) => {
        const wrong = await panel(page).evaluate((el) =>
          [...el.querySelectorAll('*')]
            // A picture’s own insides reach past its frame by design.
            .filter((e) => !e.parentElement?.closest('svg'))
            .flatMap((e) => {
              const { left, right, width, height } = e.getBoundingClientRect();
              // A pixel-wide box is words for a screen reader alone.
              if (width <= 1) return [];
              const cut =
                left < -0.5 ||
                right > innerWidth + 0.5 ||
                (e.clientWidth > 1 && e.scrollWidth > e.clientWidth && !e.matches('input'));
              const small = e.matches('button, a') && (width < 43.5 || height < 43.5);
              return cut || small
                ? [`${cut ? 'cut' : 'small'} ${e.getAttribute('class')}: ${e.textContent}`]
                : [];
            }),
        );
        expect.soft(wrong, state).toEqual([]);
        expect
          .soft(await page.evaluate(() => document.documentElement.scrollWidth), state)
          .toBeLessThanOrEqual(320);
      };

      await fits('an offer waiting');
      await opener(page).tap();
      await expect(giving(page)).toBeVisible();
      await fits('choosing yours');
      await pastDoubleTap(page);
      await thing(giving(page), 'Scholar’s turban').tap();
      await expect(asking(page)).toBeVisible();
      await fits('choosing hers');
      await pastDoubleTap(page);
      await thing(asking(page), 'Oud').tap();
      await expect(send(page)).toBeVisible();
      await fits('looking it over');
      await pastDoubleTap(page);
      await send(page).tap();
      await expect(mine(page)).toHaveCount(1);
      await fits('your offer out');
    },
  );
});
