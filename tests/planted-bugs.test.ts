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
const run = () =>
  spawnSync('bash', [join(repo, 'scripts/planted-bugs.sh')], {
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

  it('fails a file under its floor, and passes one on it', () => {
    fakeStryker(84);
    const low = run();
    expect(low.status).toBe(1);
    expect(low.stdout).toContain('LOW  src/core/progress/economy.ts: 84.00% (floor 85%)');
    fakeStryker(85);
    expect(run().status).toBe(0);
  });

  it('gives CI the counts and each file under its floor', () => {
    fakeStryker(84);
    expect(run().status).toBe(1);
    expect(existsSync(join(repo, 'output'))).toBe(true);
    expect(readFileSync(join(repo, 'output'), 'utf8')).toBe(
      'result={"caught":2484,"missed":16,"low":["src/core/progress/economy.ts"],"canary":true}\n',
    );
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

// The script sees an ignored bug in the report; these settings would leave it out on purpose.
it('sets no option that leaves planted bugs out', () => {
  const config = JSON.parse(readFileSync('stryker.config.json', 'utf8')) as object;
  for (const key of ['ignorers', 'ignoreStatic', 'mutator', 'mutate'])
    expect(config).not.toHaveProperty(key);
});
