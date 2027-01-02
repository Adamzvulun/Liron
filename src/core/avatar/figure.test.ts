import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { reloadIfStale } from '../staleTab.ts';
import { Avatar } from './Avatar.tsx';
import {
  paintFigure,
  paintThing,
  paintPet,
  petSide,
  type Body,
  type FigureShapes,
  type Head,
  type Piece,
} from './figure.ts';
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

// The figure dressed, colored and moving (#1054, #1039).
vi.mock('../staleTab.ts', () => ({ reloadIfStale: vi.fn() }));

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
  expect(svg).not.toMatch(/NaN|undefined|null|\bid=|url\(|filter|blend|style=/);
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
      `data-part="legL" data-turn="${x} ${y}"><g transform="rotate(-14 ${x} ${y})">`,
    );
    expect(paint()).toContain(`<g transform="rotate(0 ${x} ${y})">`);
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
    // city.css takes the press off the two shadows by this class (#1594).
    expect(paint().match(/<ellipse [^>]*class="figure-shadow"/g)).toHaveLength(2);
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

  it('colors each piece by its own places, though two name one alike', () => {
    const piece = (d: string, color: string): Piece => ({
      places: { cloth: { color } },
      front: { over: [shape(d)] },
      back: {},
    });
    const svg = paint(
      { gear: { torso: 'robe', back: 'cloak' } },
      {},
      { robe: piece('M1 1z', '#111111'), cloak: piece('M2 2z', '#222222') },
    );
    expect(svg).toContain('<path d="M1 1z" fill="#111111"/>');
    expect(svg).toContain('<path d="M2 2z" fill="#222222"/>');
  });

  it('changes the hair a hat lists, and no other', () => {
    const kufi: Piece = { hair: { swept: 'crop' }, front: {}, back: {} };
    const worn = (hair: Look['hair']) => paint({ hair, gear: { head: 'kufi' } }, {}, { kufi });
    expect(worn('swept')).toBe(paint({ hair: 'crop' }));
    expect(worn('long')).toBe(paint({ hair: 'long' }));
  });

  it('puts a pet beside the person, and draws it alone where the person would stand', () => {
    const fennec: Piece = { places, front: { top: [shape('M6 6z')] }, back: {} };
    const gear = { pet: 'fennec' };
    const beside = '<g data-wear="fennec" transform="translate(100 0)"><path d="M6 6z"';
    expect(paint({ gear }, {}, { fennec })).toContain(beside);
    const [x = 0, y = 0] = average.sit.move;
    expect(paint({ gear }, { sit: true }, { fennec })).toContain(`translate(${100 - x} ${-y})`);
    const alone = paintPet({ ...DEFAULT_LOOK, gear }, fennec);
    whole(alone);
    expect(alone).toContain('M6 6z');
    expect(alone).not.toContain('translate(100 0)');
    expect(paintPet({ ...DEFAULT_LOOK, gear }, undefined)).toBe('');
  });

  it('marks what is worn in every layer, the pet drawn alone included', () => {
    const robe: Piece = {
      places,
      front: { body: [shape('M1 1z')], armL: [shape('M2 2z')] },
      back: {},
    };
    const fennec: Piece = { places, front: { top: [shape('M6 6z')] }, back: {} };
    const gear = { torso: 'robe', pet: 'fennec' };
    const svg = paint({ gear }, {}, { robe, fennec });
    expect(svg.match(/<g data-wear="robe">/g)).toHaveLength(2);
    expect(svg).toContain('<g data-wear="fennec"');
    expect(paintPet({ ...DEFAULT_LOOK, gear }, fennec)).toContain('<g data-wear="fennec">');
  });

  it('leaves the hanging sleeve off the arm that holds the pole, and dresses the pole arm', () => {
    const sleeve = [shape('M2 2z'), shape('M3 3z', 'wear_gold')];
    const robe: Piece = {
      places: { cloth: { color: '#112233' }, wear_gold: { color: '#445566' } },
      front: { armL: sleeve, armR: [shape('M4 4z')] },
      back: {},
    };
    const holding = paint({ gear: { torso: 'robe' } }, { pole: true }, { robe });
    expect(holding).not.toContain('M2 2z');
    expect(holding).toContain('M4 4z');
    // The pole arm's shirt and cuff take the robe's cloth and trim.
    const arm = (place: string) =>
      first(pole.average.armL.shapes.filter((s) => s.place === place && s.light === 0)).d;
    const fill = (d: string) => (holding.split(`d="${d}" fill="`)[1] ?? '').slice(0, 7);
    // #112233 and #445566, in the light's own shade.
    expect(fill(arm('shirt'))).toBe('#122335');
    expect(fill(arm('cuff'))).toBe('#46586a');
  });

  it('stands the pet on the side of the empty hand, in both views', () => {
    const held = (arm: 'armL' | 'armR'): Piece => ({
      places,
      front: { [arm]: [shape('M7 7z')] },
      back: { [arm]: [shape('M7 7z')] },
    });
    const sides = (piece?: Piece) =>
      (['front', 'back'] as const).map((side) => petSide(piece, 'average', side));
    expect(sides()).toEqual([1, 1]);
    expect(sides(held('armR'))).toEqual([-1, 1]);
    expect(sides(held('armL'))).toEqual([1, -1]);
    const fennec: Piece = { places, front: { top: [shape('M6 6z')] }, back: { top: [] } };
    const gear = { hand: 'lamp', pet: 'fennec' };
    expect(paint({ gear }, {}, { fennec, lamp: held('armR') })).toContain(
      'data-wear="fennec" transform="translate(-100 0)"',
    );
  });

  it('turns a limb the other way seen from behind, so a stride never crosses the legs', () => {
    const [x, y] = average.legL.back.turn;
    expect(paint({}, { side: 'back', turns: { legL: -14 } })).toContain(
      `<g transform="rotate(14 ${x} ${y})">`,
    );
  });

  it('leaves out the bare shapes a worn piece hides whole, in that view only', () => {
    const tunic: Piece = {
      places,
      front: { body: [shape('M1 1z')] },
      back: {},
      covers: { average: { front: { body: [0] } } },
    };
    const gear = { torso: 'tunic' };
    const under = `d="${first(average.body.front).d}"`;
    expect(paint({})).toContain(under);
    expect(paint({ gear }, {}, { tunic })).not.toContain(under);
    const behind = `d="${first(average.body.back).d}"`;
    expect(paint({ gear }, { side: 'back' }, { tunic })).toContain(behind);
  });

  it('draws each headscarf over long hair, in its own color', () => {
    const hair = [...head.hairs.long.front, ...head.hairs.long.behind];
    const drawn = SCARVES.map(({ id }) => {
      const svg = paint({ hair: 'long', scarf: id });
      expect(svg).toContain(first(head.scarf.front).d);
      for (const { d } of hair) expect(svg).not.toContain(d);
      return svg;
    });
    expect(new Set(drawn).size).toBe(SCARVES.length);
  });

  it('draws a posed arm in the sleeve worn, in place of the bare arm and its sleeve', () => {
    const coat: Piece = {
      places: { cloth: { color: '#102030' }, wear_trim: { color: '#405060' } },
      front: {
        armL: [shape('M1 1L2 2z'), shape('M2 2L3 3z', 'wear_trim')],
        armR: [shape('M3 3L4 4z'), shape('M5 5L6 6z', 'wear_trim')],
      },
      back: {},
    };
    const held: Piece = {
      pose: ['armR'],
      places: { shirt: { color: '#ffffff' }, cuff: { color: '#ffffff' } },
      front: {
        under: [shape('M11 11L12 12z', 'shirt')],
        armR: [shape('M7 7L8 8z', 'shirt'), shape('M9 9L10 10z', 'cuff')],
      },
      back: {},
    };
    const svg = paint({ gear: { torso: 'robe', hand: 'lamp' } }, {}, { robe: coat, lamp: held });
    expect(svg).toContain('d="M7 7L8 8z" fill="#102030"');
    expect(svg).toContain('d="M9 9L10 10z" fill="#405060"');
    // No bare right arm and no coat sleeve on it, and it doesn't swing; the left arm is as ever.
    expect(svg).not.toContain(first(average.armR.front.shapes).d);
    expect(svg).not.toContain('M3 3L4 4z');
    expect(svg).not.toContain('data-part="armR"');
    expect(svg).toContain('M1 1L2 2z');
    // The Market's picture of the thing has no arm on it.
    const thing = paintThing(DEFAULT_LOOK, 'lamp', held);
    expect(thing).toContain('M11 11L12 12z');
    expect(thing).not.toContain('M7 7L8 8z');
  });

  it('shows a thing from behind when its piece says so, as the field radio does', () => {
    const radio: Piece = {
      thing: 'back',
      places,
      front: { far: [shape('M21 21L22 22z')] },
      back: { over: [shape('M23 23L24 24z')] },
    };
    const thing = paintThing(DEFAULT_LOOK, 'radio', radio);
    expect(thing).toContain('M23 23L24 24z');
    expect(thing).not.toContain('M21 21L22 22z');
  });

  it('paints what a hand holds up apart from the rest, for the square (#1955)', () => {
    const held: Piece = {
      places,
      front: { under: [shape('M31 31L32 32z')], armR: [shape('M33 33L34 34z')] },
      back: {},
    };
    const draw = (aloft?: boolean) => paint({ gear: { hand: 'lamp' } }, { aloft }, { lamp: held });
    expect(draw()).toContain('M31 31L32 32z');
    expect(draw(true)).toContain('M31 31L32 32z');
    expect(draw(true)).not.toContain('M33 33L34 34z');
    expect(draw(true)).not.toContain(first(average.armL.front.shapes).d);
    expect(draw(true)).not.toContain('figure-shadow');
    expect(draw(false)).toContain('M33 33L34 34z');
    expect(draw(false)).not.toContain('M31 31L32 32z');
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
    // A face can be anywhere, so it never takes the page down with unsaved work (staleTab.ts).
    expect(reloadIfStale).not.toHaveBeenCalled();
    await store.load(shapesOf(look));
    expect(oud).toHaveBeenCalledTimes(2);
    logged.mockRestore();
  });

  it('asks the server again for a shape it answered badly, and only once when it has it', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked = vi.fn((url: string) =>
      Promise.resolve(
        asked.mock.calls.length === 1
          ? new Response('Not found', { status: 404 })
          : new Response(JSON.stringify({ url })),
      ),
    );
    vi.stubGlobal('fetch', asked);
    await shapes.load(['staff']);
    expect(shapes.ready(['staff'])).toBe(false);
    await Promise.all([shapes.load(['staff']), shapes.load(['staff'])]);
    await shapes.load(['staff']);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(asked.mock.calls[1]?.[0]).toMatch(/pieces\/staff[^/]*\.json$/);
    expect(shapes.ready(['staff'])).toBe(true);
    vi.unstubAllGlobals();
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

  it('widens a self-sized full figure under a parasol, in the same shape (#1955)', () => {
    const box = (props: object, gear: Look['gear']) =>
      /viewBox="([^"]+)"/.exec(
        renderToStaticMarkup(createElement(Avatar, { look: { ...look, gear }, ...props })),
      )?.[1];
    const tall = box({}, { hand: 'parasol' }) ?? '';
    const [x = 0, y = 0, w = 0, h = 0] = tall.split(' ').map(Number);
    // The canopy from the front reaches x = 269 and y = -47.
    expect([x <= 0, y <= -47, x + w >= 269]).toEqual([true, true, true]);
    expect(w / h).toBeCloseTo(200 / 330, 3);
    // Nobody else's figure moves: not without it, nor where a size is given.
    expect(box({}, { hand: 'lamp' })).toBe('0 0 200 330');
    expect(box({ width: 100, height: 165 }, { hand: 'parasol' })).toBe('0 0 200 330');
  });

  it('keeps an empty box of the final size, then paints the next figure at once', async () => {
    const draw = () => renderToStaticMarkup(createElement(Avatar, { look: DEFAULT_LOOK }));
    const empty = draw();
    expect(empty).toMatch(/^<svg [^>]*viewBox="0 0 200 330"[^>]*><\/svg>$/);
    // The server, answering from the repo.
    vi.stubGlobal('fetch', (url: string) => {
      const part = url.includes('/head.') ? head : url.includes('/average.') ? average : undefined;
      return Promise.resolve(new Response(JSON.stringify(part ?? { places, front: {}, back: {} })));
    });
    await shapes.load(shapesOf(DEFAULT_LOOK));
    vi.unstubAllGlobals();
    whole(draw());
    expect(draw()).not.toBe(empty);
  });
});
