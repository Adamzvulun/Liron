import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, TODAY as FAKE_TODAY, type Extras } from './fake-supabase.ts';

// Challenges between friends and the Arena (task 3.4, #329; docs/game/challenges.md).

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const ME = '00000000-0000-0000-0000-000000000001';
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5';
const RUSH_READY = { unlocked: 24, met: [...KOCH], trials: [1, 2] };
const TODAY = FAKE_TODAY.day;

const challenge = (more: Record<string, unknown> = {}) => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  kind: 'rush',
  mine: false,
  from: { id: BASMA, name: 'Basma', score: 534, best: 610 },
  to: { id: ME, name: 'Adam', score: null, best: 498 },
  state: 'open',
  sent: TODAY,
  ...more,
});

/** Plays a short rush (3 calls), typing K5 for each. */
async function rush(page: Page) {
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(new RegExp(`^Call ${i} of 3 · .* · type the call$`))).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('k');
    await page.keyboard.press('5');
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Rush finished')).toBeVisible();
}

test.describe('challenges', () => {
  // One rush for both: each real call plays its audio, which the page's clock can't skip.
  test('a rush’s result offers its score to a friend; a busy one is named, kindly', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const extras: Extras = {
      fellowship: { friends: [friendCard(BASMA, 'Basma')], refuse: { send_challenge: 'open' } },
    };
    await signedIn(page, [], [], RUSH_READY, [], extras);
    await page.goto('/signal-tower?open=words&run=short');
    await page.getByRole('button', { name: 'Start the rush' }).click();
    await rush(page);
    await page.getByRole('button', { name: 'Challenge a friend with this score' }).click();
    const pick = page.getByRole('group', { name: 'Challenge a friend' });
    await expect(pick).toContainText(/Who gets a callsign rush to beat \d+\?/);
    const sends = () => (extras.fellowship?.calls ?? []).filter((c) => c.fn === 'send_challenge');

    await test.step('a friend who has too many waiting is named', async () => {
      await pick.getByRole('button', { name: 'Basma' }).click();
      await expect(page.getByRole('alert')).toHaveText(
        'Basma already has three of your challenges waiting.',
      );
      await expect(page.getByText('Sent to Basma.')).toHaveCount(0);
    });

    await test.step('once there is room, the score is sent', async () => {
      delete extras.fellowship?.refuse?.send_challenge;
      const refused = sends().length;
      await pick.getByRole('button', { name: 'Basma' }).click();
      await expect(page.getByText('Sent to Basma.')).toBeVisible();
      await expect(pick.getByRole('button', { name: 'Basma' })).toBeDisabled();
      // The challenge names the session whose score was recorded, never a number.
      const recorded = extras.fellowship?.calls?.find((c) => c.fn === 'record_round_score')
        ?.args as { p_session: string; p_kind: string };
      expect(recorded.p_kind).toBe('rush');
      expect(
        sends()
          .slice(refused)
          .map((c) => c.args),
      ).toEqual([{ p_friend: BASMA, p_session: recorded.p_session }]);
    });
  });
});

test.describe('the Arena', () => {
  test(
    'a challenge for you can be taken on: the next rush answers it',
    { tag: '@phone' },
    async ({ page }) => {
      test.setTimeout(60_000);
      const extras: Extras = {
        fellowship: { friends: [friendCard(BASMA, 'Basma')], challenges: [challenge()] },
      };
      await signedIn(page, [], [], RUSH_READY, [], extras);
      await page.goto('/arena');
      const forYou = page.getByRole('region', { name: 'For you' });
      await expect(forYou).toContainText('Basma challenges you to a callsign rush: 534');
      await expect(forYou).toContainText('Today');
      await forYou.getByRole('button', { name: 'Take it on' }).click();
      await expect(page).toHaveURL(/\/signal-tower\?open=rush$/);
      await expect(page.getByText(/^Call 1 of 25 · /)).toBeVisible({ timeout: 10_000 });
      // The score to beat, and whose it is, are on the screen as the calls start (#1414, 43).
      await expect(page.getByRole('main')).toContainText('Basma');
      await expect(page.getByRole('main')).toContainText('534');
      // The same tab, with a short rush for the test.
      await page.goto('/signal-tower?open=rush&run=short');
      // A page opened by its address has had no press, and plays nothing until one (#1394).
      await page.keyboard.press('Enter');
      await rush(page);
      await expect(page.getByRole('status').filter({ hasText: 'answered' })).toContainText(
        /You answered Basma’s challenge: Basma 534, you \d+\./,
      );
      const calls = extras.fellowship?.calls ?? [];
      const recorded = calls.find((c) => c.fn === 'record_round_score')?.args as {
        p_session: string;
      };
      expect(calls.find((c) => c.fn === 'answer_challenge')?.args).toEqual({
        p_challenge: challenge().id,
        p_session: recorded.p_session,
      });
      await page.getByRole('link', { name: 'See it in the Arena' }).click();
      const done = page.getByRole('region', { name: 'Done' });
      await expect(done).toContainText('Basma');
      await expect(done).toContainText('534');
      await expect(done).toContainText('best 610');
      await expect(page.getByRole('region', { name: 'For you' })).toHaveCount(0);
    },
  );
});

// #1170: a friend's challenge for a round that isn't open yet for this player.
// Eight letters and no trial: the gate. (Nine without it reads as placed, #1660.)
const NO_GATEKEEPER = { unlocked: 8, met: [...'KMURESNA'], trials: [] as number[] };
const NO_DIGIT = { ...NO_GATEKEEPER, trials: [1] };
const RUSH = challenge();
const WORDS = challenge({
  id: '00000000-0000-4000-8000-0000000000c3',
  kind: 'words',
  from: { id: BASMA, name: 'Basma', score: 8, best: 9 },
  to: { id: ME, name: 'Adam', score: null, best: null },
});

/** A player at `state` with these challenges waiting, in the Arena. */
async function arena(page: Page, state: object, challenges: Record<string, unknown>[]) {
  const extras: Extras = {
    fellowship: {
      friends: [friendCard(BASMA, 'Basma')],
      // The fake database changes them as the player acts, so each test gets its own.
      challenges: structuredClone(challenges),
    },
  };
  await signedIn(page, [], [], state, [], extras);
  await page.goto('/arena');
  const forYou = page.getByRole('region', { name: 'For you' });
  return {
    extras,
    forYou,
    rushRow: forYou.getByRole('listitem').filter({ hasText: 'a callsign rush' }),
    wordsRow: forYou.getByRole('listitem').filter({ hasText: 'a Codebook round' }),
  };
}

/** What the server was told about a challenge: a locked one is neither answered nor let go. */
const told = (extras: Extras) =>
  (extras.fellowship?.calls ?? []).filter((c) =>
    ['answer_challenge', 'decline_challenge'].includes(c.fn),
  );

test.describe('a challenge for a round that is still locked (#1170)', () => {
  test('beside a locked rush, the open Codebook round is still taken on', async ({ page }) => {
    const { extras, rushRow, wordsRow } = await arena(page, NO_DIGIT, [RUSH, WORDS]);
    await expect(rushRow).toContainText(/first digit/);
    await expect(rushRow.getByRole('button', { name: 'Take it on' })).toHaveCount(0);
    await expect(wordsRow).not.toContainText(/first digit|Gatekeeper/);
    await wordsRow.getByRole('button', { name: 'Take it on' }).click();
    await expect(page).toHaveURL(/\/signal-tower\?open=words$/);
    await expect(page.getByRole('button', { name: 'Start a round' })).toBeVisible();
    await page.goBack();
    await expect(wordsRow).toContainText('taken on: your next Codebook round answers it');
    await expect(rushRow).toContainText(/first digit/);
    await expect(rushRow).not.toContainText('taken on');
    expect(told(extras)).toEqual([]);
  });
});
