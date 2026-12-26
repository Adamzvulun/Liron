import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The gold drawing leaves when the page holds no waiting line (src/core/opening/opening.css), which
// it knows by a class with __loading (or PlaceWait, which adds its own). A line without one would
// show through, so: a paragraph that only says it is waiting has such a class.
const WAIT = /<p(\s[^<>]*)?>\s*[A-Z][^<>{}]{3,60}…\s*<\/p>/g;
/** Never on a first page: they come after a press. */
const AFTER_A_PRESS = [
  'Opening the songbook',
  'Reading the guest book',
  'Opening the check',
  'Setting out the words',
  'Tuning the radio',
  'Counting the roads',
  'Loading the',
  'Loading errors',
  'Loading players',
  'Loading their history',
  'Reading the switches',
  'Checking services',
  'Checking limits',
  'table talks it over',
  'singer is',
];

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory()
      ? sources(join(dir, f.name))
      : /(?<!\.test)\.tsx$/.test(f.name)
        ? [join(dir, f.name)]
        : [],
  );

describe('waiting lines under the gold drawing', () => {
  it('are named the same way everywhere the styles ask whether the page is ready', () => {
    const css = readFileSync('src/core/opening/opening.css', 'utf8').replace(/\s+/g, ' ');
    const copies = css.match(/:is\( ?:has\(> \*\).*?:not\(:has\(\.city\)\) ?\)/g) ?? [];
    expect(copies).toHaveLength(2);
    expect(copies[1]?.replace(/ /g, '')).toBe(copies[0]?.replace(/ /g, ''));
    expect(css.match(/place-wait__line/g)).toHaveLength(2);
  });

  // The file goes out as written (vite.config.ts), and Chrome before 120 knows `-webkit-mask` only.
  it('every mask is also written with its prefix, first', () => {
    const css = readFileSync('src/core/opening/opening.css', 'utf8');
    const masks = [...css.matchAll(/^ *mask(-[a-z]+)?:[^;]+;/gm)];
    expect(masks.length).toBeGreaterThan(0);
    for (const [line] of masks)
      expect(css).toContain(`${line.replace('mask', '-webkit-mask')}\n${line}`);
  });

  it('each has a class it is known by', () => {
    const bare = sources('src').flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(WAIT)]
        .filter(([, attributes = '']) => !/__loading/.test(attributes))
        .filter(([line]) => !AFTER_A_PRESS.some((words) => line.includes(words)))
        .map(([line]) => `${file}: ${line.replace(/\s+/g, ' ')}`),
    );
    expect(bare).toEqual([]);
  });
});
