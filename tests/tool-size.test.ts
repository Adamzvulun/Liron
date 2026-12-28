// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The team's own tools may not grow unseen (#1818): something new replaces something. Bytes, not
// lines, which can be joined. The number goes up only with Adam's yes; whoever cuts lowers it.
const LIMIT = 1_094_000;

// In scripts/ but the game's own: they make or judge its content. Everything else there counts.
const GAME = [
  'content/',
  'tarab/',
  'audio-levels.json',
  'endings.ts',
  'inn-eval.ts',
  'judge-eval.ts',
  'level-audio.ts',
  'nour-svg.ts',
  'og-image.ts',
  'partner-eval.ts',
  'song-eval.ts',
  'song-score.ts',
  'voice-phrases.ts',
  'voice-words-match.ts',
  'voice-words.ts',
].map((name) => `scripts/${name}`);
const NOT_CODE = /\.(md|png|jpe?g|gif|webp|svg)$|[-.]lock\b/;

type Sized = [file: string, bytes: number];

/** What to say when the files are over the limit, else nothing. */
function tooBig(files: Sized[], limit: number) {
  const size = files.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (size <= limit) return '';
  const largest = [...files].sort(([, a], [, b]) => b - a).slice(0, 5);
  return [
    `The team’s own scripts, hooks and their tests are ${size} bytes; the limit is ${limit}, so ${size - limit} over.`,
    'The five largest:',
    ...largest.map(([file, bytes]) => `  ${bytes}  ${file}`),
    'Take something out: something new replaces something. The number in tests/tool-size.test.ts goes',
    'up only with Adam’s yes; whoever cuts lowers it in the same change.',
  ].join('\n');
}

function counted(): Sized[] {
  const tracked = execFileSync(
    'git',
    ['ls-files', '-z', 'scripts', '.claude/hooks', 'plugins/factory-dashboard'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter((file) => file && !NOT_CODE.test(file))
    .filter((file) => !GAME.some((g) => (g.endsWith('/') ? file.startsWith(g) : file === g)));
  const names = /^TOOL_TESTS=\(\n([\s\S]*?)\n\)$/m.exec(
    readFileSync('scripts/tool-tests.sh', 'utf8'),
  )?.[1];
  if (!names) throw new Error('No TOOL_TESTS list found in scripts/tool-tests.sh.');
  const tests = names
    .trim()
    .split(/\s+/)
    .map((name) => `tests/${name}.test.ts`);
  // A file that is named and not there throws here, and so never counts as nothing.
  return [...tracked, ...tests].map((file) => [file, statSync(file).size]);
}

describe('the size of the team’s own tools', () => {
  it('stays within the limit', () => {
    const files = counted();
    // This file is one of them: TOOL_TESTS names it.
    expect(files.map(([file]) => file)).toContain('tests/tool-size.test.ts');
    expect(tooBig(files, LIMIT)).toBe('');
  });

  const made: Sized[] = [
    ['a', 10],
    ['b', 60],
    ['c', 20],
    ['d', 40],
    ['e', 30],
    ['f', 50],
  ];

  it('says nothing just under the limit, or at it', () => {
    expect([tooBig(made, 211), tooBig(made, 210)]).toEqual(['', '']);
  });

  it('says how far over it is, and the five largest, just over', () => {
    const said = tooBig(made, 209);
    expect(said).toContain('are 210 bytes; the limit is 209, so 1 over.');
    expect(said).toContain('  60  b\n  50  f\n  40  d\n  30  e\n  20  c\nTake something out');
  });
});
