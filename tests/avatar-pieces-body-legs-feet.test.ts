import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDS, GEAR } from '../src/core/avatar/looks';
import { PAINTED_GEAR } from '../src/core/avatar/paint';

// The clothes, trousers and footwear of the new people (#1020), from both sides and sitting.
const written = join(import.meta.dirname, '../src/core/avatar/pieces');
const ids = GEAR.filter(
  (g) => ['torso', 'legs', 'feet'].includes(g.slot) && PAINTED_GEAR.includes(g.id),
);
// The long ones: their skirts need their own shape for a lap.
const SKIRTED = ['tunic', 'robe', 'coat', 'operator-coat'];

type Layers = Partial<Record<string, unknown[]>>;
interface Views {
  front?: Layers;
  back?: Layers;
  sit?: Layers;
}
function views(id: string, build: string): Views {
  const file = join(written, `${id}.json`);
  if (!existsSync(file)) return {};
  const piece = JSON.parse(readFileSync(file, 'utf8')) as Views & Record<string, Views>;
  return piece.front ? piece : (piece[build] ?? {});
}
const drawn = (layers: Layers | undefined) =>
  Object.entries(layers ?? {})
    .filter(([, shapes]) => shapes?.length)
    .map(([part]) => part)
    .sort();

describe('clothes, legs and feet of the new people (#1020)', () => {
  it('covers the 16 pieces', () => {
    expect(ids).toHaveLength(16);
  });

  it.each(SKIRTED)('puts each sleeve of the %s on its own arm', (id) => {
    for (const { id: build } of BUILDS) {
      const front = views(id, build).front ?? {};
      for (const [part, side] of [
        ['armL', -1],
        ['armR', 1],
      ] as const) {
        const xs = ((front[part] ?? []) as { d: string }[])
          .flatMap((s) => [...s.d.matchAll(/[ML](-?[\d.]+) /g)])
          .map((hit) => Number(hit[1]));
        const middle = xs.reduce((sum, x) => sum + x, 0) / xs.length;
        expect(Math.sign(middle), `${id} ${build} ${part}`).toBe(side);
      }
    }
  });

  it.each(ids)('draws $id from the front, the back and sitting, on every build', ({ id, slot }) => {
    for (const { id: build } of BUILDS) {
      const { front, back, sit } = views(id, build);
      const at = `${id} ${build}`;
      expect(drawn(front).length, `${at} front`).toBeGreaterThan(0);
      expect(drawn(back), `${at} back`).toEqual(drawn(front));
      if (slot !== 'torso') {
        // Both legs, so a walking or sitting one is never left bare.
        expect(drawn(front), at).toEqual(['legL', 'legR']);
        expect(drawn(sit), `${at} sitting`).toEqual(['legL', 'legR']);
      } else if (SKIRTED.includes(id)) {
        expect(drawn(front), at).toEqual(['armL', 'armR', 'body']);
        expect(drawn(sit), `${at} sitting`).toEqual(['body', 'legR']);
      } else {
        expect(drawn(sit), `${at} sitting`).toEqual(['body']);
      }
    }
  });
});
