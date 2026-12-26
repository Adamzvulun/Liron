import type { Db } from '../auth/db.ts';
import { trouble, waiting } from './noAnswer.ts';

export type Board = { text: string; until?: string };

/** The message on the board now, or null; unlike the square’s own read, a failure throws. */
export async function board(client: Pick<Db, 'from'>, signal: AbortSignal): Promise<Board | null> {
  const { data, error } = await client
    .from('announcements')
    .select('text, until')
    .order('id', { ascending: false })
    .limit(1)
    .abortSignal(signal);
  if (error) throw new Error(error.message);
  return (data?.[0] as Board | undefined) ?? null;
}

/** The words alone, for a lost Post or Clear to check itself against. */
export async function onBoard(client: Pick<Db, 'from'>, signal: AbortSignal): Promise<string> {
  const { data, error } = await client
    .from('announcements')
    .select('text')
    .order('id', { ascending: false })
    .limit(1)
    .abortSignal(signal);
  if (error) throw new Error(error.message);
  return (data?.[0] as { text?: string } | undefined)?.text ?? '';
}

/** Sends one admin rpc; any error throws, so a failed call is never shown as done. */
export async function send(
  client: Pick<Db, 'rpc'>,
  fn: string,
  args?: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const call = client.rpc(fn, args);
  // The client waits for the sign-in token before it fetches, which the signal alone can't cut off.
  const late = new Promise<never>((_, no) =>
    signal?.addEventListener('abort', () => no(new Error('AbortError'))),
  );
  const { error, status } = await Promise.race([signal ? call.abortSignal(signal) : call, late]);
  // A gateway that gave up leaves the outcome open: its status is kept for `trouble`.
  if (error) throw new Error(/^50[24]$/.test(`${status}`) ? `gateway: ${status}` : error.message);
}

/**
 * Posts once. `maybe` holds a text sent with no answer: while it is the one to post, the board is
 * read first, and nothing is sent unless it is read and doesn’t show it.
 */
export async function post(
  client: Pick<Db, 'rpc' | 'from'>,
  text: string,
  days: number,
  maybe: { current: string },
): Promise<'posted' | 'up' | 'notUp' | 'maybeUp' | 'signedOut' | 'failed'> {
  const said = text.trim();
  const look = () =>
    onBoard(client, waiting()).then(
      (on) => (on.trim() === said ? 'up' : 'notUp'),
      (e: unknown) => {
        console.warn('message: reading the board', e);
        return 'maybeUp' as const;
      },
    ) as Promise<'up' | 'notUp' | 'maybeUp'>;
  if (maybe.current === said) {
    const now = await look();
    if (now !== 'notUp') {
      if (now === 'up') maybe.current = '';
      return now;
    }
  }
  try {
    const args = { p_text: text, p_days: days };
    await send(client, 'admin_post_announcement', args, waiting());
    maybe.current = '';
    return 'posted';
  } catch (e) {
    console.warn('message: post', e);
    const why = trouble(e instanceof Error ? e.message : '');
    if (why !== 'noAnswer') return why === 'signedOut' ? why : 'failed';
    const now = await look();
    maybe.current = now === 'up' ? '' : said;
    return now;
  }
}
