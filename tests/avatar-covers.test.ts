import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Body, Head, Piece, Shape } from '../src/core/avatar/figure';
import { GEAR, type Look } from '../src/core/avatar/looks';
import { inside, rings } from './avatar-inside.ts';

// `covers` leaves bare shapes out of the picture (#1039): a wrong index would leave a hole.
const read = <T>(path: string) =>
  JSON.parse(readFileSync(`src/core/avatar/${path}.json`, 'utf8')) as T;
const head = read<Head>('parts/head');

type View = 'front' | 'back' | 'sit';
type Ink = Shape & { open?: boolean };
type Layers = Partial<Record<string, Ink[]>>;
type Ring = [number, number][];

/** How far a point is from a ring's outline; an open line has no edge back to its start. */
const away = (ring: Ring, open: boolean, x: number, y: number) =>
  Math.min(
    ...ring.slice(0, open ? -1 : undefined).map(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length] ?? [ax, ay];
      const along =
        ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
      const t = Math.max(0, Math.min(1, along || 0));
      return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    }),
  );
/** Whether a shape paints over a point: its fill, or the ink line round it. */
const paints = ({ d, line, open }: Ink, x: number, y: number) =>
  (!open && inside(rings(d), x, y)) || rings(d).some((r) => away(r, !!open, x, y) <= line / 2);

describe('what a piece hides of the bare figure', () => {
  const covered = GEAR.map((g) => ({ id: g.id, piece: read<Piece>(`pieces/${g.id}`) })).filter(
    ({ piece }) => piece.covers,
  );

  it('is listed by the robe, among others', () => {
    expect(covered.map((c) => c.id)).toContain('robe');
  });

  it.each(covered)('is under the $id', ({ piece }) => {
    for (const [build, views] of Object.entries(piece.covers ?? {})) {
      const body = read<Body>(`parts/${build}`);
      const own = ('front' in piece ? piece : piece[build as Look['build']]) as unknown as Record<
        View,
        Layers | undefined
      >;
      for (const [view, hidden] of Object.entries(views) as [View, Record<string, number[]>][]) {
        const side = view === 'back' ? 'back' : 'front';
        const [dx, dy] = body.sit.move;
        for (const [key, indices] of Object.entries(hidden)) {
          const at = `${build} ${view} ${key}`;
          const [kind = '', name = ''] = key.split('.');
          const leg = kind === 'legL' || kind === 'legR';
          const limb = leg || kind === 'armL' || kind === 'armR';
          const base = limb
            ? view === 'sit' && leg
              ? body.sit[kind]
              : body[kind as 'armL'][side].shapes
            : kind === 'body'
              ? body.body[side]
              : name
                ? head[kind as 'hairs'][name]?.[side]
                : head[kind as 'skull'][side];
          const layers = limb ? [kind] : kind === 'body' ? ['body', 'over'] : ['head', 'top'];
          // The piece's shapes in those layers, moved to where the bare ones are.
          const over = layers.flatMap((layer) => {
            const sat = view === 'sit' ? own.sit?.[layer] : undefined;
            const [x, y] = sat && !leg ? [-dx, -dy] : [0, 0];
            const shapes = sat ?? (view === 'sit' && leg ? [] : (own[side]?.[layer] ?? []));
            return shapes.map((shape) => ({ shape, x, y }));
          });
          for (const i of indices) {
            const shape = base?.[i];
            expect(shape, `${at} ${i}`).toBeDefined();
            const out = rings(shape?.d ?? '')
              .flat()
              .filter(([px, py]) => !over.some((o) => paints(o.shape, px - o.x, py - o.y)));
            expect(out, `${at} ${i}`).toEqual([]);
          }
        }
      }
    }
  });
});
