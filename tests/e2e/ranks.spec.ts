import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';

// The rank-up card (#174, ADR 0035): a rank you've earned but not taken shows over the hall;
// taking it saves the rank in the subject state and sends rank-<id> with the same save.
const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

test.describe('Guild ranks (#174)', () => {
  test('a new guest takes the rank in the courtyard, and it is saved once', async ({ page }) => {
    const sent = saves(page);
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
    await page.goto('/caravanserai');
    const card = page.getByRole('dialog', { name: 'Guest' });
    await expect(card.getByText('House of the Crossing · a new rank')).toBeVisible();
    await expect(card.getByText(/Next: Traveler/)).toBeVisible();
    await expect(card.getByText('Sash of the house')).toBeVisible();
    await card.getByRole('button', { name: 'Take the rank' }).click();
    await expect(card).toHaveCount(0);
    await expect.poll(() => sent.length).toBe(1);
    const save = sent[0];
    expect(save?.p_events).toEqual([{ kind: 'rank-guest', count: 1 }]);
    expect((save?.p_state as { ranks: string[] }).ranks).toEqual(['guest']);
    // Taken: the rank's panel now points at the next rank.
    await page.getByRole('button', { name: /^Your rank:\s*Guest$/ }).click();
    await expect(page.getByRole('dialog', { name: 'Guest' })).toContainText(
      /Traveler(: 0 \/ 4| · 0 of 4)/,
    );
  });

  test('Escape puts the rank off without saving, but not while it saves (#995)', async ({
    page,
  }) => {
    const sent = saves(page);
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
    await page.goto('/caravanserai');
    const card = page.getByRole('dialog', { name: 'Guest' });
    await expect(card.getByRole('button', { name: 'Take the rank' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    expect(sent).toHaveLength(0);

    // Nothing is lost: it is back the next time the hall opens.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/rpc/save_session_on', async (route) => {
      await held;
      await route.fallback();
    });
    await page.reload();
    await page.getByRole('button', { name: 'Take the rank' }).click();
    await expect(card.getByRole('button', { name: 'Saving…' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeVisible();
    answer();
    await expect(card).toHaveCount(0);
    expect(sent).toHaveLength(1);
  });

  test('a rank that didn’t get through says it saves by itself', async ({ page }) => {
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
    await page.route('**/rpc/save_session_on', (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/caravanserai');
    const card = page.getByRole('dialog', { name: 'Guest' });
    await card.getByRole('button', { name: 'Take the rank' }).click();
    await expect(card.getByRole('alert')).toHaveText(
      'Not saved yet. Your rank saves by itself once you’re online.',
    );
  });

  test('the Beacon’s Answer passed makes you a Listener', async ({ page }) => {
    const sent = saves(page);
    const koch = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
    await signedIn(page, [], [], { unlocked: 41, met: [...koch], trials: [1, 2, 3, 4, 5] });
    await page.goto('/signal-tower');
    const card = page.getByRole('dialog', { name: 'Listener' });
    await expect(card.getByText('Learn all 41 Koch characters')).toBeVisible();
    await expect(card.getByText('Listener’s ear-cups')).toBeVisible();
    await card.getByRole('button', { name: 'Take the rank' }).click();
    await expect(card).toHaveCount(0);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([{ kind: 'rank-listener', count: 1 }]);
  });

  test('a rank already taken shows no card', async ({ page }) => {
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true, ranks: ['guest'] });
    await page.goto('/caravanserai');
    const button = page.getByRole('button', { name: /^Your rank:\s*Guest$/ });
    await expect(button).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Guest' })).toContainText(
      /Traveler(: 0 \/ 4| · 0 of 4)/,
    );
  });
});

test.describe('Skill ratings beside the rank (#180)', () => {
  test('the rank’s panel shows the read and listen ratings', async ({ page }) => {
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true, ranks: ['guest'] }, [], {
      ratings: { arabic: { read: 1240, listen: 1180 } },
    });
    await page.goto('/caravanserai');
    await page.getByRole('button', { name: /^Your rank:/ }).click();
    await expect(page.getByLabel('Your skill ratings')).toHaveText('Read 1,240 · Listen 1,180');
  });

  test('a skill with no results yet says so, and none at all says when they come', async ({
    page,
  }) => {
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true, ranks: ['guest'] }, [], {
      ratings: { arabic: { read: 1105 } },
    });
    await page.goto('/caravanserai');
    await page.getByRole('button', { name: /^Your rank:/ }).click();
    await expect(page.getByLabel('Your skill ratings')).toHaveText('Read 1,105 · Listen not yet');
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true, ranks: ['guest'] });
    await page.goto('/caravanserai');
    await page.getByRole('button', { name: /^Your rank:/ }).click();
    await expect(page.getByLabel('Your skill ratings')).toHaveText(
      'Skill ratings appear after your first sessions.',
    );
  });

  test('the tower shows the receive rating beside the rank', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 5 }, [], { ratings: { morse: { receive: 1240 } } });
    await page.goto('/signal-tower');
    await page.getByRole('button', { name: /^Your rank:/ }).click();
    await expect(page.getByRole('dialog').getByText('1,240')).toBeVisible();
  });
});
