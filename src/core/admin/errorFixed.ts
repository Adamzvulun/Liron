import type { Db } from '../auth/db.ts';
import type { ErrorGroup } from './Errors.tsx';
import { send } from './messageApi.ts';
import { trouble } from './noAnswer.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Happening: seen in the last 24 hours. Quiet: not. */
export const isHappening = (g: ErrorGroup, now: number) => now - Date.parse(g.last_seen) < DAY_MS;

/** Marks one group fixed; true when the database took it, 'noAnswer' when it may have. */
export const markFixed = (client: Pick<Db, 'rpc'>, g: ErrorGroup, signal?: AbortSignal) =>
  say(client, 'admin_mark_error_fixed', g, signal);
/** Takes the mark back; answers as `markFixed` does. */
export const unmarkFixed = (client: Pick<Db, 'rpc'>, g: ErrorGroup, signal?: AbortSignal) =>
  say(client, 'admin_unmark_error_fixed', g, signal);

async function say(
  client: Pick<Db, 'rpc'>,
  fn: string,
  g: ErrorGroup,
  signal?: AbortSignal,
): Promise<boolean | 'noAnswer'> {
  try {
    await send(client, fn, { p_message: g.message, p_version: g.version }, signal);
    return true;
  } catch (e) {
    console.warn(`errors: ${fn}`, e);
    return trouble(e instanceof Error ? e.message : '') === 'noAnswer' ? 'noAnswer' : false;
  }
}
