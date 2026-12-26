import type { Page } from '@playwright/test';
import { signedIn, type Extras } from './fake-supabase.ts';

// The database's two functions for messages standing in (#1514), for messages.spec.ts and
// message-icon.spec.ts.

/** A row of `my_messages`. */
export interface Row {
  id: string;
  kind: string;
  body: string;
  place: string;
  version: string;
  user_agent: string;
  screen: string;
  created_at: string;
  closed_at: string | null;
  answer: string | null;
}

/** What `send_message` is called with. */
export type Sent = Record<
  'p_id' | 'p_kind' | 'p_body' | 'p_place' | 'p_version' | 'p_user_agent' | 'p_screen',
  string
>;

/** Routes only, for a page already signed in: register after whatever else answers `rest`. */
export async function messageServer(page: Page, rows: Row[] = []) {
  const server = {
    rows,
    calls: [] as Sent[],
    /** What the next sends do instead of storing and answering "ok". */
    next: [] as ('lost' | 'down' | 'limit' | 'full')[],
    listDown: false,
    hold: undefined as Promise<void> | undefined,
  };
  await page.route('**/rest/v1/rpc/send_message', async (route) => {
    const sent = route.request().postDataJSON() as Sent;
    server.calls.push(sent);
    await server.hold;
    const how = server.next.shift();
    if (how === 'down') return route.fulfill({ status: 500, json: { message: 'boom' } });
    if (how === 'limit' || how === 'full') return route.fulfill({ json: how });
    // The same id again is still one row.
    if (!server.rows.some((r) => r.id === sent.p_id))
      server.rows.unshift({
        id: sent.p_id,
        kind: sent.p_kind,
        body: sent.p_body,
        place: sent.p_place,
        version: sent.p_version,
        user_agent: sent.p_user_agent,
        screen: sent.p_screen,
        created_at: new Date().toISOString(),
        closed_at: null,
        answer: null,
      });
    // Stored, and the answer never arrives.
    if (how === 'lost') return route.abort('connectionreset');
    return route.fulfill({ json: 'ok' });
  });
  await page.route('**/rest/v1/rpc/my_messages', (route) =>
    server.listDown
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: server.rows }),
  );
  return server;
}

/** Signs in, with the messages' server. */
export async function start(page: Page, rows: Row[] = [], extras: Extras = {}) {
  await signedIn(page, [], [], null, [], extras);
  return messageServer(page, rows);
}
