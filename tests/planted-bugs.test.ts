import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// scripts/planted-bugs.sh (#1089) in a throwaway folder, with a stand-in for Stryker.
let repo: string;

const rules = [
  ...readFileSync('scripts/planted-bugs.sh', 'utf8').matchAll(/^ {2}"(\S+) \d+"$/gm),
].map((m) => m[1] as string);
const write = (file: string, text: string, mode = 0o644) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text, { mode });
};
const run = (...args: string[]) =>
  spawnSync('bash', [join(repo, 'scripts/planted-bugs.sh'), ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${join(repo, 'bin')}:${process.env.PATH}`,
      GITHUB_OUTPUT: join(repo, 'output'),
    },
  });
type Files = Record<
  string,
  { mutants: { status: string; location: { start: { line: number } } }[] }
>;
const ledger = 'src/core/player/ledger.ts';
/** Gives the first `n` bugs in ledger.ts another status. */
const mark = (status: string, n: number) => (files: Files) =>
  files[ledger]?.mutants.slice(0, n).forEach((m) => (m.status = status));

/**
 * The stand-in notes what it was asked and writes a report: every planted bug caught, except in
 * economy.ts, where `killed` of 100 are.
 */
const fakeStryker = (killed: number, canary = 'Killed', change: (f: Files) => void = () => {}) => {
  const file = (caught: number) => ({
    mutants: Array.from({ length: 100 }, (_, i) => ({
      status: i < caught ? 'Killed' : 'Survived',
      location: { start: { line: 2 } },
    })),
  });
  const files = Object.fromEntries(rules.map((r) => [r, file(100)]));
  const economy = file(killed);
  // The bug in the constant, on line 1.
  economy.mutants[0] = { status: canary, location: { start: { line: 1 } } };
  files['src/core/progress/economy.ts'] = economy;
  change(files);
  // Writes where the run's own config says, as Stryker does.
  write(
    'bin/npx',
    `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync('asked', args.join(' ') + ' with ' + process.env.PLANTED_TESTS + '\\n');
const config = JSON.parse(fs.readFileSync(args[3], 'utf8'));
fs.appendFileSync('search', config.symlinkNodeModules + '\\n');
fs.writeFileSync(config.jsonReporter.fileName, ${JSON.stringify(JSON.stringify({ files }))});
`,
    0o755,
  );
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'planted-'));
  mkdirSync(join(repo, 'scripts'));
  copyFileSync('scripts/planted-bugs.sh', join(repo, 'scripts/planted-bugs.sh'));
  write('stryker.config.json', '{}');
  write('src/core/progress/economy.test.ts', '');
  write('src/core/progress/economy.ts', 'export const GOLD_PER_XP = 1 / 5;\n');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

// Each run starts a stand-in per listed file, and some tests run the script four times: over the
// 5 s default on a busy machine.
describe('scripts/planted-bugs.sh', { timeout: 30_000 }, () => {
  it('plants bugs in every listed file', () => {
    fakeStryker(100);
    expect(run().status).toBe(0);
    expect(rules).toHaveLength(25);
    const asked = readFileSync(join(repo, 'asked'), 'utf8');
    for (const rule of rules) expect.soft(asked, rule).toContain(`--mutate ${rule} `);
    // The test beside a file, and the ones listed for it.
    expect(asked).toContain('economy.ts --concurrency 1 with src/core/progress/economy.test.ts\n');
    expect(asked).toContain('src/subjects/morse/qso/chatter.test.ts');
  });

  // Stryker's search for node_modules reads every folder, also one another run is deleting (#1139).
  it('has no run search the repo for node_modules, which another run’s clean-up can break', () => {
    fakeStryker(100);
    expect(run().status).toBe(0);
    expect(readFileSync(join(repo, 'search'), 'utf8')).toBe('false\n'.repeat(rules.length));
  });

  const asked = () => readFileSync(join(repo, 'asked'), 'utf8').trim().split('\n').sort();
  const market = 'src/core/player/market.ts';

  it('plants bugs only in the files it is given, and on the canary’s one line', () => {
    fakeStryker(1);
    const r = run(market, market);
    expect(r.status).toBe(0);
    expect(asked()).toHaveLength(2);
    expect(asked()[0]).toContain(`--mutate ${market} --concurrency 1 with`);
    expect(asked()[1]).toContain('--mutate src/core/progress/economy.ts:1-1 --concurrency 1 with');
    expect(asked()[1]).toContain('src/core/progress/economy.test.ts');
    // Only the given file is judged and counted: economy.ts, far under its floor, is not.
    expect(r.stdout).not.toContain('src/core/progress/economy.ts:');
    expect(r.stdout).toContain(`ok   ${market}: 100.00%`);
  });

  it('still fails a run of some files when the canary was not caught', () => {
    fakeStryker(100, 'Survived');
    const r = run(market);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('was not caught');
  });

  it('plants the whole of economy.ts when it is given, and holds it to its floor', () => {
    fakeStryker(84);
    const r = run('src/core/progress/economy.ts');
    expect(asked()).toHaveLength(1);
    expect(asked()[0]).toContain('--mutate src/core/progress/economy.ts --concurrency 1 with');
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('LOW  src/core/progress/economy.ts: 84.00% (floor 85%)');
  });

  it('refuses a file that is not on the list, and runs nothing', () => {
    fakeStryker(100);
    const r = run(market, 'src/core/player/other.ts');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('src/core/player/other.ts is not on the list');
    expect(existsSync(join(repo, 'asked'))).toBe(false);
  });

  it('names the listed files that changed paths can move, and plants nothing', () => {
    fakeStryker(100);
    const moved = (...paths: string[]) => {
      const r = run('--moved', ...paths);
      expect(r.status).toBe(0);
      return r.stdout.split('\n').filter(Boolean).sort();
    };
    expect(moved()).toEqual([]);
    expect(moved('', 'README.md', 'src/core/player/marke?.ts', 'content/x.json')).toEqual([]);
    expect(moved(market, market)).toEqual([market]);
    // The test beside a file counts even when it is gone.
    expect(moved('src/core/player/market.test.ts')).toEqual([market]);
    // One named in braces.
    expect(moved('src/core/srs/reviews.test.ts')).toEqual([
      'src/core/progress/store.ts',
      'src/core/progress/subjectApi.ts',
      'src/core/srs/grades.ts',
      'src/core/srs/scheduler.ts',
    ]);
    expect(moved('src/subjects/arabic/combo-xp.test.ts')).toEqual([
      'src/subjects/arabic/lesson/report.ts',
    ]);
    expect(existsSync(join(repo, 'asked'))).toBe(false);
  });

  it('fails a file under its floor, and passes one on it', () => {
    fakeStryker(84);
    const low = run();
    expect(low.status).toBe(1);
    expect(low.stdout).toContain('LOW  src/core/progress/economy.ts: 84.00% (floor 85%)');
    fakeStryker(85);
    expect(run().status).toBe(0);
  });

  it('names each file under its floor, and writes no output for another job', () => {
    fakeStryker(84);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('LOW  src/core/progress/economy.ts: 84.00%');
    expect(existsSync(join(repo, 'output'))).toBe(false);
  });

  it('fails a run whose planted constant was not caught, whatever the scores', () => {
    fakeStryker(100, 'Survived');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('was not caught');
  });

  it('fails on an ignored bug, which would raise a score without a test', () => {
    for (const status of ['Ignored', 'Pending']) {
      fakeStryker(100, 'Killed', mark(status, 1));
      const r = run();
      expect(r.status).toBe(1);
      expect(r.stdout).toContain(`no test result: ${status} at ${ledger}:2`);
    }
  });

  it('counts a bug that errors as missed, and prints it', () => {
    // ledger.ts has a floor of 93: 7 errors leave it on the floor, 8 put it under.
    for (const status of ['RuntimeError', 'CompileError']) {
      fakeStryker(100, 'Killed', mark(status, 7));
      const on = run();
      expect(on.status).toBe(0);
      expect(on.stdout).toContain(`no test result: ${status} at ${ledger}:2`);
      expect(on.stdout).toContain(`ok   ${ledger}: 93.00%`);
      fakeStryker(100, 'Killed', mark(status, 8));
      const under = run();
      expect(under.status).toBe(1);
      expect(under.stdout).toContain(`LOW  ${ledger}: 92.00%`);
    }
  });

  it('fails a listed file the report has no bugs for', () => {
    fakeStryker(100, 'Killed', (files) => void (files[ledger] = { mutants: [] }));
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(`LOW  ${ledger}: 0.00%`);
  });

  it('fails when no bug was planted on the canary line', () => {
    fakeStryker(100, 'Killed', (files) => files['src/core/progress/economy.ts']?.mutants.shift());
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('was not caught');
  });

  it('fails when a Stryker run fails, even with every report written', () => {
    fakeStryker(100);
    write('bin/npx', `${readFileSync(join(repo, 'bin/npx'), 'utf8')}process.exit(1);\n`, 0o755);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('a Stryker run failed');
  });

  it('never reads an older report when the run writes none', () => {
    fakeStryker(100);
    expect(run().status).toBe(0);
    write('bin/npx', '#!/bin/sh\n', 0o755);
    expect(run().status).not.toBe(0);
  });
});

describe('--moved, for the pull request’s run (#1816)', () => {
  const moved = (...paths: string[]) =>
    run('--moved', ...paths)
      .stdout.split('\n')
      .filter(Boolean);

  it('names the file that changed, or whose test did, and none for another', () => {
    const market = 'src/core/player/market.ts';
    expect(moved(market)).toEqual([market]);
    expect(moved('src/core/player/market.test.ts')).toEqual([market]);
    expect(moved('src/core/player/other.ts', 'docs/a.md')).toEqual([]);
  });

  it.each([
    'scripts/planted-bugs.sh',
    'stryker.config.json',
    'vitest.planted.config.ts',
    'vite.config.ts',
    'package-lock.json',
    '.github/workflows/ci.yml',
  ])('names every listed file when %s changed', (path) => {
    expect(moved('docs/a.md', path)).toEqual(rules);
  });
});

// The planted job’s own step, on a made-up merge commit.
describe('ci.yml’s planted bugs step', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const job = ci.slice(ci.indexOf('\n  planted:\n'), ci.indexOf('\n  races:\n'));
  const script = /id: planted\n {8}run: \|\n((?: {10}.*\n)+)/.exec(job)?.[1] ?? 'exit 99';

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
      { cwd: repo },
    );
  const merged = (file: string) => {
    git('init', '-qb', 'dev');
    git('add', 'scripts');
    git('commit', '-qm', 'base');
    git('checkout', '-qb', 'piece');
    write(file, 'x\n');
    git('add', file);
    git('commit', '-qm', 'piece');
    git('checkout', '-q', 'dev');
    git('merge', '-q', '--no-ff', 'piece', '-m', 'merge');
  };
  /** What the step asked the script to run, with a stand-in that only answers `--moved` itself. */
  const step = (event = 'pull_request', base = 'dev', PATH = process.env.PATH) => {
    copyFileSync('scripts/planted-bugs.sh', join(repo, 'scripts/real.sh'));
    write(
      'scripts/planted-bugs.sh',
      '#!/bin/sh\n[ "$1" = --moved ] && exec bash scripts/real.sh "$@"\necho "run $*" >>ran\n',
      0o755,
    );
    const r = spawnSync('bash', ['-e', '-c', script], {
      cwd: repo,
      env: { ...process.env, PATH, GITHUB_EVENT_NAME: event, GITHUB_BASE_REF: base },
    });
    const ran = existsSync(join(repo, 'ran')) ? readFileSync(join(repo, 'ran'), 'utf8') : '';
    return [r.status, ran];
  };

  it.each([
    ['src/core/player/market.ts', 'run src/core/player/market.ts\n'],
    ['src/core/player/market.test.ts', 'run src/core/player/market.ts\n'],
    ['docs/a.md', ''],
  ])('on a pull request into dev that changes %s runs %j', (file, ran) => {
    merged(file);
    expect(step()).toEqual([0, ran]);
  });

  it.each([
    ['pull_request', 'main'],
    ['push', ''],
  ])('runs every file on a %s %s', (event, base) => {
    merged('docs/a.md');
    expect(step(event, base)).toEqual([0, 'run \n']);
  });

  it('fails when the changes can’t be listed', () => {
    expect(step()[0]).toBe(1);
  });

  it('picks a listed file whose test was renamed away', () => {
    write('src/core/player/market.test.ts', 'a test\n'.repeat(9));
    git('init', '-qb', 'dev');
    git('add', 'scripts', 'src');
    git('commit', '-qm', 'base');
    git('checkout', '-qb', 'piece');
    git('mv', 'src/core/player/market.test.ts', 'src/core/player/moved.test.ts');
    git('commit', '-qm', 'piece');
    git('checkout', '-q', 'dev');
    git('merge', '-q', '--no-ff', 'piece', '-m', 'merge');
    expect(step()).toEqual([0, 'run src/core/player/market.ts\n']);
  });

  it('fails, and plants nothing, when `--moved` fails', () => {
    merged('src/core/player/market.ts');
    write(
      'scripts/planted-bugs.sh',
      '#!/bin/sh\n[ "$1" = --moved ] && { echo src/core/player/market.ts; exit 1; }\necho "run $*" >>ran\n',
      0o755,
    );
    const r = spawnSync('bash', ['-e', '-c', script], {
      cwd: repo,
      env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request', GITHUB_BASE_REF: 'dev' },
    });
    expect([r.status, existsSync(join(repo, 'ran'))]).toEqual([1, false]);
  });

  it('fails, and plants nothing, when `git diff` fails', () => {
    merged('src/core/player/market.ts');
    const real = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
    write('bin/git', `#!/bin/sh\n[ "$1" = diff ] && exit 1\nexec ${real} "$@"\n`, 0o755);
    expect(step('pull_request', 'dev', `${join(repo, 'bin')}:${process.env.PATH}`)).toEqual([
      1,
      '',
    ]);
  });

  it('has the merge commit and its parents to read', () => {
    expect(job).toContain('fetch-depth: 2\n');
  });
});

// The script sees an ignored bug in the report; these settings would leave it out on purpose.
it('sets no option that leaves planted bugs out', () => {
  const config = JSON.parse(readFileSync('stryker.config.json', 'utf8')) as object;
  for (const key of ['ignorers', 'ignoreStatic', 'mutator', 'mutate'])
    expect(config).not.toHaveProperty(key);
});
