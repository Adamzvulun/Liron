// Some browsers (Chrome before about 159) keep a failed import(), or a failed modulepreload link,
// for the life of the page, under the address of each file it was for (#1311, #1612). A failed
// fetch() leaves no such mark, so a part's files are all fetched before Vite is let at them
// (`wholeFirst`); the import after it relies on /assets/ being served immutable, so that it is read
// from the cache. A file with no imports of its own gets no list from Vite, so nothing is fetched
// ahead of it: a part loaded through `loadAgain` is asked for again under a new address, taken from
// the browser's error; any other import() waits for the next page load.
// shortcut: Safari's error names no file, so if it remembers such a single-file part (not measured),
// there it waits for the next page load.

/** Vite's own helper, as built: it links a part's files and then calls `load`, its import(). */
type Preload = <T>(load: () => Promise<T>, deps?: string[], importer?: string) => Promise<T>;

/** `preload`, started only once every script in `deps` has arrived whole (vite.config.ts). */
export function wholeFirst(
  preload: Preload,
  address: (dep: string, importer?: string) => string,
): Preload {
  // Kept once here, as the module map keeps what it loaded; a failure is asked again.
  const whole = new Map<string, Promise<void>>();
  const fetched = (file: string) => {
    let asked = whole.get(file);
    if (!asked) {
      asked = fetch(file).then((r) => {
        // `file` is a path: a full address here, loadAgain would take for the file to import.
        if (!r.ok) throw new Error(`A part’s file answered ${r.status}: ${file}`);
        // Read to the end, so the cache has it whole; the bytes aren’t kept.
        return r.arrayBuffer().then(() => {});
      });
      whole.set(file, asked);
      asked.catch(() => whole.delete(file));
    }
    // A stylesheet is only fetched alongside, to cost no extra wait: Vite's link judges it.
    return file.endsWith('.css') ? asked.catch((e: unknown) => console.warn(e)) : asked;
  };
  return async <T>(load: () => Promise<T>, deps?: string[], importer?: string) => {
    try {
      const files = (deps ?? []).map((dep) => address(dep, importer));
      // What the page already links or runs is on its way or in: don’t ask for it twice.
      const wanted = files.filter(
        (file) => !document.querySelector(`link[href="${file}"],script[src="${file}"]`),
      );
      await Promise.all(wanted.map(fetched));
    } catch (payload) {
      // Said as Vite says it, so a tab left open across a release reloads (staleTab.ts).
      window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload }));
      throw payload;
    }
    return preload(load, deps, importer);
  };
}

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
