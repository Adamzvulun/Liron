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
  // A piece with no file has nothing to wait for.
  const wanted = (keys: string[]) =>
    keys.filter((k) => Object.hasOwn(sources, k) && !loaded.has(k));
  return {
    ready: (keys: string[]) => wanted(keys).length === 0,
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
              .then((data) => void loaded.set(key, data))
              .catch((error: unknown) => {
                console.error(`Waymark: the figure’s ${key} did not load`, error);
                reportError(error);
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
}

export const shapes = shapeStore(SOURCES);

/** The first wait before a failed file is asked for again, and the longest. */
const RETRY_MS = 2000;
const RETRY_MOST_MS = 30_000;

/** Everyone waiting on shapes: what one brings in, the others that need it draw with it too. */
const waiting = new Set<() => void>();

/**
 * Loads these shapes while something on the screen needs them, trying again after a failure,
 * later each time. True once they are all here, or have been tried.
 */
export function useShapes(needs: string[]): boolean {
  const key = needs.join(' ');
  // A new object each time, so the same key tried again still draws again.
  const [tried, setTried] = useState({ key: '' });

  useEffect(() => {
    let here = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait = RETRY_MS;
    const keys = key.split(' ');
    const come = () => void (shapes.ready(keys) && setTried({ key }));
    waiting.add(come);
    const go = () =>
      void shapes.load(keys).then(() => {
        // In one go, so that what is painted and what is placed by it change together.
        waiting.forEach((other) => other());
        if (!here) return;
        setTried({ key });
        if (shapes.ready(keys)) return;
        timer = setTimeout(go, wait);
        wait = Math.min(wait * 2, RETRY_MOST_MS);
      });
    go();
    return () => {
      here = false;
      waiting.delete(come);
      clearTimeout(timer);
    };
  }, [key]);

  return shapes.ready(needs) || tried.key === key;
}
