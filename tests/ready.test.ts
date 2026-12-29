// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POLLED } from './polled.ts';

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
    mergeable: true,
    head: { sha, ref: 'claude/x' },
    base: { ref: 'dev' },
    created_at: '2026-12-25T10:00:00Z',
    ...more,
  });
/** What record-verdict.sh saves in .git/ for the commit. */
const verdictFile = (agent: string) => join(repo, '.git', 'waymark-verdicts', `${sha}.${agent}`);
const verdict = (agent: 'reviewer' | 'tester', says = 'PASS') => {
  mkdirSync(join(repo, '.git', 'waymark-verdicts'), { recursive: true });
  writeFileSync(verdictFile(agent), `${says}\n`);
};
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

/** The `all checks` runs of the commit once it is marked ready. */
const full = (...runs: [name: string, conclusion: string | null, id: number][]) =>
  answer('full', {
    check_runs: runs.map(([name, conclusion, id]) => ({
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
  const copied = [
    'ready.sh',
    'verdict-ok.sh',
    'browser-scope.sh',
    'second-tries.ts',
    'untrusted.ts',
  ];
  for (const name of copied) copyFileSync(resolve('scripts', name), join(repo, 'scripts', name));
  for (const name of ['ready.sh', 'verdict-ok.sh']) chmodSync(join(repo, 'scripts', name), 0o755);
  writeFileSync(join(repo, SPEC), '');
  // The line for GitHub's places has its own tests (places.test.ts); here it says what it was asked.
  writeFileSync(
    join(repo, 'scripts', 'places.sh'),
    `#!/bin/sh
echo "$*" >>"${at('placed')}"
[ "$1" = take ] || exit 0
[ ! -f "${at('pushed')}" ] || git -C "${repo}" commit -qm pushed --allow-empty
[ ! -f "${at('waited')}" ] || cp "${at('waited')}" "${at('pull')}"
[ ! -f "${at('reddens')}" ] || cp "${at('reddens')}" "${at('log')}"
[ ! -f "${at('sent-back')}" ] || cp "${at('sent-back')}" "${repo}/.git/waymark-verdicts/$(git -C "${repo}" rev-parse HEAD).reviewer"
`,
    { mode: 0o755 },
  );
  git('init', '-qb', 'claude/x');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('add', '-A');
  git('commit', '-qm', 'start');
  sha = git('rev-parse', 'HEAD');
  // Its own origin, with the base branch the verdicts are asked against.
  git('branch', 'dev');
  git('remote', 'add', 'origin', repo);
  verdict('reviewer');
  pull();
  checks(['check', 'success'], ['draft checks', 'success']);
  answer('runs', { workflow_runs: [] });
  full(['all checks', 'success', 100]);
  // As GitHub: the checks of this commit only.
  tool(
    'gh',
    `cd "${fake}"
for filter; do :; done
${POLLED}# After the place is taken, as many calls that match the flaky pattern fail as are left.
if [ -f left ] && [ -f placed ] && [ "$(cat left)" -gt 0 ] && echo "$*" | grep -qe "$(cat flaky)"; then
  echo $(($(cat left) - 1)) >left
  exit 1
fi
# The repo's present HEAD, with no git to start at each poll.
read -r head <"${repo}/.git/refs/heads/claude/x"
[ ! -f checked ] || head=$(cat checked)
case "$*" in
*ready_for_review*) echo "$*" >>marked ;;
*/logs) cat log ;;
*/jobs\\?*) cat jobs ;;
*workflows/ci.yml/runs*) cat runs ;;
*actions/runs\\?head_sha=*) polled commit-runs ;;
*check_name=all*) # the full run's checks are there once it is marked ready
  if [ -f marked ] || [ -f commit-runs ]; then polled full; else jq -r "$filter" older 2>/dev/null || echo 0; fi ;;
*commits/$head/check-runs*) polled checks ;;
*check-runs*) echo '{"total_count":0,"check_runs":[]}' | jq -r "$filter" ;;
*pulls/1*) jq -r "$filter" pull ;;
*) exit 1 ;;
esac`,
  );
  tool(
    'npx',
    `echo "$CHROMIUM_HEADLESS_SHELL $PHONE_ALL $*" >>"${at('played')}"
[ ! -f "${at('moves')}" ] || cp "${at('moves')}" "${at('pull')}"
! { [ -f "${at('red')}" ] && echo "$*" | grep -qF -e "$(cat "${at('red')}")"; }`,
  );
  // No shell to start at each of 270 polls.
  writeFileSync(at('sleep'), '#!/usr/bin/true\n', { mode: 0o755 });
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(fake, { recursive: true, force: true });
});

const ready = (more: NodeJS.ProcessEnv = {}) => {
  const r = spawnSync(join(repo, 'scripts', 'ready.sh'), ['1'], {
    env: { ...env, PATH: `${fake}:${process.env.PATH}`, E2E_LOCK: at('lock'), ...more },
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

  it('takes a place before it marks ready, and ends with the full run’s result', () => {
    const done = ready();
    expect(read('placed')).toBe('take 1 full\n');
    expect(done.said.trim().split('\n').slice(-2)).toEqual([
      `READY: #1 at ${sha}`,
      `FULL RUN GREEN: #1 at ${sha}`,
    ]);
  });

  it('marks nothing ready when the head moved while it waited for a place', () => {
    pull({ head: { sha: 'b'.repeat(40), ref: 'claude/x' } });
    copyFileSync(at('pull'), at('waited'));
    pull();
    expect(ready()).toEqual(refused('the head moved'));
    expect(read('placed')).toBe('take 1 full\ndrop 1\n');
  });

  it('marks nothing ready when a spec turns red while it waits for a place', () => {
    earlier('failure', TESTS, summary(SPEC));
    answer('reddens', summary('tests/e2e/other.spec.ts'));
    expect(ready()).toEqual(refused('gone red meanwhile'));
    expect(read('placed')).toBe('take 1 full\ndrop 1\n');
  });

  /** The pull request as it is once the place is taken. */
  const afterTheWait = (more: object) => {
    pull(more);
    copyFileSync(at('pull'), at('waited'));
    pull();
  };

  it('refuses when the branch conflicts with its base after the wait', () => {
    afterTheWait({ mergeable: false, mergeable_state: 'draft' });
    expect(ready()).toEqual(refused('conflicts with its base'));
    expect(read('placed')).toBe('take 1 full\ndrop 1\n');
  });

  it('asks again while GitHub hasn’t worked out whether it conflicts', () => {
    pull({ mergeable: false });
    copyFileSync(at('pull'), at('known'));
    afterTheWait({ mergeable: null, mergeable_state: 'unknown' });
    tool('sleep', `cp "${at('known')}" "${at('pull')}"`);
    expect(ready()).toEqual(refused('conflicts with its base'));
  });

  it('goes on when GitHub never works it out', () => {
    afterTheWait({ mergeable: null });
    expect(ready()).toMatchObject({ ok: true, marked: true });
  });

  const flaky = (call: string, times: number) => {
    answer('flaky', call);
    answer('left', String(times));
  };

  // One run of the script in each: two in one test passed the 5 s limit on GitHub (#1624).
  describe.each([
    ['the pull request', 'pulls/1 ', "couldn't read #1"],
    ['the red specs', 'ci.yml/runs', 'NOT READY'],
    ['the checks before marking', 'check_name=all', "couldn't read the checks"],
  ])('reads of %s that fail after the wait', (_, call, why) => {
    it('keeps its turn when they are few', () => {
      flaky(call, 3);
      expect(ready()).toMatchObject({ ok: true, marked: true });
      expect(read('placed')).toBe('take 1 full\n');
    });

    it('gives its turn back when they never stop failing', () => {
      flaky(call, 99);
      expect(ready()).toEqual(refused(why));
      expect(read('placed')).toBe('take 1 full\ndrop 1\n');
    });
  });

  describe('right after a push, the pull request can name the old commit (#1756)', () => {
    const OLD = 'b'.repeat(40);
    const stale = () => {
      copyFileSync(at('pull'), at('right'));
      pull({ head: { sha: OLD, ref: 'claude/x' } });
    };
    const slept = () => read('slept').split('\n').length - 1;

    it('asks again, and goes on with the commit the branch is at', () => {
      stale();
      tool(
        'sleep',
        `echo >>"${at('slept')}"; [ $(wc -l <"${at('slept')}") -lt 2 ] || cp "${at('right')}" "${at('pull')}"`,
      );
      const done = ready();
      expect(done).toMatchObject({ ok: true, marked: true });
      expect(done.said).toContain(`READY: #1 at ${sha}`);
      expect(slept()).toBe(2);
    });

    it('ends when they still disagree after a minute, taking no place', () => {
      stale();
      tool('sleep', `echo "$1" >>"${at('slept')}"`);
      expect(ready()).toEqual(
        refused(`after a minute #1 still names ${OLD} and its branch is at ${sha}`),
      );
      expect(read('slept')).toBe('10\n'.repeat(6));
      expect(read('placed')).toBe('');
    });

    it('ends when the head moves during that wait', () => {
      stale();
      tool('sleep', `git -C "${repo}" commit -qm meanwhile --allow-empty`);
      expect(ready()).toEqual(refused(`the head moved from ${sha} to `));
      expect(read('placed')).toBe('');
    });

    it('marks nothing when the branch moves and the pull request doesn’t say so yet', () => {
      answer('pushed', '');
      expect(ready()).toEqual(refused(`the head moved from ${sha} to `));
      expect(read('placed')).toBe('take 1 full\ndrop 1\n');
    });

    it.each([
      [2, true],
      [99, false],
    ])('asks again for a branch it can’t read (%i failures)', (times, ok) => {
      const real = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
      answer('left', String(times));
      answer('flaky', 'nothing of gh’s');
      tool(
        'git',
        `if [ "$1" = ls-remote ] && [ "$(cat "${at('left')}")" -gt 0 ]; then
  echo $(($(cat "${at('left')}") - 1)) >"${at('left')}"
  exit 1
fi
exec ${real} "$@"`,
      );
      const done = ready();
      expect(done).toMatchObject({ ok, marked: ok });
      if (!ok) expect(done.said).toContain("couldn't read the branch claude/x");
    });
  });

  // A draft into another base ends in another name (#1816): it is waited for and judged the same.
  it('refuses a red draft run of a draft into another base, without waiting it out', () => {
    checks(['draft checks (not into dev)', 'failure']);
    expect(ready()).toEqual(refused('not green: failure'));
  });

  it('takes no place for a draft it refuses', () => {
    checks(['draft checks', 'failure']);
    expect(ready()).toEqual(refused('not green'));
    expect(read('placed')).toBe('');
  });

  describe('the verdicts the merge needs (#1723)', () => {
    /** A piece for players: the head changes content/. */
    const forPlayers = () => {
      mkdirSync(join(repo, 'content'));
      writeFileSync(join(repo, 'content', 'a.json'), '{}');
      git('add', '-A');
      git('commit', '-qm', 'content');
      sha = git('rev-parse', 'HEAD');
      pull();
    };

    const last = (said: string) => said.trim().split('\n').at(-1);
    const waiting = (agent: string) =>
      `NOT READY: draft checks green; no ${agent} PASS covers ${sha}`;
    /** The draft's run is still going, and ends at the first wait, after `then`. */
    const running = (then = ':') => {
      checks(['draft checks', 'success']);
      copyFileSync(at('checks'), at('green'));
      checks(['draft checks', null]);
      tool('sleep', `cp "${at('green')}" "${at('checks')}"; ${then}`);
    };

    it.each<[string, () => void]>([
      ['reviewer', () => rmSync(verdictFile('reviewer'))],
      [
        'tester',
        () => {
          forPlayers();
          verdict('reviewer');
        },
      ],
    ])('waits for the draft’s run with no %s PASS, then ends, taking no place', (agent, set) => {
      earlier('failure', TESTS, summary(SPEC));
      set();
      running(`touch "${at('slept')}"`);
      const done = ready();
      expect(done).toMatchObject({ ok: false, marked: false });
      expect(last(done.said)).toBe(waiting(agent));
      expect(existsSync(at('slept'))).toBe(true);
      expect(read('played')).toBe('');
      expect(read('placed')).toBe('');
    });

    it('goes on to ready when the PASS comes during that wait', () => {
      rmSync(verdictFile('reviewer'));
      running(`echo PASS >"${verdictFile('reviewer')}"`);
      expect(ready()).toMatchObject({ ok: true, marked: true });
      expect(read('placed')).toBe('take 1 full\n');
    });

    it('refuses when changes are asked for during that wait', () => {
      rmSync(verdictFile('reviewer'));
      running(`echo CHANGES NEEDED >"${verdictFile('reviewer')}"`);
      expect(ready()).toEqual(refused('NOT READY: the reviewer asked for changes'));
      expect(read('placed')).toBe('');
    });

    it('says a red draft run on a draft with no PASS yet', () => {
      rmSync(verdictFile('reviewer'));
      checks(['draft checks', 'failure']);
      expect(ready()).toEqual(refused('not green: failure'));
    });

    const REPAIR = 'Why.\r\nFixes dev: the hall spec\r\n';

    it('marks the repair of a red dev ready without a PASS', () => {
      rmSync(verdictFile('reviewer'));
      pull({ body: REPAIR });
      expect(ready()).toMatchObject({ ok: true, marked: true });
    });

    it('marks nothing when the repair line is taken out while it waits for a place', () => {
      rmSync(verdictFile('reviewer'));
      afterTheWait({ body: '' });
      pull({ body: REPAIR });
      expect(ready()).toEqual(refused('NOT READY: no reviewer PASS covers'));
      expect(read('placed')).toBe('take 1 full\ndrop 1\n');
    });

    it('marks nothing when the pull request’s text can’t be read', () => {
      rmSync(verdictFile('reviewer'));
      pull({ body: 5 }); // the text's own filter fails on a number; the other reads don't
      expect(ready()).toEqual(refused("NOT READY: couldn't read the text of #1"));
    });

    it.each(['text that only mentions Fixes dev: mid-line', null])(
      'takes a pull request with the text %s for no repair',
      (body) => {
        rmSync(verdictFile('reviewer'));
        pull({ body });
        const done = ready();
        expect(done.marked).toBe(false);
        expect(last(done.said)).toBe(waiting('reviewer'));
      },
    );

    it.each([undefined, REPAIR])(
      'refuses CHANGES NEEDED at once, before any browser run or wait (text: %s)',
      (body) => {
        earlier('failure', TESTS, summary(SPEC));
        verdict('reviewer', 'CHANGES NEEDED');
        pull({ body });
        tool('sleep', 'exit 1');
        expect(ready()).toEqual(refused('NOT READY: the reviewer asked for changes'));
        expect(read('played')).toBe('');
        expect(read('placed')).toBe('');
      },
    );

    it('marks a piece for players with both passes ready', () => {
      forPlayers();
      verdict('reviewer');
      verdict('tester');
      expect(ready()).toMatchObject({ ok: true, marked: true });
    });

    it('gives the place back when a review asks for changes during the wait', () => {
      answer('sent-back', 'CHANGES NEEDED\n');
      expect(ready()).toEqual(refused('NOT READY: the reviewer asked for changes'));
      expect(read('placed')).toBe('take 1 full\ndrop 1\n');
    });

    it('refuses when the branches can’t be fetched', () => {
      git('branch', '-qD', 'dev');
      expect(ready()).toEqual(refused("couldn't fetch dev and claude/x"));
    });

    it('only waits for a pull request that is ready already, verdicts or not', () => {
      rmSync(verdictFile('reviewer'));
      pull({ draft: false });
      answer('commit-runs', {
        workflow_runs: [
          { id: 8, status: 'completed', check_suite_id: 80, path: '.github/workflows/ci.yml' },
        ],
      });
      answer('full', {
        check_runs: [
          {
            ...{ id: 1, name: 'all checks', conclusion: 'success', status: 'completed' },
            check_suite: { id: 80 },
          },
        ],
      });
      expect(ready().said).toContain('FULL RUN GREEN');
    });
  });

  // #1783: a change to settings or our own tools alone runs its one full run beside its review.
  describe('the short way', () => {
    const write = (file: string) => {
      mkdirSync(dirname(join(repo, file)), { recursive: true });
      writeFileSync(join(repo, file), `# ${file}\n`, { flag: 'a' });
    };
    const commit = () => {
      git('add', '-A');
      git('commit', '-qm', 'piece');
      sha = git('rev-parse', 'HEAD');
      pull();
    };
    /** A piece with these files, its draft run still going for good, and no PASS. */
    const piece = (...files: string[]) => {
      files.forEach(write);
      commit();
      checks(['draft checks', null]);
    };
    const short = () => {
      const done = ready();
      expect(done).toMatchObject({ ok: true, marked: true });
      expect(read('placed')).toBe('take 1 full\n');
    };
    const todays = () => {
      const done = ready();
      expect(done.marked).toBe(false);
      expect(done.said).toContain("hasn't finished");
      expect(read('placed')).toBe('');
    };

    it.each([
      ['scripts/why-lost.ts'],
      ['.github/workflows/ci.yml'],
      ['.github/workflows/checkpoint.yml', 'tests/a.test.ts', 'docs/a.md', '.claude/a', 'A.md'],
      ['scripts/places.sh', 'docs/a.md'],
      ['src/core/a.test.ts'],
    ])('marks ready with no PASS and no wait for the draft’s run: %s', (...files) => {
      piece(...files);
      short();
    });

    it('waits for no draft run with the PASS in either', () => {
      piece('docs/a.md');
      verdict('reviewer');
      short();
    });

    it.each([
      ['scripts/first-load.ts'],
      ['scripts/a-new-tool.ts'],
      ['src/a.ts'],
      ['src/note.md'],
      ['public/a.md'],
      ['welcome/a.md'],
      ['docs/design/landing/copy.md'],
      ['tests/e2e/a.test.ts'],
      ['tests/e2e/a.spec.ts'],
      ['docs/a.md', 'content/a.json'],
      ['.github/workflows/ci.yml', 'package.json'],
      ['.github/workflows/ci.yml', 'scripts/places.sh'],
      ['scripts/browser-scope.sh'],
      ['scripts/ready.sh'],
      ['scripts/merge-when-green.sh'],
      ['scripts/verdict-ok.sh'],
      ['.claude/hooks/lead-guard.sh'],
      ['supabase/migrations/1.sql'],
      ['supabase/tests/a.test.ts'],
      ['.github/workflows/db-migrate.yml'],
      ['.github/workflows/backup.yml'],
      ['.github/workflows/tarab.yml'],
      ['.github/workflows/keep-alive.yml'],
    ])('takes today’s way for %s', (...files) => {
      piece(...files);
      todays();
    });

    it.each([
      ['supabase/a.sql', 'docs/a.sql'],
      ['.claude/hooks/a.sh', 'docs/a.sh'],
      ['src/a.ts', 'docs/a.ts'],
    ])('counts the old path of a file renamed from %s', (from, to) => {
      write(from);
      commit();
      git('branch', '-qf', 'dev');
      mkdirSync(join(repo, 'docs'), { recursive: true });
      git('mv', from, to);
      piece();
      todays();
    });

    it('takes today’s way for a deleted database file', () => {
      write('supabase/a.sql');
      commit();
      git('branch', '-qf', 'dev');
      git('rm', '-q', 'supabase/a.sql');
      piece('docs/a.md');
      todays();
    });

    it.each([
      ['fails', 'exit 1'],
      ['is empty', 'exit 0'],
    ])('takes today’s way when the list of files %s', (_, end) => {
      const real = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim();
      piece('docs/a.md');
      tool(
        'git',
        `case "$*" in "diff --name-only --no-renames "*) ${end} ;; esac\nexec ${real} "$@"`,
      );
      todays();
    });

    it('is still stopped by changes asked for', () => {
      piece('docs/a.md');
      verdict('reviewer', 'CHANGES NEEDED');
      expect(ready()).toEqual(refused('NOT READY: the reviewer asked for changes'));
      expect(read('placed')).toBe('');
    });

    it('gives the place back when changes are asked for during the wait', () => {
      piece('docs/a.md');
      answer('sent-back', 'CHANGES NEEDED\n');
      expect(ready()).toEqual(refused('NOT READY: the reviewer asked for changes'));
      expect(read('placed')).toBe('take 1 full\ndrop 1\n');
    });

    it('takes today’s way from a checkout at another commit', () => {
      piece('src/a.ts');
      git('checkout', '-q', '--detach', 'dev');
      write('docs/b.md');
      git('add', '-A');
      git('commit', '-qm', 'elsewhere');
      todays();
    });

    // So that the never-list can't fall behind: GitHub's own token aside, a secret is live access.
    const withSecrets = readdirSync(resolve('.github/workflows'))
      .map((name) => `.github/workflows/${name}`)
      .filter((file) =>
        /\bsecrets(?!\.GITHUB_TOKEN\b)\s*[.[:]/.test(readFileSync(resolve(file), 'utf8')),
      );

    it('finds the workflows that hold a secret, however they name it', () => {
      expect(withSecrets).toContain('.github/workflows/keep-alive.yml');
      expect(withSecrets).toContain('.github/workflows/db-migrate.yml');
    });

    it.each(withSecrets)('takes today’s way for a workflow with a secret: %s', (file) => {
      piece(file);
      todays();
    });

    it('takes no words for it: only the files', () => {
      piece('src/a.ts');
      pull({ body: 'The short way: docs only.' });
      todays();
    });
  });

  it.each<[string, () => void, string]>([
    ['red', () => full(['all checks', 'failure', 100]), 'failure'],
    ['still going after 90 minutes', () => full(['all checks', null, 100]), 'not finished'],
    [
      'only an earlier ready’s green one',
      () => {
        answer('older', { check_runs: [{ id: 100 }] });
        full(['all checks', 'success', 100]);
      },
      'not finished',
    ],
    ['unreadable', () => answer('full', 'not json'), 'can’t be read'],
  ])('ends non-zero when the full run is %s', (_, set, why) => {
    set();
    const done = ready();
    expect(done).toMatchObject({ ok: false, marked: true });
    expect(done.said.trim().split('\n').at(-1)).toContain(`FULL RUN NOT GREEN`);
    expect(done.said).toContain(why);
  });

  it.each<[string, () => void, string]>([
    ['red', () => checks(['check', 'failure'], ['draft checks', 'failure']), 'not green: failure'],
    ['cancelled', () => checks(['draft checks', 'cancelled']), 'not green: cancelled'],
    ['missing', () => checks(), 'no draft run'],
    [
      'on more than one page of checks',
      () => answer('checks', { ...JSON.parse(read('checks')), total_count: 101 }),
      'more than one page of checks',
    ],
    ['only a full run', () => checks(['all checks', 'success']), 'no draft run'],
    ['unfinished', () => checks(['check', null]), "hasn't finished"],
    ['unreadable', () => answer('checks', 'not json'), "couldn't read the checks"],
  ])('refuses a draft run that is %s', (_, set, why) => {
    set();
    expect(ready()).toEqual(refused(why));
  });

  it('refuses when only an older commit had a green draft run', () => {
    answer('checked', sha);
    git('commit', '-qm', 'more', '--allow-empty');
    sha = git('rev-parse', 'HEAD');
    verdict('reviewer');
    pull();
    expect(ready()).toEqual(refused('no draft run'));
  });

  it('refuses a pull request that is not open', () => {
    pull({ state: 'closed', draft: false });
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

  it('refuses a spec red in the main run here, though its @timing run is green', () => {
    earlier('failure', TESTS, summary(SPEC));
    answer('red', '--grep-invert');
    expect(ready()).toEqual(refused('is red here'));
  });

  it.each([
    ['the tree changed', `touch "${SPEC}.new"`, "isn't clean"],
    ['HEAD moved', 'git commit -qm meanwhile --allow-empty', "isn't at"],
  ])('refuses when %s during the local run', (_, change, why) => {
    earlier('failure', TESTS, summary(SPEC));
    tool('npx', `cd "${repo}" && ${change}`);
    expect(ready()).toEqual(refused(why));
  });

  describe('run again on a pull request that is ready already', () => {
    type Run = [id: number, status: string, suite: number];
    const runsOf = (...list: Run[]) =>
      answer('commit-runs', {
        workflow_runs: list.map(([id, status, check_suite_id]) => ({
          ...{ id, status, check_suite_id },
          path: '.github/workflows/ci.yml',
        })),
      });
    const gates = (...list: [suite: number, conclusion: string][]) =>
      answer('full', {
        check_runs: list.map(([suite, conclusion], id) => ({
          ...{ id, name: 'all checks', conclusion, status: 'completed' },
          check_suite: { id: suite },
        })),
      });
    beforeEach(() => pull({ draft: false }));
    const last = (said: string) => said.trim().split('\n').at(-1);

    it.each([
      ['success', true, `FULL RUN GREEN: #1 at `],
      ['failure', false, `FULL RUN NOT GREEN (failure): #1 at `],
    ])('reports a result that is there at once: %s', (conclusion, ok, line) => {
      runsOf([8, 'completed', 80], [7, 'completed', 70]);
      gates([80, conclusion]);
      tool('sleep', 'exit 1');
      const done = ready();
      expect(done).toMatchObject({ ok, marked: false });
      expect(last(done.said)).toBe(line + sha);
      expect(read('placed')).toBe('');
      expect(read('played')).toBe('');
    });

    it('waits for a run still going, and takes none of an earlier ready’s results', () => {
      // While it waits, the newest run ends, and its green gate with it turns red.
      runsOf([9, 'completed', 90], [7, 'completed', 70]);
      gates([70, 'success'], [90, 'failure']);
      copyFileSync(at('commit-runs'), at('ended'));
      copyFileSync(at('full'), at('red-gate'));
      runsOf([9, 'in_progress', 90], [7, 'completed', 70]);
      gates([70, 'success'], [90, 'success']);
      tool(
        'sleep',
        `cp "${at('ended')}" "${at('commit-runs')}"; cp "${at('red-gate')}" "${at('full')}"`,
      );
      expect(last(ready().said)).toBe(`FULL RUN NOT GREEN (failure): #1 at ${sha}`);
    });

    it.each<[string, () => void]>([
      ['only the draft’s run', () => runsOf([5, 'completed', 50])],
      ['no run', () => runsOf()],
    ])('takes nothing for green with %s', (_, set) => {
      set();
      gates([70, 'success']);
      const done = ready();
      expect(done).toMatchObject({ ok: false, marked: false });
      expect(last(done.said)).toContain('FULL RUN NOT GREEN (unknown, not finished');
    });

    it('ends non-zero when the runs can’t be read', () => {
      answer('commit-runs', 'not json');
      expect(ready().said).toContain('can’t be read');
    });

    it('refuses a checkout at another commit', () => {
      git('checkout', '-q', '--detach');
      git('commit', '-qm', 'local', '--allow-empty');
      expect(ready()).toEqual(refused("isn't at"));
    });
  });

  it('refuses a tree that isn’t clean, or a checkout at another commit', () => {
    earlier('failure', TESTS, summary(SPEC));
    writeFileSync(join(repo, 'new.txt'), '');
    expect(ready()).toEqual(refused("isn't clean"));
    rmSync(join(repo, 'new.txt'));
    git('checkout', '-q', '--detach');
    git('commit', '-qm', 'local', '--allow-empty');
    expect(ready()).toEqual(refused("isn't at"));
    expect(read('played')).toBe('');
  });

  it('says so when the red spec is deleted or renamed', () => {
    earlier('failure', TESTS, summary('tests/e2e/gone.spec.ts'));
    expect(ready()).toMatchObject({
      ok: true,
      marked: true,
      said: expect.stringContaining(
        'tests/e2e/gone.spec.ts went red earlier and is no longer there (deleted or renamed): not run here; the full run covers it',
      ),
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

  it('goes on, saying so, when a job never got a runner: it has no log to ask for', () => {
    earlier('failure', TESTS, '');
    answer('jobs', {
      jobs: [{ id: 9, name: 'browser (1 of 8)', conclusion: 'failure', steps: [] }],
    });
    rmSync(at('log'));
    const done = ready();
    expect(done).toMatchObject({ ok: true, marked: true });
    expect(done.noted).toContain(NO_LIST);
    expect(read('played')).toBe('');
  });

  it('gives reading the red runs longer than the 2 minutes recording has', () => {
    earlier('failure', TESTS, summary(SPEC));
    // A clock that is 200 seconds on by its second look.
    answer(
      'clock.mjs',
      'const start = Date.now(); let looks = 0; Date.now = () => (looks++ ? start + 200_000 : start);',
    );
    expect(ready({ NODE_OPTIONS: `--import=${at('clock.mjs')}` })).toMatchObject({
      ok: true,
      marked: true,
    });
  });

  // second-tries.ts knows a failed test step by GitHub's name for a step with none.
  it('has no name on a step of ci.yml that runs the browser tests', () => {
    const steps = readFileSync(resolve('.github/workflows/ci.yml'), 'utf8')
      .replace(/^\s*#.*\n/gm, '')
      .split(/^(?= {6}- )/m)
      .filter((step) => step.includes('npx playwright test'));
    expect(steps).toHaveLength(2);
    for (const step of steps) {
      expect(step).not.toMatch(/^ {6}[- ] name:/m);
      expect(step).toMatch(/ run: (\|\n +)?npx playwright test /);
    }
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
