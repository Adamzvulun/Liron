// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The only way a draft is marked ready (#1488): scripts/ready.sh on a fake GitHub.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const SPEC = 'tests/e2e/hall.spec.ts';

let repo = '';
let fake = '';
let sha = '';
const git = (...args: string[]) => {
  const r = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const at = (name: string) => join(fake, name);
const answer = (name: string, value: unknown) =>
  writeFileSync(at(name), typeof value === 'string' ? value : JSON.stringify(value));
const tool = (name: string, body: string) => {
  writeFileSync(at(name), `#!/bin/sh\n${body}\n`);
  chmodSync(at(name), 0o755);
};
const read = (name: string) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : '');

const pull = (more: object = {}) =>
  answer('pull', {
    state: 'open',
    draft: true,
    head: { sha, ref: 'claude/x' },
    created_at: '2026-12-25T10:00:00Z',
    ...more,
  });
type Check = [name: string, conclusion: string | null];
const checks = (...runs: Check[]) =>
  answer('checks', {
    total_count: runs.length,
    check_runs: runs.map(([name, conclusion], id) => ({
      id,
      name,
      conclusion,
      status: conclusion ? 'completed' : 'in_progress',
    })),
  });

const TESTS = 'Run npx playwright test --shard 1/8';
const END = 'T Cleaning up orphan processes\n';
const summary = (spec: string) =>
  `T ##[error]  1) [phone] › ${spec}:7:1 › opens \nT ##[notice]  1 failed\n    [phone] › ${spec}:7:1 › opens \n${END}`;
/** One earlier run with one browser job. */
const earlier = (conclusion: string, step: string, log: string, more: object = {}) => {
  answer('runs', {
    workflow_runs: [
      {
        id: 5,
        created_at: '2026-12-25T11:00:00Z',
        head_repository: { full_name: 'adamzvulun/liron' },
        ...more,
      },
    ],
  });
  answer('jobs', {
    jobs: [
      {
        id: 9,
        name: 'browser (1 of 8)',
        conclusion,
        steps: [
          { name: 'Set up job', conclusion: 'success' },
          { name: step, conclusion },
        ],
      },
    ],
  });
  answer('log', log);
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'ready-'));
  fake = mkdtempSync(join(tmpdir(), 'ready-gh-'));
  mkdirSync(join(repo, 'scripts'));
  mkdirSync(join(repo, 'tests', 'e2e'), { recursive: true });
  for (const name of ['ready.sh', 'second-tries.ts', 'untrusted.ts'])
    copyFileSync(resolve('scripts', name), join(repo, 'scripts', name));
  chmodSync(join(repo, 'scripts', 'ready.sh'), 0o755);
  writeFileSync(join(repo, SPEC), '');
  git('init', '-qb', 'claude/x');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('add', '-A');
  git('commit', '-qm', 'start');
  sha = git('rev-parse', 'HEAD');
  pull();
  checks(['check', 'success'], ['draft checks', 'success']);
  answer('runs', { workflow_runs: [] });
  // As GitHub: the checks of this commit only.
  tool(
    'gh',
    `cd "${fake}"
for filter; do :; done
case "$*" in
*ready_for_review*) echo "$*" >>marked ;;
*/logs) cat log ;;
*/jobs\\?*) cat jobs ;;
*workflows/ci.yml/runs*) cat runs ;;
*commits/$(git -C "${repo}" rev-parse HEAD)/check-runs*) jq -r "$filter" checks ;;
*check-runs*) echo '{"total_count":0,"check_runs":[]}' | jq -r "$filter" ;;
*pulls/1*) jq -r "$filter" pull ;;
*) exit 1 ;;
esac`,
  );
  tool(
    'npx',
    `echo "$CHROMIUM_HEADLESS_SHELL $PHONE_ALL $*" >>"${at('played')}"
[ ! -f "${at('moves')}" ] || cp "${at('moves')}" "${at('pull')}"
[ ! -f "${at('red')}" ]`,
  );
  tool('sleep', ':');
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(fake, { recursive: true, force: true });
});

const ready = () => {
  const r = spawnSync(join(repo, 'scripts', 'ready.sh'), ['1'], {
    env: { ...env, PATH: `${fake}:${process.env.PATH}`, E2E_LOCK: at('lock') },
    encoding: 'utf8',
    timeout: 30_000,
  });
  return {
    ok: r.status === 0,
    said: r.stdout,
    noted: r.stderr,
    marked: read('marked').includes('pulls/1/ccr/ready_for_review'),
  };
};
const refused = (why: string) => ({
  ok: false,
  marked: false,
  noted: expect.any(String) as string,
  said: expect.stringContaining(why) as string,
});

describe('ready.sh', () => {
  it('marks a green draft with no earlier red run ready, with no browser run', () => {
    expect(ready()).toMatchObject({ ok: true, marked: true });
    expect(read('played')).toBe('');
  });

  it.each<[string, () => void, string]>([
    ['red', () => checks(['check', 'failure'], ['draft checks', 'failure']), 'not green: failure'],
    ['cancelled', () => checks(['draft checks', 'cancelled']), 'not green: cancelled'],
    ['missing', () => checks(), 'no draft run'],
    ['only a full run', () => checks(['all checks', 'success']), 'no draft run'],
    ['unfinished', () => checks(['check', null]), "hasn't finished"],
    ['unreadable', () => answer('checks', 'not json'), "couldn't read the checks"],
  ])('refuses a draft run that is %s', (_, set, why) => {
    set();
    expect(ready()).toEqual(refused(why));
  });

  it('refuses when only an older commit had a green draft run', () => {
    git('commit', '-qm', 'more', '--allow-empty');
    const newer = git('rev-parse', 'HEAD');
    git('reset', '-q', '--hard', sha);
    sha = newer;
    pull();
    expect(ready()).toEqual(refused('no draft run'));
  });

  it('refuses a pull request that is not an open draft', () => {
    pull({ draft: false });
    expect(ready()).toEqual(refused("isn't an open draft"));
    pull({ state: 'closed' });
    expect(ready()).toEqual(refused("isn't an open draft"));
  });

  it('runs a spec that was red earlier, on both, with GitHub’s browser', () => {
    earlier('failure', TESTS, summary(SPEC));
    expect(ready()).toMatchObject({ ok: true, marked: true });
    expect(read('played').split('\n')[0]).toBe(
      `playwright 1 playwright test ${SPEC} --trace off --pass-with-no-tests --grep-invert @timing --workers 2`,
    );
    expect(read('played')).toContain('--grep @timing --workers 1');
  });

  it('refuses a spec that was red earlier and is red again here', () => {
    earlier('failure', TESTS, summary(SPEC));
    answer('red', '');
    expect(ready()).toEqual(refused('is red here'));
  });

  it('refuses a tree that isn’t clean, or a checkout at another commit', () => {
    earlier('failure', TESTS, summary(SPEC));
    writeFileSync(join(repo, 'new.txt'), '');
    expect(ready()).toEqual(refused("isn't clean"));
    rmSync(join(repo, 'new.txt'));
    git('commit', '-qm', 'local', '--allow-empty');
    expect(ready()).toEqual(refused("isn't at"));
    expect(read('played')).toBe('');
  });

  it('says so when the red spec is since deleted', () => {
    earlier('failure', TESTS, summary('tests/e2e/gone.spec.ts'));
    expect(ready()).toMatchObject({
      ok: true,
      marked: true,
      said: expect.stringContaining('tests/e2e/gone.spec.ts went red earlier and is since deleted'),
    });
    expect(read('played')).toBe('');
  });

  const NO_LIST = '“browser (1 of 8)” of run 5 (job 9) ended without a full list';

  it.each(['timed_out', 'cancelled'])('runs the one spec a job that hung (%s) names', (end) => {
    earlier(end, TESTS, `T ##[error]  1) [phone] › ${SPEC}:7:1 › opens \n${END}`);
    const done = ready();
    expect(done).toMatchObject({ ok: true, marked: true });
    expect(done.noted).toContain(NO_LIST);
    expect(read('played')).toContain(`playwright test ${SPEC} `);
  });

  it.each([
    ['hung', 'cancelled', `T The operation was canceled.\n${END}`],
    ['never started the server', 'failure', `T Error: the server did not start\n${END}`],
  ])('goes on, saying so, when a job that %s names no spec', (_, end, log) => {
    earlier(end, TESTS, log);
    const done = ready();
    expect(done).toMatchObject({ ok: true, marked: true });
    expect(done.noted).toContain(NO_LIST);
    expect(read('played')).toBe('');
  });

  it.each<[string, () => void]>([
    ['empty', () => earlier('failure', TESTS, '')],
    ['cut short', () => earlier('failure', TESTS, summary(SPEC).replace(END, ''))],
    [
      'not there',
      () => {
        earlier('cancelled', TESTS, '');
        rmSync(at('log'));
      },
    ],
  ])('refuses a red run whose log is %s', (_, set) => {
    set();
    expect(ready()).toEqual(refused('NOT READY: '));
    expect(read('played')).toBe('');
  });

  it.each<[string, () => void]>([
    ['red outside the tests', () => earlier('failure', 'Run npm ci', '')],
    ['cancelled before its tests', () => earlier('cancelled', 'Run npm ci', '')],
    [
      'of an earlier pull request from the branch',
      () => earlier('failure', TESTS, summary(SPEC), { created_at: '2026-12-24T11:00:00Z' }),
    ],
  ])('needs no browser run for a run %s', (_, set) => {
    set();
    expect(ready()).toMatchObject({ ok: true, marked: true });
    expect(read('played')).toBe('');
  });

  it('refuses when another spec turns red while it runs', () => {
    earlier('failure', TESTS, summary(SPEC));
    answer('later', summary('tests/e2e/other.spec.ts'));
    tool('npx', `cp "${at('later')}" "${at('log')}"`);
    expect(ready()).toEqual(refused('gone red meanwhile'));
  });

  it('refuses when the head moves while it runs', () => {
    earlier('failure', TESTS, summary(SPEC));
    pull({ head: { sha: 'b'.repeat(40), ref: 'claude/x' } });
    copyFileSync(at('pull'), at('moves'));
    pull();
    expect(ready()).toEqual(refused('the head moved'));
  });
});
