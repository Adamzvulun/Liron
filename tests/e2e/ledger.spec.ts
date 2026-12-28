import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The ledger in Your House (task 1.6, docs/game/ledger.md).

test.describe('the ledger in Your House (#314)', () => {
  test('an advanced player sees what they have learned', async ({ page }) => {
    const morse = {
      unlocked: 12,
      effWpm: 14,
      sending: { drills: 3, ditMs: 90, fastest: 80 },
      recognition: { best: 31, rounds: 9, avgMs: {} },
    };
    await signedIn(page, [], [], morse, [], {
      ledger: {
        cards: {
          morse: [
            { item_id: 'char:K', interval: 30, reps: 8 },
            { item_id: 'char:R', interval: 1, reps: 1 },
          ],
        },
        week: { morse: ['char:K', 'char:R'] },
        days: [
          { day: '2026-11-01', minutes: 20 },
          { day: '2026-11-02', minutes: 6 },
        ],
      },
    });
    await page.goto('/house#ledger');
    const tower = page.getByRole('region', { name: 'Signal Tower' });
    await expect(tower).toContainText('Characters learned12 of');
    await expect(tower).toContainText('Copy speed10 wpm');
    await expect(tower).toContainText('Sending speed15 wpm');
    await expect(tower).toContainText('Recognition best31');
    await expect(tower).toContainText('This week: 1 new character met, 2 reviews.');
    const habit = page.getByRole('region', { name: 'Your habit' });
    await expect(habit).toContainText('2 of 30');
    await expect(habit).toContainText('Minutes this week26');
    await expect(habit).toContainText('Longest run of days2 days');
  });
});
