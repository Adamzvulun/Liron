import type { Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { award, signedIn, TODAY, type Extras, type SaveSessionArgs } from './fake-supabase.ts';
import { go } from './play-lesson.ts';
import { doublePress, heldEnter } from './second-tap.ts';

// A bet on yourself (#1912). The calls are answered here, to the contract in #1911.

/** A player two letters in: a short run of the two is one round, saved. */
const MORSE = { unlocked: 2, met: ['K', 'M'], runs: 1 };

interface Bet {
  state: 'on' | 'won' | 'lost';
  goal: number;
  first_day: string;
  today: string;
  days: boolean[];
}

/** A bet whose first `done` days reached its goal. */
const betOn = (done = 0): Bet => ({
  state: 'on',
  goal: 15,
  first_day: TODAY.day,
  today: TODAY.day,
  days: Array.from({ length: 7 }, (_, i) => i < done),
});

/**
 * `my_bet` and `place_bet` as the database answers them: a new key takes 50 gold once, the same
 * key again takes nothing, and another while a bet is on is refused. `hold` keeps an answer back,
 * `drop` loses the next one, and the connection stays down until the next press. Call it after
 * `signedIn`, with the extras it was given: the gold is theirs.
 */
async function betDesk(page: Page, extras: Extras & { gold: number }) {
  const desk = {
    bet: null as Bet | null,
    key: '',
    /** The key of each press, as sent. */
    sent: [] as string[],
    hold: Promise.resolve(),
    /** Keeps `my_bet`'s answer back. */
    held: Promise.resolve(),
    drop: false,
    down: false,
  };
  const answer = () => ({
    price: 50,
    pays: 75,
    starts: 'today',
    goal: extras.today?.goal_minutes ?? TODAY.goal_minutes,
    bet: desk.bet,
  });
  await page.route('**/rest/v1/rpc/my_bet', async (route) => {
    await desk.held;
    return desk.down ? route.abort('connectionreset') : route.fulfill({ json: answer() });
  });
  await page.route('**/rest/v1/rpc/place_bet', async (route) => {
    const { p_key } = route.request().postDataJSON() as { p_key: string };
    desk.sent.push(p_key);
    desk.down = false;
    if (p_key !== desk.key) {
      if (desk.bet?.state === 'on') {
        return route.fulfill({ status: 400, json: { code: '22023', message: 'a bet is on' } });
      }
      desk.key = p_key;
      desk.bet = betOn();
      extras.gold -= 50;
    }
    await desk.hold;
    if (desk.drop) {
      desk.drop = false;
      desk.down = true;
      return route.abort('connectionreset');
    }
    return route.fulfill({
      json: { ...answer(), wallet: { gold: extras.gold, gems: 2, streak_shields: 0 } },
    });
  });
  return desk;
}

const card = (page: Page) => page.getByRole('region', { name: 'A bet on yourself', exact: true });
const putDown = (page: Page) =>
  card(page).getByRole('button', { name: 'Put down 50 gold', exact: true });
/** The square's top bar: the Notice Board has no purse of its own. */
const gold = (page: Page, n: number) => page.getByLabel(`Gold: ${n}`, { exact: true });

/** The seven marks as a screen reader has them, the first `done` of them done. */
const marks = (page: Page, done: number) =>
  expect
    .poll(async () => {
      const heard = await card(page).ariaSnapshot();
      return [1, 2, 3, 4, 5, 6, 7].map((n) =>
        heard.includes(`Day ${n} of 7, done`)
          ? 'done'
          : heard.includes(`Day ${n} of 7`)
            ? 'not done'
            : 'no mark',
      );
    })
    .toEqual(Array.from({ length: 7 }, (_, i) => (i < done ? 'done' : 'not done')));

test.describe('a bet on yourself, on the Notice Board (#1912)', () => {
  test('put down, seven days marked, won by a round, and offered again', async ({ page }) => {
    const extras = { gold: 200 } as Extras & { gold: number };
    await signedIn(page, [], [], MORSE, [], extras);
    const desk = await betDesk(page, extras);
    await page.goto('/');
    await expect(gold(page, 200)).toBeAttached();
    await go(page, '/notice-board');

    const board = card(page);
    await expect(board.getByRole('heading', { name: 'A bet on yourself' })).toBeVisible();
    await expect(board).toContainText(
      'Reach your daily goal seven days running. Put down 50 gold, and get 75 back.',
    );
    await expect(board).toContainText('15 minutes');
    await expect(board).toContainText(/\btoday\b/i);
    await expect(board).toContainText(/shield/i);
    const quests = await page.getByRole('region', { name: 'Quests' }).boundingBox();
    const under = await board.boundingBox();
    if (!quests || !under) throw new Error('a card is not on the screen');
    expect(under.y, 'under the day’s contracts').toBeGreaterThanOrEqual(quests.y + quests.height);

    // Reached by a press: no price takes a tap in its first second (#1695).
    await pastDoubleTap(page);
    await pastDoubleTap(page);
    await putDown(page).click();
    await marks(page, 0);
    await expect(board).toContainText('15 minutes');
    await expect(putDown(page)).toHaveCount(0);
    // The bet added no step: one Back, and the square, with the gold gone from the purse.
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(gold(page, 150)).toBeAttached();

    // Six days on, with the seventh still to do.
    desk.bet = betOn(6);
    await page.goto('/notice-board');
    await marks(page, 6);

    // The round whose save completes the seventh day.
    await page.route('**/rest/v1/rpc/save_session_on', (route) => {
      const a = route.request().postDataJSON() as SaveSessionArgs;
      desk.bet = { ...betOn(7), state: 'won' };
      extras.gold += 20 + 75;
      extras.today = { minutes: 15, goal_reached: true, streak: 3 };
      return route.fulfill({
        json: {
          duplicate: false,
          state_kept: a.p_state ? true : null,
          save_id: a.p_session,
          contracts_paid: [],
          award: {
            ...award(a.p_xp, a.p_minutes),
            gold: extras.gold,
            today: {
              ...TODAY,
              ...extras.today,
              goal_reached_now: true,
              chest_gold: 20,
              chest_gems: 0,
              bet_paid: 75,
            },
          },
        },
      });
    });
    await page.goto('/signal-tower?open=koch&run=short');
    await page.getByRole('button', { name: 'Begin' }).click();
    await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(2);
    // More than the run plays, both letters in turn.
    await page.keyboard.type('kmkmkmkmkmkmkmkm', { delay: 60 });

    const reached = page.getByRole('dialog').filter({ hasText: 'Daily goal reached' });
    await expect(reached).toContainText('You won your bet: +75 gold', { timeout: 15_000 });
    await expect(reached).toContainText('+20 gold');
    await pastDoubleTap(page);
    await reached.getByRole('button', { name: 'Continue' }).click();
    await expect(reached).toHaveCount(0);

    // 150, the daily chest's 20 and the bet's 75.
    await go(page, '/');
    await expect(gold(page, 245)).toBeAttached();
    await go(page, '/notice-board');
    await expect(putDown(page)).toBeEnabled();
    await expect(board).toContainText('Put down 50 gold, and get 75 back.');
    expect(desk.sent).toHaveLength(1);
  });

  test('left and come back to: no old offer to press while the new one is read', async ({
    page,
  }) => {
    const extras = { gold: 200 } as Extras & { gold: number };
    await signedIn(page, [], [], null, [], extras);
    const desk = await betDesk(page, extras);
    await page.goto('/notice-board');
    await expect(card(page)).toContainText('Your goal now is 15 minutes.');

    await go(page, '/');
    await page.getByRole('button', { name: /^Daily goal/ }).click();
    const goals = page.getByRole('group', { name: 'Daily goal' });
    await goals.getByRole('button', { name: '30 minutes a day', exact: true }).click();
    await expect(goals.getByText('Saved: 30 minutes a day')).toBeVisible();
    await page.keyboard.press('Escape');
    // The fake's `set_daily_goal` answers without keeping it; the database keeps it.
    extras.today = { ...TODAY, goal_minutes: 30 };

    let answer = () => {};
    desk.held = new Promise<void>((done) => (answer = done));
    await go(page, '/notice-board');
    await expect(page.getByRole('region', { name: 'Quests' })).toBeVisible();
    await expect(putDown(page)).toHaveCount(0);
    answer();
    await expect(card(page)).toContainText('Your goal now is 30 minutes.');
    await expect(putDown(page)).toBeEnabled();
    expect(desk.sent).toHaveLength(0);
  });

  test('a held Enter, a lost answer and a double tap: one bet, the gold taken once', async ({
    page,
    isMobile,
  }) => {
    const extras = { gold: 200 } as Extras & { gold: number };
    await signedIn(page, [], [], null, [], extras);
    const desk = await betDesk(page, extras);
    await page.goto('/notice-board');
    await expect(putDown(page)).toBeEnabled();

    let answer = () => {};
    const keepBack = () => (desk.hold = new Promise<void>((done) => (answer = done)));

    // The database places it, and the answer is lost.
    keepBack();
    desk.drop = true;
    await heldEnter(page, putDown(page));
    expect(desk.sent).toHaveLength(1);
    answer();
    await expect(
      card(page).getByRole('status').or(card(page).getByRole('alert')).filter({ hasText: /\w/ }),
    ).not.toHaveCount(0);
    await expect(putDown(page)).toBeEnabled();
    await expect(putDown(page)).not.toHaveAttribute('aria-disabled', 'true');

    await pastDoubleTap(page);
    keepBack();
    await doublePress(page, putDown(page), isMobile);
    expect(desk.sent).toHaveLength(2);
    expect(desk.sent[1], 'the same press keeps its key').toBe(desk.sent[0]);
    answer();

    await marks(page, 0);
    await expect(putDown(page)).toHaveCount(0);
    await expect(card(page).getByRole('status')).toHaveText('Your bet is on.');
    // The button went: the focus is still in the card.
    await expect
      .poll(() => card(page).evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    expect(desk.sent).toHaveLength(2);
    expect(extras.gold).toBe(150);
    await go(page, '/');
    await expect(gold(page, 150)).toBeAttached();

    // Read again on a fresh page: the days done, each with its words.
    desk.bet = betOn(3);
    await page.goto('/notice-board');
    await marks(page, 3);
    await expect(card(page)).toContainText('15 minutes');
  });
});
