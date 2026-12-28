import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/before-push.sh in a made-up repo: `npm`, `npx` and `node` are fakes that write down how
// they were called, and fail when their arguments match $FAIL.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'before-push-test-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function checkout() {
  const dir = mkdtempSync(join(tmp, 'case-'));
  const repo = join(dir, 'repo');
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  const put = (file: string, text: string) => {
    mkdirSync(join(repo, file, '..'), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  execFileSync('git', ['init', '-q', '-b', 'dev', repo]);
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  mkdirSync(join(repo, 'scripts'));
  copyFileSync(join(root, 'scripts/before-push.sh'), join(repo, 'scripts/before-push.sh'));
  copyFileSync(join(root, 'scripts/tool-tests.sh'), join(repo, 'scripts/tool-tests.sh'));
  // The real one names the files; a run of it is only written down.
  copyFileSync(join(root, 'scripts/planted-bugs.sh'), join(repo, 'scripts/real-planted.sh'));
  put(
    'scripts/planted-bugs.sh',
    `if [ "$1" = --moved ]; then
  [ "$FAIL" = moved ] && exit 1
  exec bash "$(dirname "$0")/real-planted.sh" "$@"
fi
echo "planted-bugs $*" >>"${dir}/calls"
if [ "$FAIL" = crash ]; then
  echo 'the error Stryker died of'
  echo 'Planted bugs: a Stryker run failed (its output is above).'; exit 1
fi
if [ -n "$FAIL" ] && echo "planted-bugs $*" | grep -qE "$FAIL"; then
  echo 'LOW  src/core/player/market.ts: 89.29% (floor 91%)'; exit 1
fi
`,
  );
  put('tests/guard.test.ts', '');
  put('src/reads.test.ts', "import { readFileSync } from 'node:fs';\n");
  put('src/plain.test.ts', '');
  put('src/reached.test.ts', '');
  put('supabase/tests/.keep', '');
  git('add', '-A');
  git('commit', '-qm', 'base');
  execFileSync('git', ['clone', '-q', '--bare', repo, join(dir, 'origin.git')]);
  git('remote', 'add', 'origin', join(dir, 'origin.git'));
  git('fetch', '-q', 'origin');

  mkdirSync(join(dir, 'bin'));
  for (const name of ['npm', 'npx', 'node']) {
    const fake = join(dir, 'bin', name);
    writeFileSync(
      fake,
      `#!/bin/sh
every="src/plain.test.ts src/reached.test.ts src/reads.test.ts supabase/tests/db.test.ts tests/guard.test.ts tests/tool.test.ts"
echo "${name} $*\${VITE_SUPABASE_URL:+ with $VITE_SUPABASE_URL $VITE_SUPABASE_PUBLISHABLE_KEY}" >>"${dir}/calls"
case "$*" in
  "vitest list --filesOnly --changed"*)
    case "$FAIL" in
      nothing) ;;
      forced) printf "%s\\n" $every ;;
      imports) printf "$PWD/%s\\n" src/reached.test.ts tests/guard.test.ts ;;
      *) echo "$PWD/src/reached.test.ts" ;;
    esac ;;
  "vitest list"*) printf "%s\\n" $every ;;
  eslint*) echo "/made/up/file.ts: what eslint found" ;;
  scripts/first-load.ts*) echo "::error file=scripts/first-load.ts::first load: over the limit" ;;
esac
if [ -n "$FAIL" ] && echo "$*" | grep -qE "$FAIL"; then echo "boom in $1"; exit 1; fi
`,
    );
    chmodSync(fake, 0o755);
  }
  // The real git, but for the one command FAIL names.
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  writeFileSync(
    join(dir, 'bin/git'),
    `#!/bin/sh\n[ "$FAIL" = "git-$1" ] && exit 1\nexec ${real} "$@"\n`,
  );
  chmodSync(join(dir, 'bin/git'), 0o755);
  const run = (fail = '', ...args: string[]) => {
    writeFileSync(join(dir, 'calls'), '');
    const result = spawnSync('bash', [join(repo, 'scripts/before-push.sh'), ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        VITE_SUPABASE_URL: '',
        VITEST_LOCK: join(dir, 'lock'),
        TMPDIR: dir,
        FAIL: fail,
      },
    });
    const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n');
    const judged = calls.find((c) => c.startsWith('node scripts/red-then-green.ts origin')) ?? '';
    return { out: result.stdout, code: result.status, calls, head: judged.split(' ').at(-1) ?? '' };
  };
  const drop = (path: string) => rmSync(join(repo, path), { recursive: true });
  // Holds the vitest lock for a while, as another builder's run would.
  const hold = async (seconds: number) => {
    const held = join(dir, 'held');
    spawn('flock', [join(dir, 'lock'), 'sh', '-c', `touch "${held}"; sleep ${seconds}`]);
    while (!existsSync(held)) await new Promise((done) => setTimeout(done, 10));
  };
  return { git, put, drop, run, hold };
}

describe('before-push.sh', () => {
  it('runs every step after a failure and names what failed', () => {
    const { run } = checkout();
    const { out, code, calls } = run('typecheck|prettier', '--all');
    expect(calls.map((c) => c.split(' ').slice(0, 3).join(' ').split(' /')[0])).toEqual([
      'npm run typecheck',
      'npx eslint .',
      'npx prettier --check',
      'npx vitest list',
      'npx vitest run',
      'npx vite build',
      'node scripts/first-load.ts',
      'node scripts/red-then-green.ts origin/dev',
      'node scripts/red-then-green.ts --zone',
    ]);
    expect(out).toContain('boom in run');
    expect(out).toContain('Failed: types, format\n');
    expect(code).toBe(1);
  });

  it('shows what lint found, though its lines start with a slash', () => {
    const { run } = checkout();
    const { out } = run('^eslint');
    expect(out).toContain('/made/up/file.ts: what eslint found');
  });

  it('builds beside the logs as ci.yml does, and shows what the size limit said', () => {
    const { run } = checkout();
    const { out, code, calls } = run('first-load');
    const build = calls.find((c) => c.startsWith('npx vite build')) ?? '';
    expect(build).toMatch(/ --outDir \S+\/before-push\.\w+\/dist /);
    expect(build).toContain('with http://127.0.0.1:54321 sb_publishable_e2e');
    const built = / --outDir (\S+)/.exec(build)?.[1];
    expect(calls).toContain(`node scripts/first-load.ts ${built}`);
    expect(out).toContain('::error file=scripts/first-load.ts::first load: over the limit');
    expect(out).toContain('Failed: first load size\n');
    expect(code).toBe(1);
  });

  // A new one goes into scripts/before-push.sh, or into this list because it can't run there
  // (`npm ci`, the audit of the registry and the second zone).
  it('knows every command of ci.yml’s check job', () => {
    const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
    const check = ci.slice(ci.indexOf('\n  check:'), ci.indexOf('\n  planted:'));
    const commands = check
      .replace(/^\s*#.*$/gm, '')
      .match(/\bnpm (run )?[\w:-]+|\bnpx [\w-]+( [\w-]+)?|\bscripts\/[\w-]+\.(ts|sh)/g);
    expect([...new Set(commands)].sort()).toEqual([
      'npm audit',
      'npm ci',
      'npm run lint',
      'npm run typecheck',
      'npm test',
      'npx vite build',
      'scripts/first-load.ts',
      'scripts/red-then-green.ts',
      'scripts/tool-tests.sh',
    ]);
  });

  it.each([
    ['red-then-green.ts origin', 'new tests on old code'],
    ['red-then-green.ts --zone', 'far time zone tests'],
    ['^vitest list', 'unit tests'],
    ['^vitest run', 'unit tests'],
    ['^vite build', 'first load size'],
  ])('fails when %s fails', (fail, name) => {
    const { run } = checkout();
    const { out, code } = run(fail, '--all');
    expect(out).toContain(`Failed: ${name}\n`);
    expect(code).toBe(1);
  });

  it('fails when the test files can’t be listed, not when none reads the disk', () => {
    const { drop, run } = checkout();
    drop('src/reads.test.ts');
    expect(run('', '--all').code).toBe(0);
    drop('tests');
    const { out, code } = run('', '--all');
    expect(out).toContain('Failed: unit tests\n');
    expect(code).toBe(1);
  });

  it('runs the reached tests and every test that guards a file', () => {
    const { run } = checkout();
    const { calls, out, code } = run('', '--all');
    expect(calls).toContain(
      'npx vitest run src/reached.test.ts src/reads.test.ts tests/guard.test.ts --maxWorkers=2',
    );
    expect(out).toContain('All passed.');
    expect(out).not.toContain('WARNING');
    expect(code).toBe(0);
  });

  it('leaves the tools’ tests out when only the game changed, as GitHub does (#1816)', () => {
    const { git, put, run } = checkout();
    put('tests/pulse.test.ts', '');
    git('add', '-A');
    git('commit', '-qm', 'a tool test');
    git('push', '-q', 'origin', 'dev');
    put('src/new.test.ts', '');
    const ran = () => run('', '--all').calls.find((c) => c.startsWith('npx vitest run')) ?? '';
    expect(ran()).toContain('tests/guard.test.ts');
    expect(ran()).not.toContain('tests/pulse.test.ts');
    put('scripts/a.sh', '');
    expect(ran()).toContain('tests/pulse.test.ts');
  });

  it('judges uncommitted work without touching the branch or the index', () => {
    const { git, put, run } = checkout();
    expect(run('', '--all').head).toBe('HEAD');
    const before = git('rev-parse', 'HEAD');
    put('src/new.test.ts', 'new\n');
    const { head } = run('', '--all', 'No behavior change: moved');
    expect(git('show', `${head}:src/new.test.ts`)).toBe('new');
    expect(git('log', '-1', '--format=%s %P', head)).toBe(`No behavior change: moved ${before}`);
    expect(git('rev-parse', 'HEAD')).toBe(before);
    expect(git('status', '--porcelain')).toBe('?? src/new.test.ts');
  });

  it('judges the far time zone on the same commit as the new tests, uncommitted work in it', () => {
    const { git, put, run } = checkout();
    put('src/new.test.ts', 'new\n');
    const { calls } = run('', '--all');
    const call = calls.find((c) => c.startsWith('node scripts/red-then-green.ts --zone')) ?? '';
    expect(call).toMatch(/ --zone origin\/dev [0-9a-f]{40}$/);
    expect(git('show', `${call.split(' ').at(-1)}:src/new.test.ts`)).toBe('new');
  });

  it('plants no bugs when no listed file or its tests are touched', () => {
    const { put, run } = checkout();
    put('src/core/player/other.ts', 'x\n');
    const { calls, out } = run('', '--all');
    expect(calls.filter((c) => c.startsWith('planted-bugs'))).toEqual([]);
    expect(out).not.toContain('planted bugs');
  });

  it.each([
    ['the file itself', 'src/core/player/market.ts', 'src/core/player/market.ts'],
    [
      'a test named for it',
      'src/core/player/chests.test.ts',
      'src/core/player/chests.ts src/core/player/market.ts src/core/player/loot.ts',
    ],
  ])('plants bugs for %s, committed or not', (_, changed, moved) => {
    const { git, put, run } = checkout();
    put(changed, 'x\n');
    const planted = () => run('', '--all').calls.filter((c) => c.startsWith('planted-bugs'));
    const sorted = (line: string) => line.split(' ').sort();
    expect(planted().map(sorted)).toEqual([sorted(`planted-bugs ${moved}`)]);
    git('add', '-A');
    git('commit', '-qm', 'change');
    expect(planted().map(sorted)).toEqual([sorted(`planted-bugs ${moved}`)]);
  });

  it('fails on a file under its floor, and shows which', () => {
    const { put, run } = checkout();
    put('src/core/player/market.ts', 'x\n');
    const { out, code } = run('^planted-bugs', '--all');
    expect(out).toContain('LOW  src/core/player/market.ts: 89.29% (floor 91%)');
    expect(out).toContain('Failed: planted bugs\n');
    expect(code).toBe(1);
  });

  it('shows the end of the log when a Stryker run crashes', () => {
    const { put, run } = checkout();
    put('src/core/player/market.ts', 'x\n');
    const { out, code } = run('crash', '--all');
    expect(out).toContain('the error Stryker died of');
    expect(out).toContain('Planted bugs: a Stryker run failed');
    expect(code).toBe(1);
  });

  it('fails when the files the change can move can’t be listed', () => {
    const { run } = checkout();
    const { out, code } = run('moved', '--all');
    expect(out).toContain('Failed: planted bugs\n');
    expect(code).toBe(1);
  });

  it('says when the branch is behind dev', () => {
    const { git, run } = checkout();
    git('commit', '-qm', 'later', '--allow-empty');
    git('push', '-q', 'origin', 'dev');
    git('reset', '-q', '--hard', 'HEAD^');
    expect(run().out).toContain('1 commit(s) behind origin/dev');
  });

  it('by default runs only the quick part, and says what is left to GitHub', () => {
    const { put, run } = checkout();
    put('src/core/player/market.ts', 'x\n');
    const { calls, out, code } = run();
    expect(calls.map((c) => c.split(' ').slice(0, 3).join(' ').split(' /')[0])).toEqual([
      'npm run typecheck',
      'npx eslint .',
      'npx prettier --check',
      'npx vitest list',
      'npx vitest list',
      'npx vitest run',
      'npx vite build',
      'node scripts/first-load.ts',
    ]);
    expect(out).toContain('All quick checks passed.\nNot run here, left to GitHub’s draft run:');
    expect(out).not.toContain('All passed.');
    expect(code).toBe(0);
  });

  it('runs the reached tests, the changed ones and those named like a changed file', () => {
    const { git, put, drop, run } = checkout();
    put('scripts/gone.sh', 'x\n');
    put('tests/gone.test.ts', '');
    put('tests/tool.test.ts', '');
    put('tests/removed.test.ts', '');
    git('add', '-A');
    git('commit', '-qm', 'more');
    git('push', '-q', 'origin', 'dev');
    put('supabase/tests/committed.test.ts', '');
    git('add', '-A');
    git('commit', '-qm', 'change');
    put('src/new.test.ts', '');
    put('scripts/tool.sh', 'x\n');
    drop('scripts/gone.sh');
    drop('tests/removed.test.ts');
    expect(run().calls).toContain(
      'npx vitest run src/new.test.ts src/reached.test.ts supabase/tests/committed.test.ts tests/gone.test.ts tests/tool.test.ts --maxWorkers=2',
    );
  });

  it('leaves the untouched files of tests/ out when a trigger, not an import, named all', () => {
    const { put, run } = checkout();
    put('supabase/migrations/1.sql', 'x\n');
    put('scripts/tool.sh', 'x\n');
    put('tests/tool.test.ts', '');
    expect(run('forced').calls).toContain(
      'npx vitest run src/plain.test.ts src/reached.test.ts src/reads.test.ts supabase/tests/db.test.ts tests/tool.test.ts --maxWorkers=2',
    );
  });

  it('runs a test in tests/ that an import reaches', () => {
    const { run } = checkout();
    expect(run('imports').calls).toContain(
      'npx vitest run src/reached.test.ts tests/guard.test.ts --maxWorkers=2',
    );
  });

  it('runs no test, not the whole suite, when the change reaches none', () => {
    const { run } = checkout();
    const { calls, out, code } = run('nothing');
    expect(calls.filter((c) => c.startsWith('npx vitest run'))).toEqual([]);
    expect(out).toMatch(/^ok +unit tests/m);
    expect(code).toBe(0);
  });

  it('says how long a test step waited for the lock, apart from its work', async () => {
    const { run, hold } = checkout();
    await hold(5);
    expect(run().out).toMatch(/^ok +unit tests \(waited [1-9]\d*s, worked \d+s\)$/m);
  }, 30_000);

  it('fails when git can’t say what the change touched', () => {
    const { git, run } = checkout();
    git('checkout', '-q', '--orphan', 'x');
    git('commit', '-qm', 'no merge base');
    const { out, code } = run();
    expect(out).toContain('Failed: unit tests\n');
    expect(code).toBe(1);
  });

  // set -u would catch a missing merge base by itself; these two fail with `changed` already set.
  it.each(['git-diff', 'git-ls-files'])('fails when %s fails among the touched files', (fail) => {
    const { out, code } = checkout().run(fail);
    expect(out).toContain('Failed: unit tests\n');
    expect(code).toBe(1);
  });

  it('takes the message before --all too, and refuses an option it doesn’t know', () => {
    const { git, run } = checkout();
    const { head } = run('', 'No behavior change: moved', '--all');
    expect(git('log', '-1', '--format=%s', head)).toBe('No behavior change: moved');
    const typo = run('', '--al');
    expect(typo.code).toBe(2);
    expect(typo.calls).toEqual(['']);
  });
});
