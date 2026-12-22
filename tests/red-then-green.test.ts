// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// New tests fail on the old code first (#1088): scripts/red-then-green.ts, run by ci.yml, on small
// git repos of its own. Each run of the script starts vitest twice, so the cases share runs.

const script = resolve('scripts/red-then-green.ts');
const SLOW = 120_000;
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function repo(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'rtg-'));
  dirs.push(dir);
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
  const commit = (changes: Record<string, string>, message = 'x') => {
    for (const [file, text] of Object.entries(changes)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    git('add', '-A', '--', '.', ':!node_modules');
    git('commit', '-qm', message, '--allow-empty', '--no-gpg-sign');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'));
  const base = commit({ 'package.json': '{ "type": "module" }\n', ...files });
  const run = () => {
    const summary = join(mkdtempSync(join(tmpdir(), 'rtg-summary-')), 'summary.md');
    dirs.push(dirname(summary));
    const { status, stdout } = spawnSync(process.execPath, [script, base, 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
    });
    let md = '';
    try {
      md = readFileSync(summary, 'utf8');
    } catch {
      // A run that never got to write it fails the assertions on it.
    }
    return { status, stdout, md, lines: stdout.split('\n') };
  };
  return { commit, run, git, dir };
}

const test = (imports: string, body: string) =>
  `import { expect, it } from 'vitest';\n${imports}\n${body}\n`;
const of = (lines: string[], file: string) => lines.filter((l) => l.includes(file)).join('\n');

describe('the new tests against the old code', () => {
  let result: ReturnType<ReturnType<typeof repo>['run']>;
  let worktrees = '';
  beforeAll(() => {
    const r = repo({
      'src/math.ts': 'export const add = (a: number, b: number) => a - b;\n',
      'src/private.ts': 'const secret = () => 1;\nexport const open = () => secret();\n',
    });
    r.commit({
      'src/math.ts':
        'export const add = (a: number, b: number) => a + b;\n' +
        'export function twice(n: number) { return n * 2; }\n' +
        'export const later = async () => 3;\n',
      'src/private.ts': 'export const secret = () => 1;\nexport const open = () => secret();\n',
      'src/fresh.ts':
        'export type N = number;\n' +
        'export const three = () => 3;\n' +
        'export class Box { size = 1; }\n' +
        'export default function four() { return 4; }\n',
      'scripts/hello.sh': '#!/bin/sh\necho hello\n',
      // A real fix, and a real new export and module.
      'src/fix.test.ts': test(
        "import { add, later } from './math.ts';",
        "it('adds', () => expect(add(2, 2)).toBe(4));\n" +
          "it('adds nothing', () => expect(add(2, 0)).toBe(2));\n" +
          "it('comes later', async () => { await expect(later()).resolves.toBe(3); });",
      ),
      'src/fresh.test.ts': test(
        "import four, { Box, three, type N } from './fresh.ts';",
        "it('is three', () => expect(three() satisfies N).toBe(3));\n" +
          "it('has a box', () => expect(new Box().size).toBe(1));\n" +
          "it('is four', () => expect(four()).toBe(4));",
      ),
      'tests/shell.test.ts': test(
        "import { execFileSync } from 'node:child_process';",
        "it('says hello', () => expect(String(execFileSync('sh', ['scripts/hello.sh']))).toBe('hello\\n'));",
      ),
      // Written to pass: in an existing module and in a new one.
      'src/weak.test.ts': test(
        "import { twice } from './math.ts';",
        "it('runs ::error::%', () => { twice(1); expect(1).toBe(1); });",
      ),
      'src/weaknew.test.ts': test(
        "import { three } from './fresh.ts';",
        "it('runs', () => { three(); expect(true).toBe(true); });",
      ),
      // Failing, but never on an assertion.
      'src/import.test.ts': test(
        "import { gone } from './only-types.ts';",
        "it('imports', () => expect(gone).toBe(1));",
      ),
      'src/only-types.d.ts': 'export declare const gone: number;\n',
      'src/type.test.ts': test(
        "import { Box } from './fresh.ts';",
        "it('reads through nothing', () => expect((new Box() as { size: { n: number } }).size.n).toBe(undefined));",
      ),
      'src/private.test.ts': test(
        "import { secret } from './private.ts';",
        "it('is out', () => expect(secret()).toBe(1));",
      ),
      'src/broken.test.ts': test('', "it('is wrong', () => expect(1).toBe(2));"),
    });
    result = r.run();
    worktrees = r.git('worktree', 'list');
  }, SLOW);

  it('passes a real fix, a real new module and a new shell script', () => {
    expect(of(result.lines, 'src/fix.test.ts')).toMatch(
      /^src\/fix\.test\.ts: 2 of 3 tests failed on the old code, as they should; all pass/,
    );
    expect(of(result.lines, 'src/fix.test.ts')).toContain('also passes on the old code: adds no');
    expect(of(result.lines, 'src/fresh.test.ts')).toMatch(/^src\/fresh\.test\.ts: 3 of 3 tests/);
    expect(of(result.lines, 'tests/shell.test.ts')).toMatch(/^tests\/shell\.test\.ts: 1 of 1 /);
  });

  it('catches a test written to pass, in an old module and a new one', () => {
    for (const file of ['src/weak.test.ts', 'src/weaknew.test.ts'])
      expect(of(result.lines, file)).toMatch(/^::error .*none of 1 tests failed on an assertion/);
    expect(result.status).toBe(1);
  });

  it('counts neither an import error nor a TypeError, and says what happened', () => {
    expect(of(result.lines, 'src/import.test.ts')).toMatch(/^::error /);
    expect(of(result.lines, 'src/type.test.ts')).toMatch(/^::error .*another way: TypeError/);
  });

  it('is red on a test that fails on the new code', () => {
    expect(of(result.lines, 'src/broken.test.ts')).toMatch(/^::error .*fails on the new code/);
  });

  it('gives a formerly private function to the old code, so its test must say more', () => {
    expect(of(result.lines, 'src/private.test.ts')).toMatch(/^::error .*none of 1 tests/);
    expect(of(result.lines, 'src/private.test.ts')).not.toContain('another way');
  });

  it('writes the summary and takes its checkouts away', () => {
    expect(result.md).toContain('src/fix.test.ts: 2 of 3 tests failed');
    expect(worktrees.split('\n')).toHaveLength(1);
  });
});

describe('the way out, and when there is nothing to run', () => {
  const code = { 'src/a.ts': 'export const a = 1;\n' };
  const same = test("import { a } from './a.ts';", "it('is a', () => expect(a).toBeDefined());");

  it(
    'takes a reason from the newest commit, for one file or all of them, and shows it',
    () => {
      const r = repo(code);
      r.commit({ 'src/a.test.ts': same }, 'x\n\nNo behavior change: only <b>moved</b> 100%');
      const all = r.run();
      expect(all.status).toBe(0);
      expect(all.stdout).toMatch(/^::notice .*only <b>moved<\/b> 100%25/);
      expect(all.md).toContain('\\<b\\>moved');

      r.commit({}, 'y\n\nNo behavior change in src/a.test.ts: renamed');
      const one = r.run();
      expect(one.status).toBe(0);
      expect(one.stdout).toMatch(/src\/a\.test\.ts: not run on the old code.*renamed/);
    },
    SLOW,
  );

  it(
    'refuses an empty reason, and one in an older commit',
    () => {
      const r = repo(code);
      r.commit({ 'src/a.test.ts': same }, 'x\n\nNo behavior change: said too early');
      r.commit({}, 'y\n\nNo behavior change:   \n\nmore\nNo behavior change in src/a.test.ts:');
      const out = r.run();
      expect(out.status).toBe(1);
      expect(out.stdout).toMatch(/^::error .*none of 1 tests/);
    },
    SLOW,
  );

  it(
    'is red when vitest or git fails, and still takes its checkouts away',
    () => {
      const r = repo(code);
      r.commit({ 'src/a.test.ts': same });
      rmSync(join(r.dir, 'node_modules'));
      expect(r.run()).toMatchObject({
        status: 1,
        stdout: expect.stringMatching(/^::error .*vitest wrote no results/),
      });
      expect(r.git('worktree', 'list').split('\n')).toHaveLength(1);
    },
    SLOW,
  );

  it(
    'is red for code with no test, and green with a note when only browser specs changed',
    () => {
      const r = repo(code);
      r.commit({ 'docs/x.md': 'x\n' });
      expect(r.run()).toMatchObject({ status: 0, stdout: expect.stringMatching(/^Nothing to/) });
      r.commit({ 'src/a.ts': 'export const a = 2;\n' });
      expect(r.run()).toMatchObject({
        status: 1,
        stdout: expect.stringMatching(/^::error .*no test did/),
      });
      r.commit({ 'tests/e2e/a.spec.ts': '// a\n' });
      expect(r.run()).toMatchObject({
        status: 0,
        stdout: expect.stringMatching(/not run on the old code/),
      });
    },
    SLOW,
  );
});
