import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// scripts/planted-bugs.sh (#1089) in a throwaway repo, with a stand-in for Stryker.
let repo: string;

const write = (file: string, text: string, mode = 0o644) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text, { mode });
};
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo });
const run = (...args: string[]) =>
  spawnSync('bash', ['scripts/planted-bugs.sh', ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${join(repo, 'bin')}:${process.env.PATH}` },
  });
/** The stand-in writes a report where economy.ts has `killed` of 100 planted bugs caught. */
const fakeStryker = (killed: number, canary = 'Killed') => {
  const mutants = Array.from({ length: 100 }, (_, i) => ({
    status: i < killed ? 'Killed' : 'Survived',
    location: { start: { line: 2 } },
  }));
  // The bug in the constant, on line 1.
  mutants[0] = { status: canary, location: { start: { line: 1 } } };
  const report = JSON.stringify({ files: { 'src/core/progress/economy.ts': { mutants } } });
  write(
    'bin/npx',
    `#!/bin/sh\nmkdir -p reports/mutation\necho '${report}' > reports/mutation/mutation.json\n`,
    0o755,
  );
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'planted-'));
  mkdirSync(join(repo, 'scripts'));
  copyFileSync('scripts/planted-bugs.sh', join(repo, 'scripts/planted-bugs.sh'));
  write('src/core/progress/economy.ts', 'export const GOLD_PER_XP = 1 / 5;\n');
  write('src/core/progress/economy.test.ts', 'a');
  write('.gitignore', 'bin/\nreports/\n');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe('scripts/planted-bugs.sh', () => {
  it('does nothing, and says so, when no rule file changed', () => {
    write('src/other.ts', 'b');
    const r = run('HEAD');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('nothing to run');
  });

  it('picks a changed rule file, and one whose test alone changed or went', () => {
    write('src/core/progress/economy.ts', 'b');
    expect(run('--list', 'HEAD').stdout).toBe('src/core/progress/economy.ts\n');
    git('checkout', '-q', '.');
    rmSync(join(repo, 'src/core/progress/economy.test.ts'));
    expect(run('--list', 'HEAD').stdout).toBe('src/core/progress/economy.ts\n');
  });

  it('runs every file when the check itself changed', () => {
    write('stryker.config.json', '{}');
    expect(run('--list', 'HEAD').stdout.trim().split('\n')).toHaveLength(8);
  });

  it('fails on a base it can’t read, rather than finding nothing changed', () => {
    expect(run('no-such-ref').status).not.toBe(0);
  });

  it('fails a file under its floor, and passes one on it', () => {
    write('src/core/progress/economy.ts', 'export const GOLD_PER_XP = 1 / 5;\n// changed\n');
    fakeStryker(84);
    const low = run('HEAD');
    expect(low.status).toBe(1);
    expect(low.stdout).toContain('LOW  src/core/progress/economy.ts: 84.00% (floor 85%)');
    fakeStryker(85);
    expect(run('HEAD').status).toBe(0);
  });

  it('fails a run whose planted constant was not caught, whatever the scores', () => {
    write('src/core/progress/economy.ts', 'export const GOLD_PER_XP = 1 / 5;\n// changed\n');
    fakeStryker(100, 'Survived');
    const r = run('HEAD');
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('was not caught');
  });
});
