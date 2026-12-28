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
    // And again each time it is tried.
    await card.getByRole('button', { name: 'Take the rank' }).click();
    await expect(card.getByRole('alert')).toBeInViewport();
  });
});
