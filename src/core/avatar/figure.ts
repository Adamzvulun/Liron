import index from './parts/index.json' with { type: 'json' };
import { DYES, HAIR_COLOURS, SCARVES, SKINS, type HAIRS, type Look, type SlotId } from './looks.ts';

// Stacks the parts art/people/ wrote into one traveler, as SVG markup (#1054): flat shapes in the
// look's colors, no ids, gradients or filters. The shapes are handed in (shapes.ts loads them).
// The markup is made of our own files and validated look values, so it is safe to inject.

export interface Shape {
  place: string;
  light: number;
  line: number;
  d: string;
  open?: boolean;
}
type Point = number[];
interface Limb {
  turn: Point;
  shapes: Shape[];
}
type LegName = 'legL' | 'legR';
export type LimbName = LegName | 'armL' | 'armR';
export type Side = 'front' | 'back';
type BySide<T> = Record<Side, T>;

/** parts/{slim,average,broad}.json */
export type Body = Record<LimbName, BySide<Limb>> & {
  body: BySide<Shape[]>;
  sit: Record<LegName, Shape[]> & { move: Point };
};
/** parts/head.json */
export interface Head {
  turn: BySide<Point>;
  skull: BySide<Shape[]>;
  faces: Record<string, BySide<Shape[]>>;
  hairs: Record<string, BySide<Shape[]> & { behind?: Shape[] }>;
  beards: Record<string, BySide<Shape[]>>;
  scarf: BySide<Shape[]>;
}
/** parts/pole.json, by build */
export type Pole = Record<Look['build'], { pole: Shape[]; armL: Limb }>;

type HairId = (typeof HAIRS)[number]['id'];
type Place = { color?: string; of?: string; tint?: number; over?: string; mix?: number };

/**
 * A piece's shapes by part, drawn over that part's own and turning with it. Besides the body's
 * parts: `far` behind the whole figure, `under` and `over` just before and after the body, `top`
 * over the head.
 */
type Layers = Partial<Record<string, Shape[]>>;
interface Views {
  front: Layers;
  back: Layers;
  /** Parts that look different sitting, drawn where they are; the rest are `front`'s, moved. */
  sit?: Layers;
}
/** pieces/<gear id>.json: one shape for every build, or one a build. */
export type Piece = {
  places?: Record<string, Place>;
  /** Hand gear: the arms it draws itself, raised or bent, in place of the bare arm and its sleeve. */
  pose?: LimbName[];
  /** On its own (the Market), seen from behind: what it is shows there (the radio's dial). */
  thing?: 'back';
  /** A hat: the hair worn under it, by the hair worn; one that isn't listed stays as it is. */
  hair?: Partial<Record<HairId, HairId>>;
  /** The bare figure's shapes this piece hides whole (art/people/pieces/_covers.py): by their place in each list. */
  covers?: Partial<Record<Look['build'], Partial<Record<Side | 'sit', Record<string, number[]>>>>>;
} & (Views | Record<Look['build'], Views>);

export interface FigureShapes {
  body: Body;
  head: Head;
  pole?: Pole | undefined;
  /** By gear id; a piece that isn't here isn't drawn. */
  pieces: Partial<Record<string, Piece>>;
}

export interface FigureOptions {
  side?: Side;
  /** Mirrored: the other two of the four directions. */
  flip?: boolean;
  shadow?: boolean;
  /** Nour's lantern on its pole, in place of hand gear; seen from the front. */
  pole?: boolean;
  pet?: boolean;
  /** Seen from the front. */
  sit?: boolean;
  /** The square paints what is held up apart, to lay it under everyone (#1955): `true` is only
   * the hand gear's layers off the limbs, `false` all but those; left out, everything. */
  aloft?: boolean | undefined;
  /** Degrees each limb, or the head, is turned on its own point. */
  turns?: Partial<Record<LimbName | 'head', number>>;
}

/** Back to front, as art/people/parts.py has it, with the four layers only pieces use. */
export const layersOf = (view: keyof typeof index.order) => [
  'far',
  ...index.order[view].flatMap((n) => (n === 'body' ? ['under', n, 'over'] : [n])),
  'top',
];

/** What is worn goes on in this order. */
const SLOTS: readonly SlotId[] = ['legs', 'feet', 'torso', 'back', 'hand', 'head', 'pet'];

/** The data's `0,0` (the ground between the feet) in the avatar's 200×320 box, and its scale. */
const STAND = 'translate(100 300) scale(.7)';

/** A pet's place beside the person, in the data's pixels: it is modeled at `0,0` like them. */
const PET_BESIDE = 100;

const INK = index.places.ink.color;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) =>
  `#${c.map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: string, b: string, t: number) => {
  const to = rgb(b);
  return hex(rgb(a).map((v, i) => v + ((to[i] ?? v) - v) * t));
};

/** How far each skin is from its mid tone to its light one: the darker, the lighter, so that eyes and mouth still show. */
const SKIN_LIFT = { porcelain: 0, sand: 0, olive: 0, bronze: 0.4, umber: 0.8, ebony: 1 } as const;

const DEEP_MOUTH = '#120403';

function colors(look: Look, places: Record<string, Place>) {
  const skin = SKINS.find((s) => s.id === look.skin) ?? SKINS[1];
  const hair = HAIR_COLOURS.find((h) => h.id === look.hairColour) ?? HAIR_COLOURS[1];
  const scarf = SCARVES.find((s) => s.id === look.scarf) ?? SCARVES[0];
  const own: Record<string, string | undefined> = {
    skin: mix(skin.mid, skin.light, SKIN_LIFT[skin.id]),
    hair: mix(hair.light, hair.dark, 0.5),
    scarf: mix(scarf.dark, scarf.light, 0.65),
    dye: DYES.find((d) => d.id === look.dye)?.mid,
    // A darker mouth on darker skin, or it is lost in it; the lighter skins keep the model's own.
    mouth: SKIN_LIFT[skin.id]
      ? mix(index.places.mouth.color, DEEP_MOUTH, SKIN_LIFT[skin.id])
      : undefined,
  };
  const color = (name: string): string => {
    const place = places[name];
    if (!place) return INK;
    let c = (place.of && own[place.of]) || place.color || INK;
    const { tint } = place;
    if (tint) c = hex(rgb(c).map((v) => v * tint));
    return place.over ? mix(color(place.over), c, place.mix ?? 1) : c;
  };
  return (name: string, light: number) => {
    const by = index.lights[light] ?? [1, 1, 1];
    return hex(rgb(color(name)).map((v, i) => v * (by[i] ?? 1)));
  };
}

const isShared = (piece: Piece): piece is Piece & Views => 'front' in piece;
const viewsOf = (piece: Piece, build: Look['build']) => (isShared(piece) ? piece : piece[build]);

const painter = (look: Look, places: Record<string, Place> = {}) => {
  const color = colors(look, { ...index.places, ...places } as Record<string, Place>);
  return (shapes: Shape[] = []) =>
    shapes
      .map((s) => {
        const fill = s.open ? 'none' : color(s.place, s.light);
        const ink = s.open ? color(s.place, s.light) : INK;
        const line = s.line ? ` stroke="${ink}" stroke-width="${s.line}"` : '';
        return `<path d="${s.d}" fill="${fill}"${line}/>`;
      })
      .join('');
};

/** Art in the data's pixels, stood in the avatar's box. */
const stand = (art: string, flip: boolean) =>
  `<g transform="${STAND}" stroke-linejoin="round" stroke-linecap="round">${flip ? `<g transform="scale(-1 1)">${art}</g>` : art}</g>`;

/**
 * Which side of the screen the pet stands on: 1 is the viewer's right. It takes the empty hand's
 * side, so it never covers what is held: most things are held on the right, a staff and flags on
 * the left, and from the back the hands change sides.
 */
export function petSide(
  held: Piece | undefined,
  build: Look['build'],
  side: Side = 'front',
): 1 | -1 {
  if (!held) return 1;
  const empty = viewsOf(held, build).front.armR ? -1 : 1;
  return side === 'back' ? (-empty as 1 | -1) : empty;
}

/** A piece's shapes in one layer, under its gear id, so the page can tell what is worn. */
const wear = (id: string, art: string, move = '') => `<g data-wear="${id}"${move}>${art}</g>`;

/** A pet on its own, where the person would stand (Your House walks it apart), or ''. */
export function paintPet(
  look: Look,
  piece: Piece | undefined,
  { side = 'front', flip = false }: Pick<FigureOptions, 'side' | 'flip'> = {},
): string {
  if (!piece) return '';
  const art = painter(look, piece.places)(viewsOf(piece, look.build)[side].top);
  return art && stand(wear(look.gear.pet ?? '', art), flip);
}

/** The inside of a shoe with no foot in it. */
const LINING = '#6A3C1C';

/** A worn piece on its own, with no body: from the front (or as `thing` says), average build (#1045).
 * In the data's pixels, not stood in the avatar's box; '' if it draws nothing. */
export function paintThing(look: Look, id: string, piece: Piece): string {
  // Where a piece shows the wearer (a sandal, a slipper), a thing shows its inside.
  const paint = painter(look, { ...piece.places, skin: { color: LINING } });
  const side = piece.thing ?? 'front';
  const view = viewsOf(piece, 'average')[side];
  const art = layersOf(side)
    .filter((name) => !piece.pose?.includes(name as LimbName))
    .map((name) => paint(view[name]))
    .join('');
  return art && `<g stroke-linejoin="round" stroke-linecap="round">${wear(id, art)}</g>`;
}

export function paintFigure(
  look: Look,
  { body, head, pole: poles, pieces }: FigureShapes,
  {
    side = 'front',
    flip = false,
    shadow = true,
    pole = false,
    pet = true,
    sit = false,
    turns = {},
    aloft,
  }: FigureOptions = {},
): string {
  const sitting = sit && side === 'front';
  const held = pole && side === 'front' && !sitting ? poles?.[look.build] : undefined;

  const worn = SLOTS.flatMap((slot) => {
    const id = look.gear[slot];
    const piece = id ? pieces[id] : undefined;
    if (!id || !piece || (slot === 'pet' && !pet) || (slot === 'hand' && pole)) return [];
    const covers = piece.covers?.[look.build]?.[sitting ? 'sit' : side];
    const views = viewsOf(piece, look.build);
    return [{ id, slot, views, covers, paint: painter(look, piece.places) }];
  });
  // What a worn piece hides whole isn't drawn at all.
  const bare = (key: string, shapes: Shape[] = []) => {
    const gone = new Set(worn.flatMap((w) => w.covers?.[key] ?? []));
    return gone.size ? shapes.filter((_, i) => !gone.has(i)) : shapes;
  };
  const beside = petSide(
    worn.find((w) => w.slot === 'hand') && pieces[look.gear.hand ?? ''],
    look.build,
    side,
  );

  // Each piece in its own colors, so two that name a color alike don't change each other's.
  const paint = painter(look);

  const hat = look.gear.head ? pieces[look.gear.head] : undefined;
  const hair = hat?.hair?.[look.hair] ?? look.hair;
  const onHead = look.scarf ? head.scarf : head.hairs[hair];
  const posed: string[] = worn.some((w) => w.slot === 'hand')
    ? (pieces[look.gear.hand ?? '']?.pose ?? [])
    : [];
  const base: Partial<Record<string, Shape[]>> = {
    behind: !look.scarf && side === 'front' ? head.hairs[hair]?.behind : undefined,
    body: bare('body', body.body[side]),
    head: [
      ...bare('skull', head.skull[side]),
      ...bare(`beards.${look.beard}`, head.beards[look.beard]?.[side]),
      ...bare(`faces.${look.face}`, head.faces[look.face]?.[side]),
      ...bare(look.scarf ? 'scarf' : `hairs.${hair}`, onHead?.[side]),
    ],
    pole: held?.pole,
  };
  const points: Partial<Record<string, Point>> = { head: head.turn[side] };
  for (const limb of ['legL', 'legR', 'armL', 'armR'] as const) {
    const part = limb === 'armL' && held ? held.armL : body[limb][side];
    // The arm that holds the pole wears no piece, so nothing hides it.
    if (posed.includes(limb)) continue; // the hand gear's own arm: no bare one, and it doesn't swing
    base[limb] = held && limb === 'armL' ? part.shapes : bare(limb, part.shapes);
    points[limb] = part.turn;
  }
  if (sitting)
    Object.assign(base, { legL: bare('legL', body.sit.legL), legR: bare('legR', body.sit.legR) });

  // A pole's or a piece's own arm is drawn in a shirt; it takes the cloth and trim of the sleeve it
  // stands in for.
  const torso = look.gear.torso ? pieces[look.gear.torso] : undefined;
  const sleeve = torso && viewsOf(torso, look.build).front.armL;
  const cloth = sleeve?.find((s) => s.place !== 'ink' && !s.place.startsWith('wear_'))?.place;
  const trim = sleeve?.find((s) => s.place.startsWith('wear_'))?.place ?? cloth;
  const sleeves: Record<string, Place> =
    cloth && trim && torso?.places?.[cloth]
      ? { shirt: torso.places[cloth], cuff: torso.places[trim] ?? torso.places[cloth] }
      : {};
  const dressedArm = painter(look, sleeves);

  const [dx = 0, dy = 0] = body.sit.move;
  const layers = layersOf(sitting ? 'sit' : held ? 'pole' : side).map((name) => {
    const leg = name === 'legL' || name === 'legR';
    const moved = sitting && !leg;
    // The hanging arm's sleeves would be painted over the arm that holds the pole.
    const poleArm = !!held && name === 'armL';
    const limb = leg || name === 'armL' || name === 'armR';
    let art = aloft ? '' : (poleArm ? dressedArm : paint)(base[name]);
    for (const { id, slot, views, paint: plain } of poleArm ? [] : worn) {
      const arm = posed.includes(name);
      if (arm && slot !== 'hand') continue;
      if (aloft !== undefined && (slot === 'hand' && !limb) !== aloft) continue;
      const dress = arm ? painter(look, { ...pieces[id]?.places, ...sleeves }) : plain;
      const own = sitting ? views.sit?.[name] : undefined;
      // Sitting legs are another shape altogether: a standing one is never laid over them.
      const shapes = own ?? (sitting && leg ? undefined : views[side][name]);
      if (!shapes) continue;
      const drawn = dress(shapes);
      // What is drawn for sitting is already in its place; a pet stands on the ground beside you.
      const pet = slot === 'pet';
      const x = (pet ? beside * PET_BESIDE : 0) - (moved && (own || pet) ? dx : 0);
      const y = moved && (own || pet) ? -dy : 0;
      art += wear(id, drawn, x || y ? ` transform="translate(${x} ${y})"` : '');
    }
    if (!art) return '';
    const point = points[name];
    if (point) {
      const [px, py] = point;
      // Seen from behind, a part is on the other side, so the same turn goes the other way.
      const turn = (turns[name as LimbName | 'head'] ?? 0) * (side === 'back' ? -1 : 1);
      // Attributes, not styles (the site's `style-src` blocks those). The point stays on the part,
      // so the app can turn the inner group without painting again.
      art = `<g data-part="${name}" data-turn="${px} ${py}"><g transform="rotate(${turn} ${px} ${py})">${art}</g></g>`;
    }
    return moved ? `<g transform="translate(${dx} ${dy})">${art}</g>` : art;
  });

  // The ground's shadow: the sun is upper left, so it falls to the lower right.
  const ground =
    shadow && !aloft
      ? `<ellipse cx="34" cy="-6" rx="88" ry="13" fill="${INK}" opacity=".18" class="figure-shadow"/><ellipse cx="4" cy="4" rx="62" ry="12" fill="${INK}" opacity=".25" class="figure-shadow"/>`
      : '';
  return stand(ground + layers.join(''), flip);
}
