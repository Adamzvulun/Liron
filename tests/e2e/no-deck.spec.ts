import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';
import questline from '../../content/arabic/questline.json' with { type: 'json' };
import { openQuests } from './quests.ts';

// Every account reads the deck (ADR 0050). This is the safety net for one that doesn't, say
// because its licence row was deleted by hand: task 2.1's "Done when". The deck's rows are
// there, but row-level security gives this account none of them.
const WORDS = [lessonWord(1, 'بيت', 'house'), lessonWord(2, 'باب', 'door')];

/** The Caravanserai's line in the full list: a guild that can offer a step has the bar. */
async function caravanseraiLine(page: Page) {
  const next = page.getByRole('navigation', { name: 'Next on your road' });
  await expect(next).toContainText('Signal Tower');
  await openQuests(page);
  const quests = page.getByRole('region', { name: 'Quests' });
  await expect(quests.getByRole('link').first()).toContainText('Signal Tower');
  return quests.getByRole('link', { name: /Caravanserai(?! contract)/ });
}

test.describe('an account without the deck (ADR 0050 §3)', () => {
  test('follows the compass through the Caravanserai with no dead end', async ({ page }) => {
    await signedIn(page, [], [], null, WORDS, { licensee: false });
    await page.goto('/');
    const line = await caravanseraiLine(page);
    await expect(line).toContainText('This account can’t read the deck yet');
    await line.click();

    // The hall says the same, and its story counts the whole road.
    await expect(page).toHaveURL(/\/caravanserai$/);
    await expect(page.getByText('This account can’t read the deck yet').first()).toBeVisible();
    // 275 steps with the 113 deck regulars; each Maknuune regular adds a pass and a trial (#815).
    const regulars = questline.items.filter((i) => i.type === 'regular').length;
    await page.getByRole('button', { name: /^Chapter 1:/ }).click();
    await expect(page.getByText(`Step 1 of ${275 + 2 * (regulars - 113)}`)).toBeVisible();

    // Every door that reads the deck says why it's empty, and the way back is beside it.
    // (The innkeeper's table first asks a new player to pass the Painted Sign, which is true.)
    for (const door of ['lesson', 'listen', 'read', 'trial', 'phrases', 'echo', 'pairs']) {
      await page.goto(`/caravanserai?open=${door}`);
      await expect(page.getByText(/come from a deck this account can’t read yet/)).toBeVisible();
      await expect(page.getByText(/haven’t been loaded/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: '← Caravanserai' })).toBeVisible();
    }
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await expect(page.getByText('This account can’t read the deck yet').first()).toBeVisible();
  });
});
