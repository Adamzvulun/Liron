// Some browsers (Chrome before about 159) keep a failed import() for the life of the page, so the
// next try asks for the same built file under a new address, taken from their error.
// shortcut: the file’s own imports are not asked for again. And Safari’s error names no file, so if
// it remembers a failed one too (not measured), there it waits for the next page load.

/** A file loaded by `import()` that can be asked for again after it failed (#1311). */
export function loadAgain<T>(load: () => Promise<T>): () => Promise<T> {
  let got: T | undefined;
  let lost = '';
  let tries = 0;
  return async () => {
    try {
      return (got ??= lost
        ? ((await import(/* @vite-ignore */ `${lost}?again=${++tries}`)) as T)
        : await load());
    } catch (e) {
      lost = /https?:\/\/[^\s?]+\.js/.exec(String(e))?.[0] ?? lost;
      throw e;
    }
  };
}
