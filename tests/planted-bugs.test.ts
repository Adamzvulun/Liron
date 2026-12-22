import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    env: { ...process.env, PATH: `${join(repo, 'bin')}:${process.env.PATH}` },
  });
/**
 * The stand-in notes what it was asked and writes a report: every planted bug caught, except in
 * economy.ts, where `killed` of 100 are.
 */
const fakeStryker = (killed: number, canary = 'Killed') => {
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
  write(
    'bin/npx',
    `#!/bin/sh\necho "$@" > asked\nmkdir -p reports/mutation\necho '${JSON.stringify({ files })}' > reports/mutation/mutation.json\n`,
    0o755,
  );
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'planted-'));
  mkdirSync(join(repo, 'scripts'));
  copyFileSync('scripts/planted-bugs.sh', join(repo, 'scripts/planted-bugs.sh'));
  write('src/core/progress/economy.ts', 'export const GOLD_PER_XP = 1 / 5;\n');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe('scripts/planted-bugs.sh', () => {
  it('plants bugs in every listed file', () => {
    fakeStryker(100);
    expect(run().status).toBe(0);
    expect(rules).toHaveLength(8);
    expect(readFileSync(join(repo, 'asked'), 'utf8')).toContain(`--mutate ${rules.join(',')}`);
  });

  it('fails a file under its floor, and passes one on it', () => {
    fakeStryker(84);
    const low = run();
    expect(low.status).toBe(1);
    expect(low.stdout).toContain('LOW  src/core/progress/economy.ts: 84.00% (floor 85%)');
    fakeStryker(85);
    expect(run().status).toBe(0);
  });

  it('fails a run whose planted constant was not caught, whatever the scores', () => {
    fakeStryker(100, 'Survived');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('was not caught');
  });
});
