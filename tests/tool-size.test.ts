// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The team's own tools may not grow unseen (#1818): something new replaces something. Bytes, not
// lines, which can be joined. The number goes up only with Adam's yes; whoever cuts lowers it.
const LIMIT = 1_145_000;

// In scripts/ but the game's own: they make or judge its content. Everything else there counts.
const GAME = [
  'content/',
  'tarab/',
  'audio-levels.json',
  'closeness-eval.ts',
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
const NOT_CODE = /\.(md|png|jpe?g|gif|webp|svg)$/;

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
    'A script that makes or judges the game’s content is named in GAME in this file.',
    'A test in tests/ counts when its text names a tool’s path.',
  ].join('\n');
}

/**
 * The files that count: the tools among `tracked`, the tests TOOL_TESTS names, every other test
 * whose text names one of those tools, and the rough hands whole (scripts/rough-hands.sh).
 */
function pick(
  tracked: string[],
  named: string[],
  read: (file: string) => string,
  there: (file: string) => boolean,
) {
  // Deleted and not staged yet: still tracked. A named test is not asked, so a missing one fails.
  const here = tracked.filter(there);
  const tools = here.filter(
    (file) =>
      /^(scripts|\.claude\/hooks|plugins)\//.test(file) &&
      !NOT_CODE.test(file) &&
      !GAME.some((g) => (g.endsWith('/') ? file.startsWith(g) : file === g)),
  );
  const tests = here.filter(
    (file) =>
      file.startsWith('tests/') &&
      !file.startsWith('tests/e2e/') &&
      (file.startsWith('tests/rough-hands/') || tools.some((tool) => read(file).includes(tool))),
  );
  return [...new Set([...tools, ...named, ...tests])];
}

/** The tests TOOL_TESTS names. */
function listed() {
  const names = /^TOOL_TESTS=\(\n([\s\S]*?)\n\)$/m.exec(
    readFileSync('scripts/tool-tests.sh', 'utf8'),
  )?.[1];
  if (!names) throw new Error('No TOOL_TESTS list found in scripts/tool-tests.sh.');
  return names
    .trim()
    .split(/\s+/)
    .map((name) => `tests/${name}.test.ts`);
}

function counted(named: string[]): Sized[] {
  const tracked = execFileSync(
    'git',
    ['ls-files', '-z', 'scripts', '.claude/hooks', 'plugins', 'tests'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  const files = pick(tracked, named, (file) => readFileSync(file, 'utf8'), existsSync);
  // A file that is named and not there throws here, and so never counts as nothing.
  return files.map((file) => [file, statSync(file).size]);
}

describe('the size of the team’s own tools', () => {
  it('stays within the limit', () => {
    const files = counted(listed());
    // By its text: not on TOOL_TESTS, so that a change to any counted test runs it.
    expect(files.map(([file]) => file)).toContain('tests/tool-size.test.ts');
    expect(tooBig(files, LIMIT)).toBe('');
  });

  it('counts the tools, their tests wherever listed, and nothing of the game’s', () => {
    const texts: Record<string, string> = {
      'tests/unlisted.test.ts': "run('scripts/places-lock.sh')",
      'tests/game.test.ts': "import '../scripts/endings.ts';",
      'tests/e2e/a.spec.ts': 'scripts/places-lock.sh',
      'tests/rough-hands/judge.ts': '',
    };
    const tools = ['scripts/places-lock.sh', '.claude/hooks/a.sh', 'plugins/another/register.tsx'];
    const others = ['scripts/endings.ts', 'scripts/content/a.ts', 'plugins/another/README.md'];
    const tracked = [...tools, ...others, 'scripts/deleted.sh', ...Object.keys(texts)];
    const there = (file: string) => file !== 'scripts/deleted.sh';
    const named = ['tests/missing.test.ts'];
    expect(pick(tracked, named, (file) => texts[file] ?? '', there)).toEqual([
      ...tools,
      ...named,
      'tests/unlisted.test.ts',
      'tests/rough-hands/judge.ts',
    ]);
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
