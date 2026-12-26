import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The gold drawing leaves when the page holds no waiting line (src/core/opening/opening.css), which
// it knows by a class with __loading (or PlaceWait, which adds its own). A line without one would
// show through, so: a paragraph that only says it is waiting has such a class.
const WAIT = /<p(\s[^<>]*)?>\s*[A-Z][^<>{}]{3,60}…\s*<\/p>/g;
/** Never on a first page: they come after a press. */
const AFTER_A_PRESS = [
  // Its box has the class (app__loading).
  'Opening the gates',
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
