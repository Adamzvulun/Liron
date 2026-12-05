import AxeBuilder from '@axe-core/playwright';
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
  test('shows friends by XP, marks your row in text, and passes axe', async ({ page }) => {
    await signedIn(page, [], [], null, [], withFriend({ league }));
    await page.goto('/notice-board');
    const board = page.getByRole('region', { name: 'This week’s league' });
    await expect(board.getByRole('listitem')).toHaveText([
      /^Basma · 90 XP$/,
      /^Adam \(you\) · 40 XP.*15 XP behind last week \(55 XP\) so far$/,
    ]);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  test('a player alone sees no league', async ({ page }) => {
    await signedIn(page);
    await page.goto('/notice-board');
    await expect(page.getByRole('heading', { name: 'Notice Board', level: 1 })).toBeVisible();
    await expect(page.getByText('This week’s league')).toHaveCount(0);
  });

  test('a failed request hides the board and leaves the rest working', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      null,
      [],
      withFriend({ league, refuse: { fellowship_league: 'x' } }),
    );
    await page.goto('/notice-board');
    await expect(page.getByRole('heading', { name: 'Notice Board', level: 1 })).toBeVisible();
    await expect(page.getByText('This week’s league')).toHaveCount(0);
  });
});
