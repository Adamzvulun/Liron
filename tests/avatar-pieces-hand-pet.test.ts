import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDS, GEAR } from '../src/core/avatar/looks';

// The pieces held in a hand, and the pets (#1022).
type Layers = Partial<Record<string, { place: string; d: string }[]>>;
type Views = Partial<Record<'front' | 'back' | 'sit', Layers>>;
type Piece = Views & { places: Record<string, unknown> } & Partial<Record<string, Views>>;

const ids = (slot: string) => GEAR.filter((g) => g.slot === slot).map((g) => g.id);

function load(id: string): Piece {
  const file = join(import.meta.dirname, '../src/core/avatar/pieces', `${id}.json`);
  expect(existsSync(file), `${id} has no shapes`).toBe(true);
  return JSON.parse(readFileSync(file, 'utf8')) as Piece;
}
const views = (piece: Piece, build: string): Views => (piece.front ? piece : (piece[build] ?? {}));

/** Both views draw something, on these parts only, in the piece's own colors. */
function drawn(id: string, parts: string[]) {
  const piece = load(id);
  for (const { id: build } of BUILDS)
    for (const view of ['front', 'back'] as const) {
      const layers = views(piece, build)[view] ?? {};
      const names = Object.keys(layers);
      const shapes = Object.values(layers).flatMap((list) => list ?? []);
      expect(shapes.length, `${id} ${build} ${view}`).toBeGreaterThan(0);
      expect(
        names.filter((n) => !parts.includes(n)),
        `${id} ${view}`,
      ).toEqual([]);
      // `ink` is the outline every shape kit writes; the rest are the piece's own.
      const foreign = shapes.filter((s) => s.place !== 'ink' && !(s.place in piece.places));
      expect(foreign, `${id} ${build} ${view}`).toEqual([]);
    }
}

describe('held pieces and pets (#1022)', () => {
  it('are the fourteen and the four', () => {
    expect([ids('hand').length, ids('pet').length]).toEqual([14, 4]);
  });

  // What a hand holds is on that arm, so it turns with it.
  // `L` is the viewer's left seen from the front: the hands today's painting uses.
  it.each(ids('hand'))('%s is held by its arm, in both views, for every build', (id) => {
    // The rare two (#1955) reach past the arm: a pole and a canopy, a drum in both arms.
    const more: Partial<Record<string, string[]>> = {
      parasol: ['armR', 'under', 'top', 'far'],
      'inlaid-drum': ['armL', 'armR', 'over', 'far'],
    };
    drawn(id, more[id] ?? [id === 'staff' || id === 'flags' ? 'armL' : 'armR']);
  });

  it.each(ids('pet'))('%s stands in both views', (id) => {
    drawn(id, ['top']);
  });

  it('keeps the walking staff on the ground sitting down', () => {
    const staff = load('staff');
    for (const { id } of BUILDS) {
      // The ground is y 0, and down is more: the lowest point of the outlines.
      const ys = (views(staff, id).sit?.armL ?? []).flatMap((s) =>
        [...s.d.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1])),
      );
      expect(Math.abs(Math.max(...ys)), id).toBeLessThanOrEqual(10);
    }
  });
});
