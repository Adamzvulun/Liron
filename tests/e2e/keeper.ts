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

/** Every answer the keeper's room asks for, so that no section says it couldn't load (screens.ts
 *  and the big-text test). */
export function keeperAnswers(days: object[], who: object): Record<string, unknown> {
  return {
    admin_overview: {
      players: 1234,
      joined_7d: 5,
      active_today: 2,
      active_7d: 7,
      active_30d: 9,
      minutes_7d: 80,
      days,
    },
    admin_progress: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }],
    admin_requests: [{ id: 'r1', learn: 'Arabic', ...who }],
    admin_messages: [
      {
        id: 'm1',
        name: 'Dana',
        kind: 'bug',
        body: 'The lantern stays dark.\nhttps://example.com/a-very-long-address-with-no-break-in-it-at-all',
        place: '/caravanserai',
        version: '2.1.0',
        user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
        screen: '390x844',
        created_at: '2027-03-01T10:00:00Z',
        closed_at: null,
        answer: null,
      },
    ],
    admin_players: [{ id: '1', last_day: '2027-03-04', level: 3, gold: 5, gems: 1, ...who }],
    admin_player_progress: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }],
    admin_usage: {
      songs_spent_micro: 2500000,
      groq_used: 1500,
      groq_cap: 1500,
      speech_at_cap: 1,
      speech_cap: 100,
      song_at_cap: 0,
      song_cap: 30,
      testing_requests: 2,
      testing_cap: 50,
      db_bytes: 212 * 1024 * 1024,
      db_cap_bytes: 500 * 1024 * 1024,
    },
    admin_errors: [
      {
        message: 'Cannot read properties of undefined (reading “somethingVeryLong”)',
        version: '1.4',
        n: 5,
        players: 2,
        last_seen: '2027-03-05T10:00:00Z',
        route: '/caravanserai',
        example_id: 42,
        per_day: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 1],
      },
    ],
    admin_service_switches: ['songs', 'say', 'sing'].map((service) => ({
      service,
      resting: service === 'say',
    })),
    admin_set_service: null,
    admin_actions_list: [
      {
        at: '2027-03-05T10:00:00Z',
        action: 'decline_request',
        note: 'domain example.com',
        target_name: null,
      },
    ],
  };
}
