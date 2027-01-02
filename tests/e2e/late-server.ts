import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import { FAKE_SUPABASE_URL, TODAY, WALLET, takes, type SaveSessionArgs } from './fake-supabase.ts';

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
  const marks = new Map<string, string>();
  const markOf = (key: string) => marks.get(key) ?? null;
  const keep = (key: string, state: object, mark: string = randomUUID()) => {
    states.set(key, jsonb(state));
    marks.set(key, mark);
  };
  const gained = new Map<string, number>();
  // Saves asked for and not answered, each let go by `answer()`.
  let held: (() => void)[] = [];
  const server = {
    /** No connection: every read and write of the database fails. */
    offline: false,
    /** The connection is up, but the round's save doesn't get through. */
    refuseSaves: false,
    /**
     * The connection hangs: a save is sent and nothing comes back, and the database hasn't had it
     * yet (#1887). `answer()` lets it through; left alone, it is never answered.
     */
    hangSaves: false,
    /** The saves held go on, as the server now stands: refused, if `refuseSaves` is set by then. */
    answer() {
      server.hangSaves = false;
      held.forEach((go) => go());
      held = [];
    },
    /** What the next round that counts pays besides its XP: contracts, and the level it ends on. */
    pays: {} as { contracts?: string[]; level?: number },
    /** Every `save_session_on` sent, the failed ones too. */
    attempts: [] as Sent[],
    /** Those the database applied: one per session id, as `save_session_on` does. */
    applied: [] as Sent[],
    state: (user: string, subject: string) => states.get(`${user}:${subject}`),
    /** As another device or the keeper's tools would: a new mark with it. */
    setState: (user: string, subject: string, state: object) => keep(`${user}:${subject}`, state),
    async use(page: Page) {
      const on = (path: string, handle: (route: Route) => unknown) =>
        page.route(`${FAKE_SUPABASE_URL}/rest/v1/${path}`, async (route) => {
          if (server.offline) return route.abort('internetdisconnected');
          return handle(route);
        });
      // First, so the ones below are asked before it.
      await on('**', (route) => route.fallback());
      await on('rpc/save_state_on', (route) => {
        const a = route.request().postDataJSON() as {
          p_on: (string | null)[];
          p_subject: string;
          p_save: string;
          p_state: object;
        };
        const key = `${userOf(route.request())}:${a.p_subject}`;
        let kept = markOf(key) === a.p_save;
        if (!kept && takes(states.get(key), markOf(key), a.p_on)) {
          keep(key, a.p_state, a.p_save);
          kept = true;
        }
        return route.fulfill({ json: { state_kept: kept, save_id: markOf(key) } });
      });
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session_on`, async (route) => {
        const by = userOf(route.request());
        const a = route.request().postDataJSON() as SaveSessionArgs;
        server.attempts.push({ ...a, by });
        const hung = server.hangSaves;
        if (hung) await new Promise<void>((go) => held.push(go));
        // A page that has gone meanwhile takes no answer: the database has the round all the same.
        const fulfill = (json: object) =>
          route.fulfill({ json }).catch((e: unknown) => {
            if (!hung) throw e;
          });
        if (server.offline || server.refuseSaves) return route.abort('internetdisconnected');
        const key = `${by}:${a.p_subject}`;
        const answer = (duplicate: boolean) => ({
          duplicate,
          state_kept: a.p_state ? markOf(key) === a.p_session : null,
          save_id: markOf(key),
        });
        if (ids.has(`${by}:${a.p_session}`)) return fulfill({ ...answer(true), award: null });
        ids.add(`${by}:${a.p_session}`);
        server.applied.push({ ...a, by });
        if (a.p_state && takes(states.get(key), markOf(key), a.p_on))
          keep(key, a.p_state, a.p_session);
        gained.set(by, (gained.get(by) ?? 0) + a.p_xp);
        const { contracts, level = 3 } = server.pays;
        server.pays = {};
        return fulfill({
          ...answer(false),
          ...(contracts && { contracts_paid: contracts }),
          award: {
            ...WALLET,
            xp: WALLET.xp + (gained.get(by) ?? 0),
            xp_earned: a.p_xp,
            gold_earned: 0,
            gems_earned: 0,
            level_before: 3,
            level,
            today: TODAY,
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
        const row = {
          xp: 0,
          minutes: 0,
          state,
          save_id: markOf(`${userOf(route.request())}:${subject}`),
        };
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
