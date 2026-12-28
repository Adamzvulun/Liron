/** How long a call may stay unanswered before the room says so and gives the buttons back. */
export const WAIT_MS = 15_000;
/** A signal that gives up after that long. A timer, not AbortSignal.timeout: tests can move it on. */
export function waiting(): AbortSignal {
  const late = new AbortController();
  setTimeout(() => late.abort(), WAIT_MS);
  return late.signal;
}
/** The call, or `AbortError` once the signal gives up: for one that takes no signal of its own. */
export function within<T>(call: PromiseLike<T>, signal?: AbortSignal): Promise<T> {
  const late = new Promise<never>((_, no) =>
    signal?.addEventListener('abort', () => no(new Error('AbortError'))),
  );
  return Promise.race([call, late]);
}
export const SIGNED_OUT = 'You’re no longer signed in';

/** Why a call failed: the sign-in ran out, nothing came back, or else it was refused. */
export function trouble(message: string): 'signedOut' | 'noAnswer' | 'refused' {
  if (/JWT expired|permission denied for function|not signed in|signed out|: 401$/.test(message))
    return 'signedOut';
  // Each engine's own words for a fetch that got nothing back, ours for the wait running out, and a
  // server or gateway that gave up: the call may have run all the same.
  if (
    /AbortError|TimeoutError|Failed to fetch|NetworkError|Load failed|fetch failed|: (500|502|504)$/i.test(
      message,
    )
  )
    return 'noAnswer';
  return 'refused';
}
