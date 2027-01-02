// Layouts the room must accept and refuse (task 7.2), shared with the database's tests (7.3) so
// the browser and save_home are held to the same cases. Each starts from the starter room.
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  STARTER,
  type Layout,
  type Placed,
  type Refusal,
} from './layout.ts';

const moved = (changes: Record<string, Partial<Placed>>): Layout => ({
  ...STARTER,
  pieces: STARTER.pieces.map((p) => ({ ...p, ...changes[p.id] }) as Placed),
});
const move = (id: string, change: Partial<Placed>): Layout => moved({ [id]: change });
const without = (id: string): Layout => ({
  ...STARTER,
  pieces: STARTER.pieces.filter((p) => p.id !== id),
});
const plus = (...pieces: Placed[]): Layout => ({
  ...STARTER,
  pieces: [...STARTER.pieces, ...pieces],
});

/** Extra pieces the cases below own, beside the starter set. */
export const EXTRA = [
  { id: 'home-chair', name: 'chair', place: 'floor', size: [1, 1], does: 'sit', line: 'A chair.' },
  { id: 'home-clock', name: 'clock', place: 'wall', size: [1, 1], does: 'look', line: 'A clock.' },
] as const;

/** The grand pieces (#1908), as content/core/home.json has them. */
export const GRAND_IDS = [
  'home-fountain',
  'home-canopy-bed',
  'home-divan',
  'home-pearl-cabinet',
  'home-lamp-tree',
  'home-screen',
  'home-lemon-tree',
  'home-loom',
];
export const GRAND = FURNITURE_PIECES.filter((p) => GRAND_IDS.includes(p.id));

const put = (id: string, col: number, row: number): Placed => ({
  id,
  at: [col, row],
  facing: 'right',
});

export const GOOD: { name: string; layout: Layout }[] = [
  { name: 'the starter room', layout: STARTER },
  { name: 'the chest moved to the middle', layout: move('home:chest', { at: [6, 1] }) },
  { name: 'a chair on the rug', layout: plus({ id: 'home-chair', at: [5, 2], facing: 'left' }) },
  // Turned (task 8.3): a chair facing the wall is the same chair on the same cell.
  { name: 'a chair turned away', layout: plus({ id: 'home-chair', at: [5, 2], facing: 'away' }) },
  { name: 'the bed turned', layout: move('home:bed', { facing: 'left' }) },
  {
    name: 'a clock where the picture was',
    layout: {
      ...STARTER,
      pieces: [...without('home:picture').pieces, { id: 'home-clock', slot: 0 }],
    },
  },
  {
    name: 'the picture and the letterbox swapped',
    layout: {
      ...STARTER,
      pieces: STARTER.pieces.map((p) =>
        p.id === 'home:picture'
          ? { ...p, slot: 2 }
          : p.id === 'home:letterbox'
            ? { ...p, slot: 0 }
            : p,
      ),
    },
  },
  { name: 'the picture stored', layout: without('home:picture') },
  // What hangs on a wall is used from the first free square straight out from it. Here the chest
  // is under the lantern, which is used from past it; the square below it down the back wall
  // is shut in, and doesn't matter.
  {
    name: 'the lantern on the left wall, used from past the chest',
    layout: {
      ...STARTER,
      pieces: [
        ...moved({
          'home:bed': { at: [5, 0] },
          'home:chest': { at: [0, 0] },
          'home:cupboard': { at: [0, 2] },
          'home:desk': { at: [2, 2] },
        }).pieces,
        { id: 'home-chair', at: [1, 3], facing: 'left' },
      ],
    },
  },
  {
    name: 'the shelf on the right wall, used from far out past the bed',
    layout: moved({
      'home:bed': { at: [9, 0] },
      'home:chest': { at: [9, 4] },
      'home:cupboard': { at: [11, 4] },
      'home:desk': { at: [3, 5] },
    }),
  },
  // Each grand piece on its own, its far side on the floor's last column and row.
  ...GRAND.map((g) => ({
    name: `the ${g.name} in the far corner`,
    layout: plus(put(g.id, 18 - g.size[0], 13 - g.size[1])),
  })),
];

export const BAD: { name: string; layout: Layout; refusal: Refusal }[] = [
  {
    name: 'a piece nobody owns',
    layout: plus({ id: 'home-throne', at: [5, 2], facing: 'left' }),
    refusal: { why: 'unknown', id: 'home-throne' },
  },
  {
    name: 'the same piece twice',
    layout: plus({ id: 'home:chest', at: [5, 4], facing: 'left' }),
    refusal: { why: 'twice', id: 'home:chest' },
  },
  {
    name: 'a floor piece hung on the wall',
    layout: {
      ...STARTER,
      pieces: [...without('home:chest').pieces, { id: 'home:chest', slot: 2 }],
    },
    refusal: { why: 'wrong-place', id: 'home:chest' },
  },
  {
    name: 'off the edge of the floor',
    layout: move('home:chest', { at: [17, 3] }),
    refusal: { why: 'off-floor', id: 'home:chest' },
  },
  {
    name: 'on top of the bed',
    layout: move('home:chest', { at: [1, 1] }),
    refusal: { why: 'overlap', id: 'home:chest', with: 'home:bed' },
  },
  {
    name: 'in the doorway',
    layout: plus({ id: 'home-chair', at: [0, 4], facing: 'left' }),
    refusal: { why: 'on-door', id: 'home-chair' },
  },
  {
    name: 'on a wall slot that is taken',
    layout: plus({ id: 'home-clock', slot: 1 }),
    refusal: { why: 'slot-taken', id: 'home-clock', with: 'home:lantern' },
  },
  {
    name: 'under the shelf, which takes three slots',
    layout: plus({ id: 'home-clock', slot: 5 }),
    refusal: { why: 'slot-taken', id: 'home-clock', with: 'home:shelf' },
  },
  {
    name: 'a shelf hung across the window',
    layout: move('home:shelf', { slot: 2 }),
    refusal: { why: 'slot', id: 'home:shelf' },
  },
  {
    name: 'the cupboard stored',
    layout: without('home:cupboard'),
    refusal: { why: 'panel-missing', does: 'wardrobe' },
  },
  {
    name: 'a chest and a chair that wall in the door',
    layout: {
      ...STARTER,
      pieces: [
        ...move('home:chest', { at: [0, 5] }).pieces,
        { id: 'home-chair', at: [1, 4], facing: 'left' },
      ],
    },
    refusal: { why: 'cut-off', id: 'home:desk' },
  },
  {
    // The square straight out from the lantern, past the bed, is shut in.
    name: 'the lantern on the left wall, cut off',
    layout: {
      ...STARTER,
      pieces: [
        ...moved({ 'home:chest': { at: [3, 2] }, 'home:desk': { at: [4, 1] } }).pieces,
        { id: 'home-chair', at: [3, 0], facing: 'left' },
      ],
    },
    refusal: { why: 'cut-off', id: 'home:lantern' },
  },
  {
    // The three squares straight out from the shelf are a pocket of their own.
    name: 'the shelf on the right wall, cut off',
    layout: {
      ...STARTER,
      pieces: [
        ...moved({
          'home:bed': { at: [9, 1] },
          'home:chest': { at: [13, 5] },
          'home:cupboard': { at: [12, 0] },
          'home:desk': { at: [3, 5] },
        }).pieces,
        { id: 'home-chair', at: [8, 0], facing: 'left' },
      ],
    },
    refusal: { why: 'cut-off', id: 'home:shelf' },
  },
  {
    name: 'a wallpaper nobody has',
    layout: { ...STARTER, wallpaper: 'gold-leaf' },
    refusal: { why: 'style' },
  },
  ...GRAND.flatMap((g) => [
    {
      name: `the ${g.name} one square off the floor`,
      layout: plus(put(g.id, 19 - g.size[0], 6)),
      refusal: { why: 'off-floor', id: g.id } as const,
    },
    {
      name: `the ${g.name} over the travel chest`,
      layout: plus(put(g.id, 9, 3)),
      refusal: { why: 'overlap', id: g.id, with: 'home:chest' } as const,
    },
  ]),
  ...GRAND.flatMap((g) => [
    {
      name: `the ${g.name} in the doorway`,
      layout: plus(put(g.id, 0, 4)),
      refusal: { why: 'on-door', id: g.id } as const,
    },
    {
      // The bed is over the door’s one side; the chair and the piece shut the other two.
      name: `the way from the door shut by a chair and the ${g.name}`,
      layout: plus(put('home-chair', 1, 4), put(g.id, 0, 5)),
      refusal: { why: 'cut-off', id: 'home:desk' } as const,
    },
  ]),
];

/** The roof (task 8.4, §16): furniture only, its own style, no panels; the hatch is the door. */
const onRoof = (...pieces: Placed[]): Layout => ({ ...ROOF_STARTER, pieces });

export const ROOF_GOOD: { name: string; layout: Layout }[] = [
  { name: 'the empty roof', layout: ROOF_STARTER },
  {
    name: 'a chair and a clock on the roof',
    layout: onRoof({ id: 'home-chair', at: [6, 2], facing: 'away' }, { id: 'home-clock', slot: 4 }),
  },
  ...GRAND.map((g) => ({ name: `the ${g.name} on the roof`, layout: onRoof(put(g.id, 6, 5)) })),
];

export const ROOF_BAD: { name: string; layout: Layout; refusal: Refusal }[] = [
  {
    name: 'the travel chest carried up to the roof',
    layout: onRoof({ id: 'home:chest', at: [6, 2], facing: 'left' }),
    refusal: { why: 'unknown', id: 'home:chest' },
  },
  {
    name: 'a chair on the hatch',
    layout: onRoof({ id: 'home-chair', at: [0, 4], facing: 'right' }),
    refusal: { why: 'on-door', id: 'home-chair' },
  },
  {
    name: 'the house’s plaster on the roof',
    layout: { ...ROOF_STARTER, wallpaper: 'plaster' },
    refusal: { why: 'style' },
  },
];
