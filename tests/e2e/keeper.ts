// What the keeper's room specs share (admin.spec.ts, admin-snags.spec.ts).
import type { Page } from '@playwright/test';
import { signedIn } from './fake-supabase.ts';

export const asking = async (page: Page, answer: boolean | 'error') => {
  await signedIn(page);
  // Registered after the fake database's, so it answers first.
  await page.route('**/rest/v1/rpc/is_admin', (route) =>
    answer === 'error'
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: answer }),
  );
};

// The keeper's room (#911, ADR 0067): a sheet over the city, opened from the purse.
export const listed = async (page: Page, answer: boolean | 'error') => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_listed', (route) =>
    answer === 'error'
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: answer }),
  );
};

// A screen reader reads an alert as it appears, but a status only if it was on the page before
// its words were: mark those there now.
export const markLive = (page: Page) =>
  page
    .locator('[role="status"], [aria-live="polite"], [aria-live="assertive"]')
    .evaluateAll((els) => els.forEach((el) => el.setAttribute('data-was-there', '')));
