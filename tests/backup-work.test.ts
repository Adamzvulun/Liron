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

// scripts/backup-work.sh against a bare repo on disk as origin.
const script = join(import.meta.dirname, '..', 'scripts', 'backup-work.sh');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'backup-work-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
};
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { env, encoding: 'utf8' }).trim();

// A checkout on claude/<name> with one pushed commit, holding the script.
function setup() {
  const base = mkdtempSync(join(tmp, 'w-'));
  const origin = join(base, 'origin.git');
  const dir = join(base, 'work');
  execFileSync('git', ['init', '-q', '--bare', origin]);
  execFileSync('git', ['init', '-q', '-b', 'claude/one', dir]);
  mkdirSync(join(dir, 'scripts'));
  copyFileSync(script, join(dir, 'scripts', 'backup-work.sh'));
  chmodSync(join(dir, 'scripts', 'backup-work.sh'), 0o755);
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'start');
  git(dir, 'remote', 'add', 'origin', origin);
  git(dir, 'push', '-q', 'origin', 'claude/one');
  return {
    dir,
    base,
    run: () => spawnSync(join(dir, 'scripts', 'backup-work.sh'), { env, encoding: 'utf8' }),
    write: (file: string, text: string) => writeFileSync(join(dir, file), text),
    copy: (name = 'one') => git(origin, 'rev-parse', `claude/backup-${name}`),
    files: () => git(origin, 'ls-tree', '--name-only', 'claude/backup-one').split('\n'),
  };
}

describe('backup-work.sh', () => {
  it('copies only what changed, and leaves the worktree and its index alone', () => {
    const repo = setup();
    const head = git(repo.dir, 'rev-parse', 'HEAD');
    // Nothing uncommitted: the branch's own commit, with its own date.
    expect(repo.run().status).toBe(0);
    expect(repo.copy()).toBe(head);

    repo.write('a.txt', 'changed\n');
    repo.write('new.txt', 'new\n');
    repo.write('.env.local', 'KEY=1\n');
    repo.write('gcp-credentials.json', '{}\n');
    repo.write('server.key', 'KEY\n');
    const before = git(repo.dir, 'status', '--porcelain');
    const index = readFileSync(join(repo.dir, '.git', 'index'));
    const out = repo.run();
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('left out .env.local');
    expect(repo.files()).toEqual(['a.txt', 'new.txt', 'scripts']);
    const first = repo.copy();
    expect(git(repo.dir, 'rev-parse', `${first}^`)).toBe(head);
    expect(git(repo.dir, 'status', '--porcelain')).toBe(before);
    expect(readFileSync(join(repo.dir, '.git', 'index')).equals(index)).toBe(true);
    expect(git(repo.dir, 'rev-parse', 'HEAD')).toBe(head);

    expect(repo.run().stdout).not.toContain('copied');
    expect(repo.copy()).toBe(first);
    repo.write('a.txt', 'again\n');
    expect(repo.run().stdout).toContain('one: copied');
    expect(repo.copy()).not.toBe(first);
  });

  // The same branch on a fresh machine: no memory of what was pushed.
  const elsewhere = (repo: ReturnType<typeof setup>) => {
    const dir = join(repo.base, 'fresh');
    execFileSync('git', ['clone', '-q', '-b', 'claude/one', join(repo.base, 'origin.git'), dir]);
    const script = join(dir, 'scripts', 'backup-work.sh');
    return {
      dir,
      run: () => spawnSync(script, { env, encoding: 'utf8' }),
      write: (file: string, text: string) => writeFileSync(join(dir, file), text),
    };
  };

  it.each([
    ['a clean tree', false],
    ['other unfinished work', true],
  ])('never replaces another machine’s copy with %s', (_, dirty) => {
    const repo = setup();
    repo.write('a.txt', 'only here\n');
    expect(repo.run().status).toBe(0);
    const held = repo.copy();
    const fresh = elsewhere(repo);
    if (dirty) fresh.write('a.txt', 'something else\n');
    const out = fresh.run();
    expect(out.status).toBe(0);
    expect(out.stdout).toContain(`cherry-pick -n ${held}`);
    expect(repo.copy()).toBe(held);
    // Brought back as the line says, it is this machine's to replace.
    if (dirty) git(fresh.dir, 'checkout', '-q', '.');
    git(fresh.dir, 'cherry-pick', '-n', held);
    expect(fresh.run().status).toBe(0);
    fresh.write('a.txt', 'more\n');
    expect(fresh.run().stdout).toContain('one: copied');
    expect(repo.copy()).not.toBe(held);
  });

  it('keeps the copy when its own tree goes clean on the same commit', () => {
    const repo = setup();
    repo.write('a.txt', 'only here\n');
    repo.run();
    const held = repo.copy();
    git(repo.dir, 'checkout', '-q', 'a.txt');
    expect(repo.run().status).toBe(0);
    expect(repo.copy()).toBe(held);
  });

  it('names a worktree it can’t copy and still copies the others', () => {
    const repo = setup();
    const other = join(repo.base, 'other');
    git(repo.dir, 'worktree', 'add', '-q', '-b', 'claude/two', other);
    repo.write('.env', 'KEY=1\n');
    git(repo.dir, 'add', '-f', '.env');
    git(repo.dir, 'commit', '-qm', 'a secret');
    const out = repo.run();
    expect(out.status).toBe(0);
    expect(out.stderr).toContain('not copied: one');
    expect(() => repo.copy()).toThrow();
    expect(repo.copy('two')).toBe(git(other, 'rev-parse', 'HEAD'));
  });
});
