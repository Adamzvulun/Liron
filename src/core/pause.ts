// Lesson time, paused while a form is open over a lesson (#1555). What a lesson times reads this
// clock or waits on it; sound and recordings follow it from core/audio.ts. Lines with another
// player at the other end (the wire, fellowship) are live and don't.

let depth = 0;
let since = 0;
let lost = 0;
const followers = new Set<(paused: boolean) => void>();

export const lessonsPaused = () => depth > 0;

/** Milliseconds of `performance.now()`, less the time spent paused. */
export const lessonNow = () => (depth ? since : performance.now()) - lost;

/** An event’s `timeStamp`, on `performance.now()`’s clock, brought to the lesson clock. */
export const lessonAt = (stamp: number) => stamp - (performance.now() - lessonNow());

/** Told each time lessons pause or go on. Returns the way to stop being told. */
export function onPause(follow: (paused: boolean) => void): () => void {
  followers.add(follow);
  return () => void followers.delete(follow);
}

function tell(paused: boolean) {
  // For what only CSS times, as the recognition lamp's fuse.
  globalThis.document?.documentElement.toggleAttribute('data-paused', paused);
  for (const follow of followers) follow(paused);
}

/** Pauses lesson time and sound. Returns the way to resume; calling that twice counts once. */
export function pauseLessons(): () => void {
  if (depth === 0) since = performance.now();
  if (++depth === 1) tell(true);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (depth === 1) lost += performance.now() - since;
    if (--depth === 0) tell(false);
  };
}

/** `setTimeout` on the lesson clock. Returns its cancel. */
export function lessonTimeout(fn: () => void, ms: number): () => void {
  let left = ms;
  let from = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    from = lessonNow();
    timer = setTimeout(() => {
      off();
      fn();
    }, left);
  };
  const off = onPause((paused) => {
    if (!paused) return arm();
    clearTimeout(timer);
    left -= lessonNow() - from;
  });
  if (!depth) arm();
  return () => {
    off();
    clearTimeout(timer);
  };
}
