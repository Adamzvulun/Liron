// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// No hidden retries in the browser tests (#1087): a flaky test must fail CI, and the specs a
// pull request changes are repeated (scripts/changed-specs.sh, ci.yml).

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('gives a failed browser test no second try on CI', async () => {
  vi.stubEnv('CI', 'true');
  const { default: config } = await import('../playwright.config.ts');
  expect(config.retries).toBe(0);
});

describe('the changed specs', () => {
  const script = resolve('scripts/changed-specs.sh');
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
  const write = (file: string, lines: number) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), 'line\n'.repeat(lines));
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'x', '--allow-empty', '--no-gpg-sign');
    return git('rev-parse', 'HEAD');
  };
  const start = () => {
    dir = mkdtempSync(join(tmpdir(), 'specs-'));
    git('init', '-q');
    write('tests/e2e/gone.spec.ts', 3);
    return commit();
  };
  const run = (base: string, max: string) =>
    spawnSync('bash', [script, base, max], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
    });

  it('are the added and edited ones, not deleted specs or helpers', () => {
    const base = start();
    rmSync(join(dir, 'tests/e2e/gone.spec.ts'));
    write('tests/e2e/fake-supabase.ts', 2);
    write('tests/e2e/a.spec.ts', 1);
    commit();
    expect(run(base, '6')).toMatchObject({
      status: 0,
      stdout: 'tests/e2e/a.spec.ts\n',
      stderr: '',
    });
  });

  it('are none when no spec changed', () => {
    const base = start();
    write('src/a.ts', 1);
    commit();
    expect(run(base, '6')).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it('are capped, the most changed first, and the rest are named in a warning', () => {
    const base = start();
    write('tests/e2e/a.spec.ts', 1);
    write('tests/e2e/b.spec.ts', 9);
    write('tests/e2e/c.spec.ts', 5);
    commit();
    const out = run(base, '2');
    expect(out.stdout).toBe('tests/e2e/b.spec.ts\ntests/e2e/c.spec.ts\n');
    expect(out.stderr).toMatch(/^::warning .*tests\/e2e\/a\.spec\.ts/);
  });

  it('count deleted lines too: a spec that lost a wait is a changed spec', () => {
    start();
    write('tests/e2e/z.spec.ts', 20);
    const base = commit();
    write('tests/e2e/z.spec.ts', 2);
    write('tests/e2e/a.spec.ts', 1);
    commit();
    expect(run(base, '1').stdout).toBe('tests/e2e/z.spec.ts\n');
  });

  it('fail, rather than come back empty, when the base can’t be read', () => {
    start();
    expect(run('0000000000000000000000000000000000000000', '6').status).not.toBe(0);
  });
});
