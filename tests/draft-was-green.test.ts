// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// After a green draft run, the full run on the same commit doesn't repeat the changed specs or the
// planted bugs (#1816). GitHub is a fake `gh` that answers from a file.
const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
const sha = 'a'.repeat(40);
let dir = '';
const write = (file: string, text: string, mode = 0o644) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text, { mode });
};
const read = (file: string) => readFileSync(join(dir, file), 'utf8');

type Run = { id: number; status: string; conclusion: string | null };
const done = (id: number, conclusion: string): Run => ({ id, status: 'completed', conclusion });
const github = (check_runs: Run[] | null, total = check_runs?.length) => {
  if (check_runs) write('answer', JSON.stringify({ total_count: total, check_runs }));
};
const env = () => ({
  ...process.env,
  PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
  GITHUB_REPOSITORY: 'o/r',
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'draft-green-'));
  // No answer file: the call fails, as when GitHub refuses.
  write(
    'bin/gh',
    `#!/bin/sh\necho "$2" >>"${dir}/asked"\n[ -f "${dir}/answer" ] || exit 1\njq -r "$4" "${dir}/answer"\n`,
    0o755,
  );
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  copyFileSync('scripts/draft-was-green.sh', join(dir, 'scripts/draft-was-green.sh'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('scripts/draft-was-green.sh', () => {
  const ask = (head = sha) =>
    spawnSync('bash', [join(dir, 'scripts/draft-was-green.sh'), head], {
      encoding: 'utf8',
      env: env(),
    });

  it('asks for the draft checks of that commit, and says true when the newest passed', () => {
    github([done(2, 'success'), done(1, 'failure')]);
    const said = ask();
    expect(read('asked')).toBe(
      `repos/o/r/commits/${sha}/check-runs?check_name=draft%20checks&per_page=100\n`,
    );
    expect(said.stdout).toBe('true\n');
    expect(said.stderr).toContain('success');
  });

  it.each<[string, Run[] | null, number?]>([
    ['red', [done(1, 'success'), done(2, 'failure')]],
    ['cancelled', [done(1, 'cancelled')]],
    ['skipped', [done(1, 'skipped')]],
    ['in_progress', [done(1, 'success'), { id: 2, status: 'in_progress', conclusion: null }]],
    ['none', []],
    ['more than a page', [done(1, 'success')], 101],
    ['can’t be read', null],
  ])('says false, and why, when the draft’s run is %s', (why, runs, total) => {
    github(runs, total);
    const said = ask();
    expect([said.status, said.stdout]).toEqual([0, 'false\n']);
    expect(said.stderr).toContain(why === 'red' ? 'failure' : why);
  });

  it('asks nothing and says false without a commit', () => {
    github([done(1, 'success')]);
    expect(ask('').stdout).toBe('false\n');
    expect(() => read('asked')).toThrow();
  });
});

describe('ci.yml after a draft', () => {
  const job = (name: string, next: string) =>
    ci.slice(ci.indexOf(`\n  ${name}:\n`), ci.indexOf(`\n  ${next}:\n`));
  const planted = job('planted', 'races');
  const asks =
    "if: github.event_name == 'pull_request' && !github.event.pull_request.draft && github.base_ref != 'main'\n";

  it('asks with the head commit, not the merge, and only on a ready pull request into dev', () => {
    expect(planted).toContain(`- id: draft\n        ${asks}`);
    for (const body of [planted, job('browser', 'all-checks')]) {
      expect(body).toContain('HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n');
      expect(body).toContain('GH_TOKEN: ${{ github.token }}\n');
    }
  });

  it('skips every later step of planted bugs on a green draft, and never the job', () => {
    const later = planted
      .slice(planted.indexOf('run: echo "green='))
      .split(/^ {6}- /m)
      .slice(1);
    expect(later).toHaveLength(4);
    for (const step of later) expect(step).toContain("steps.draft.outputs.green != 'true'");
    expect(planted.match(/^ {4}if: .*$/gm)).toEqual(['    if: ${{ !inputs.unit-only }}']);
  });

  it.each([
    ['success', 'green=true\n'],
    ['failure', 'green=false\n'],
    [null, 'green=false\n'],
  ])('planted bugs hears a draft that ended %s as %j', (end, out) => {
    if (end) github([done(1, end)]);
    const run = /run: (echo "green=.*)\n/.exec(planted)?.[1] ?? 'exit 1';
    const r = spawnSync('bash', ['-e', '-c', run], {
      cwd: dir,
      env: { ...env(), HEAD_SHA: sha, GITHUB_OUTPUT: join(dir, 'out') },
    });
    expect(r.status).toBe(0);
    expect(read('out')).toBe(out);
  });

  it.each([
    ['false', 'success', 'specs=\nfull=false\n'],
    ['false', 'failure', 'specs=tests/e2e/a.spec.ts\nfull=true\n'],
    ['false', null, 'specs=tests/e2e/a.spec.ts\nfull=true\n'],
    // The draft's own run does them.
    ['true', 'success', 'specs=tests/e2e/a.spec.ts\nfull=true\n'],
  ])('a run with draft=%s after a draft that ended %s repeats %j', (DRAFT, end, out) => {
    if (end) github([done(1, end)]);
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
          ...args,
        ],
        { cwd: dir },
      );
    copyFileSync('scripts/changed-specs.sh', join(dir, 'scripts/changed-specs.sh'));
    git('init', '-qb', 'dev');
    git('add', '-A');
    git('commit', '-qm', 'base');
    git('checkout', '-qb', 'piece');
    write('tests/e2e/a.spec.ts', 'x\n');
    git('add', 'tests');
    git('commit', '-qm', 'piece');
    git('checkout', '-q', 'dev');
    git('merge', '-q', '--no-ff', 'piece', '-m', 'merge');
    const step = /- id: scope\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/.exec(
      job('browser', 'all-checks'),
    );
    const r = spawnSync('bash', ['-e', '-c', step?.[1] ?? 'exit 1'], {
      cwd: dir,
      env: {
        ...env(),
        PART: 'changed specs 1 of 2',
        DRAFT,
        HEAD_SHA: sha,
        GITHUB_EVENT_NAME: 'pull_request',
        GITHUB_BASE_REF: 'dev',
        GITHUB_OUTPUT: join(dir, 'out'),
        GITHUB_STEP_SUMMARY: '',
      },
    });
    expect(r.status).toBe(0);
    expect(read('out')).toBe(out);
  });
});
