import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The weekly league on the Notice Board (#571; docs/game/weekly-league.md).

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const ME = '00000000-0000-0000-0000-0000000000a1';

const league = {
  week: '2026-11-02',
  rows: [
    { id: ME, name: 'Adam', xp: 40, me: true },
    { id: BASMA, name: 'Basma', xp: 90, me: false },
  ],
  last_week_mine: 55,
};

const withFriend = (more: NonNullable<Extras['fellowship']> = {}): Extras => ({
  fellowship: { friends: [friendCard(BASMA, 'Basma')], ...more },
});

test.describe('the weekly league', () => {
  test('last week’s place pays its bracket’s gold, once', async ({ page }) => {
    const extras = withFriend({
      league: { ...league, last_week: { place: 2, gold: 30, collected: false } },
    });
    await signedIn(page, [], [], null, [], extras);
    await page.goto('/notice-board');
    const board = page.getByRole('region', { name: 'This week’s league' });
    await expect(board).toContainText('top 3 earn 30 gold, the next 5 earn 20');
    await board.getByRole('button', { name: 'Collect 30 gold' }).click();
    await expect(board.getByText('Last week: 2nd place. Collected 30 gold.')).toBeVisible();
    await expect(board.getByRole('button')).toHaveCount(0);
    expect(extras.fellowship?.calls?.filter((c) => c.fn === 'collect_league_reward')).toHaveLength(
      1,
    );
  });
});
