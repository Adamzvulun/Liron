import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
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
echo "${name} $*" >>"${dir}/calls"
case "$*" in
  "vitest list"*) echo "$PWD/src/reached.test.ts" ;;
  eslint*) echo "/made/up/file.ts: what eslint found" ;;
esac
if [ -n "$FAIL" ] && echo "$*" | grep -qE "$FAIL"; then echo "boom in $1"; exit 1; fi
`,
    );
    chmodSync(fake, 0o755);
  }
  const run = (fail = '', ...args: string[]) => {
    writeFileSync(join(dir, 'calls'), '');
    const result = spawnSync('bash', [join(repo, 'scripts/before-push.sh'), ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        VITEST_LOCK: join(dir, 'lock'),
        TMPDIR: dir,
        FAIL: fail,
      },
    });
    const calls = readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n');
    const judged = calls.find((c) => c.startsWith('node ')) ?? '';
    return { out: result.stdout, code: result.status, calls, head: judged.split(' ').at(-1) ?? '' };
  };
  const drop = (path: string) => rmSync(join(repo, path), { recursive: true });
  return { git, put, drop, run };
}

describe('before-push.sh', () => {
  it('runs every step after a failure and names what failed', () => {
    const { run } = checkout();
    const { out, code, calls } = run('typecheck|prettier');
    expect(calls.map((c) => c.split(' ').slice(0, 3).join(' '))).toEqual([
      'npm run typecheck',
      'npx eslint .',
      'npx prettier --check',
      'npx vitest list',
      'npx vitest run',
      'node scripts/red-then-green.ts origin/dev',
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

  it.each([
    ['red-then-green', 'new tests on old code'],
    ['^vitest list', 'unit tests'],
    ['^vitest run', 'unit tests'],
  ])('fails when %s fails', (fail, name) => {
    const { run } = checkout();
    const { out, code } = run(fail);
    expect(out).toContain(`Failed: ${name}\n`);
    expect(code).toBe(1);
  });

  it('fails when the test files can’t be listed, not when none reads the disk', () => {
    const { drop, run } = checkout();
    drop('src/reads.test.ts');
    expect(run().code).toBe(0);
    drop('tests');
    const { out, code } = run();
    expect(out).toContain('Failed: unit tests\n');
    expect(code).toBe(1);
  });

  it('runs the reached tests and every test that guards a file', () => {
    const { run } = checkout();
    const { calls, out, code } = run();
    expect(calls).toContain(
      'npx vitest run src/reached.test.ts src/reads.test.ts tests/guard.test.ts --maxWorkers=2',
    );
    expect(out).toContain('All passed.');
    expect(out).not.toContain('WARNING');
    expect(code).toBe(0);
  });

  it('judges uncommitted work without touching the branch or the index', () => {
    const { git, put, run } = checkout();
    expect(run().head).toBe('HEAD');
    const before = git('rev-parse', 'HEAD');
    put('src/new.test.ts', 'new\n');
    const { head } = run('', 'No behavior change: moved');
    expect(git('show', `${head}:src/new.test.ts`)).toBe('new');
    expect(git('log', '-1', '--format=%s %P', head)).toBe(`No behavior change: moved ${before}`);
    expect(git('rev-parse', 'HEAD')).toBe(before);
    expect(git('status', '--porcelain')).toBe('?? src/new.test.ts');
  });

  it('says when the branch is behind dev', () => {
    const { git, run } = checkout();
    git('commit', '-qm', 'later', '--allow-empty');
    git('push', '-q', 'origin', 'dev');
    git('reset', '-q', '--hard', 'HEAD^');
    expect(run().out).toContain('1 commit(s) behind origin/dev');
  });
});
