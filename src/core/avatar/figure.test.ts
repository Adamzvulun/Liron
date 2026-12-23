import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Figure } from './Figure.tsx';
import { paintFigure, type Body, type FigureShapes, type Head, type Piece } from './figure.ts';
import {
  BEARDS,
  BUILDS,
  DEFAULT_LOOK,
  DYES,
  FACES,
  HAIRS,
  HAIR_COLOURS,
  SCARVES,
  SKINS,
  type Look,
} from './looks.ts';
import average from './parts/average.json';
import broad from './parts/broad.json';
import head from './parts/head.json';
import pole from './parts/pole.json';
import slim from './parts/slim.json';
import { shapeStore, shapes, shapesOf } from './shapes.ts';

// The figure dressed, colored and moving (#1054).
const bodies: Record<Look['build'], Body> = { slim, average, broad };
const got = (build: Look['build'] = 'average', pieces: FigureShapes['pieces'] = {}) => ({
  body: bodies[build],
  head: head as unknown as Head,
  pole,
  pieces,
});
const paint = (look: Partial<Look> = {}, options = {}, pieces: FigureShapes['pieces'] = {}) => {
  const full = { ...DEFAULT_LOOK, gear: {}, ...look };
  return paintFigure(full, got(full.build, pieces), options);
};
/** The first of a list that has one. */
const first = <T>(list: readonly T[]): T => {
  const [one] = list;
  if (one === undefined) throw new Error('empty');
  return one;
};
const whole = (svg: string | undefined) => {
  expect(svg).toContain('<path');
  expect(svg).not.toMatch(/NaN|undefined|null|\bid=|url\(|filter|blend/);
};

const shape = (d: string, place = 'cloth') => ({ place, light: 1, line: 0, d });
const places = { cloth: { of: 'dye', color: '#112233' } };

describe('the figure (#1054)', () => {
  const options: Partial<Look>[] = [
    ...BUILDS.map((o) => ({ build: o.id })),
    ...SKINS.map((o) => ({ skin: o.id })),
    ...FACES.map((o) => ({ face: o.id })),
    ...HAIRS.map((o) => ({ hair: o.id })),
    ...HAIR_COLOURS.map((o) => ({ hairColour: o.id })),
    ...BEARDS.map((o) => ({ beard: o.id })),
    ...SCARVES.map((o) => ({ scarf: o.id })),
    ...DYES.map((o) => ({ dye: o.id })),
  ];

  it.each(options)('paints %o in both views', (look) => {
    for (const side of ['front', 'back'] as const) whole(paint(look, { side }));
  });

  it('colors skin and hair by the look, and keeps dark faces light enough to read', () => {
    expect(paint({ skin: 'ebony' })).toContain('fill="#7e5238"');
    expect(paint({ skin: 'sand' })).toContain('fill="#e0a77c"');
    expect(paint({ hair: 'crop', hairColour: 'blond' })).toContain('fill="#cca462"');
  });

  it('draws the beard under the face, and the hair over both', () => {
    const svg = paint({ beard: 'full', hair: 'crop' });
    const at = (list: readonly { d: string }[]) => svg.indexOf(first(list).d);
    expect(at(head.beards.full.front)).toBeGreaterThan(-1);
    expect(at(head.beards.full.front)).toBeLessThan(at(head.faces.cheerful.front));
    expect(at(head.faces.cheerful.front)).toBeLessThan(at(head.hairs.crop.front));
  });

  it.each(SKINS)('keeps the mouth 3 to 1 or better on $label skin', ({ id }) => {
    const svg = paint({ skin: id });
    const fill = (d: string) => (svg.split(`d="${d}" fill="`)[1] ?? '').slice(0, 7);
    // How light a color is, as WCAG counts it.
    const light = (hex: string) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
    const mouth = first(head.faces.cheerful.front.filter((s) => s.place === 'mouth'));
    const skin = first(head.skull.front.filter((s) => s.place === 'skin' && s.light === 1));
    expect((light(fill(skin.d)) + 0.05) / (light(fill(mouth.d)) + 0.05)).toBeGreaterThanOrEqual(3);
  });

  it('stacks the arms behind the body from the back, and mirrors', () => {
    const order = (svg: string) => [...svg.matchAll(/data-part="(\w+)"/g)].map((m) => m[1]);
    expect(order(paint())).toEqual(['legL', 'legR', 'armL', 'armR', 'head']);
    expect(order(paint({}, { side: 'back' }))).toEqual(['legR', 'legL', 'armR', 'armL', 'head']);
    expect(paint({}, { flip: true })).toContain('scale(-1 1)');
    expect(paint()).not.toContain('scale(-1 1)');
  });

  it('turns a limb on its own point', () => {
    const [x, y] = average.legL.front.turn;
    expect(paint({}, { turns: { legL: -14 } })).toContain(
      `data-part="legL" style="transform-origin:${x}px ${y}px;rotate:-14deg"`,
    );
    expect(paint()).not.toContain('rotate:');
  });

  it('sits, holds the pole and drops the shadow when asked', () => {
    const [x, y] = average.sit.move;
    const sitting = paint({}, { sit: true });
    whole(sitting);
    expect(sitting).toContain(`translate(${x} ${y})`);
    expect(sitting).toContain(first(average.sit.legL).d);
    const holding = paint({}, { pole: true });
    expect(holding).toContain(first(pole.average.pole).d);
    expect(holding).not.toContain(first(average.armL.front.shapes).d);
    expect(paint()).toContain('<ellipse');
    expect(paint({}, { shadow: false })).not.toContain('<ellipse');
  });

  it('dresses a piece for the build, in the dye, with its sitting legs', () => {
    const views = (d: string) => ({ front: { body: [shape(d)] }, back: {} });
    const tunic: Piece = {
      places,
      slim: views('M1 1z'),
      average: views('M2 2z'),
      broad: views('M3 3z'),
    };
    const worn = { gear: { torso: 'tunic' } };
    expect(paint(worn, {}, { tunic })).toContain('<path d="M2 2z" fill="#112233"/>');
    expect(paint({ ...worn, build: 'broad' }, {}, { tunic })).toContain('M3 3z');
    expect(paint({ ...worn, dye: 'rose-dye' }, {}, { tunic })).toContain('M2 2z" fill="#c8507a"');

    const breeches: Piece = {
      places,
      front: { legL: [shape('M4 4z')] },
      back: {},
      sit: { legL: [shape('M5 5z')] },
    };
    const legs = { gear: { legs: 'breeches' } };
    expect(paint(legs, {}, { breeches })).toContain('M4 4z');
    const sitting = paint(legs, { sit: true }, { breeches });
    expect(sitting).toContain('M5 5z');
    expect(sitting).not.toContain('M4 4z');
  });

  it('leaves the pet out when asked, and the hand gear beside the pole', () => {
    const piece = (d: string): Piece => ({ places, front: { top: [shape(d)] }, back: {} });
    const pieces = { fennec: piece('M6 6z'), staff: piece('M7 7z') };
    const gear = { pet: 'fennec', hand: 'staff' };
    expect(paint({ gear }, {}, pieces)).toMatch(/M6 6z|M7 7z/);
    expect(paint({ gear }, { pet: false }, pieces)).not.toContain('M6 6z');
    expect(paint({ gear }, { pole: true }, pieces)).not.toContain('M7 7z');
  });

  it('paints a saved look whose pieces have no shapes yet', () => {
    whole(paint({ gear: { torso: 'robe', head: 'kufi', pet: 'sand-cat' } }));
  });
});

describe('loading the shapes (#1054)', () => {
  const dressed = (shapes: FigureShapes | undefined) => shapes ?? first<FigureShapes>([]);
  const look: Look = { ...DEFAULT_LOOK, gear: { torso: 'robe', back: 'oud' } };
  const robe: Piece = { places, front: { body: [shape('M8 8z')] }, back: {} };

  it('leaves out a piece that fails to load, and asks again next time', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const oud = vi.fn(() => Promise.reject(new Error('offline')));
    const store = shapeStore({
      average: () => Promise.resolve(average),
      head: () => Promise.resolve(head),
      robe: () => Promise.resolve(robe),
      oud,
    });
    await store.load(shapesOf(look));
    whole(paintFigure(look, dressed(store.figure(look))));
    expect(paintFigure(look, dressed(store.figure(look)))).toContain('M8 8z');
    expect(logged).toHaveBeenCalled();
    await store.load(shapesOf(look));
    expect(oud).toHaveBeenCalledTimes(2);
    logged.mockRestore();
  });

  it('paints nothing without the body, and fetches once for two figures', async () => {
    const body = vi.fn(() => Promise.resolve(average));
    const store = shapeStore({ average: body, head: () => Promise.resolve(head) });
    expect(store.figure(look)).toBeUndefined();
    await Promise.all([store.load(shapesOf(look)), store.load(shapesOf(look))]);
    expect(body).toHaveBeenCalledTimes(1);
    expect(store.ready(shapesOf(look))).toBe(true);
  });

  it('keeps an empty box of the final size, then paints the next figure at once', async () => {
    const draw = () => renderToStaticMarkup(createElement(Figure, { look: DEFAULT_LOOK }));
    const empty = draw();
    expect(empty).toMatch(/^<svg [^>]*viewBox="0 0 200 330"[^>]*><\/svg>$/);
    await shapes.load(shapesOf(DEFAULT_LOOK));
    whole(draw());
    expect(draw()).not.toBe(empty);
  });
});
