import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// No cream boxes (#1051, ADR 0071): in the folders that have changed to dark wood, no background is
// light, except what is listed here with its reason.

const FOLDERS = ['src/subjects/morse', 'src/subjects/arabic', 'src/core'];
const LIGHTEST = 0.4;

/** What may stay light: the selectors a rule may have, per reason. */
const MAY_BE_LIGHT: Record<string, RegExp> = {
  'gold: what is next':
    /^\.(lesson__key--aux\.words__send:enabled|hall-switch__dot|dialog__go|firstpage__foot > \.btn|hall-frame--phone \.is-next \.hall-tag)$/,
  'a small light in a picture: a lamp, the brass knob':
    /^\.(lesson__lamp|lesson__gate \.is-lit|ir__lamp(\.is-(right|wrong))?|send__knob|send__keying|wire__state--\w+ \.wire__lamp)$/,
  'paper: the pad you write a letter on': /^\.arabic__pad$/,
  'the halls’ own signs and cards (#1005, #1008)': /^\.(hall|tower|khan)__/,
  'the keeper’s room, which no player sees': /^\.(admin|tool)(__|-)/,
  'the goal chosen, in the hourglass (#1041)': /^\.hud__goalchoice\[aria-pressed='true'\]$/,
  'the block that slides in a switch': /^\.settings__switch::after$/,
  'paper: the Guidebook’s pages (#975)': /^\.guidebook__leaf$/,
  'the house’s room (#989)': /^\.(room-cozy__ask|decorate__|notes(__|$))/,
  'paper pinned to a board': /^\.(notice-board \.hud__quest|notice-board__event|party-feed__slip)$/,
  'a brass pin, dot or rope':
    /^\.(notice-board \.hud__quest::before|ledger__place::before|together__rope > span)$/,
  'how full a meter is': /^\.hud__fill(--done)?$/,
  'the square’s small signs (#1041)': /^\.city__(new|friend|count)(?![a-z])/,
  'behind a face, a room or a color to pick':
    /^\.(guidebook__face|fellowship__face|market__room|wardrobe__swatch--teal)$/,
};

type Rgba = [r: number, g: number, b: number, alpha: number];

/** The tokens, with the pages' one lamplight, which `grounds.css` keeps beside its pictures. */
const theme = ['theme', 'grounds']
  .map((sheet) => readFileSync(`src/core/${sheet}.css`, 'utf8'))
  .join('\n');
const TOKENS = new Map(
  [...theme.matchAll(/^ {2}--([\w-]+):\s*([^;]+);/gm)].map((m) => [m[1] ?? '', m[2] ?? '']),
);
const NAMED: Record<string, string> = { white: '#ffffff', black: '#000000' };
/** The words a background may hold that are not colors. Any other word is one, or a slip. */
const NOT_COLORS =
  /^(none|transparent|inherit|to|at|top|bottom|left|right|center|circle|ellipse|closest-side|cover|contain|(no-)?repeat|fixed|(repeating-)?(linear|radial|conic)-gradient|rgba?|(deg|px|rem|em))$/;
const BOARD = rgba(TOKENS.get('board') ?? '');

function resolve(value: string): string {
  // A sheet's own variable may name its fallback: `var(--ledger-guild, var(--brass))` is brass.
  const plain = value.replace(
    /var\(--([\w-]+),\s*(var\(--[\w-]+\)|#[0-9a-f]+)\)/gi,
    (_, name: string, fallback: string) => (TOKENS.has(name) ? `var(--${name})` : fallback),
  );
  return plain.replace(/var\(--([\w-]+)\)/g, (_, name: string) => {
    const found = TOKENS.get(name);
    if (!found) throw new Error(`theme.css has no --${name}`);
    return resolve(found);
  });
}

function rgba(color: string): Rgba {
  if (color.startsWith('#')) {
    const hex = color.length < 6 ? color.replace(/[^#]/g, '$&$&') : color;
    const [r = 0, g = 0, b = 0, a = 255] = (hex.slice(1).match(/../g) ?? []).map((c) =>
      parseInt(c, 16),
    );
    return [r, g, b, a / 255];
  }
  const parts = [...color.matchAll(/([\d.]+)(%?)/g)].map((m) => Number(m[1]) / (m[2] ? 100 : 1));
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

/** Relative luminance (WCAG 2.2) of a color as it looks on the board. */
function luminance([r, g, b, alpha]: Rgba): number {
  const [R = 0, G = 0, B = 0] = [r, g, b].map((v, i) => {
    const c = (v * alpha + (BOARD[i] ?? 0) * (1 - alpha)) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

const uncommented = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** High contrast (#998) paints in the system's own colors, which only count inside its block. */
const highContrast = (css: string) =>
  css.replace(/@media \(forced-colors: active\) \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, (block) =>
    block.replace(/background: (?:Highlight|Canvas);/g, ''),
  );

/** The rules in a sheet with a light background: "selector: value". */
function light(css: string): string[] {
  const rules = highContrast(uncommented(css)).matchAll(/([^{}]+)\{([^{}]*)\}/g);
  return [...rules].flatMap(([, selectors = '', body = '']) =>
    [...body.matchAll(/(?<![\w-])background(?:-color|-image)?\s*:\s*([^;]+)/g)]
      .map((m) => (m[1] ?? '').trim())
      .filter((value) => {
        const plain = resolve(value).replace(/\b(white|black)\b/g, (name) => NAMED[name] ?? name);
        if (/\b(hsla?|oklch|oklab|lab|lch|color|color-mix)\(/.test(plain))
          throw new Error(`write the color as hex, rgb() or a token: ${value}`);
        const words = plain.replace(/url\([^)]*\)|#[0-9a-f]+/gi, '').match(/[a-z][a-z-]*/gi) ?? [];
        const unknown = words.find((word) => !NOT_COLORS.test(word));
        if (unknown) throw new Error(`write the color as hex, rgb() or a token: ${unknown}`);
        const colors = plain.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
        return colors.some((c) => luminance(rgba(c)) > LIGHTEST);
      })
      .flatMap((value) =>
        selectors
          .split(',')
          .map((s) => s.trim())
          .filter((s) => !Object.values(MAY_BE_LIGHT).some((may) => may.test(s)))
          .map((s) => `${s}: ${value}`),
      ),
  );
}

/** The lines of a screen that draw a lesson card with no board under it. */
const bare = (tsx: string) =>
  tsx.split('\n').filter((line) => /\blesson__card\b/.test(line) && !/\bwood-board\b/.test(line));

const files = FOLDERS.flatMap((folder) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((file) =>
    join(folder, file).replaceAll('\\', '/'),
  ),
).sort();
const sheets = files.filter((file) => file.endsWith('.css'));
const screens = files.filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'));

describe('dark wood', () => {
  it('sees a light background however it is written, and only a light one', () => {
    for (const value of [
      'var(--parchment)',
      'var(--parchment, #000)',
      'var(--my-own, #fff)',
      '#fbf1d8',
      '#FFF',
      'white',
      'rgb(255 255 255 / 80%)',
      'rgba(243, 226, 188, 0.9)',
      'linear-gradient(180deg, var(--board), #e8d2a4)',
    ])
      expect(light(`.card { color: red; background: ${value} }`), value).toHaveLength(1);
    expect(light('@media (min-width: 1px) { .a, .b { background-color: #fff; } }')).toEqual([
      '.a: #fff',
      '.b: #fff',
    ]);
    for (const value of ['var(--plank)', '#43281a', 'none', 'rgb(255 255 255 / 12%)'])
      expect(light(`.card { background: ${value} }`), value).toEqual([]);
    expect(() => light('.card { background: wheat }')).toThrow('wheat');
    const forced = (value: string) =>
      light(`@media (forced-colors: active) { .a { background: ${value}; } }`);
    expect(forced('Highlight')).toEqual([]);
    expect(forced('#fff')).toHaveLength(1);
    expect(() => light('.a { background: Highlight; }')).toThrow('Highlight');
    expect(() => light('.a { background: Canvas; }')).toThrow('Canvas');
    expect(light('/* .a { background: #fff } */ .b { color: #fff }')).toEqual([]);
  });

  it('has no light background in any sheet', () => {
    expect(sheets).not.toEqual([]);
    for (const file of sheets) {
      try {
        expect.soft(light(readFileSync(file, 'utf8')), file).toEqual([]);
      } catch (e) {
        expect.soft(e, file).toBeUndefined(); // a color `light` can't read: name the sheet, go on
      }
    }
  });

  it('keeps red, and a guild’s color, off what is only a note (#999)', () => {
    const all = sheets.map((file) => uncommented(readFileSync(file, 'utf8'))).join('\n');
    const rules = [...all.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    for (const note of [
      '.arabic__big',
      '.arabic__bar span',
      '.song__dots',
      '.notice-board .hud__quest:where(a):hover .hud__questtext',
      '.admin-card__av',
      '.admin-need h2',
    ]) {
      const bodies = rules
        .filter(([, selectors = '']) => selectors.split(',').some((s) => s.trim() === note))
        .map(([, , body]) => body);
      expect(bodies, note).not.toEqual([]);
      expect(bodies.join(), note).not.toMatch(/--(red|coral|ember|guild-)|#8e2e35/);
    }
  });

  it('sees a card with no board, however its class is written', () => {
    for (const card of ['"lesson__card"', "{`lesson__card${on ? ' is-on' : ''}`}"])
      expect(bare(`<p\n  className=${card}\n>`), card).toHaveLength(1);
    expect(bare('<p className="lesson__card wood-board arabic__meet">')).toEqual([]);
  });

  it('puts every card on a board, on every screen', () => {
    expect(screens).not.toEqual([]);
    for (const file of screens) expect.soft(bare(readFileSync(file, 'utf8')), file).toEqual([]);
  });

  it('lists only what is still there', () => {
    const all = sheets.map((file) => uncommented(readFileSync(file, 'utf8'))).join('\n');
    const selectors = [...all.matchAll(/([^{}]+)\{/g)].flatMap((m) =>
      (m[1] ?? '').split(',').map((s) => s.trim()),
    );
    for (const [reason, may] of Object.entries(MAY_BE_LIGHT))
      expect(
        selectors.some((s) => may.test(s)),
        reason,
      ).toBe(true);
  });
});
