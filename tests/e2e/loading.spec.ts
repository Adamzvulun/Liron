import { expect, test } from './fixtures.ts';
import { openStation } from './inn.ts';
import { deckWord, signedIn } from './fake-supabase.ts';

// Faster loading (#124): a hall's code loads when you enter it, a session's recordings are
// signed in one request, and the deck downloads once, then comes from the browser.

// Lesson-1 words under deck ids the reviewed lesson-1 list uses (content/arabic/lesson-words.json).
const WORDS = [
  deckWord(83, 'يابا', 'dad'),
  deckWord(1052, 'بنّ', 'coffee beans'),
  deckWord(1156, 'تين', 'figs'),
  deckWord(2981, 'تبن', 'hay'),
  deckWord(3258, 'بابا', 'dad'),
  deckWord(1771, 'نت', 'internet'),
  deckWord(4267, 'أنا', 'I'),
];
const MET = [
  'letter:alef',
  'letter:beh',
  'letter:teh',
  'letter:noon',
  'letter:yeh',
  'mark:fatha',
  'mark:kasra',
  'mark:damma',
];
const START = { lesson: 1, streak: 0, met: MET, done: false, sessions: 1 };

test('signing out wipes the deck kept in the browser (ADR 0011)', async ({ page }) => {
  const keptPacks = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const req = indexedDB.open('waymark-content', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('packs');
          req.onsuccess = () => {
            const db = req.result;
            const count = db.transaction('packs').objectStore('packs').count();
            count.onsuccess = () => {
              db.close();
              resolve(count.result);
            };
          };
        }),
    );
  await signedIn(page, [], [], START, WORDS);
  await page.goto('/caravanserai');
  await openStation(page, 'Courtyard', /The scribe’s table/);
  await expect(page.getByRole('button', { name: /^Practi[sc]e$/ })).toBeVisible();
  await expect.poll(keptPacks).toBeGreaterThan(0);

  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  // A mark on this page: signing out starts the page afresh, so nothing of this account's
  // (unsaved progress, the deck in memory, the purse) is there for the next (review, 2026-11-15).
  await page.evaluate(() => ((window as unknown as { mark?: number }).mark = 1));
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { mark?: number }).mark ?? 0).catch(() => -1),
    )
    .toBe(0);
  await expect(page).toHaveURL(/\/welcome\/$/);
  await expect.poll(keptPacks).toBe(0);
});

test('Your House says so when your records can’t be read, rather than stand empty', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signedIn(page);
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/house');
  await expect(page.getByRole('alert')).toContainText('Your records couldn’t be read.', {
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
});
