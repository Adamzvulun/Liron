// What the keeper's room specs share (admin.spec.ts, admin-snags.spec.ts).
import type { Page } from '@playwright/test';
import { fakeSession, signedIn } from './fake-supabase.ts';

export const asking = async (page: Page, answer: boolean | 'error') => {
  await signedIn(page);
  // Registered after the fake database's, so it answers first.
  await page.route('**/rest/v1/rpc/is_admin', (route) =>
    answer === 'error'
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: answer }),
  );
  // No messages unless a spec has some: unanswered, the panel would raise an alert of its own.
  await page.route('**/rest/v1/rpc/admin_messages', (route) => route.fulfill({ json: [] }));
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

// A JWT-shaped token: supabase-js reads the assurance level from the token's own claims.
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const jwt = (aal: string) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ aal, sub: fakeSession().user.id, exp: 4102444800 })}.c2ln`;

export const atAal1 = async (page: Page, factors: object[]) => {
  await asking(page, false);
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
  // The stored session's user carries the factors that getAuthenticatorAssuranceLevel reads.
  await page.addInitScript(
    ([token, list]) => {
      const key = 'sb-127-auth-token';
      const s = JSON.parse(localStorage.getItem(key) ?? '{}');
      s.access_token = token;
      s.user.factors = list;
      localStorage.setItem(key, JSON.stringify(s));
    },
    [jwt('aal1'), factors] as const,
  );
  await page.route('**/auth/v1/user', (route) =>
    route.fulfill({
      json: {
        id: '00000000-0000-0000-0000-000000000001',
        aud: 'authenticated',
        email: 'adam@example.com',
        factors,
      },
    }),
  );
};
