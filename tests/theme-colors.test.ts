import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The dark wood look's colors (#1038, ADR 0071): which words may stand on which ground, WCAG 2.2 AA.

const css = readFileSync('src/core/theme.css', 'utf8');

function token(name: string): string {
  const value = css.match(new RegExp(`^  --${name}: ([^;]+);`, 'm'))?.[1];
  if (!value) throw new Error(`theme.css has no --${name}`);
  const alias = value.match(/^var\(--([\w-]+)\)$/)?.[1];
  return alias ? token(alias) : value;
}

function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/.test(hex)) throw new Error(`not a plain color: ${hex}`);
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [dark = 0, light = 0] = [luminance(token(one)), luminance(token(other))].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}

/** Each ground, and the words that stand on it. */
const WORDS: Record<string, string[]> = {
  ground: ['cream', 'cream-soft', 'cream-pale', 'gold', 'coral'],
  board: ['cream', 'cream-soft', 'cream-pale', 'gold', 'coral'],
  'board-deep': ['cream', 'cream-soft', 'cream-pale', 'gold', 'coral'],
  plank: ['cream', 'cream-soft', 'cream-pale'],
  'plank-off': ['cream', 'cream-soft'],
  gold: ['gold-ink'],
  teal: ['cream-pale'],
  red: ['cream-pale'],
  green: ['cream-pale'],
  violet: ['cream-pale'],
  // The colors from before it, still on screens.
  parchment: ['ink', 'guild-morse-ink', 'guild-arabic-ink', 'ember-ink'],
  vellum: ['ink', 'guild-morse-ink', 'guild-arabic-ink', 'ember-ink'],
  wood: ['vellum', 'parchment'],
};

describe('the colors of the look', () => {
  for (const [ground, words] of Object.entries(WORDS))
    for (const word of words)
      it(`${word} on ${ground} reads at 4.5 to 1`, () => {
        expect(contrast(word, ground)).toBeGreaterThanOrEqual(4.5);
      });

  it.each([
    ['board', ['board', 'board-line', 'board-edge']],
    ['button-main', ['gold', 'gold-ink']],
    ['button-plain', ['plank', 'board-line', 'plank-edge']],
    ['button-off', ['plank-off', 'board-line', 'plank-off-edge']],
  ])('the drawn %s has the colors of its tokens', (file, tokens) => {
    const drawn = readFileSync(`src/core/art/${file}.svg`, 'utf8')
      .toLowerCase()
      .match(/#\w{6}/g);
    expect(drawn).toEqual(tokens.map(token));
  });
});
