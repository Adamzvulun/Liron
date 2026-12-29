import { useEffect, useState } from 'react';
import { reportError } from '../errorReport.ts';
import type { Body, FigureShapes, Head, Piece, Pole } from './figure.ts';
import type { Look } from './looks.ts';

// The people's shapes are loaded when someone on the screen needs them (#1054), so none of them is
// in the startup script. A new piece is a new file in pieces/, found by its name: its gear id.

export type Sources = Record<string, () => Promise<unknown>>;

// Fetched as data, never `import()`ed: some browsers remember a failed import until the page reloads.
const FILES = import.meta.glob<string>(
  ['./parts/*.json', '!./parts/index.json', './pieces/*.json'],
  { query: '?url', import: 'default', eager: true },
);

async function fetchShape(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response.json();
}

const SOURCES: Sources = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1, -'.json'.length),
    () => fetchShape(url),
  ]),
);

/** What one figure needs, by name. */
export const shapesOf = (look: Look, pole = false) => [
  look.build,
  'head',
  ...(pole ? ['pole'] : []),
  ...Object.values(look.gear).filter((id): id is string => !!id),
];

export function shapeStore(sources: Sources) {
  const loaded = new Map<string, unknown>();
  const pending = new Map<string, Promise<void>>();
  const waiting = new Set<() => void>();
  const failed = new Set<string>();
  const failing = new Set<(key: string) => void>();
  // A piece with no file has nothing to wait for.
  const wanted = (keys: string[]) =>
    keys.filter((k) => Object.hasOwn(sources, k) && !loaded.has(k));
  const store = {
    /** A player’s try. One that only joined a load then failing asks once more after it. */
    async retry(keys: string[]): Promise<void> {
      const joined = wanted(keys).some((k) => pending.has(k));
      await store.load(keys);
      if (joined) await store.load(keys);
    },
    ready: (keys: string[]) => wanted(keys).length === 0,
    /**
     * Calls once all of these are in, whoever asked for them; never if they are already. In the
     * same go as the arrival, so what is painted and what is placed by it change together.
     * Returns how to stop waiting.
     */
    whenHere(keys: string[], call: () => void): () => void {
      const check = () => {
        if (wanted(keys).length) return;
        waiting.delete(check);
        call();
      };
      if (wanted(keys).length) waiting.add(check);
      return () => void waiting.delete(check);
    },
    /** One of these has failed and isn’t here yet, though it may be on its way again. */
    missing: (keys: string[]) => wanted(keys).some((k) => failed.has(k)),
    /** Calls as one of these fails, others still loading or not. Returns how to stop. */
    whenFailed(keys: string[], call: () => void): () => void {
      const check = (key: string) => keys.includes(key) && call();
      failing.add(check);
      return () => void failing.delete(check);
    },
    /** A loaded piece, for `paintPet`, which needs no body. */
    piece: (id: string) => loaded.get(id) as Piece | undefined,
    /** Never rejects: what fails is left out, and asked for again the next time. */
    async load(keys: string[]): Promise<void> {
      await Promise.all(
        wanted(keys).map((key) => {
          let going = pending.get(key);
          const source = sources[key];
          if (!going && source) {
            going = source()
              .then((data) => {
                loaded.set(key, data);
                waiting.forEach((check) => check());
              })
              .catch((error: unknown) => {
                console.error(`Waymark: the figure’s ${key} did not load`, error);
                reportError(error);
                failed.add(key);
                failing.forEach((check) => check(key));
              })
              .finally(() => pending.delete(key));
            pending.set(key, going);
          }
          return going;
        }),
      );
    },
    /** What is here to paint with; nothing without the body and the head. */
    figure(look: Look, pole = false): FigureShapes | undefined {
      const body = loaded.get(look.build) as Body | undefined;
      const head = loaded.get('head') as Head | undefined;
      if (!body || !head) return undefined;
      return {
        body,
        head,
        pole: loaded.get('pole') as Pole | undefined,
        pieces: Object.fromEntries(
          shapesOf(look, pole).map((k) => [k, loaded.get(k) as Piece | undefined]),
        ),
      };
    },
  };
  return store;
}

export const shapes = shapeStore(SOURCES);

/** The first wait before a failed file is asked for again, and the longest. */
const RETRY_MS = 2000;
const RETRY_MOST_MS = 30_000;

/**
 * Loads these shapes while something on the screen needs them, trying again after a failure,
 * later each time. True once they are all here, or have been tried.
 */
export function useShapes(needs: string[]): boolean {
  const key = needs.join(' ');
  // A new object each time, so the same key tried again still draws again.
  const [tried, setTried] = useState({ key: '' });
  // Draws again as one fails, so `shapes.missing` is read: `tried` waits for them all.
  const [, setFails] = useState(0);

  useEffect(() => {
    let here = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait = RETRY_MS;
    const keys = key.split(' ');
    // What another brought in is drawn at once, not at this one’s own next try.
    const stop = shapes.whenHere(keys, () => setTried({ key }));
    const unheard = shapes.whenFailed(keys, () => setFails((n) => n + 1));
    const go = () =>
      void shapes.load(keys).then(() => {
        if (!here) return;
        setTried({ key });
        if (shapes.ready(keys)) return;
        timer = setTimeout(go, wait);
        wait = Math.min(wait * 2, RETRY_MOST_MS);
      });
    go();
    return () => {
      here = false;
      stop();
      unheard();
      clearTimeout(timer);
    };
  }, [key]);

  return shapes.ready(needs) || tried.key === key;
}

/**
 * “Try again”: true while the press is being answered, so it can be said. Only of the pieces it
 * was pressed for: another that fails meanwhile can be pressed for itself.
 */
export function useTryAgain(needs: string[]) {
  const [pressed, setPressed] = useState<string[]>();
  const trying = !!pressed && needs.every((k) => pressed.includes(k) || !shapes.missing([k]));
  const tryAgain = async () => {
    setPressed(needs);
    await shapes.retry(needs);
    // A later press says so itself.
    setPressed((now) => (now === needs ? undefined : now));
  };
  return [trying, tryAgain] as const;
}
