// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// scripts/tool-tests.sh (#1816): which tests a change to the game alone leaves out, and the unit
// test step of ci.yml that asks it.
const script = existsSync('scripts/tool-tests.sh')
  ? readFileSync('scripts/tool-tests.sh', 'utf8')
  : '';
const listed = (
  /^TOOL_TESTS=\(\n([\s\S]*?)\n\)$/m.exec(script)?.[1]?.trim().split(/\s+/) ?? []
).map((name) => `tests/${name}.test.ts`);
const excludes = listed.map((file) => `--exclude=${file}\n`).join('');

let dir = '';
const write = (file: string, text: string, mode = 0o644) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text, { mode });
};
const git = (...args: string[]) =>
  spawnSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'commit.gpgsign=false',
    ].concat(args),
    { cwd: dir },
  );
/** A merge of a branch that writes `files` into dev, as GitHub and merge-when-green.sh make one. */
const merged = (...files: string[]) => mergedInto('dev', ...files);
const mergedInto = (base: string, ...files: string[]) => {
  git('checkout', '-qb', 'piece');
  for (const file of files) write(file, 'changed\n');
  git('add', '-A', ...files);
  git('commit', '-qm', 'piece', '--allow-empty');
  git('checkout', '-q', 'dev');
  git('merge', '-q', '--no-ff', 'piece', '-m', `premerge: #1 into ${base}`);
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tool-tests-'));
  git('init', '-qb', 'dev');
  mkdirSync(join(dir, 'scripts'));
  if (script) copyFileSync('scripts/tool-tests.sh', join(dir, 'scripts/tool-tests.sh'));
  write('src/old.ts', 'a line\n'.repeat(9));
  git('add', '-A');
  git('commit', '-qm', 'base');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ask = (base = 'HEAD^1') =>
  spawnSync('bash', [join(dir, 'scripts/tool-tests.sh'), base], { cwd: dir, encoding: 'utf8' });

describe('scripts/tool-tests.sh', () => {
  it.each([
    'src/core/a.ts',
    'content/core/a.json',
    'api/a.ts',
    'supabase/migrations/1.sql',
    'public/a.png',
    'art/a.py',
    'welcome/index.html',
    'index.html',
    'vercel.json',
    'playwright.config.ts',
  ])('leaves the listed tests out when only %s changed', (file) => {
    merged(file);
    expect(ask().stdout).toBe(excludes);
    expect(listed).toContain('tests/pulse.test.ts');
  });

  it.each([
    'scripts/places.sh',
    'tests/a.test.ts',
    'tests/e2e/a.spec.ts',
    '.claude/hooks/a.sh',
    '.github/workflows/ci.yml',
    'docs/process/CI.md',
    'plugins/a/b.ts',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'eslint.config.js',
    'tsconfig.json',
    'src/tsconfig.json',
    '.gitignore',
    'something-new.txt',
    // git quotes such a name, so it isn't taken for the game's.
    'src/é.ts',
  ])('runs all when %s changed beside the game', (file) => {
    merged('src/a.ts', file);
    const said = ask();
    expect([said.status, said.stdout]).toEqual([0, '']);
  });

  it('counts the old path of a file moved into the game', () => {
    write('scripts/moved.sh', 'a line\n'.repeat(9));
    git('add', '-A');
    git('commit', '-qm', 'a script');
    git('mv', 'scripts/moved.sh', 'src/moved.sh');
    git('commit', '-qm', 'moved');
    expect(ask('HEAD~1').stdout).toBe('');
  });

  it.each([
    ['nothing changed', 'HEAD'],
    ['the changes can’t be read', '0'.repeat(40)],
  ])('runs all when %s', (_, base) => {
    const said = ask(base);
    expect([said.status, said.stdout]).toEqual([0, '']);
  });
});

describe('ci.yml’s unit test step', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const step = /- id: unit\n {8}env:\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/.exec(ci)?.[1] ?? 'exit 99';
  /** What `npm` was asked. */
  const run = (event: string, base: string, unitOnly = '') => {
    write('bin/npm', '#!/bin/sh\necho "$*" >asked\n', 0o755);
    const r = spawnSync('bash', ['-e', '-c', step], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        GITHUB_EVENT_NAME: event,
        GITHUB_BASE_REF: base,
        UNIT_ONLY: unitOnly,
      },
    });
    const asked = existsSync(join(dir, 'asked')) ? readFileSync(join(dir, 'asked'), 'utf8') : '';
    return [r.status, asked.trim()];
  };
  const less = `test -- ${excludes.trim().split('\n').join(' ')}`;

  it('is told the inputs of premerge.yml', () => {
    expect(ci).toContain('UNIT_ONLY: ${{ inputs.unit-only }}\n');
  });

  it.each([
    ['a pull request into dev', 'pull_request', 'dev', ''],
    ['the test of a merge', 'push', '', 'true'],
  ])('leaves the listed tests out of %s that changes only the game', (_, event, base, only) => {
    merged('src/a.ts');
    expect(run(event, base, only)).toEqual([0, less]);
  });

  it.each([
    ['a pull request into main', 'pull_request', 'main', ''],
    ['the checkpoint', 'push', '', ''],
  ])('runs all on %s', (_, event, base, only) => {
    merged('src/a.ts');
    expect(run(event, base, only)).toEqual([0, 'test --']);
  });

  it('runs all on the test of a merge into main', () => {
    mergedInto('main', 'src/a.ts');
    expect(run('push', '', 'true')).toEqual([0, 'test --']);
  });

  it('runs all on a pull request into a stacked branch', () => {
    merged('src/a.ts');
    expect(run('pull_request', 'claude/a-branch')).toEqual([0, 'test --']);
  });

  it('runs all with no merge commit to read', () => {
    expect(run('pull_request', 'dev')).toEqual([0, 'test --']);
  });
});

// The guard on the list: no named test reads the game. It sees the usual ways, not every one.
const GAME = String.raw`(?:(?:src|content|api|supabase|public|art|welcome|playwright\.config|vite\.config)\b|index\.html|vercel\.json)`;
const READS = [
  String.raw`(?:from|import\()\s*'\.\./${GAME}`,
  String.raw`\b(?:readFileSync|readdirSync|globSync|copyFileSync|cpSync|resolve)\(\s*'${GAME}`,
  String.raw`\bjoin\((?:root|import\.meta\.dirname, '\.\.'),\s*'${GAME}`,
].map((pattern) => new RegExp(pattern));
const readsGame = (source: string) => READS.some((pattern) => pattern.test(source));

describe('the list', () => {
  it('names test files that are there, each once', () => {
    expect(listed.length).toBeGreaterThan(20);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.filter((file) => !existsSync(file))).toEqual([]);
  });

  it('names none that reads the game', () => {
    expect(listed.filter((file) => readsGame(readFileSync(file, 'utf8')))).toEqual([]);
  });

  // The tests that do read it show that the guard sees them.
  it.each(['step-numbers', 'milestone-probe', 'phone-specs', 'endings', 'version'])(
    'would refuse %s',
    (name) => {
      expect(readsGame(readFileSync(`tests/${name}.test.ts`, 'utf8'))).toBe(true);
      expect(listed).not.toContain(`tests/${name}.test.ts`);
    },
  );
});
