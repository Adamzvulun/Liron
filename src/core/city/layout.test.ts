import { describe, expect, it } from 'vitest';
import {
  AVATAR_SPOT,
  FRIEND_SCALE,
  FRIEND_SPOTS,
  NOUR_SPOT,
  placeAt,
  stageFit,
  WIDE_FRIEND_SPOTS,
  SHORT_FRIEND_SPOTS,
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
} from './layout.ts';

const visible = (w: number, h: number) => {
  const { scale, x, y } = stageFit(w, h);
  return { scale, x, y, right: x + 1920 * scale, bottom: y + 1080 * scale };
};

describe('stageFit', () => {
  it('fits a 16:9 window exactly', () => {
    const v = visible(1920, 1080);
    expect([v.scale, v.x + 0, v.y + 0, v.right, v.bottom]).toEqual([1, 0, 0, 1920, 1080]);
  });

  it('fills a wider window, cutting mostly sky off the top', () => {
    const v = visible(1866, 935); // Adam's browser window
    expect(v.x).toBeCloseTo(0, 6);
    expect(v.right).toBeCloseTo(1866, 6);
    expect(v.y).toBeLessThan(0);
    expect(v.bottom).toBeGreaterThan(935);
    expect(-v.y).toBeGreaterThan(2 * (v.bottom - 935)); // more off the top than the bottom
  });

  it('fills a squarer window by trimming the sides a little', () => {
    const v = visible(1600, 1000);
    expect(v.y).toBeCloseTo(0, 6);
    expect(v.bottom).toBeCloseTo(1000, 6);
    expect(v.x).toBeCloseTo(-(v.right - 1600), 6); // the same off each side
  });

  it('never cuts more than 18% of an edge; beyond that it leaves room around', () => {
    const v = visible(1280, 1024); // 5:4
    expect((v.right - v.x - 1280) / (v.right - v.x)).toBeCloseTo(0.18, 6);
    expect(v.y).toBeGreaterThan(0);
    const wide = visible(3440, 1440); // ultrawide
    expect((wide.bottom - wide.y - 1440) / (wide.bottom - wide.y)).toBeCloseTo(0.18, 6);
    expect(wide.x).toBeGreaterThan(0);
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

  it('keeps every name above the Next bar, which starts no higher than 850', () => {
    expect(Math.max(...names().map((n) => n.bottom))).toBeLessThanOrEqual(850);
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

  it('seats four on a sideways phone: the back row, two each side of you', () => {
    expect(SHORT_FRIEND_SPOTS).toHaveLength(4);
    const spots = SHORT_FRIEND_SPOTS ?? [];
    expect(spots.filter((s) => s.x < AVATAR_SPOT.x)).toHaveLength(2);
    expect(spots.map((s) => s.feetY)).toEqual([770, 770, 770, 770]);
  });
});

describe('the signs and names (#1011, docs/design/redrawn-v0/square-layout.md)', () => {
  it('grows a sign only to keep its name at 14 px, and a friend’s name to keep 11', () => {
    expect(signScale?.(1)).toBe(1);
    expect(27 * 0.3 * signScale(0.3)).toBeCloseTo(14);
    expect(nameScale(1)).toBe(1);
    expect(18 * 0.3 * nameScale(0.3)).toBeCloseTo(11);
    expect(18 * 0.3 * nameScale(0.3, 12)).toBeCloseTo(12);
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
    const shared = {
      arena: [608, 405, -63, undefined],
      tower: [808, 648, 0, 0],
      caravanserai: [808, 650, 182, 0],
    };
    expect(at('wide')).toEqual({
      ...shared,
      house: [398, 924, 0, 0],
      board: [398, 1050, 0, 0],
      market: [1502, 1038, 0, 0],
    });
    expect(at('small')).toEqual({
      ...shared,
      house: [478, 897, -101, 0],
      board: [558, 806, 0, 0],
      market: [1490, 960, 52, 32],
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
    [900, 700],
    [1024, 768],
    [1280, 500],
    [1280, 720],
    [1280, 800],
    [1366, 768],
    [1920, 1080],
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
    ...SIDEWAYS.map(([w = 0, h = 0]) => ({ w, h, scale: stageFit(w, h).scale, mode: 'sideways' })),
    ...COMPUTER.map(([w = 0, h = 0]) => ({
      w,
      h,
      scale: stageFit(w, h).scale,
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

  it.each(windows)('at $w × $h no sign meets another, or a face', ({ w, h, scale: fit, mode }) => {
    const scale = fit ?? stepBack(w, h - 140, UPRIGHT_SHOWN).scale;
    const k = signScale(scale);
    const set =
      mode === 'upright' ? UPRIGHT_SIGN_SPOTS : SIGN_SPOTS[mode === 'computer' ? 'wide' : 'small'];
    // A sign is three boxes: its badge, its board and its post.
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
      return [part(54, 0, 54), part(width, 45, height - 32), part(10, height - 32, height)];
    });
    const seats =
      mode === 'upright'
        ? FRIEND_SPOTS
        : mode === 'sideways'
          ? SHORT_FRIEND_SPOTS
          : WIDE_FRIEND_SPOTS;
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
    const { scale, y, more } = stepBack(320, 296, UPRIGHT_SHOWN, TALL_BOX, true);
    expect(more).toBeGreaterThan(0);
    // The highest sign under the top boards; slid to the end, the lowest at the foot.
    expect(y + 350 * scale).toBeCloseTo(96);
    expect(y - more + 1365 * scale).toBeCloseTo(296);
    expect(stepBack(390, 700, UPRIGHT_SHOWN, TALL_BOX, true).more).toBe(0);
  });

  it('opens with every sign’s place in the view', () => {
    for (const { x } of Object.values(UPRIGHT_SIGN_SPOTS))
      expect(Math.abs(x - START_X)).toBeLessThan(UPRIGHT_SHOWN / 2);
  });
});
