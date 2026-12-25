// Some browsers (Chrome before about 159) keep a failed import() for the life of the page, so the
// next try asks for the same built file under a new address, taken from their error.
// shortcut: the file’s own imports are not asked for again. And Safari’s error names no file, so if
// it remembers a failed one too (not measured), there it waits for the next page load.

// A stylesheet that failed stays in the page, and Vite never asks for it again: ask again here, or
// what it dressed would open bare (a place whose code was asked for early, #137).
const bare = new Set<HTMLLinkElement>();
let watching = false;
// From the first file asked for, not from this module’s import: a test’s stand-in page has no events.
function watchStyles() {
  if (watching) return;
  watching = true;
  globalThis.document?.addEventListener?.(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && target.rel === 'stylesheet') bare.add(target);
    },
    true,
  );
}
// Shared while it runs: a second caller must not open its screen ahead of the sheet.
let dressing: Promise<unknown> | undefined;
const dressAgain = () =>
  (dressing ??= Promise.all(
    [...bare].map(
      (old) =>
        new Promise<void>((done, failed) => {
          const link = old.cloneNode() as HTMLLinkElement;
          link.onload = () => done();
          link.onerror = () => {
            const payload = new Error(`Unable to preload CSS for ${link.href}`);
            // Said as Vite says it, so a tab left open across a release reloads (staleTab.ts).
            window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload }));
            failed(payload);
          };
          bare.delete(old);
          old.replaceWith(link);
        }),
    ),
  ).finally(() => (dressing = undefined)));

/**
 * A file loaded by `import()` that can be asked for again after it failed (#1311). `screen`: it
 * draws one, so a failed stylesheet is asked for again with it. Others load whatever is missing.
 */
export function loadAgain<T>(load: () => Promise<T>, screen = false): () => Promise<T> {
  let got: T | undefined;
  let lost = '';
  let tries = 0;
  const ask = async () => {
    try {
      return lost
        ? ((await import(/* @vite-ignore */ `${lost}?again=${++tries}`)) as T)
        : await load();
    } catch (e) {
      lost = /https?:\/\/[^\s?]+\.js/.exec(String(e))?.[0] ?? lost;
      throw e;
    }
  };
  // Both, so a stylesheet still failing doesn’t keep the script’s failure from being named.
  return async () => {
    watchStyles();
    return (got ??=
      screen && (bare.size || dressing)
        ? (await Promise.all([ask(), dressAgain()]))[0]
        : await ask());
  };
}
