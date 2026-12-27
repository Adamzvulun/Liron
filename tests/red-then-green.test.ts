// @vitest-environment node
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// New tests fail on the old code first (#1088): scripts/red-then-green.ts, run by ci.yml, on small
// git repos of its own. Each run of the script starts vitest twice, so the cases share runs.

const script = resolve('scripts/red-then-green.ts');
const SLOW = 120_000;
const dirs: string[] = [];
// The script loads typescript each time: Node keeps it compiled here.
const compiled = mkdtempSync(join(tmpdir(), 'rtg-compiled-'));
dirs.push(compiled);
// Every git call is a minute later than the one before, so “the newest commit” means something.
let clock = 1_800_000_000;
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
      env: { ...process.env, GIT_COMMITTER_DATE: `${(clock += 60)} +0000` },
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
  const run = async (from = base) => {
    const summary = join(mkdtempSync(join(tmpdir(), 'rtg-summary-')), 'summary.md');
    dirs.push(dirname(summary));
    const outputs = join(dirname(summary), 'outputs');
    const { status, stdout } = await new Promise<{ status: unknown; stdout: string }>((done) => {
      execFile(
        process.execPath,
        [script, from, 'HEAD'],
        {
          cwd: dir,
          // As on CI, where vitest writes no snapshot that is missing.
          env: {
            ...process.env,
            CI: 'true',
            GITHUB_STEP_SUMMARY: summary,
            GITHUB_OUTPUT: outputs,
            NODE_COMPILE_CACHE: compiled,
          },
        },
        // The exit code, or what stopped it from having one: both are asserted on.
        (error, stdout) => done({ status: error ? error.code : 0, stdout }),
      );
    });
    let md = '';
    try {
      md = readFileSync(summary, 'utf8');
    } catch {
      // A run that never got to write it fails the assertions on it.
    }
    const output = existsSync(outputs) ? readFileSync(outputs, 'utf8') : '';
    return { status, stdout, md, output, lines: stdout.split('\n') };
  };
  return { commit, run, git, dir };
}

const test = (imports: string, body: string) =>
  `import { expect, it } from 'vitest';\n${imports}\n${body}\n`;
const of = (lines: string[], file: string) => lines.filter((l) => l.includes(file)).join('\n');

describe('the new tests against the old code', () => {
  let result: Awaited<ReturnType<ReturnType<typeof repo>['run']>>;
  let worktrees = '';
  beforeAll(async () => {
    const r = repo({
      'src/math.ts': 'export const add = (a: number, b: number) => a - b;\n',
      'src/private.ts': 'const secret = () => 1;\nexport const open = () => secret();\n',
      'src/each.test.ts': test('', "it.each(['x'])('keeps %s', (x) => expect(x).toBe('x'));"),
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
          "it('adds nothing: tests failed on the old code, as they should', () => expect(add(2, 0)).toBe(2));\n" +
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
      // A case added to an `it.each` that was already there is not listed as new.
      'src/each.test.ts': test(
        "import { add } from './math.ts';",
        "it.each(['x', 'y'])('keeps %s', (x) => expect(x).toMatch(/x|y/));\n" +
          "it('adds', () => expect(add(1, 1)).toBe(2));",
      ),
      // Test data beside the code is a helper: the old code gets it as it is.
      'src/data.fixture.ts': 'export const two = { n: 2 };\n',
      'src/fixture.test.ts': test(
        "import { two } from './data.fixture.ts';\nimport { add } from './math.ts';",
        "it('adds the data', () => expect(add(two.n, two.n)).toBe(4));",
      ),
      // A snapshot that doesn't match is a failed assertion; one the old code never had is not.
      'src/snapwrong.test.ts': test(
        "import { add } from './math.ts';",
        "it('is four', () => expect(add(2, 2)).toMatchInlineSnapshot(`4`));",
      ),
      'src/snapnew.test.ts': test(
        "import { open } from './private.ts';",
        "it('is one', () => expect(open()).toMatchSnapshot());",
      ),
      'src/__snapshots__/snapnew.test.ts.snap':
        '// Vitest Snapshot v1, https://vitest.dev/guide/snapshot.html\n\nexports[`is one 1`] = `1`;\n',
      // Returns a promise without saying so: its stand-in returns nothing.
      'src/soon.ts': 'export const soon = () => Promise.resolve(1);\n',
      'src/soon.test.ts': test(
        "import { soon } from './soon.ts';",
        "it('comes soon', async () => { await expect(soon()).resolves.toBe(1); });",
      ),
      // Database tests and the helpers beside them.
      'supabase/tests/helper.ts': 'export const two = 2;\n',
      'supabase/tests/x.test.ts': test(
        "import { add } from '../../src/math.ts';\nimport { two } from './helper.ts';",
        "it('adds two', () => expect(add(two, two)).toBe(4));",
      ),
      // New JSON, a re-export, a default object and a default async function.
      'src/data.json': '{ "n": 1 }\n',
      'src/again.ts': "export { three as drei } from './fresh.ts';\n",
      'src/object.ts': 'export default { n: 1 };\n',
      'src/slow.ts': 'export default async function () { return 1; }\n',
      'src/json.test.ts': test(
        "import data from './data.json';",
        "it('has data', () => expect(data).toEqual({ n: 1 }));",
      ),
      'src/again.test.ts': test(
        "import { drei } from './again.ts';",
        "it('is three again', () => expect(drei()).toBe(3));",
      ),
      'src/object.test.ts': test(
        "import object from './object.ts';",
        "it('is an object', () => expect(object).toEqual({ n: 1 }));",
      ),
      'src/slow.test.ts': test(
        "import slow from './slow.ts';",
        "it('comes slowly', async () => { await expect(slow()).resolves.toBe(1); });",
      ),
    });
    result = await r.run();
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

  it('copies test data to the old code instead of standing in for it', () => {
    expect(of(result.lines, 'src/fixture.test.ts')).toMatch(/^src\/fixture\.test\.ts: 1 of 1 /);
  });

  it('runs a database test, with the helper beside it', () => {
    expect(of(result.lines, 'supabase/tests/x.test.ts')).toMatch(
      /^supabase\/tests\/x\.test\.ts: 1 of 1 /,
    );
  });

  it('stands in for new JSON, a re-export and both kinds of default export', () => {
    for (const name of ['json', 'again', 'object', 'slow'])
      expect(of(result.lines, `src/${name}.test.ts`)).toMatch(/^src\/\w+\.test\.ts: 1 of 1 /);
  });

  it('counts a snapshot that doesn’t match, not one the old code never had', () => {
    expect(of(result.lines, 'src/snapwrong.test.ts')).toMatch(/^src\/snapwrong\.test\.ts: 1 of 1 /);
    expect(of(result.lines, 'src/snapnew.test.ts')).toMatch(/^::error .*none of 1 tests/);
  });

  it('lists no case of an `it.each` that was there before as new', () => {
    expect(of(result.lines, 'src/each.test.ts')).toMatch(/^src\/each\.test\.ts: 1 of 3 /);
    expect(of(result.lines, 'src/each.test.ts')).not.toContain('also passes');
  });

  it('says how to reach an assertion, without claiming why it wasn’t reached', () => {
    const line = of(result.lines, 'src/soon.test.ts');
    expect(line).toMatch(/another way: TypeError.*If the old code lacks/);
    expect(line).toContain('then on its value');
    expect(line).toContain('.not.toThrow()');
    expect(line).toContain('written Promise type');
    expect(line).toContain('“Removed in src/soon.test.ts: <why>”');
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
    // For CI's summary on the pull request (proof-summary.ts).
    expect(result.output).toMatch(/^newtests=\{"proved":11,"excused":0,"failed":8,"lines":\[/);
    expect(worktrees.split('\n')).toHaveLength(1);
  });
});

// One at a time: side by side, each took twice as long (#1634).
describe('the way out, and when there is nothing to run', () => {
  const code = { 'src/a.ts': 'export const a = 1;\n' };
  const same = test("import { a } from './a.ts';", "it('is a', () => expect(a).toBeDefined());");

  it(
    'takes a reason from the newest commit, for one file or all of them, and shows it',
    async () => {
      const r = repo(code);
      r.commit({ 'src/a.test.ts': same }, 'x\n\nNo behavior change: only <b>moved</b> 100%');
      const all = await r.run();
      expect(all.status).toBe(0);
      expect(all.stdout).toMatch(/^::notice .*only <b>moved<\/b> 100%25/);
      expect(all.md).toContain('\\<b\\>moved');

      r.commit({}, 'y\n\nNo behavior change in src/a.test.ts: renamed');
      const one = await r.run();
      expect(one.status).toBe(0);
      expect(one.stdout).toMatch(/src\/a\.test\.ts: not run on the old code.*renamed/);
    },
    SLOW,
  );

  it(
    'says a reason covers the whole pull request, and what it left unrun',
    async () => {
      const r = repo(code);
      r.commit({ 'src/a.ts': 'export const a = 2;\n' }, 'x\n\nNo behavior change: tidied');
      expect((await r.run()).stdout).toMatch(/^::notice .*whole pull request.*tidied.*no test/);
      const many = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`src/${n}.test.ts`, same]));
      r.commit(many, 'y\n\nRemoved: the old page');
      const out = await r.run();
      expect(out.status).toBe(0);
      expect(out.stdout).toMatch(
        /^::notice .*Removed \(the whole pull request\).*the old page.*src\/1\.test\.ts.*src\/5\.test\.ts and 2 more/,
      );
      expect(out.stdout).not.toContain('src/6.test.ts');
    },
    SLOW,
  );

  it(
    'still wants a test for the code when one test file is excused',
    async () => {
      for (const line of ['No behavior change in', 'Removed in']) {
        const r = repo(code);
        r.commit(
          { 'src/a.ts': 'export const a = 2;\n', 'src/a.test.ts': same },
          `x\n\n${line} src/a.test.ts: gone`,
        );
        const out = await r.run();
        expect(out.stdout).toMatch(/src\/a\.test\.ts: not run on the old code.*gone/);
        expect(out.stdout).toMatch(/::error .*no test proves/);
        expect(out.status).toBe(1);
        r.commit({ 'tests/e2e/a.spec.ts': '// a\n' }, `x\n\n${line} src/a.test.ts: gone`);
        expect((await r.run()).stdout).toContain('no unit tests to run on the old code');
      }
    },
    SLOW,
  );

  it(
    'counts the front page, the public scripts and the hooks as code, but not test data',
    async () => {
      for (const file of ['public/first.js', 'welcome/tour.js', '.claude/hooks/guard.sh']) {
        const r = repo(code);
        r.commit({ [file]: '# looser\n' });
        expect((await r.run()).stdout).toMatch(/^::error .*no test proves/);
      }
      const r = repo(code);
      r.commit({ 'src/a.fixture.ts': 'export const b = 1;\n' });
      expect((await r.run()).stdout).toContain('no file this check counts as code');
    },
    SLOW,
  );

  it(
    'reads the branch’s newest commit under a merge commit, as on CI',
    async () => {
      const r = repo(code);
      const main = r.git('branch', '--show-current');
      r.git('checkout', '-qb', 'pr');
      r.commit({ 'src/a.ts': 'export const a = 2;\n' }, 'x\n\nNo behavior change: from the branch');
      r.git('checkout', '-q', main);
      r.commit({ 'src/b.ts': 'export const b = 1;\n' }, 'y\n\nNo behavior change: from the base');
      r.git('merge', '-q', '--no-ff', '--no-gpg-sign', 'pr', '-m', 'No behavior change: the merge');
      const out = await r.run('HEAD^1');
      expect(out.status).toBe(0);
      expect(out.stdout).toContain('from the branch');
    },
    SLOW,
  );

  it(
    'compares a branch with where it left the base, however far the base has gone',
    async () => {
      const r = repo(code);
      const main = r.git('branch', '--show-current');
      r.git('checkout', '-qb', 'pr');
      const fixed = { 'src/a.ts': 'export const a = 2;\n' };
      r.commit({
        ...fixed,
        'src/a.test.ts': test(
          "import { a } from './a.ts';",
          "it('is 2', () => expect(a).toBe(2));",
        ),
      });
      r.git('checkout', '-q', main);
      // The same fix, and more, reached the base since.
      r.commit({ ...fixed, 'src/b.ts': 'export const b = 1;\n' });
      r.git('checkout', '-q', 'pr');
      const out = await r.run(main);
      expect(out.stdout).toMatch(/^src\/a\.test\.ts: 1 of 1 /);
      expect(out.status).toBe(0);
    },
    SLOW,
  );

  it(
    'refuses an empty reason, and one in an older commit',
    async () => {
      const r = repo(code);
      r.commit({ 'src/a.test.ts': same }, 'x\n\nNo behavior change: said too early');
      r.commit({}, 'y\n\nNo behavior change:   \n\nmore\nNo behavior change in src/a.test.ts:');
      const out = await r.run();
      expect(out.status).toBe(1);
      expect(out.stdout).toMatch(/^::error .*none of 1 tests/);
    },
    SLOW,
  );

  it(
    'is red when vitest or git fails, and still takes its checkouts away',
    async () => {
      const r = repo(code);
      r.commit({ 'src/a.test.ts': same });
      rmSync(join(r.dir, 'node_modules'));
      expect(await r.run()).toMatchObject({
        status: 1,
        stdout: expect.stringMatching(/^::error .*vitest wrote no results/),
      });
      expect(r.git('worktree', 'list').split('\n')).toHaveLength(1);
    },
    SLOW,
  );

  it(
    'is red for code with no test, and green with a note when only browser specs changed',
    async () => {
      const r = repo(code);
      r.commit({ 'docs/x.md': 'x\n' });
      expect(await r.run()).toMatchObject({
        status: 0,
        stdout: expect.stringMatching(/^Nothing to/),
      });
      r.commit({ 'src/a.ts': 'export const a = 2;\n' });
      expect(await r.run()).toMatchObject({
        status: 1,
        stdout: expect.stringMatching(/^::error .*no test proves/),
      });
      r.commit({ 'tests/e2e/a.spec.ts': '// a\n' });
      expect(await r.run()).toMatchObject({
        status: 0,
        stdout: expect.stringMatching(/not run on the old code/),
      });
    },
    SLOW,
  );
});

// #1539: the changed test files a second time, fourteen hours ahead of UTC.
describe('--zone', () => {
  // Noon UTC is the next day there: what turned `dev` red (#1527).
  const utc = test(
    '',
    "it('counts the day', () => expect(new Date('2026-12-26T12:00:00Z').getDate()).toBe(26));",
  );
  const zone = (files: Record<string, string>) => {
    const r = repo({ 'src/old.test.ts': utc });
    const base = r.git('rev-parse', 'HEAD');
    r.commit(files);
    return spawnSync(process.execPath, [script, '--zone', base, 'HEAD'], {
      cwd: r.dir,
      encoding: 'utf8',
      // A run meant to fail: at GitHub, Vitest would write it into the job’s own summary.
      env: { ...process.env, TZ: 'UTC', GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' },
    });
  };

  it(
    'fails on a changed test that only passes in UTC, and leaves an unchanged one alone',
    () => {
      const run = zone({ 'src/new.test.ts': utc });
      expect(run.stdout + run.stderr).toContain('src/new.test.ts');
      expect(run.stdout + run.stderr).not.toContain('src/old.test.ts');
      expect(run.status).toBe(1);
    },
    SLOW,
  );

  it('passes and runs nothing when no unit test changed', () => {
    const run = zone({ 'src/a.ts': 'export const a = 1;\n' });
    expect(run.stdout).toContain('No unit test file changed');
    expect(run.status).toBe(0);
  });

  it('is run by ci.yml on a pull request into dev, in the check job', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
    const check = ci.slice(ci.indexOf('\n  check:'), ci.indexOf('\n  planted:'));
    expect(check).toContain(
      "- if: ${{ !cancelled() && steps.unit.outcome != 'skipped' && github.event_name == 'pull_request' && github.base_ref != 'main' }}\n" +
        '        run: |\n' +
        "          git rev-parse -q --verify 'HEAD^2' >/dev/null ||\n" +
        '            { echo "::error::HEAD is not the pull request\'s merge commit"; exit 1; }\n' +
        "          node scripts/red-then-green.ts --zone 'HEAD^1' HEAD\n",
    );
  });
});
