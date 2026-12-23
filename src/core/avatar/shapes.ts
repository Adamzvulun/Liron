import { reportError } from '../errorReport.ts';
import type { Body, FigureShapes, Head, Piece, Pole } from './figure.ts';
import type { Look } from './looks.ts';

// The people's shapes are loaded when someone on the screen needs them (#1054), so none of them is
// in the startup script. A new piece is a new file in pieces/, found by its name: its gear id.

export type Sources = Record<string, () => Promise<unknown>>;

const PIECES = import.meta.glob<unknown>('./pieces/*.json', { import: 'default' });

const SOURCES: Sources = {
  slim: () => import('./parts/slim.json').then((m) => m.default),
  average: () => import('./parts/average.json').then((m) => m.default),
  broad: () => import('./parts/broad.json').then((m) => m.default),
  head: () => import('./parts/head.json').then((m) => m.default),
  pole: () => import('./parts/pole.json').then((m) => m.default),
  ...Object.fromEntries(
    Object.entries(PIECES).map(([path, load]) => [path.slice('./pieces/'.length, -5), load]),
  ),
};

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
