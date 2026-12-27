import type { Page, Request, Route } from '@playwright/test';
import { FAKE_SUPABASE_URL, TODAY, WALLET, type SaveSessionArgs } from './fake-supabase.ts';

// One database for every page of a test (#1698). `fakeSupabase` keeps a database per page, so a
// round sent from a page opened later couldn't be counted. `use(page)` after `signedIn(page)`:
// Playwright asks the newest route first.

const userOf = (r: Request) => {
  const token = r.headers()['authorization']?.split('.')[1] ?? '';
  const { sub = '' } = JSON.parse(Buffer.from(token, 'base64url').toString() || '{}') as {
    sub?: string;
  };
  return sub;
};

/** The object as Postgres `jsonb` gives it back: its keys in jsonb's order, not the sender's. */
const jsonb = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(jsonb)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
            .map(([k, x]) => [k, jsonb(x)]),
        )
      : v;

export type Sent = SaveSessionArgs & { by: string };

export function lateServer() {
  const ids = new Set<string>();
  const states = new Map<string, unknown>();
  const gained = new Map<string, number>();
  const server = {
    /** No connection: every read and write of the database fails. */
    offline: false,
    /** The connection is up, but the round's save doesn't get through. */
    refuseSaves: false,
    /** Every `save_session` sent, the failed ones too. */
    attempts: [] as Sent[],
    /** Those the database applied: one per session id, as `save_session` does. */
    applied: [] as Sent[],
    state: (user: string, subject: string) => states.get(`${user}:${subject}`),
    setState: (user: string, subject: string, state: object) =>
      states.set(`${user}:${subject}`, jsonb(state)),
    async use(page: Page) {
      const on = (path: string, handle: (route: Route) => unknown) =>
        page.route(`${FAKE_SUPABASE_URL}/rest/v1/${path}`, async (route) => {
          if (server.offline) return route.abort('internetdisconnected');
          return handle(route);
        });
      // First, so the ones below are asked before it.
      await on('**', (route) => route.fallback());
      await on('rpc/save_subject_state', (route) => {
        const a = route.request().postDataJSON() as { p_subject: string; p_state: object };
        server.setState(userOf(route.request()), a.p_subject, a.p_state);
        return route.fulfill({ json: null });
      });
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) => {
        const by = userOf(route.request());
        const a = route.request().postDataJSON() as SaveSessionArgs;
        server.attempts.push({ ...a, by });
        if (server.offline || server.refuseSaves) return route.abort('internetdisconnected');
        if (ids.has(`${by}:${a.p_session}`))
          return route.fulfill({ json: { duplicate: true, award: null } });
        ids.add(`${by}:${a.p_session}`);
        server.applied.push({ ...a, by });
        if (a.p_state) server.setState(by, a.p_subject, a.p_state);
        gained.set(by, (gained.get(by) ?? 0) + a.p_xp);
        return route.fulfill({
          json: {
            duplicate: false,
            award: {
              ...WALLET,
              xp: WALLET.xp + (gained.get(by) ?? 0),
              xp_earned: a.p_xp,
              gold_earned: 0,
              gems_earned: 0,
              level_before: 3,
              level: 3,
              today: TODAY,
            },
          },
        });
      });
      await on('wallets*', (route) => {
        const wallet = { ...WALLET, xp: WALLET.xp + (gained.get(userOf(route.request())) ?? 0) };
        const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
        return route.fulfill({ json: single ? wallet : [wallet] });
      });
      await on('subject_progress*', (route) => {
        const subject = new URL(route.request().url()).searchParams
          .get('subject_id')
          ?.replace(/^eq\./, '');
        const state = subject && server.state(userOf(route.request()), subject);
        if (!state) return route.fallback();
        const row = { xp: 0, minutes: 0, state };
        const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
        return route.fulfill({ json: single ? row : [row] });
      });
    },
  };
  return server;
}

export type LateServer = ReturnType<typeof lateServer>;

/** The connection goes: nothing gets through, and the browser says so. */
export async function goOffline(page: Page, server: LateServer) {
  server.offline = true;
  await page.context().setOffline(true);
}

/** And comes back: the browser tells every open page. */
export async function goOnline(page: Page, server: LateServer) {
  server.offline = false;
  await page.context().setOffline(false);
}

/** The keys under which rounds wait on the device. */
export const waiting = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('waymark-unsaved')));
