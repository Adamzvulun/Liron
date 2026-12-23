import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDS, GEAR, HAIRS } from '../src/core/avatar/looks';
import { PAINTED_GEAR } from '../src/core/avatar/paint';

// The pieces for the head and the back (#1021): each one a player can own has both views.
const written = join(import.meta.dirname, '../src/core/avatar/pieces');
type Views = Partial<Record<'front' | 'back', Record<string, unknown[]>>>;
type Sit = { sit?: Record<string, unknown[]> };
type Piece = Views & Sit & Partial<Record<string, Views & Sit>> & { hair?: Record<string, string> };
const read = (id: string) => {
  const file = join(written, `${id}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Piece) : undefined;
};
const mine = GEAR.filter((g) => ['head', 'back'].includes(g.slot) && PAINTED_GEAR.includes(g.id));

describe('the pieces for the head and the back (#1021)', () => {
  it.each(mine.map((g) => g.id))('%s has a front and a back, on every build', (id) => {
    const piece = read(id);
    for (const build of BUILDS) {
      const views = piece?.front ? piece : piece?.[build.id];
      for (const side of ['front', 'back'] as const) {
        const shapes = Object.values(views?.[side] ?? {}).flat();
        expect(shapes.length, `${id} ${build.id} ${side}`).toBeGreaterThan(0);
      }
    }
  });

  it.each(['cloak', 'ether-cloak', 'story-cloak'])('%s hangs behind a sitting figure', (id) => {
    const piece = read(id);
    for (const build of BUILDS)
      expect(piece?.[build.id]?.sit?.far?.length ?? 0, `${id} ${build.id}`).toBeGreaterThan(0);
  });

  // Long hair stays long under a hat, and a shaved head never grows hair.
  it('tucks only the hair that would poke through, under hats and nothing else', () => {
    const hats = mine.filter((g) => read(g.id)?.hair).map((g) => g.id);
    expect(hats.sort()).toEqual(
      ['keffiyeh', 'kufi', 'signal-cap', 'sunhat', 'tarboosh', 'turban', 'wrap'].sort(),
    );
    const ids: string[] = HAIRS.map((h) => h.id);
    for (const id of hats) {
      const map = read(id)?.hair ?? {};
      expect(Object.keys(map).sort(), id).toEqual(['bun', 'curly', 'swept']);
      expect(
        Object.values(map).every((h) => ids.includes(h)),
        id,
      ).toBe(true);
    }
  });
});
