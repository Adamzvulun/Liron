// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The line for GitHub's places (#1538): scripts/places.sh on a fake GitHub and a bare repo.
vi.setConfig({ testTimeout: 30_000 });
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
};

let repo = '';
let fake = '';
const at = (name: string) => join(fake, name);
const answer = (name: string, value: unknown) =>
  writeFileSync(at(name), typeof value === 'string' ? value : JSON.stringify(value));
const read = (name: string) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : '');
const tool = (name: string, body: string) => {
  writeFileSync(at(name), `#!/bin/sh\n${body}\n`);
  chmodSync(at(name), 0o755);
};
const git = (dir: string, args: string[], input?: string) => {
  const r = spawnSync('git', ['-C', dir, ...args], { env, encoding: 'utf8', input });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

const now = () => Math.floor(Date.now() / 1000);
const ago = (seconds: number) => now() - seconds;
type Waiter = ReturnType<typeof waiter>;
const waiter = (pr: number, more: object = {}) => ({
  ...{ pr, kind: 'full', jobs: 14, sid: '', fix: false, rank: 999, left: false },
  ...{ joined: ago(100), beat: ago(10) },
  ...more,
});
const holder = (pr: number, kind = 'full', jobs = 14, since = 30) => ({
  ...{ pr, kind, jobs, sid: '', at: ago(since) },
});
type State = { v: number; line: Waiter[]; held: ReturnType<typeof holder>[] };

/** Puts the file on the branch, as another chat would. */
const commitLine = (line: object[], held: object[] = []) => {
  const blob = git(repo, ['hash-object', '-w', '--stdin'], JSON.stringify({ v: 1, line, held }));
  const tree = git(repo, ['mktree'], `100644 blob ${blob}\tplaces.json\n`);
  return git(repo, ['commit-tree', tree, '-m', 'x']);
};
const put = (line: object[], held: object[] = []) =>
  git(repo, ['push', '-qf', 'origin', `${commitLine(line, held)}:refs/heads/claude/places`]);
const state = () =>
  JSON.parse(git(join(repo, '..', 'bare'), ['show', 'claude/places:places.json'])) as State;
const inLine = (pr: number) => state().line.find((w) => w.pr === pr);
const holds = () => state().held.map((h) => h.pr);

// Unfinished runs with these jobs (true: finished), and what else is said of each.
type Run = { id: number; jobs: (boolean | 'skipped')[] } & Record<string, unknown>;
const runs = (...list: Run[]) => {
  answer('runs', {
    workflow_runs: list.map((run) => ({
      status: 'in_progress',
      path: '.github/workflows/ci.yml',
      head_branch: 'claude/other',
      pull_requests: [],
      created_at: new Date().toISOString().replace(/\.\d+Z/, 'Z'),
      ...run,
      jobs: undefined, // GitHub lists them apart
    })),
  });
  for (const { id, jobs } of list)
    answer(`jobs-${id}`, {
      jobs: jobs.map((done) => ({
        status: done ? 'completed' : 'queued',
        conclusion: done === 'skipped' ? 'skipped' : done ? 'success' : null,
      })),
    });
};
const busy = (n: number) => runs({ id: 1, jobs: Array<boolean>(n).fill(false) });

beforeEach(() => {
  const tmp = mkdtempSync(join(tmpdir(), 'places-'));
  repo = join(tmp, 'work');
  fake = join(tmp, 'fake');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  mkdirSync(fake);
  for (const name of ['asks.sh', 'places.sh'])
    copyFileSync(resolve('scripts', name), join(repo, 'scripts', name));
  chmodSync(join(repo, 'scripts', 'places.sh'), 0o755);
  git(tmp, ['init', '-q', '--bare', 'bare']);
  git(repo, ['init', '-qb', 'claude/x']);
  git(repo, ['remote', 'add', 'origin', join(tmp, 'bare')]);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-qm', 'start']);
  runs();
  answer('plan', { body: 'no table' });
  for (const pr of [1, 2]) answer(`pull-${pr}`, { number: pr, draft: true, body: '' });
  tool(
    'gh',
    `cd "${fake}"
echo "$2" >>calls
case "$2" in
*/actions/runs\\?*) [ ! -f on-runs ] || { mv on-runs ran && sh ran; }; cat runs ;;
*/actions/runs/*/jobs*) id=\${2%/jobs*}; cat "jobs-\${id##*/}" ;;
*/issues/1508) cat plan ;;
*/pulls/*) cat "pull-\${2##*/}" ;;
*) exit 1 ;;
esac`,
  );
  // No real waiting. `on-sleep` happens to the world meanwhile; a wait that never ends is killed.
  tool(
    'sleep',
    `cd "${fake}"
echo >>slept
[ ! -f on-sleep ] || sh on-sleep
[ "$(wc -l <slept)" -lt "$(cat looks 2>/dev/null || echo 8)" ] || kill -TERM $PPID`,
  );
});
afterEach(() => rmSync(join(repo, '..'), { recursive: true, force: true }));

const places = (...args: string[]) => {
  const r = spawnSync(join(repo, 'scripts', 'places.sh'), args, {
    cwd: repo,
    env: { ...env, PATH: `${fake}:${process.env.PATH}`, CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_me' },
    encoding: 'utf8',
    timeout: 25_000,
  });
  return { status: r.status, out: r.stdout + r.stderr };
};
const take = (kind = 'full', pr = 1) => places('take', String(pr), kind);
/** It stood in line until the fake killed it. */
const waits = (done = take()) => {
  expect(done.status).toBe(143);
  expect(done.out).not.toContain('has a place');
};
const goes = (done = take()) => {
  expect(done.status, done.out).toBe(0);
  expect(done.out).toContain('has a place');
};

describe('places.sh take', () => {
  it('makes the branch, takes a place at once when there is room, and says who took it', () => {
    goes();
    expect(state()).toMatchObject({
      line: [],
      held: [{ pr: 1, kind: 'full', jobs: 14, sid: 'session_me' }],
    });
    expect(git(join(repo, '..', 'bare'), ['show', 'claude/places:vercel.json'])).toContain(
      '"deploymentEnabled":false',
    );
    expect(read('slept')).toBe('');
  });

  it.each([
    ['full', 6, 7],
    ['draft', 14, 15],
    ['merge', 18, 19],
  ])('lets a %s piece go with %i jobs busy, not with %i', (kind, fits, over) => {
    busy(fits);
    goes(take(kind));
    put([]);
    busy(over);
    waits(take(kind));
  });

  // Four browser parts into dev, eight into main (#1866). Unread, it takes the larger.
  it.each<[string, string, object, number]>([
    ['full', 'dev', { base: { ref: 'dev' } }, 10],
    ['full', 'main', { base: { ref: 'main' } }, 14],
    ['full', 'no base given', {}, 14],
    ['draft', 'dev', { base: { ref: 'dev' } }, 6],
  ])('takes for a %s piece into %s its own number of jobs', (kind, _, more, jobs) => {
    answer('pull-1', { number: 1, body: '', ...more });
    goes(take(kind));
    expect(state().held).toMatchObject([{ pr: 1, jobs }]);
  });

  it('waits while GitHub is full and goes when there is room', () => {
    busy(10);
    answer('free', { jobs: [] });
    answer('on-sleep', 'cp free jobs-1');
    const done = take();
    goes(done);
    expect(done.out).toContain('#1 waits, 1st in line, for 14 of 20 jobs');
    expect([holds(), state().line]).toEqual([[1], []]);
  });

  it('gives the last place to one of two: the other’s write is refused and it looks again', () => {
    // While this one counts the jobs, another chat takes the place.
    const theirs = commitLine([], [holder(2)]);
    answer('on-runs', `git -C "${repo}" push -qf origin ${theirs}:refs/heads/claude/places`);
    waits();
    expect(holds()).toEqual([2]);
    expect(inLine(1)).toBeDefined();
  });

  it('counts nothing and takes nothing while another is ahead', () => {
    put([waiter(2)]);
    waits();
    expect(read('calls')).not.toContain('actions/runs');
    expect(holds()).toEqual([]);
  });

  it('passes over a waiter with no beat for 15 minutes', () => {
    put([waiter(2, { beat: ago(901) })]);
    goes();
  });

  it('keeps the time it joined when it comes back within an hour, and not after', () => {
    busy(20);
    // The time is settled at the first look; a second reads it back.
    answer('looks', '2');
    const joined = ago(2000);
    put([waiter(2, { joined: ago(1000) }), waiter(1, { joined, beat: ago(500), left: true })]);
    waits();
    expect(inLine(1)?.joined).toBe(joined);
    put([waiter(2), waiter(1, { joined, beat: ago(3601) })]);
    rmSync(at('slept'));
    waits();
    expect(inLine(1)?.joined).toBeGreaterThan(joined);
  });

  it('beats while it waits, and leaves the line when it is killed', () => {
    busy(20);
    const joined = ago(2000);
    put([waiter(1, { joined, beat: ago(400) })]);
    // What is on the branch while it waits.
    answer('on-sleep', `git -C "${join(repo, '..', 'bare')}" show claude/places:places.json >seen`);
    waits();
    const seen = JSON.parse(read('seen')) as State;
    expect(seen.line[0]).toMatchObject({ pr: 1, left: false });
    expect(seen.line[0]?.beat).toBeGreaterThan(ago(60));
    expect(inLine(1)).toMatchObject({ left: true, joined });
  });

  describe('a place that was just taken', () => {
    it('counts before its run appears, and no longer after 5 minutes without one', () => {
      put([], [holder(2)]);
      waits();
      goes(take('draft'));
      put([], [holder(2, 'full', 14, 301)]);
      goes();
      expect(holds()).toEqual([1]);
    });

    const run = (jobs: Run['jobs'], more: object = {}) => ({
      id: 7,
      jobs,
      pull_requests: [{ number: 2 }],
      ...more,
    });
    it.each<[string, Run, number]>([
      ['all its jobs made', run(Array<boolean>(14).fill(false)), 14],
      ['only 3 of them made yet', run([false, false, false]), 14],
      ['all done but one', run([...Array<boolean>(13).fill(true), false]), 1],
      ['finished', run([], { status: 'completed' }), 0],
    ])('is counted once when its run has %s', (_, its, busyNow) => {
      // Another run fills the rest, to the exact job where a draft piece (6) still fits.
      runs({ id: 1, jobs: Array<boolean>(14 - busyNow).fill(false) }, its);
      put([], [holder(2)]);
      goes(take('draft'));
      runs({ id: 1, jobs: Array<boolean>(15 - busyNow).fill(false) }, its);
      put([], [holder(2)]);
      rmSync(at('slept'), { force: true });
      waits(take('draft'));
    });

    it.each<[string, object]>([
      ['an older one', { created_at: '2000-01-01T00:00:00Z' }],
      ['the test of a merge', { head_branch: 'claude/premerge-2', pull_requests: [] }],
    ])('is not taken for shown by %s', (_, more) => {
      runs(run([true], { status: 'completed', ...more }));
      put([], [holder(2)]);
      waits();
    });

    it('for a merge is shown by the test of the merge, whose skipped jobs don’t count', () => {
      runs({ id: 7, jobs: ['skipped', false], head_branch: 'claude/premerge-2' });
      put([], [holder(2, 'merge', 2)]);
      // 1 queued and 1 not made yet: 18 with the 16 of another.
      const rest = { id: 1, jobs: Array<boolean>(16).fill(false) };
      runs(rest, { id: 7, jobs: ['skipped', false], head_branch: 'claude/premerge-2' });
      goes(take('merge'));
      const more = { id: 1, jobs: Array<boolean>(17).fill(false) };
      runs(more, { id: 7, jobs: ['skipped', false], head_branch: 'claude/premerge-2' });
      put([], [holder(2, 'merge', 2)]);
      rmSync(at('slept'), { force: true });
      waits(take('merge'));
    });
  });

  describe('the order', () => {
    // The table rows of #1508, the release plan, word for word as they were on 2026-12-25.
    const PLAN = String.raw`| Release | What it holds | Deadline (Adam's time) |
|---|---|---|
| **2.0.1**, fixes | Friends' names on the square on small screens (#1478) | Sat 26 Dec, 00:30 |
| **2.1.0**, new | Choose your story (#1482); large text in the keeper's room (#1459) | Sat 26 Dec, 00:45 |
| **2.2.0**, new | Report a bug or suggest something (#1495); what's new and what's planned (#1496) | Sat 26 Dec, 01:45 |
| **2.3.0**, new | On/off switches for songs and speech (#862); a combo bonus in more activities (#570); a faster site (#137) | Sat 26 Dec, 02:45 |
| **2.3.1**, fixes | The small finds (#1411), with the ones left in #1369, #1387 and #1458 | Sat 26 Dec, 03:30 |
| **2.4.0**, new | Volume sliders (#1524); your journey of lessons, and back to any of them (#1525) | Sat 26 Dec, 05:00 |
| **2.5.0**, new | For the keeper: a player's profile and history (#1523); a number for every lesson, and a jump straight to it (#1526). The Market's countdown to new goods (#1528) | Sat 26 Dec, 06:15 |
| **3.0.0**, a big step | Waits for Adam: what the big step is | set when he has chosen |

| Size of a piece (lines changed) | Fastest seen | Cut by a quarter |
|---|---|---|
| Small, under 200 | #1405: 12 minutes (next: #1361, 15) | 9 minutes |
| Middle, 300 to 800 | #1520: 29 minutes (next: #1469 and #1470, 45) | 22 minutes (34 in the keeper's room) |
| Large, about 1,000, with screens | #1351: 118 minutes | 89 minutes |
| Very large, about 2,000 | #1434 and #1353: 320 minutes | 240 minutes |`;

    it.each<[string, string, object]>([
      ['its own number in the plan', '', { fix: false, rank: 1 }],
      ['an issue it closes, in an earlier release', 'Closes #1478', { fix: false, rank: 0 }],
      ['the repair of dev', 'Why.\nFixes dev: red\n', { fix: true, rank: 1 }],
    ])('reads %s', (_, body, want) => {
      answer('pull-1482', { number: 1482, body });
      answer('plan', { body: PLAN });
      busy(20);
      waits(take('full', 1482));
      expect(inLine(1482)).toMatchObject(want);
    });

    it('ranks an issue listed last in its row', () => {
      answer('pull-1', { number: 1, body: 'Closes #1458' });
      answer('plan', { body: PLAN });
      busy(20);
      waits();
      expect(inLine(1)?.rank).toBe(4);
    });

    it('takes no rank from a table that isn’t the releases’', () => {
      answer('plan', { body: PLAN });
      // #1405 is in the table of sizes alone.
      answer('pull-1405', { number: 1405, body: '' });
      busy(20);
      waits(take('full', 1405));
      expect(inLine(1405)?.rank).toBe(999);
    });

    it('reads again, while it waits, what GitHub didn’t answer the first time', () => {
      answer('pull-1', { number: 1, body: 'Closes #1482\nFixes dev: red' });
      answer('plan', { body: PLAN });
      busy(20);
      answer('kept', read('pull-1'));
      rmSync(at('pull-1'));
      answer('on-sleep', 'cp kept pull-1');
      waits();
      expect(inLine(1)).toMatchObject({ fix: true, rank: 1 });
    });

    it('gives GitHub 30 seconds to answer, not 8', () => {
      // Says each limit and runs the command; git's own has no -k.
      tool(
        'timeout',
        `echo "$*" >>"${at('limits')}"
[ "$1" != -k ] || shift 2
shift
exec "$@"`,
      );
      goes();
      expect(read('limits')).toContain('-k 1 30 gh api repos/adamzvulun/liron/pulls/1');
    });

    it('has no rank, and no error, without a plan', () => {
      rmSync(at('plan'));
      rmSync(at('pull-1'));
      busy(20);
      waits();
      expect(inLine(1)).toMatchObject({ fix: false, rank: 999 });
    });

    it('is: the repair of dev, a merge, the nearest release, the oldest', () => {
      put([
        waiter(14, { joined: ago(50) }),
        waiter(13, { joined: ago(500) }),
        waiter(12, { rank: 3 }),
        waiter(11, { rank: 0, kind: 'merge', jobs: 2, joined: ago(5) }),
        waiter(10, { fix: true, joined: ago(1) }),
        waiter(15, { beat: ago(901), fix: true }),
      ]);
      const said = places('list').out;
      expect([...said.matchAll(/#(\d+)/g)].map((m) => Number(m[1]))).toEqual([10, 11, 12, 13, 14]);
      expect(said).toContain('1st    #10 full, 14 jobs, since ');
    });

    it('lists who holds a place, and says when there is nobody', () => {
      expect(places('list').out).toBe('nobody holds a place or waits\n');
      put([], [holder(3), holder(4, 'full', 14, 301)]);
      const said = places('list').out;
      expect(said).toContain('holds  #3 full, 14 jobs, since ');
      expect(said).not.toContain('#4');
    });
  });

  it.each<[string, () => void]>([
    ['the jobs can’t be read', () => rmSync(at('runs'))],
    ['the line can’t be read', () => void git(repo, ['remote', 'set-url', 'origin', at('gone')])],
    ['the file is broken', () => put([{ pr: 'x' }])],
    [
      'the write is refused',
      () =>
        writeFileSync(join(repo, '..', 'bare', 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', {
          mode: 0o755,
        }),
    ],
  ])('lets the piece go, and says so, after five failures in a row: %s', (_, set) => {
    set();
    const done = take();
    expect(done.status).toBe(0);
    expect(done.out).toContain('five times; #1 goes without a place');
    expect(read('slept').split('\n')).toHaveLength(5);
  });

  it('gives back a place that won’t be used, and no one else’s', () => {
    put([], [holder(1), holder(2)]);
    expect(places('drop', '1').status).toBe(0);
    expect(holds()).toEqual([2]);
  });

  it('has its times in the script, not in the environment', () => {
    put([waiter(2)], [holder(3)]);
    const set = { PLACES_DEAD: '1', PLACES_HOLD: '1' };
    const r = spawnSync(join(repo, 'scripts', 'places.sh'), ['list'], {
      env: { ...env, ...set, PATH: `${fake}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    expect(r.stdout).toMatch(/#3 [\s\S]*#2 /);
  });

  it('refuses a kind or a number it doesn’t know', () => {
    expect(places('take', '1', 'all').status).toBe(2);
    expect(places('take', 'x', 'full').status).toBe(2);
  });
});

describe('places.sh push', () => {
  const pushed = () => git(join(repo, '..', 'bare'), ['for-each-ref', '--format=%(refname:short)']);

  it.each([
    [true, 'draft'],
    [false, 'full'],
  ])('takes a place and then pushes the branch (draft: %s)', (draft, kind) => {
    answer('pull-1', { number: 1, draft, body: '' });
    goes(places('push', '1'));
    expect(state().held).toMatchObject([{ pr: 1, kind }]);
    expect(pushed()).toContain('claude/x');
    // Again, with nothing new: no second place.
    put([]);
    expect(places('push', '1').out).toContain('nothing to push');
    expect(holds()).toEqual([]);
  });

  it('pushes nothing while it waits', () => {
    busy(20);
    waits(places('push', '1'));
    expect(pushed()).not.toContain('claude/x');
  });

  it('never pushes dev', () => {
    git(repo, ['checkout', '-qb', 'dev']);
    expect(places('push', '1').out).toContain('dev is never pushed to');
    expect(read('calls')).toBe('');
  });
});

// The script's numbers are ci.yml's: what it starts at once, the jobs that need no other.
it('takes as many places as ci.yml starts jobs', () => {
  const yml = readFileSync('.github/workflows/ci.yml', 'utf8');
  const jobs = yml
    .slice(yml.indexOf('\njobs:\n'))
    .split(/^ {2}(?=[\w-]+:[ \t]*$)/m)
    .slice(1)
    .filter((job) => !/^ {4}needs:/m.test(job));
  const [draft = [], dev = [], full = []] = [...yml.matchAll(/'(\[[^']*\])'/g)].map(
    (m) => JSON.parse(m[1] ?? '') as unknown[],
  );
  const count = (matrix: unknown[], list = jobs) =>
    list.reduce((n, job) => n + (job.startsWith('browser:') ? matrix.length : 1), 0);
  const unit = jobs.filter((job) => !job.includes('if: ${{ !inputs.unit-only }}'));
  expect(readFileSync('scripts/places.sh', 'utf8')).toContain(
    `slots=20 draft_jobs=${count(draft)} full_jobs=${count(full)} dev_jobs=${count(dev)} merge_jobs=${unit.length}\n`,
  );
});
