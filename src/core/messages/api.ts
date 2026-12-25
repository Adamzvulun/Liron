import { waiting } from '../admin/noAnswer.ts';
import type { Db } from '../auth/db.ts';

export type Client = Pick<Db, 'rpc'>;
export type Kind = 'bug' | 'idea' | 'other';
export const MAX_WORDS = 1000;

/** A row of `my_messages`, as far as the player is shown it. */
export interface Message {
  id: string;
  body: string;
  created_at: string;
  closed_at: string | null;
  answer: string | null;
}

export const day = (at: string) =>
  new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The closed row's line when Adam has answered the message he closed last. */
export function answeredLine(messages: readonly Message[]) {
  let last: Message | undefined;
  for (const m of messages)
    if (m.closed_at && !(last?.closed_at && last.closed_at > m.closed_at)) last = m;
  return last?.answer && last.closed_at ? `Adam answered on ${day(last.closed_at)}` : '';
}

/** One of the database's functions; an error throws, and so does no answer in time. */
async function ask(client: Client, fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const signal = waiting();
  // The client waits for the sign-in token before it fetches, which the signal alone can't cut off.
  const late = new Promise<never>((_, no) =>
    signal.addEventListener('abort', () => no(new Error('AbortError'))),
  );
  const { data, error } = await Promise.race([client.rpc(fn, args).abortSignal(signal), late]);
  if (error) throw new Error(error.message);
  return data as unknown;
}

export const myMessages = async (client: Client) => (await ask(client, 'my_messages')) as Message[];

export type Outcome = 'sent' | 'limit' | 'full' | 'failed';

/**
 * Sends a player's messages, one at a time: null while one is on its way. The same words and kind
 * go under the same id until they are known to have arrived, so a retry after a lost answer makes
 * one message.
 */
export function sender(client: Client) {
  let unsent: { of: string; id: string } | null = null;
  let busy = false;
  return async (kind: Kind, words: string, place: string): Promise<Outcome | null> => {
    if (busy) return null;
    busy = true;
    const of = `${kind}\n${words}`;
    if (unsent?.of !== of) unsent = { of, id: crypto.randomUUID() };
    try {
      const said = await ask(client, 'send_message', {
        p_id: unsent.id,
        p_kind: kind,
        p_body: words,
        p_place: place,
        p_version: __APP_VERSION__,
        p_user_agent: navigator.userAgent,
        p_screen: `${window.innerWidth}×${window.innerHeight}`,
      });
      if (said === 'limit' || said === 'full') return said;
      if (said !== 'ok') throw new Error(`unexpected answer: ${String(said)}`);
      unsent = null;
      return 'sent';
    } catch (e) {
      console.warn('messages: send', e);
      return 'failed';
    } finally {
      busy = false;
    }
  };
}
