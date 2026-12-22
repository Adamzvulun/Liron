import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The design scale (#993, docs/design/scale.md). Older screens still have sizes of their own; this
// counts them per file, so they can only go away. A new file starts at 0.

/** Sizes that skip the scale, per file: [font sizes, corner radii, pills among those radii]. */
const LEFT: Record<string, [fonts: number, radii: number, pills: number]> = {
  'src/core/App.css': [6, 3, 0],
  'src/core/account/account.css': [3, 3, 0],
  'src/core/achievements/achievements.css': [7, 0, 0],
  'src/core/admin/admin.css': [23, 10, 3],
  'src/core/admin/keeper.css': [2, 0, 0],
  'src/core/auth/auth.css': [1, 0, 0],
  'src/core/avatar/wardrobe.css': [5, 2, 0],
  'src/core/city/city.css': [9, 6, 1],
  'src/core/city/finale.css': [0, 1, 0],
  'src/core/fellowship/fellowship.css': [0, 2, 0],
  'src/core/guide/guide.css': [6, 1, 0],
  'src/core/guide/guidebook.css': [2, 2, 0],
  'src/core/home/room.css': [5, 7, 3],
  'src/core/milestone/milestone.css': [1, 0, 0],
  'src/core/player/firstPage.css': [4, 0, 0],
  'src/core/player/player.css': [22, 9, 1],
  'src/core/player/settings.css': [9, 6, 0],
  'src/core/road/road.css': [7, 1, 0],
  'src/core/theme.css': [3, 0, 0],
  'src/subjects/arabic/arabic.css': [71, 0, 0],
  'src/subjects/arabic/echo/echo.css': [6, 0, 0],
  'src/subjects/arabic/finale/stranger.css': [3, 0, 0],
  'src/subjects/arabic/hall/khan.css': [23, 3, 0],
  'src/subjects/arabic/song/song.css': [5, 0, 0],
  'src/subjects/morse/hall/hall.css': [26, 2, 1],
  'src/subjects/morse/lesson/lesson.css': [19, 0, 0],
  'src/subjects/morse/qso/finale.css': [1, 0, 0],
  'src/subjects/morse/qso/qso.css': [5, 0, 0],
  'src/subjects/morse/recognition/recognition.css': [5, 0, 0],
  'src/subjects/morse/send/send.css': [6, 1, 0],
  'src/subjects/morse/words/words.css': [5, 0, 0],
};

/** The declarations in a sheet that set `property` (a pattern) to something `ok` doesn't allow. */
function raw(css: string, property: string, ok: RegExp): string[] {
  const found = css.matchAll(new RegExp(`(?<![\\w-])(?:${property})\\s*:\\s*([^;}]+)`, 'g'));
  return [...found].map((m) => (m[1] ?? '').trim()).filter((value) => !ok.test(value));
}

/** `50%` is a circle, not a corner. */
const CORNER =
  /^(var\(--radius-(small|card)\)|0|50%|inherit)(\s+(var\(--radius-(small|card)\)|0))*$/;
const TEXT = /^(var\(--text-(xs|sm|md|lg|xl|2xl|3xl)\)|inherit)$/;
/** The `font` shorthand sets a size too, unless it is only `inherit`. */
const FONT = /^inherit$|^([\w-]+\s+)*var\(--text-(xs|sm|md|lg|xl|2xl|3xl)\)/;

function count(sheet: string): [number, number, number] {
  const css = sheet.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*!important/g, '');
  const radii = raw(css, 'border(?:-[a-z]+){0,2}-radius', CORNER);
  return [
    // A @font-face's `font-family` and `font-weight` don't match: only `font` and `font-size` do.
    raw(css, 'font-size', TEXT).length + raw(css, 'font', FONT).length,
    radii.length,
    radii.filter((value) => /\b(99+px|100(px|vmax|vw|vh|em|rem))/.test(value)).length,
  ];
}

const sheets = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.css'))
  .map((file) => join('src', file).replaceAll('\\', '/'))
  .sort();

describe('the design scale', () => {
  it('counts what skips the scale, and only that', () => {
    expect(count('a { font-size: 15px; border-radius: 999px }')).toEqual([1, 1, 1]);
    expect(count('a { font: 700 1rem/1.4 var(--font-ui); border-top-left-radius: 6px; }')).toEqual([
      1, 1, 0,
    ]);
    expect(count('a { font: 700 15px / var(--text-sm) serif; border-radius: 100vmax }')).toEqual([
      1, 1, 1,
    ]);
    expect(
      count(`/* font-size: 15px; */ a { font: inherit; font-size: var(--text-sm); font-weight: 700;
        border-radius: var(--radius-card) var(--radius-card) 0 0; } b { border-radius: 50%; }`),
    ).toEqual([0, 0, 0]);
  });

  it('has no more sizes of its own than before, in any sheet', () => {
    expect(sheets).not.toEqual([]);
    for (const file of sheets) {
      const now = count(readFileSync(file, 'utf8'));
      const listed = LEFT[file] ?? [0, 0, 0];
      const what = '[font sizes, corner radii, pills]';
      now.forEach((n, i) => {
        expect
          .soft(n, `${file} ${what}: use the scale in src/core/theme.css`)
          .toBeLessThanOrEqual(listed[i] ?? 0);
      });
      expect
        .soft(now, `${file} ${what}: fewer than listed, well done: lower LEFT to match`)
        .toEqual(listed);
    }
  });

  it('grows with the reader’s own text size: the root is a share of it, not a fixed size', () => {
    expect(readFileSync('src/core/theme.css', 'utf8')).toMatch(/^ {2}font-size: 112\.5%;$/m);
  });

  it('keeps the scale in one place: no other sheet sets its tokens', () => {
    const own = sheets.filter((file) =>
      /--(text-(xs|sm|md|lg|xl|2xl|3xl)|radius-(small|card)|space-\d)\s*:/.test(
        readFileSync(file, 'utf8'),
      ),
    );
    expect(own).toEqual(['src/core/theme.css']);
  });

  it('lists only files that exist', () => {
    expect(Object.keys(LEFT).filter((file) => !sheets.includes(file))).toEqual([]);
  });
});
