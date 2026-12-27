import { describe, expect, it } from 'vitest';
import {
  AVATAR_SPOT,
  SQUARE,
  FRIEND_SCALE,
  FRIEND_SPOTS,
  NOUR_SPOT,
  placeAt,
  WIDE_FRIEND_SPOTS,
  computerSeats,
  SHORT_FRIEND_SPOTS,
  SMALL_FRIEND_SPOTS,
  STRIP_FRIEND_SPOTS,
  nameScale,
  SIGN_SPOTS,
  UPRIGHT_SIGN_SPOTS,
  markScale,
  signScale,
  START_X,
  stepBack,
  TALL_BOX,
  TINY,
  UPRIGHT_SHOWN,
  WIDE_BOX,
  WIDE_SHOWN,
  wideFit,
  wordScale,
} from './layout.ts';

describe('the camera further back on a computer and a phone on its side (#1472)', () => {
  const sizes = [
    [640, 360],
    [640, 400],
    [844, 390],
    [900, 600],
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
    [2560, 1080],
    [3440, 1440],
  ] as const;
  // The circle, and every place’s way in, in stage coordinates.
  const places: [number, number][] = [
    [1010, 858],
    ...Object.values(SQUARE.places).map((p) => p.path.at(-1) as [number, number]),
  ];

  it.each(sizes)('at %i × %i the picture fills the window, the places in it', (width, height) => {
    const { scale, x, y } = wideFit(width, height);
    const [bx = 0, by = 0, bw = 0, bh = 0] = WIDE_BOX;
    expect(x + bx * scale).toBeLessThanOrEqual(0.001);
    expect(x + (bx + bw) * scale).toBeGreaterThanOrEqual(width - 0.001);
    expect(y + by * scale).toBeLessThanOrEqual(0.001);
    expect(y + (by + bh) * scale).toBeGreaterThanOrEqual(height - 0.001);
    expect(width / scale).toBeCloseTo(WIDE_SHOWN);
    for (const [px, py] of places) {
      expect(x + px * scale).toBeGreaterThan(0);
      expect(x + px * scale).toBeLessThan(width);
      expect(y + py * scale).toBeGreaterThan(0);
      expect(y + py * scale).toBeLessThan(height);
    }
  });

  it('shows a quarter more than the window used to, or better', () => {
    // Before: the 1920 wide stage on 16:9, and 1728 of it at 16:10.
    expect(1280 / wideFit(1280, 720).scale / 1920).toBeGreaterThanOrEqual(1.25);
    expect(1440 / wideFit(1440, 900).scale / 1728).toBeGreaterThanOrEqual(1.25);
  });

  it('keeps every friend’s name over the Next bar, which takes 110 px at most', () => {
    for (const [width, height] of sizes.filter(([, h]) => h > 500)) {
      const { scale, y } = wideFit(width, height);
      const tall = 26 * nameScale(scale);
      const lowest = Math.max(...WIDE_FRIEND_SPOTS.map((s) => s.feetY)) + 5 + tall;
      expect(y + lowest * scale).toBeLessThanOrEqual(height - 110);
    }
  });
});

describe('placeAt', () => {
  it('finds a place with or without a trailing slash (review, 2026-11-15)', () => {
    expect(placeAt('/market')).toBe('market');
    expect(placeAt('/market/')).toBe('market');
    expect(placeAt('/')).toBeUndefined();
    expect(placeAt('/nowhere')).toBeUndefined();
  });
});

describe('the walk to a door (task 4.6)', () => {
  it('goes part of the way toward the door at the path’s end, up or down, never far', async () => {
    const { stepToward, AVATAR_SPOT, SQUARE } = await import('./layout.ts');
    const { x, feetY } = AVATAR_SPOT;
    // A door below the compass is walked down to (the Notice Board's, on the picture).
    expect(
      stepToward([
        [x, feetY],
        [x - 50, feetY + 100],
      ]),
    ).toEqual({ dx: -20, dy: 40 });
    const board = stepToward(SQUARE.places.board.path);
    expect(board.dx).toBeLessThan(0);
    expect(board.dy).toBeGreaterThan(0);
    expect(Math.hypot(board.dx, board.dy)).toBeLessThanOrEqual(240);
    expect(
      stepToward([
        [x, feetY],
        [x - 50, feetY - 100],
      ]),
    ).toEqual({ dx: -20, dy: -40 });
    expect(stepToward([])).toEqual({ dx: 0, dy: 0 });
  });
});

describe('where friends stand on a computer', () => {
  type Box = { left: number; right: number; top: number; bottom: number };
  const box = (x: number, width: number, top: number, bottom: number): Box => ({
    left: x - width / 2,
    right: x + width / 2,
    top,
    bottom,
  });
  const meet = (a: Box, b: Box) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  // In the picture’s units: a name of 12 letters under the boots, and the figure as painted.
  // Built inside each test, so that on code without the table a test fails on its own expect.
  const names = () => WIDE_FRIEND_SPOTS.map((s) => box(s.x, 122, s.feetY + 4, s.feetY + 35));
  const figures = () => WIDE_FRIEND_SPOTS.map((s) => box(s.x, 70, s.feetY - 135, s.feetY));

  it('has a spot for each friend', () => {
    expect(WIDE_FRIEND_SPOTS).toHaveLength(FRIEND_SPOTS.length);
  });

  it('keeps every name clear of the others, of you, of Nour and of whoever is painted later', () => {
    const you = box(AVATAR_SPOT.x, 70, AVATAR_SPOT.feetY - 155, AVATAR_SPOT.feetY);
    const nour = box(NOUR_SPOT.x, 70, NOUR_SPOT.feetY - 145, NOUR_SPOT.feetY);
    const hidden = names().flatMap((name, i, all) =>
      [...all.slice(i + 1), ...figures().slice(i + 1), you, nour]
        .filter((other) => meet(name, other))
        .map(() => i),
    );
    expect(hidden).toEqual([]);
  });

  it('seats four of their own where a name is taller than the rows are apart (#1472)', () => {
    expect(computerSeats(wideFit(700, 560).scale)).toEqual(SMALL_FRIEND_SPOTS);
    expect(computerSeats(wideFit(900, 600).scale)).toEqual(WIDE_FRIEND_SPOTS);
    // With large browser text, the back row of four: clear of the taller bar (#1478).
    expect(computerSeats(wideFit(700, 560).scale, false)).toEqual(WIDE_FRIEND_SPOTS.slice(4));
    expect(computerSeats(wideFit(900, 600).scale, false)).toEqual(WIDE_FRIEND_SPOTS);
  });

  it('seats four on a sideways phone, two each side of you', () => {
    expect(SHORT_FRIEND_SPOTS).toHaveLength(4);
    const spots = SHORT_FRIEND_SPOTS ?? [];
    expect(spots.filter((s) => s.x < AVATAR_SPOT.x)).toHaveLength(2);
  });

  // The widest a name gets (city.css) and its height in the smallest window of each kind.
  it.each([
    ['sideways', SHORT_FRIEND_SPOTS, 208, 72],
    ['a very wide, low window', STRIP_FRIEND_SPOTS, 208, 45],
    ['a small computer window', SMALL_FRIEND_SPOTS, 248, 63],
  ])('%s: no name lies on another, or on a face (#1478)', (_, spots, wide, high) => {
    const tags = spots.map((s) => box(s.x, wide, s.feetY - 1, s.feetY - 1 + high));
    const faces = spots.map((s) => box(s.x, 43, s.feetY - 144, s.feetY - 73));
    const hit = tags.flatMap((tag, i) =>
      [...tags.slice(i + 1), ...faces.filter((_, j) => j !== i)].filter((other) =>
        meet(tag, other),
      ),
    );
    expect(hit).toEqual([]);
  });
});

describe('the signs and names (#1011, docs/design/redrawn-v0/square-layout.md)', () => {
  it('grows a sign only to keep its name at 14 px, and a friend’s name to keep 11', () => {
    expect(signScale?.(1)).toBe(1);
    expect(27 * 0.3 * signScale(0.3)).toBeCloseTo(14);
    expect(nameScale(1)).toBe(1);
    expect(18 * 0.3 * nameScale(0.3)).toBeCloseTo(12);
  });

  it('keeps a computer’s words the size they were before the camera stood back (#1472)', () => {
    for (const [w, h, was] of [
      [1280, 720, 18],
      [1440, 900, 22.5],
      [1920, 1080, 27],
      [1024, 768, 17.55],
    ] as const) {
      const { scale } = wideFit(w, h);
      expect(27 * scale * signScale(scale, wordScale(w, h))).toBeCloseTo(was, 1);
      expect(18 * scale * nameScale(scale)).toBeGreaterThanOrEqual(11.99);
    }
  });

  it('grows the New mark only to keep it at 12 px on a sign', () => {
    expect(markScale(1)).toBe(1);
    expect(16 * 0.3 * signScale(0.3) * markScale(0.3)).toBeCloseTo(12);
  });

  it('holds the table’s anchors', () => {
    const at = (set: 'wide' | 'small') =>
      Object.fromEntries(
        Object.entries(SIGN_SPOTS?.[set] ?? {}).map(([id, s]) => [id, [s.x, s.y, s.mid, s.foot]]),
      );
    const shared = { tower: [808, 648, 0, 0], caravanserai: [808, 650, 182, 0] };
    expect(at('wide')).toEqual({
      ...shared,
      arena: [608, 405, -63, undefined],
      house: [312, 880, 0, 0],
      board: [530, 985, 0, 0],
      market: [1715, 1025, 0, 0],
    });
    expect(at('small')).toEqual({
      ...shared,
      arena: [576, 405, -63, undefined],
      house: [203, 844, 0, 0],
      board: [495, 963, 0, 0],
      market: [1675, 1045, 0, 0],
    });
    expect(Object.values(UPRIGHT_SIGN_SPOTS).map((s) => [s.mid, s.foot])).toEqual(
      Array(6).fill([0, 0]),
    );
  });

  it('seats the upright friends apart, names clear of each other', () => {
    expect(FRIEND_SPOTS).toHaveLength(8);
    for (const [i, a] of FRIEND_SPOTS.entries()) {
      // A name up to 230 wide (city.css) and about 75 high under the boots.
      for (const b of FRIEND_SPOTS.slice(i + 1))
        expect(Math.abs(a.x - b.x) >= 230 || Math.abs(a.feetY - b.feetY) >= 200).toBe(true);
    }
  });

  // Each sign's width and height as the app draws it, in stage pixels (measured in Chromium).
  const SIZES = {
    arena: [146, 124],
    tower: [175, 124],
    caravanserai: [172, 145],
    board: [177, 124],
    house: [158, 124],
    market: [115, 124],
  } as const;
  const UPRIGHT = [
    [320, 568],
    [360, 640],
    [360, 800],
    [390, 844],
    [412, 839],
    [412, 915],
    [430, 932],
    [768, 1024],
  ];
  const SIDEWAYS = [
    [320, 256],
    [500, 300],
    [512, 288],
    [568, 320],
    [640, 360],
    [667, 320],
    [740, 300],
    [844, 340],
    [844, 390],
    [863, 360],
    [932, 430],
  ];
  const COMPUTER = [
    [900, 600],
    [900, 700],
    [960, 540],
    [1024, 768],
    [1280, 500],
    [1280, 720],
    [1280, 800],
    [1366, 768],
    [1440, 900],
    [1920, 600],
    [1920, 1080],
    [2560, 1080],
    [3440, 1440],
    [5120, 1440],
  ];
  const windows = [
    // Upright, the view is the window less the bar and the dock.
    ...UPRIGHT.map(([w = 0, h = 0]) => ({
      w,
      h,
      // Worked out in the test: a call here would stop the whole file on code without it.
      scale: undefined,
      mode: 'upright',
    })),
    ...SIDEWAYS.map(([w = 0, h = 0]) => ({
      w,
      h,
      mode: 'sideways',
    })),
    ...COMPUTER.map(([w = 0, h = 0]) => ({
      w,
      h,
      mode: h <= 500 ? 'sideways' : 'computer',
    })),
  ];
  type Box = { what: string; left: number; right: number; top: number; bottom: number };
  const meet = (a: Box, b: Box) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  /** A face in the drawing of a figure 200 × 330 with its feet at 300, at `size`. */
  const figure = (what: string, x: number, feetY: number, size: number): Box => ({
    what,
    left: x - 40 * size,
    right: x + 40 * size,
    top: feetY - 267 * size,
    bottom: feetY - 135 * size,
  });

  it.each(windows)('at $w × $h no sign meets another, or a face', ({ w, h, mode }) => {
    const scale =
      mode === 'upright' ? stepBack(w, h - 140, UPRIGHT_SHOWN).scale : wideFit(w, h).scale;
    const k = signScale(scale, mode === 'upright' ? scale : wordScale(w, h));
    const set =
      mode === 'upright' ? UPRIGHT_SIGN_SPOTS : SIGN_SPOTS[mode === 'computer' ? 'wide' : 'small'];
    // A sign is three boxes: its badge, its board and its post. Tiny ones are the badge alone,
    // and the Notice Board’s is moved down (city.css).
    const tiny = k > (mode === 'upright' ? 2.5 : 2.3);
    const signs = Object.entries(SIZES).map(([id, [width, height]]) => {
      const { x, y, mid, foot } = set[id as keyof typeof SIZES];
      const top = foot === undefined ? y : y + (foot - height) * k;
      const part = (wide: number, from: number, to: number): Box => ({
        what: id,
        left: x + (mid - wide / 2) * k,
        right: x + (mid + wide / 2) * k,
        top: top + from * k,
        bottom: top + to * k,
      });
      const down = id === 'board' ? 27 : id === 'arena' ? 30 : id === 'house' ? -25 : 0;
      const aside = (id === 'arena' ? 56 : id === 'board' ? -72 : id === 'house' ? 9 : 0) * k;
      const badge = () => {
        const at = part(54, down, down + 54);
        return { ...at, left: at.left + aside, right: at.right + aside };
      };
      return tiny
        ? [badge()]
        : [part(54, 0, 54), part(width, 45, height - 32), part(10, height - 32, height)];
    });
    const seats =
      mode === 'upright'
        ? FRIEND_SPOTS
        : mode === 'sideways'
          ? SHORT_FRIEND_SPOTS
          : computerSeats(scale);
    const faces = [
      figure('you', AVATAR_SPOT.x, AVATAR_SPOT.feetY, AVATAR_SPOT.scale),
      figure('Nour', NOUR_SPOT.x, NOUR_SPOT.feetY, NOUR_SPOT.scale),
      ...seats.map((s, i) => figure(`friend ${i}`, s.x, s.feetY, FRIEND_SCALE)),
    ];
    const hits = (sign: Box[], o: Box) => sign.filter((part) => meet(part, o));
    const met = signs.flatMap((sign, i) =>
      [...signs.slice(i + 1).flat(), ...faces].flatMap((o) =>
        hits(sign, o).map((part) => `${part.what}/${o.what}`),
      ),
    );
    expect(met).toEqual([]);
  });
});

describe('a wide, low window, and a phone on its side (#1472)', () => {
  it.each([
    [1920, 600],
    [5120, 1440],
    [3440, 1440],
  ])('at %i × %i the lowest signs stand in the window, and the Arena too', (w, h) => {
    const { scale, y } = wideFit(w, h);
    // A post’s foot is at its anchor; the Arena hangs from its own.
    for (const id of ['market', 'board'] as const) {
      expect(y + SIGN_SPOTS.wide[id].y * scale).toBeLessThanOrEqual(h);
    }
    expect(y + SIGN_SPOTS.wide.arena.y * scale).toBeGreaterThanOrEqual(0);
  });

  it('no friend on a phone on its side stands in front of you', () => {
    for (const spot of [...SHORT_FRIEND_SPOTS, ...STRIP_FRIEND_SPOTS]) {
      expect(Math.abs(spot.x - AVATAR_SPOT.x)).toBeGreaterThanOrEqual(90);
    }
  });
});

describe('the camera further back on an upright phone (#1472)', () => {
  const [bx, by, bw, bh] = [0, -1250, 1920, 3200];
  const sizes = [
    [320, 429],
    [344, 742],
    [360, 500],
    [390, 705],
    [430, 790],
    [768, 885],
    [899, 1400],
    // Too tall for the picture at this width: it grows just enough.
    [200, 1200],
  ] as const;

  it.each(sizes)('shows no edge of the picture at %i × %i', (width, height) => {
    const { scale, x, y } = stepBack(width, height, UPRIGHT_SHOWN, [bx, by, bw, bh]);
    expect(x + bx * scale).toBeLessThanOrEqual(0.001);
    expect(x + (bx + bw) * scale).toBeGreaterThanOrEqual(width - 0.001);
    expect(y + by * scale).toBeLessThanOrEqual(0.001);
    expect(y + (by + bh) * scale).toBeGreaterThanOrEqual(height - 0.001);
    expect(width / scale).toBeLessThanOrEqual(UPRIGHT_SHOWN + 0.001);
  });

  it('shows the named width on phones, with the compass below the middle', () => {
    const { scale, y } = stepBack(390, 600, UPRIGHT_SHOWN);
    expect(390 / scale).toBeCloseTo(UPRIGHT_SHOWN);
    expect((y + AVATAR_SPOT.feetY * scale) / 600).toBeCloseTo(0.62);
    // Every sign keeps its name at 320 px: none is a badge alone.
    expect(signScale(stepBack(320, 429, UPRIGHT_SHOWN).scale)).toBeLessThan(TINY);
  });

  it('slides down under large text only where the signs don’t fit', () => {
    // 320 × 296: what 200% text leaves of a 320 × 568 phone.
    expect(stepBack(320, 296, UPRIGHT_SHOWN).more ?? 0).toBe(0);
    const { scale, y, more } = stepBack(320, 296, UPRIGHT_SHOWN, TALL_BOX, undefined, true);
    expect(more).toBeGreaterThan(0);
    // The highest sign under the top boards; slid to the end, the lowest at the foot.
    // On so narrow a phone it is the Caravanserai’s sign, 77 px over its anchor.
    expect(y + 630 * scale - 77).toBeCloseTo(96);
    expect(y - more + 1365 * scale).toBeCloseTo(296);
    expect(stepBack(390, 700, UPRIGHT_SHOWN, TALL_BOX, undefined, true).more).toBe(0);
    // Taller top boards (#1414): the view slides that much further, so the highest sign clears them.
    const tall = stepBack(320, 296, UPRIGHT_SHOWN, TALL_BOX, undefined, true, 120);
    expect(tall.more - more).toBeCloseTo(24);
    expect(tall.y - y).toBeCloseTo(24);
  });

  it('puts no sign under taller top boards where all of them fit (#1414)', () => {
    // 320 × 640 at 200% text: the view is 368 px, the boards reach 124, and nothing slides.
    for (const height of [368, 420, 500]) {
      const { scale, y, more } = stepBack(
        320,
        height,
        UPRIGHT_SHOWN,
        TALL_BOX,
        undefined,
        true,
        124,
      );
      expect(y + 630 * scale - 77).toBeGreaterThanOrEqual(124 - 0.001);
      if (height > 368) expect(more).toBe(0);
    }
    // At the app’s own text size nothing moves, however tall the boards.
    expect(stepBack(320, 500, UPRIGHT_SHOWN, TALL_BOX, undefined, false, 124).y).toBe(
      stepBack(320, 500, UPRIGHT_SHOWN).y,
    );
  });

  it('brings the Arena’s “New” out from under the top boards while it is worn (#1700)', () => {
    const at = (marked: boolean) =>
      stepBack(320, 296, UPRIGHT_SHOWN, TALL_BOX, undefined, true, 96, marked);
    const { scale, y, more } = at(true);
    // The mark’s top, 78 px over the Arena sign’s anchor, which is higher than any sign.
    expect(y + UPRIGHT_SIGN_SPOTS.arena.y * scale - 78).toBeCloseTo(96);
    expect(more).toBeGreaterThan(at(false).more);
    // At the app’s own text size the mark moves nothing.
    expect(stepBack(320, 500, UPRIGHT_SHOWN, TALL_BOX, undefined, false, 96, true).y).toBe(
      stepBack(320, 500, UPRIGHT_SHOWN).y,
    );
  });

  it('opens with every sign’s place in the view', () => {
    for (const { x } of Object.values(UPRIGHT_SIGN_SPOTS))
      expect(Math.abs(x - START_X)).toBeLessThan(UPRIGHT_SHOWN / 2);
  });
});
