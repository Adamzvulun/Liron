import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/checkpoint-due.sh (#1824): does this run of checkpoint.yml run everything? A fake `gh`.
// The trial with the merge gate is in merge-gate.test.ts.
const script = join(import.meta.dirname, '..', 'scripts', 'checkpoint-due.sh');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'due-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

// As GitHub writes a time: no fraction of a second.
const iso = (at: number) => new Date(at).toISOString().replace(/\.\d+Z$/, 'Z');
const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
type Run = { job?: string; run?: string | null; min?: number; sha?: string; attempt?: number };
const green: Run = { job: 'success' };
const red: Run = { job: 'failure', run: 'failure' };
const notDue: Run = { job: 'skipped' };

/** What it prints for these runs, newest first. `answer`: instead of the list of runs. */
function due(runs: Run[], env: Record<string, string> = {}, answer?: string) {
  const dir = mkdtempSync(join(tmp, 'gh-'));
  const workflow_runs = runs.map((r, i) => ({
    id: 100 - i,
    head_sha: r.sha ?? OLD,
    conclusion: r.run === undefined ? 'success' : r.run,
    run_attempt: r.attempt ?? 1,
    run_started_at: iso(Date.now() - (r.min ?? 10) * 60_000),
  }));
  writeFileSync(join(dir, 'runs'), answer ?? JSON.stringify({ workflow_runs }));
  runs.forEach((r, i) => {
    const jobs = r.job ? [{ name: 'checkpoint', conclusion: r.job, run_attempt: 1 }] : [];
    writeFileSync(join(dir, `jobs-${100 - i}`), JSON.stringify({ jobs }));
  });
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
case "$2" in
*workflows/checkpoint.yml/runs?branch=dev\\&per_page=100) cat "${dir}/runs" ;;
*/jobs?filter=all*) id=\${2%%/jobs*}; cat "${dir}/jobs-\${id##*/}" ;;
*) exit 1 ;;
esac
`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
  const out = spawnSync(script, [], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_RUN_ID: '500',
      GITHUB_EVENT_NAME: 'push',
      GITHUB_SHA: HEAD,
      ...env,
    },
    encoding: 'utf8',
    timeout: 20_000,
  });
  return out.stdout.trim();
}
const timed = { GITHUB_EVENT_NAME: 'schedule' };

describe('checkpoint-due.sh', () => {
  it.each<[string, Run[], string]>([
    ['a green one began just now', [green], 'false'],
    ['it began under three hours ago', [{ ...green, min: 179 }], 'false'],
    ['it began three hours ago', [{ ...green, min: 180 }], 'true'],
    ['the last is red', [red, green], 'true'],
    ['runs that weren’t due follow a red one', [notDue, notDue, red], 'true'],
    [
      'only runs that weren’t due follow an old green one',
      [notDue, { ...green, min: 200 }],
      'true',
    ],
    ['a cancelled one with no result follows', [{ run: 'cancelled' }, green], 'false'],
    ['a red one is being re-run', [{ run: null, attempt: 2 }, green], 'true'],
    ['there is no run at all', [], 'true'],
    ['no run has a result', [notDue, { run: 'cancelled' }], 'true'],
  ])('when %s, a push says %s', (_, runs, said) => {
    expect(due(runs)).toBe(said);
  });

  it('never counts its own run', () => {
    expect(due([red, green], { GITHUB_RUN_ID: '100' })).toBe('false');
  });

  it.each<[string, Run, string]>([
    ['dev holds nothing new after an old green one', { ...green, min: 500, sha: HEAD }, 'false'],
    ['dev holds nothing new after a red one', { ...red, sha: HEAD }, 'false'],
    ['dev holds a new commit and the green one is old', { ...green, min: 181 }, 'true'],
    ['dev holds a new commit and the green one is new', green, 'false'],
    ['dev holds a new commit and the last is red', red, 'true'],
  ])('when %s, a timed run says %s', (_, run, said) => {
    expect(due([run], timed)).toBe(said);
  });

  it.each([['2'], [''], ['x']])('runs everything on try “%s”', (GITHUB_RUN_ATTEMPT) => {
    expect(due([green], { GITHUB_RUN_ATTEMPT })).toBe('true');
  });

  it.each([['not json'], [''], ['{}'], ['{"message":"Not Found"}']])(
    'runs everything when the list of runs is “%s”, a timed run too',
    (answer) => {
      expect(due([green], {}, answer)).toBe('true');
      expect(due([green], timed, answer)).toBe('true');
    },
  );

  it('runs everything when the jobs can’t be read, a run has no time, or this run no number', () => {
    const odd = { workflow_runs: [{ id: 1, conclusion: 'success', run_attempt: 1 }] };
    expect(due([], {}, JSON.stringify(odd))).toBe('true');
    expect(due([green], { GITHUB_RUN_ID: '' })).toBe('true');
  });
});
