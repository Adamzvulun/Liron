// The slate's shapes (#41): a letter, or a short word, drawn on a canvas and read onto the grid
// that trace.ts scores a hand's ink against. Shared by the slate and the finale (task 4.2).
import { gridFrom, prepare, type Grid, type Rival } from './trace.ts';

/** The pad's size in pixels, and the grid it is read onto. */
export const PAD = 320;
export const GRID = 64;
export const FONT = `700 ${Math.round(PAD * 0.78)}px "Noto Naskh Arabic"`;

const grids = new Map<string, Grid>();

/** The other letters, or names, the ink is compared with (#1848). */
export const rivalsOf = (word: string, all: readonly string[]): Rival[] =>
  all.flatMap((name) => {
    const grid = name === word ? null : glyphGrid(name);
    return grid ? [{ name, grid }] : [];
  });

/** Makes the shapes one at a time while the player writes, so the first Check doesn't wait. */
export function prepareShapes(words: readonly string[]) {
  let next = 0;
  let timer = 0;
  const step = () => {
    const word = words[next++];
    if (word === undefined) return;
    const grid = glyphGrid(word);
    if (grid) prepare(grid);
    timer = window.setTimeout(step);
  };
  document.fonts?.load(FONT, words.join('')).then(step, step);
  return () => {
    next = words.length;
    window.clearTimeout(timer);
  };
}

/**
 * Draws a letter, or a short word as one glyph (the finale's stranger's name, task 4.2), on a
 * canvas the pad's size, filled, and reads it onto the grid.
 */
export function glyphGrid(letter: string) {
  const kept = grids.get(letter);
  if (kept) return kept;
  const c = document.createElement('canvas');
  c.width = PAD;
  c.height = PAD;
  const g = c.getContext('2d');
  if (!g) return null;
  const scale = drawGlyph(g, letter, '#000');
  const grid = {
    ...gridFrom(g.getImageData(0, 0, PAD, PAD).data, PAD, PAD, GRID),
    scale,
    word: letter,
    long: [...letter].length > 1,
  };
  // Only once its font is in: a stand-in font's shape must not be kept.
  if (document.fonts.check(FONT, letter)) grids.set(letter, grid);
  return grid;
}

/**
 * Fills the letter; given a line, draws only its outline, dashed if the line has a dash. Returns
 * how big the font is against a single letter's.
 */
export function drawGlyph(
  g: CanvasRenderingContext2D,
  letter: string,
  color: string,
  line?: { width: number; dash?: number[] },
) {
  g.font = FONT;
  // A word wider than the pad is drawn smaller, to fit (a letter always fits).
  const wide = g.measureText(letter).width;
  const scale = Math.min(1, (PAD * 0.86) / wide);
  if (scale < 1) g.font = `700 ${Math.round(PAD * 0.78 * scale)}px "Noto Naskh Arabic"`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = color;
  // Center the letter's own ink, since letters sit very differently on the line (ا, ن, ي).
  const m = g.measureText(letter);
  const up = m.actualBoundingBoxAscent || PAD * 0.4;
  const down = m.actualBoundingBoxDescent || 0;
  const y = PAD / 2 + (up - down) / 2;
  if (!line) {
    g.fillText(letter, PAD / 2, y);
    return scale;
  }
  g.save();
  g.strokeStyle = color;
  g.lineWidth = line.width;
  g.lineJoin = 'round';
  g.setLineDash(line.dash ?? []);
  g.strokeText(letter, PAD / 2, y);
  g.restore();
  return scale;
}
