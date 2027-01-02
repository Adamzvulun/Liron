import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UPRIGHT_SIGN_SPOTS } from '../src/core/city/layout.ts';

// The gold drawing leaves when the page holds no waiting line (src/core/opening/opening.css), which
// it knows by a class with __loading (or PlaceWait, which adds its own). A line without one would
// show through, so: a paragraph that only says it is waiting has such a class.
// Its words may be text, or stand in a condition or a template inside the paragraph.
const PARAGRAPH = /<p(\s(?:=>|[^<>])*)?>([\s\S]*?)<\/p>/g;
const SAYS_WAIT = /(?:^|[>'"`}])\s*([A-Z][^<>{}'"`…]{3,60}…)\s*(?=$|[<'"`{])/g;
/** Never on a first page: they come after a press. */
const AFTER_A_PRESS = [
  'Loading the stack',
  'Opening…',
  'Opening the check',
  'Saving…',
  'Setting out the words',
  'Tuning the radio',
  'Reading the stall',
  'Trying again',
  'table talks it over',
  'singer is',
  'On the air',
  'Declining…',
  'Checking your gold…',
  'for the speaker…',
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
    // READY's two, and the three rules for a picture that doesn't come.
    const lines = css.match(/\[class\*='__loading'\][^)]*\), ?\.place-wait__line/g) ?? [];
    expect(lines).toHaveLength(5);
    expect(new Set(lines).size).toBe(1);
  });

  it('the rules for a picture that doesn’t come ask one and the same of #root', () => {
    const css = readFileSync('src/core/opening/opening.css', 'utf8').replace(/\s+/g, ' ');
    const headers =
      css.match(
        /#root:has\(\.city\):not\(:has\(\.place-picture--in\)\):is\(.*?(?= ?\+|:has\(\+)/g,
      ) ?? [];
    expect(headers).toHaveLength(3);
    expect(new Set(headers.map((h) => h.replace(/ /g, ''))).size).toBe(1);
  });

  // The drawing is placed by the styles as layout.ts places the square: the same numbers.
  it('places its upright view by the numbers of layout.ts', () => {
    const layout = readFileSync('src/core/city/layout.ts', 'utf8');
    const number = (name: string) => Number(new RegExp(`const ${name} = (\\d+)`).exec(layout)?.[1]);
    const css = readFileSync('src/core/opening/opening.css', 'utf8').replace(/\s+/g, ' ');
    const { y } = UPRIGHT_SIGN_SPOTS.caravanserai;
    expect(css).toContain(
      `min(${number('HIGHEST')} * var(--s), ${y} * var(--s) - ${number('SIGN_ABOVE')}px)`,
    );
    expect(css).toContain(`--bar: max(${number('TOP_BAR')}px,`);
    expect(css).toContain(`100cqh - ${number('LOWEST')} * var(--s)`);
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
      [...readFileSync(file, 'utf8').matchAll(PARAGRAPH)]
        .filter(([, attributes = '']) => !/__loading/.test(attributes))
        .flatMap(([, , inside = '']) => [...inside.trim().matchAll(SAYS_WAIT)])
        .filter(([, line = '']) => !AFTER_A_PRESS.some((words) => line.includes(words)))
        .map(([, line = '']) => `${file}: ${line.replace(/\s+/g, ' ')}`),
    );
    expect(bare).toEqual([]);
  });
});
