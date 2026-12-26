// A room is read only after the saves on their way, or it could show one older than the newest.
// A save is sent only after the one before it has its answer, or the older could land last (#1387).

/** A save has had no answer for too long for the read to go on waiting. */
export class StillSaving extends Error {}
export const SAVE_WAIT_MS = 10_000;

export function savesFirst() {
  let saving: Promise<unknown> = Promise.resolve();
  return {
    // shortcut: a save that never answers holds the ones after it until the browser gives it up;
    // give the request a time limit of its own when that is seen.
    save<T>(send: () => Promise<T>) {
      const sent = saving.then(send);
      saving = sent.catch(String);
      return sent;
    },
    async read<T>(read: () => T) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // Refused, not read anyway: the server may not have the change yet.
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(reject, SAVE_WAIT_MS, new StillSaving());
      });
      await Promise.race([saving, late]).finally(() => clearTimeout(timer));
      return read();
    },
  };
}
