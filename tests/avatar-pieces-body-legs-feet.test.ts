import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import tunic from '../src/core/avatar/pieces/tunic.json';
import average from '../src/core/avatar/parts/average.json';
import broad from '../src/core/avatar/parts/broad.json';
import slim from '../src/core/avatar/parts/slim.json';
import head from '../src/core/avatar/parts/head.json';
import { paintFigure, type FigureShapes } from '../src/core/avatar/figure';
import { BUILDS, DYES, GEAR, type Look } from '../src/core/avatar/looks';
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

/** A path's closed rings of points. */
const rings = (d: string) =>
  d
    .split('M')
    .filter(Boolean)
    .map((ring) =>
      ring
        .replace('z', '')
        .split('L')
        .map((p) => p.split(' ').map(Number) as [number, number]),
    );
/** The nonzero winding rule, as the browser fills a path. */
function inside(shape: [number, number][][], x: number, y: number) {
  let winding = 0;
  for (const ring of shape)
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length] ?? [ax, ay];
      if (ay <= y !== by <= y && x < ax + ((y - ay) / (by - ay)) * (bx - ax))
        winding += by > ay ? 1 : -1;
    });
  return winding !== 0;
}
/** The share of a belt or sash that must stay in sight. */
const SHOWS = 0.5;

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

  it('takes the player’s dye on the tunic', () => {
    const look: Look = {
      build: 'slim',
      skin: 'sand',
      face: 'cheerful',
      hair: 'crop',
      hairColour: 'brown',
      beard: 'none',
      gear: { torso: 'tunic' },
      dye: 'rose-dye',
    };
    const shapes = { body: slim, head, pieces: { tunic } } as unknown as FigureShapes;
    const rose = DYES.find((d) => d.id === 'rose-dye')?.mid.toLowerCase() ?? '';
    expect(paintFigure(look, shapes)).toContain(`fill="${rose}"`);
    for (const place of ['tunic_cloth', 'tunic_dark', 'tunic_hem'] as const)
      expect(tunic.places[place].of, place).toBe('dye');
  });

  // Sitting, the skirt and the thighs come up in front of the body: the waist has to stay in sight.
  const bodies = { slim, average, broad };
  it.each([
    ['tunic', 'tunic_belt'],
    ['robe', 'robe_sash'],
  ])('shows the %s’s %s on a sitting figure, on every build', (id, belt) => {
    for (const { id: build } of BUILDS) {
      const sit = views(id, build).sit as Record<string, { place: string; d: string }[]>;
      const waist = (sit.body ?? []).filter((s) => s.place === belt).map((s) => rings(s.d));
      const legs = bodies[build].sit;
      const over = [...legs.legL, ...legs.legR, ...(sit.legR ?? [])].map((s) => rings(s.d));
      let all = 0;
      let seen = 0;
      for (let x = -80.5; x < 80; x += 2)
        for (let y = -180.5; y < 0; y += 2)
          if (waist.some((shape) => inside(shape, x, y))) {
            all++;
            if (!over.some((shape) => inside(shape, x, y))) seen++;
          }
      expect(seen / all, `${id} ${build}`).toBeGreaterThan(SHOWS);
    }
  });

  // The sash and the shawl don't go all the way round, so the body has to hide their far side.
  // Each case: a point only the far side covered, and a point of the near side that stays.
  it.each([
    ['house-sash', 'front', [-12, -180], [0, -142]],
    ['house-sash', 'back', [26, -150], [10, -154]],
    ['house-sash', 'sit', [-28, -150], [-12, -110]],
    ['shawl', 'back', [-32, -138], [2, -196]],
  ] as const)('hides the far side of the %s behind the body, %s', (id, view, far, near) => {
    const places = id === 'shawl' ? ['shawl_wool', 'shawl_stripe'] : ['sash_red'];
    const cloth = ((views(id, 'slim')[view]?.body ?? []) as { place: string; d: string }[])
      .filter((s) => places.includes(s.place))
      .map((s) => rings(s.d));
    const covered = ([x, y]: readonly [number, number]) => cloth.some((c) => inside(c, x, y));
    expect(covered(near), 'near side').toBe(true);
    expect(covered(far), 'far side').toBe(false);
  });

  it('keeps the sash off the hand, seen from behind', () => {
    const body = (views('house-sash', 'slim').back?.body ?? []) as { place: string; d: string }[];
    const on = (shapes: { d: string }[]) => shapes.some((s) => inside(rings(s.d), 40, -120));
    expect(on(slim.armL.back.shapes), 'a point on the hand').toBe(true);
    expect(on(body.filter((s) => s.place === 'sash_red'))).toBe(false);
  });

  it('runs the sash over the left shoulder, seen from behind, on every build', () => {
    for (const { id: build } of BUILDS) {
      const body = (views('house-sash', build).back?.body ?? []) as { place: string; d: string }[];
      // The top of the wearer’s left shoulder, which from behind is on the viewer’s left.
      const over = body.filter((s) => s.place === 'sash_red' && inside(rings(s.d), -28, -216));
      expect(over.length, build).toBeGreaterThan(0);
    }
  });

  // Open down the front: the chest’s middle is left to whatever is worn under the shawl.
  it.each([
    ['front', [0, -170]],
    ['sit', [2, -144]],
  ] as const)('leaves the shawl open down the middle, %s, on every build', (view, [x, y]) => {
    for (const { id: build } of BUILDS) {
      const body = (views('shawl', build)[view]?.body ?? []) as { place: string; d: string }[];
      expect(body.length, build).toBeGreaterThan(0);
      const over = body.filter((s) => s.place.startsWith('shawl') && inside(rings(s.d), x, y));
      expect(over, build).toEqual([]);
    }
  });

  it.each([false, true])('lays trousers, then boots, then the tunic (sitting: %s)', (sit) => {
    const ids = ['sirwal', 'boots', 'tunic'] as const;
    const pieces = Object.fromEntries(
      ids.map((id) => [id, JSON.parse(readFileSync(join(written, `${id}.json`), 'utf8'))]),
    );
    const look: Look = {
      build: 'slim',
      skin: 'sand',
      face: 'cheerful',
      hair: 'crop',
      hairColour: 'brown',
      beard: 'none',
      gear: { torso: 'tunic', legs: 'sirwal', feet: 'boots' },
    };
    const svg = paintFigure(look, { body: slim, head, pieces } as unknown as FigureShapes, { sit });
    const at = (id: string, part: string) => {
      const shapes = views(id, 'slim')[sit ? 'sit' : 'front'] as Record<string, { d: string }[]>;
      const found = svg.indexOf(`d="${shapes[part]?.[0]?.d}"`);
      expect(found, `${id} ${part} is painted`).toBeGreaterThan(-1);
      return found;
    };
    // Sitting, the body is behind the thighs and the tunic’s lap lies over them; standing, its
    // skirt hangs over the legs.
    const order = sit
      ? [at('tunic', 'body'), at('sirwal', 'legR'), at('boots', 'legR'), at('tunic', 'legR')]
      : [at('sirwal', 'legL'), at('boots', 'legL'), at('tunic', 'body')];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
