// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// scripts/why-lost.ts (#1724) on a fake GitHub and a real throwaway git.
vi.setConfig({ testTimeout: 60_000 });
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
};
const time = (hm: string) => `2026-12-20T${hm}:00Z`;
const epoch = (hm: string) => Date.parse(time(hm)) / 1000;

let tmp = '';
let repo = '';
const git = (args: string[], input?: string, date?: number) => {
  const r = spawnSync('git', ['-C', repo, ...args], {
    env: date ? { ...env, GIT_COMMITTER_DATE: `${date} +0000` } : env,
    encoding: 'utf8',
    input,
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
/** A commit holding these files. */
const holding = (files: Record<string, string>, parent: string, date?: number) => {
  const entries = Object.entries(files).map(
    ([name, text]) => `100644 blob ${git(['hash-object', '-w', '--stdin'], text)}\t${name}\n`,
  );
  const tree = git(['mktree'], entries.join(''));
  return git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'x'], undefined, date);
};
const merge = (subject: string) => {
  git(['commit', '-q', '--allow-empty', '-m', subject]);
  return git(['rev-parse', 'HEAD']);
};

// `routes`: a part of the request path, and what GitHub says to it; anything else fails, and so does
// one with `fails`, which `gh` says on stderr.
function serve(routes: [string, unknown][]) {
  const cases = routes.map(([path, answer], i) => {
    const { fails } = answer as { fails?: string };
    writeFileSync(join(tmp, `${i}.json`), fails ?? JSON.stringify(answer));
    const say = `cat "${tmp}/${i}.json"`;
    return `*'${path}'*) ${fails === undefined ? say : `${say} >&2; exit 1`} ;;`;
  });
  writeFileSync(
    join(tmp, 'gh'),
    `#!/bin/sh\ncase "$2" in\n${cases.join('\n')}\n*) exit 1 ;;\nesac\n`,
  );
  chmodSync(join(tmp, 'gh'), 0o755);
}
function report(routes: [string, unknown][]) {
  serve(routes);
  rmSync(join(repo, '.git', 'waymark-why'), { recursive: true, force: true });
  const r = spawnSync('node', [join(repo, 'scripts', 'why-lost.ts'), '2026-12-20'], {
    env: { ...env, PATH: `${tmp}:${process.env.PATH}` },
    encoding: 'utf8',
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

const job = (id: number, name: string, conclusion: string, hm: string, more: object = {}) => ({
  id,
  name,
  conclusion,
  run_attempt: 1,
  completed_at: time(hm),
  steps: [{ name: 'Run npm test', conclusion }],
  ...more,
});
const checkpoint = (id: number, head_sha: string, conclusion: string, hm: string, attempt = 1) => ({
  id,
  path: '.github/workflows/checkpoint.yml',
  head_sha,
  conclusion,
  run_attempt: attempt,
  created_at: time(hm),
  updated_at: time(hm),
});
const ci = (id: number, head_sha: string, conclusion: string, hm: string) => ({
  ...checkpoint(id, head_sha, conclusion, hm),
  path: '.github/workflows/ci.yml',
  head_branch: 'claude/eleven',
  head_repository: { full_name: 'Adamzvulun/Liron' },
});
const pull = (number: number, merge_commit_sha: string | null, hm: string, more: object = {}) => ({
  number,
  body: '',
  created_at: time('00:30'),
  updated_at: time(hm),
  merged_at: merge_commit_sha && time(hm),
  merge_commit_sha,
  base: { ref: 'dev' },
  head: {
    ref: number === 11 ? 'claude/eleven' : `claude/${number}`,
    sha: 'f'.repeat(40),
    repo: { full_name: 'Adamzvulun/Liron' },
  },
  ...more,
});
const annotation = (title: string) => ({
  annotation_level: 'failure',
  path: 'tests/a.test.ts',
  title,
  message: 'Error',
});

let routes: [string, unknown][] = [];
let mergeOf: Record<number, string> = {};
const draftSha = 'd'.repeat(40);
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'why-'));
  repo = join(tmp, 'work');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  // The last two hold the rules why-lost.ts reads from them.
  for (const script of ['why-lost.ts', 'merge-when-green.sh', 'verdict-ok.sh'])
    copyFileSync(resolve('scripts', script), join(repo, 'scripts', script));
  spawnSync('git', ['init', '-q', '--bare', join(tmp, 'bare')], { env });
  git(['init', '-qb', 'dev']);
  git(['remote', 'add', 'origin', join(tmp, 'bare')]);
  git(['add', '-A']);
  const start = merge('start');
  const m11 = merge('Eleven (#1) (#11)');
  const m12 = merge('Twelve (#12)');
  const m13 = merge('Thirteen (#13)');
  const m14 = merge('Fourteen (#14)');
  const m15 = merge('Fifteen (#15)');
  const repair = merge('Repair (#16)');
  git(['push', '-q', 'origin', 'dev']);
  mergeOf = { 11: m11, 12: m12, 13: m13, 14: m14, 15: m15 };

  // The line for places: #31 waits 10 minutes, #32 goes at once, #34 gives up, #33 still waits.
  const waiter = (pr: number, joined: string, beat: string, left = false) => ({
    ...{ pr, kind: 'full', jobs: 14, sid: '', fix: false, rank: 1, left },
    ...{ joined: epoch(joined), beat: epoch(beat) },
  });
  const held = (pr: number, hm: string) => ({ pr, kind: 'full', jobs: 14, sid: '', at: epoch(hm) });
  let tip = '';
  for (const [hm, line, holds] of [
    ['10:00', [waiter(31, '10:00', '10:00')], []],
    ['10:10', [], [held(31, '10:10'), held(32, '10:10')]],
    ['11:00', [waiter(34, '11:00', '11:00')], [held(31, '10:10')]],
    ['11:05', [waiter(34, '11:00', '11:05', true)], []],
    ['23:50', [waiter(33, '23:50', '23:50')], []],
  ] as const)
    tip = holding({ 'places.json': JSON.stringify({ v: 1, line, held: holds }) }, tip, epoch(hm));
  git(['push', '-q', 'origin', `${tip}:refs/heads/claude/places`]);

  const verdict = (end: string, pass: boolean, kinds: unknown, more: object = {}) =>
    JSON.stringify({
      ...{ v: 1, id: 'a1', sid: 'session_me', agent: 'reviewer', sha: draftSha },
      ...{ pass, start: time('07:00'), end: time(end), kinds },
      ...more,
    });
  const verdicts = holding(
    {
      '2026-12-20.jsonl': [
        verdict('07:12', false, ['tests', 'nonsense <script>']),
        verdict('07:30', true, null, { agent: 'tester', sid: 'not\u001b[31ma session' }),
        verdict('07:40', true, [], { sha: 'x; rm -rf /' }),
        'not json',
      ].join('\n'),
    },
    '',
  );
  git(['push', '-q', 'origin', `${verdicts}:refs/heads/claude/verdicts`]);

  const failedRun = (id: number, hm: string, jobs: object[]): [string, unknown] => [
    `actions/runs/${id}/jobs`,
    { jobs: [...jobs, job(id * 10 + 9, 'checkpoint', 'failure', hm)] },
  ];
  routes = [
    [
      'workflows/checkpoint.yml/runs',
      {
        workflow_runs: [
          checkpoint(8, repair, 'success', '09:00'),
          checkpoint(7, m15, 'failure', '08:40'),
          checkpoint(6, m14, 'success', '06:00', 2),
          checkpoint(5, m13, 'cancelled', '05:30'),
          checkpoint(4, m13, 'failure', '04:00'),
          checkpoint(3, m11, 'success', '03:00'),
          checkpoint(2, m11, 'failure', '02:00'),
          checkpoint(1, start, 'success', '01:00'),
          checkpoint(0, start, 'success', '00:00'),
        ].map((r) => (r.id === 0 ? { ...r, created_at: '2026-12-18T00:00:00Z' } : r)),
      },
    ],
    failedRun(2, '02:00', [job(21, 'full / check', 'failure', '01:59')]),
    failedRun(4, '04:00', [job(41, 'full / browser (1 of 8)', 'failure', '03:59')]),
    ['actions/runs/5/jobs', { jobs: [] }],
    [
      'actions/runs/6/jobs',
      {
        jobs: [
          job(61, 'full / check', 'failure', '05:59'),
          job(62, 'checkpoint', 'failure', '06:00'),
          job(63, 'full / check', 'success', '06:29', { run_attempt: 2 }),
          job(64, 'checkpoint', 'success', '06:30', { run_attempt: 2 }),
        ],
      },
    ],
    failedRun(7, '08:00', [
      job(71, 'full / browser (2 of 8)', 'failure', '07:59', {
        steps: [{ name: 'Run actions/checkout@abc', conclusion: 'failure' }],
      }),
    ]),
    ['check-runs/21/annotations', [annotation('the sum adds up'), annotation('the sum adds up')]],
    ['check-runs/41/annotations', []],
    ['check-runs/61/annotations', [annotation('a retry\u001b[2J keeps the gold')]],
    ['check-runs/71/annotations', []],
    ['check-runs/111/annotations', [annotation('eleven is red')]],
    [
      'check-runs/131/annotations',
      [
        {
          ...annotation(''),
          path: '.github',
          message: 'Canceling since a higher priority waiting request for x exists',
        },
      ],
    ],
    [
      'pulls?state=all',
      [
        pull(16, repair, '08:50', { body: 'Fixes dev: what #15 broke' }),
        pull(15, m15, '07:00'),
        pull(14, m14, '05:00'),
        pull(13, m13, '03:40'),
        pull(12, m12, '03:30'),
        pull(11, m11, '01:30'),
      ],
    ],
    [
      'workflows/ci.yml/runs?event=pull_request&created=',
      {
        workflow_runs: [
          ci(103, draftSha, 'cancelled', '01:20'),
          ci(102, draftSha, 'success', '01:10'),
          ci(101, draftSha, 'failure', '01:00'),
        ],
      },
    ],
    [
      'actions/runs/101/jobs',
      {
        jobs: [job(111, 'check', 'failure', '01:05'), job(112, 'draft checks', 'failure', '01:06')],
      },
    ],
    ['actions/runs/102/jobs', { jobs: [job(121, 'all checks', 'success', '01:15')] }],
    [
      'actions/runs/103/jobs',
      {
        jobs: [
          job(131, 'browser (changed specs 1 of 3)', 'cancelled', '01:21', {
            steps: [{ name: 'Run npx playwright test', conclusion: 'cancelled' }],
          }),
          job(132, 'draft checks', 'failure', '01:22'),
        ],
      },
    ],
    [
      'issues?state=all',
      [
        {
          number: 50,
          body: 'x\nBrought by: #12',
          created_at: time('12:00'),
          user: { login: 'Adamzvulun' },
        },
        {
          number: 51,
          body: 'Brought by: #13',
          created_at: time('12:00'),
          user: { login: 'stranger' },
        },
      ],
    ],
    ['repos/Adamzvulun/Liron/pulls/', { changed_files: 2, additions: 10, deletions: 3 }],
  ];
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('why-lost.ts', () => {
  let out = '';
  beforeAll(() => {
    const r = report(routes);
    out = r.out;
    expect(r.status, out).toBe(0);
  }, 60_000);
  /** The lines under the red checkpoint of this run. */
  const red = (id: number) =>
    new RegExp(`run ${id}, red [^\\n]*\\n(?: {4}[^\\n]*\\n?)+`).exec(out)?.[0];

  it('names the failed job and test, and the one merge that brought it', () => {
    expect(red(2)).toContain('12-20 02:00 to 12-20 03:00 (60 min)');
    expect(red(2)).toContain('check: the sum adds up\n');
    expect(red(2)).toMatch(/one merge since green \w{8}: #11\n/);
    expect(red(2)).not.toContain('brought by');
    expect(red(2)).not.toContain('repair');
  });
  it('names several merges as candidates, and says a silent tests step is unknown', () => {
    expect(red(4)).toContain('browser (1 of 8): cause unknown');
    expect(red(4)).toContain('one of #13, #12 (2 merges');
  });
  it('counts the red time of a first try that a re-run turned green', () => {
    expect(red(6)).toContain('12-20 06:00 to 12-20 06:30 (30 min)');
    expect(red(6)).toContain('a retry [2J keeps the gold');
  });
  it('gives GitHub its own cause, and blames no merge for it', () => {
    expect(red(7)).toContain('browser (2 of 8): GitHub failed, no test did');
    expect(red(7)).not.toMatch(/brought by|merge/);
  });
  it('adds up the red hours, and those with a known cause; a cancelled run is no result', () => {
    // 02:00-03:00, 04:00-06:00 (unknown; the cancelled run changes nothing), 06:00-06:30, 08:00-09:00.
    expect(out).toContain(
      'Red dev: 4.5 h of 24.0 h, 2.5 h of it with a known cause; 4 red checkpoint(s).',
    );
    expect(out).not.toContain('run 5,');
  });
  it('counts a merged piece’s runs, draft and full, and why one was red', () => {
    expect(out).toContain('#11 merged 12-20 01:30: 3 run(s), 2 draft, 1 full, 1 red');
    expect(out).toContain('eleven is red');
    expect(out).toContain('draft cancelled');
    expect(out).toContain('Runs a merged piece: 0.5 (3 runs, 6 pieces)');
  });
  it('reads the last job of a draft into another base under its longer name (#1816)', () => {
    const r = also([
      'actions/runs/101/jobs',
      {
        jobs: [
          job(111, 'check', 'failure', '01:05'),
          job(112, 'draft checks (not into dev)', 'failure', '01:06'),
        ],
      },
    ]);
    // A draft, and its last job is no cause of its own.
    expect(r.out).toContain('#11 merged 12-20 01:30: 3 run(s), 2 draft, 1 full, 1 red');
    expect(r.out).not.toContain('draft checks (not into dev)');
  });
  it('says how long merged pieces were open: the middle one, and the slowest tenth', () => {
    // Open from 00:30 to 01:30, 03:30, 03:40, 05:00, 07:00 and 08:50.
    expect(out).toContain('Open to merge: middle 3.8 h, slowest tenth from 8.3 h (6 pieces).');
  });
  it('takes the slowest tenth of 11 pieces from the second longest, not the longest', () => {
    const hm = [...Array<string>(9).fill('01:30'), '10:30', '12:30'];
    const r = also(['pulls?state=all', hm.map((at, i) => pull(101 + i, mergeOf[11] ?? null, at))]);
    expect(r.out).toContain('Open to merge: middle 1.0 h, slowest tenth from 10.0 h (11 pieces).');
  });
  it('says there is no time open when nothing was merged, not 0', () => {
    const r = also(['pulls?state=all', []]);
    expect(r.out).toContain('Open to merge: no piece was merged.');
  });
  it('says each run’s minutes and each piece’s size, and unknown for what isn’t said', () => {
    const timed = (id: number, from: string, to: string, more: object = {}) =>
      job(id, 'all checks', 'success', to, { started_at: time(from), ...more });
    const r = also([
      'actions/runs/102/jobs',
      {
        jobs: [
          timed(121, '01:10', '01:14'),
          timed(122, '01:11', '01:19'),
          // A second try, with the job it kept listed once more.
          timed(123, '01:10', '01:14', { run_attempt: 2 }),
          timed(124, '02:00', '02:05', { run_attempt: 2 }),
          // Cancelled while it still waited for a machine: it has times, but never ran.
          timed(125, '00:40', '00:47', {
            name: 'races',
            conclusion: 'cancelled',
            runner_id: 0,
            steps: [],
          }),
        ],
      },
    ]);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain(
      '#11 merged 12-20 01:30: 3 run(s), 2 draft, 1 full, 1 red; 2 file(s), +10 -3',
    );
    expect(r.out).toContain('01:10 full green dddddddd, 17 job min\n');
    // Jobs with no start time.
    expect(r.out).toContain('01:00 draft red dddddddd, minutes unknown\n');
    // An answer that doesn’t say the steps doesn’t say whether the job ran.
    const unsaid = also([
      'actions/runs/102/jobs',
      { jobs: [timed(121, '01:10', '01:14', { steps: undefined })] },
    ]);
    expect(unsaid.out).toContain('01:10 full green dddddddd, minutes unknown\n');
    // No job ever got a machine: the run cost nothing. One whose steps aren’t said stays unknown.
    const never = (more: object) =>
      also([
        'actions/runs/102/jobs',
        {
          jobs: [
            timed(121, '01:10', '01:14', { conclusion: 'skipped' }),
            timed(122, '01:10', '01:14', { conclusion: 'cancelled', steps: [], ...more }),
          ],
        },
      ]).out;
    expect(never({})).toMatch(/01:10 \S+(?: \S+)? green dddddddd, 0 job min\n/);
    expect(never({ steps: undefined })).toMatch(/01:10 .* dddddddd, minutes unknown\n/);
    const bare = also(['repos/Adamzvulun/Liron/pulls/', {}]);
    expect(bare.out).toContain('1 red; size unknown');
    expect(bare.out).toContain('the size of #11: GitHub gave no size');
    expect(bare.status).toBe(2);
  });
  it('lists every wait: one given late, one at once, one given up and one still waiting', () => {
    expect(out).toContain('#31 full waited 10 min (asked 12-20 10:00, given 12-20 10:10)');
    expect(out).toContain('#32 full waited 0 min');
    expect(out).toContain('#34 full gave up after 5 min');
    expect(out).toContain('#33 full still waiting after 10 min');
    expect(out).toContain('2 given (1 within a minute), middle 5 min, longest 10 min');
    // The same place, still held in a later commit, is not given twice.
    expect(out.match(/#31 full waited/g)).toHaveLength(1);
  });
  it('shows reviews with fixed words only, and drops what isn’t the hook’s shape', () => {
    expect(out).toContain('review CHANGES NEEDED dddddddd, 12 min, tests, session_me');
    expect(out).toContain('play PASS dddddddd, 30 min, kinds not said\n');
    expect(out).toContain('2 recorded, 1 sent back (tests 1); unknown before 12-20 07:12');
    expect(out).not.toContain('script');
    expect(out).not.toContain('\u001b');
  });
  /** The report when no piece holds the verdicts’ commit, and GitHub’s list of its pieces fails. */
  const lost = (fails: string) =>
    also(
      ['runs?event=pull_request&created=', { workflow_runs: [] }],
      [`commits/${draftSha}/pulls`, { fails }],
    );
  it('lists a verdict on a commit GitHub doesn’t have as piece unknown, with no gap', () => {
    const r = lost(`gh: No commit found for SHA: ${draftSha} (HTTP 422)\n`);
    expect(r.out).toContain('piece unknown: 12-20 07:12 review CHANGES NEEDED dddddddd');
    expect(r.out).not.toContain('## Not read');
    expect(r.status, r.out).toBe(0);
  });
  it('keeps the gap for any other failure to find a commit’s piece', () => {
    for (const fails of [
      'gh: Server Error (HTTP 500)',
      'gh: API rate limit exceeded (HTTP 403)',
      'gh: Validation Failed (HTTP 422)',
      'gh: Not Found (HTTP 404)',
      `gh: No commit found for SHA: ${draftSha} (HTTP 404)`,
      // Cut off at the time limit: nothing is said.
      '',
    ]) {
      const r = lost(fails);
      expect(r.out, fails).toContain('## Not read\nthe piece of commit dddddddd:');
      expect(r.status, fails).toBe(2);
    }
  });
  it('lists an issue of the owner’s that says what brought a fault, and no stranger’s', () => {
    expect(out).toContain('#50 brought by #12');
    expect(out).not.toContain('#51');
  });

  /** The routes with these in front: the first that matches answers. */
  const also = (...more: [string, unknown][]) => report([...more, ...routes]);
  const repaired = (body: string) =>
    also([
      'pulls?state=all',
      [
        pull(17, 'e'.repeat(40), '04:30', { body }),
        ...[15, 14, 13, 12, 11].map((n) => pull(n, mergeOf[n] ?? null, '03:30')),
      ],
    ]).out;

  it('says “brought by” where the repair has the line, and counts it as a fault', () => {
    const r = repaired('Fixes dev: the sum.\nBrought by: #12');
    expect(r).toContain('brought by #12 (named by the repair #17, of 2 merges since green');
    expect(r).toContain('#17 brought by #12 (the repair of a red checkpoint)\n#50 brought by #12');
  });
  it('blames nothing for a merge that only the “Fixes dev:” sentence names', () => {
    const r = repaired('Fixes dev: #12 is fine, the test was wrong..');
    expect(r).toContain('one of #13, #12 (2 merges');
    expect(r).not.toContain('#17 brought by');
  });
  it('says what the line says, without counting it, when that is no merge since green', () => {
    const r = repaired('Fixes dev: the sum.\nBrought by: #11');
    expect(r).toContain('repair #17; the repair #17 says “Brought by: #11”, no merge since that');
    expect(r).not.toContain('#17 brought by');
  });
  it('doesn’t say “none” when no fault is written down', () => {
    const r = also(['issues?state=all', []]);
    expect(r.out).toContain(
      'repairs that name one)\nonly faults somebody wrote down are known, and none is written down',
    );
  });

  /** Red checkpoint 2 with these errors in a browser part. */
  const part = (errors: object[]) =>
    also(
      [
        'actions/runs/2/jobs',
        {
          jobs: [
            job(21, 'full / browser (3 of 8)', 'failure', '01:59', {
              steps: [{ name: 'Run npx playwright test', conclusion: 'failure' }],
            }),
            job(29, 'checkpoint', 'failure', '02:00'),
          ],
        },
      ],
      ['check-runs/21/annotations', errors],
    ).out;
  const tried = (title: string, retry = false) => ({
    ...annotation(title),
    message: retry ? '  1) x\n\n    Retry #1 ────\n\n    Error' : '  1) x\n\n    Error',
  });

  it('names a browser test only if its retry failed too', () => {
    const r = part([tried('flaky one'), tried('broken one'), tried('broken one', true)]);
    expect(r).toContain('browser (3 of 8): broken one\n');
    expect(r).not.toContain('flaky one');
  });
  it('counts a part with only a flaky test named as unknown', () => {
    const r = part([tried('flaky one')]);
    expect(r).toContain('named no test that failed twice');
    expect(r).not.toContain('flaky one');
    expect(r).toContain('1.5 h of it with a known cause');
  });
  it('takes a runner’s words as GitHub’s failure only from GitHub’s own note', () => {
    const words = 'Error: Internal server error';
    const flaky = part([{ ...tried('flaky one'), message: words }]);
    expect(flaky).toContain('named no test that failed twice');
    expect(flaky).not.toContain('(3 of 8): GitHub failed');
    const own = part([{ ...annotation(''), path: '.github', message: words }]);
    expect(own).toContain('(3 of 8): GitHub failed, no test did');
  });
  it('says so when GitHub’s limit may have hidden a retry', () => {
    const many = Array.from({ length: 10 }, (_, i) => tried(`test ${i}`));
    expect(part(many)).toContain('ten errors a step may hide which test failed twice');
    expect(part([...many, tried('test 3', true)])).toContain(
      'test 3 (GitHub keeps ten errors a step: there may be others)',
    );
  });

  it('counts a run that failed with no job at all as red', () => {
    const r = also(
      [
        'workflows/checkpoint.yml/runs',
        {
          workflow_runs: [
            checkpoint(3, mergeOf[11] ?? '', 'success', '03:00'),
            checkpoint(2, mergeOf[11] ?? '', 'startup_failure', '02:00'),
            checkpoint(1, mergeOf[11] ?? '', 'success', '01:00'),
          ].map((c) => (c.id === 1 ? { ...c, created_at: '2026-12-18T00:00:00Z' } : c)),
        },
      ],
      ['actions/runs/2/jobs', { jobs: [] }],
    );
    expect(r.out).toContain('Red dev: 1.0 h of 24.0 h, 0.0 h of it with a known cause; 1 red');
    expect(r.out).toMatch(/run 2, red [^\n]*\n {4}cause unknown/);
  });

  it('leaves out runs made after the day asked for, of a piece merged later', () => {
    const later = { ...ci(402, 'b'.repeat(40), 'success', '05:00'), head_branch: 'claude/40' };
    later.created_at = '2026-12-21T05:00:00Z';
    const during = { ...ci(401, 'a'.repeat(40), 'success', '05:00'), head_branch: 'claude/40' };
    const r = also(
      [
        'pulls?state=all',
        [
          pull(40, 'c'.repeat(40), '05:00', {
            created_at: '2026-12-19T00:00:00Z',
            merged_at: '2026-12-22T00:00:00Z',
          }),
        ],
      ],
      ['runs?event=pull_request&created=', { workflow_runs: [during] }],
      ['runs?event=pull_request&branch=claude%2F40', { workflow_runs: [later, during] }],
      ['actions/runs/401/jobs', { jobs: [] }],
      ['actions/runs/402/jobs', { jobs: [] }],
    );
    expect(r.out).toContain('#40 not merged in this time: 1 run(s)');
  });

  it('says what it couldn’t read and prints no 0 for it', () => {
    const r = report(routes.filter(([path]) => !path.includes('checkpoint.yml')));
    expect(r.status).toBe(2);
    expect(r.out).toContain('Red dev: couldn’t be read.');
    expect(r.out).toContain('## Not read\nred dev:');
    expect(r.out).not.toContain('Red dev: 0');
    // The rest is still said.
    expect(r.out).toContain('#31 full waited 10 min');
  });
});

describe('why-lost.ts, what stood still beside a release’s notes (#1750)', () => {
  const put = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const commit = (path: string, text: string, hm: string) => {
    put(path, text);
    git(['add', path]);
    git(['commit', '-qm', path], undefined, epoch(hm));
    return git(['rev-parse', 'HEAD']);
  };
  const version = (v: string) => JSON.stringify({ type: 'module', version: v });
  /** A branch of one commit a file, squash-merged into dev; `then` adds to it first. */
  const branch = (n: number, commits: [string, string, string][], then?: () => void) => {
    git(['checkout', '-qb', `claude/${n}`, 'dev']);
    const own = commits.map(([path, text, hm]) => commit(path, text, hm));
    then?.();
    const head = git(['rev-parse', 'HEAD']);
    git(['checkout', '-q', 'dev']);
    git(['merge', '-q', '--squash', `claude/${n}`]);
    git(['commit', '-qm', `#${n}`]);
    return { n, own: own.at(-1) ?? '', head, merge: git(['rev-parse', 'HEAD']) };
  };
  /** A commit on another branch, then back. */
  const beside = (name: string, from: string, path: string, text: string, hm: string) => {
    const back = git(['branch', '--show-current']);
    git(['checkout', '-q', ...(from ? ['-b', name, from] : [name])]);
    commit(path, text, hm);
    git(['checkout', '-q', back]);
  };
  const take = (other: string, hm: string, ...how: string[]) =>
    git(['merge', '-q', '--no-ff', ...how, '-m', 'Merge', other], undefined, epoch(hm));
  type Branch = ReturnType<typeof branch>;
  let made: Branch[] = [];
  let merged: [string, unknown] = ['', null];
  let runs: [string, unknown][] = [];
  const of = (n: number) => made.find((b) => b.n === n) as Branch;

  beforeAll(() => {
    git(['checkout', '-q', 'dev']);
    commit('package.json', version('1.0.0'), '00:10');
    made = [
      // The notes join a fix that was open: written beside it at 08:30, joined at 10:00.
      branch(60, [['src/fix.ts', 'x', '08:00']], () => {
        beside('notes', 'dev', 'package.json', version('1.1.0'), '08:30');
        take('notes', '10:00');
      }),
      branch(61, [['src/a.tsx', 'x', '07:00']]),
      branch(62, [['docs/b.md', 'x', '07:00']], () => {
        beside('dev', '', 'docs/moved.md', 'x', '09:00');
        take('dev', '11:45');
      }),
      branch(63, [['src/c.ts', 'x', '07:00']]),
      branch(64, [['tests/d.test.ts', 'x', '07:00']]),
      // Files of both kinds: a piece for players.
      branch(65, [
        ['docs/e.md', 'x', '07:00'],
        ['src/e.ts', 'x', '07:00'],
      ]),
      branch(66, [['tests/f.test.ts', 'x', '07:00']]),
      branch(67, [['src/g.tsx', 'x', '07:00']]),
      // Three merges that are commits of its own: of a branch that isn’t on dev,
      branch(68, [['docs/68.md', 'x', '07:00']], () => {
        beside('other', 'dev', 'docs/other.md', 'x', '08:00');
        take('other', '09:30');
      }),
      // of dev with a conflict,
      branch(69, [['docs/69.md', 'x', '07:00']], () => {
        beside('dev', '', 'docs/69.md', 'y', '08:00');
        take('dev', '09:30', '-X', 'ours');
      }),
      // and of dev with a change nobody but the piece made.
      branch(70, [['docs/70.md', 'x', '07:00']], () => {
        beside('dev', '', 'docs/moved-70.md', 'x', '08:00');
        take('dev', '09:30', '--no-commit');
        put('docs/extra.md', 'x');
        git(['add', 'docs/extra.md']);
        git(['commit', '-qm', 'Merge'], undefined, epoch('09:30'));
      }),
      branch(71, [['docs/71.md', 'x', '07:00']]),
      branch(76, [['docs/76.md', 'x', '07:00']]),
      // A dependency, and no new version: no release’s notes.
      branch(73, [['package.json', `${version('1.1.0')}\n`, '07:00']]),
    ];
    git(['push', '-q', 'origin', 'dev']);
    // #76’s head is only on GitHub, as a squashed piece’s is on a fresh machine.
    const bare = (...args: string[]) =>
      spawnSync('git', ['-C', join(tmp, 'bare'), ...args], { env, encoding: 'utf8' }).stdout.trim();
    const away = bare('commit-tree', 'dev^{tree}', '-p', 'dev', '-m', 'away');
    bare('update-ref', 'refs/pull/76/head', away);
    Object.assign(of(76), { own: away, head: away });
    const at = (n: number, hm: string) =>
      pull(n, of(n).merge, hm, {
        head: { ref: `claude/${n}`, sha: of(n).head, repo: { full_name: 'Adamzvulun/Liron' } },
      });
    merged = [
      'pulls?state=all',
      [
        at(60, '12:00'),
        at(61, '11:00'),
        at(62, '14:00'),
        at(63, '09:30'),
        at(64, '11:00'),
        at(65, '13:30'),
        ...[66, 67, 68, 69, 70, 76].map((n) => at(n, '11:00')),
        // Merged the next day.
        {
          ...at(71, '00:00'),
          merged_at: '2026-12-21T10:00:00Z',
          updated_at: '2026-12-21T10:00:00Z',
        },
        at(73, '09:00'),
        // Begun after the notes were merged.
        pull(72, of(63).merge, '13:00', { created_at: time('12:30') }),
      ],
    ];
    const run = (
      id: number,
      n: number,
      hm: string,
      { check = 'all checks', end = 'success', sha = of(n).own } = {},
    ) => {
      runs.push([`actions/runs/${id}/jobs`, { jobs: [job(id * 10, check, end, hm)] }]);
      return { ...ci(id, sha, end, hm), head_branch: `claude/${n}` };
    };
    runs = [];
    const all = [
      // Newest first, as GitHub lists them.
      run(612, 61, '10:55'),
      run(611, 61, '09:00'),
      // Run on its own commit, before dev was taken in.
      run(621, 62, '11:30'),
      run(641, 64, '10:00'),
      // Held as a draft: its full run comes after the notes are merged.
      run(651, 65, '09:00', { check: 'draft checks' }),
      run(652, 65, '13:00'),
      run(661, 66, '10:00'),
      run(671, 67, '10:00'),
      // Green before the merge that is its own, and again on it.
      ...[68, 69, 70].flatMap((n) => [
        run(n * 10 + 1, n, '09:00'),
        run(n * 10 + 2, n, '10:40', { sha: of(n).head }),
      ]),
      // Neither a red run nor a fork’s green one finishes a piece.
      run(683, 68, '10:10', { end: 'failure', sha: of(68).head }),
      {
        ...run(684, 68, '10:05', { sha: of(68).head }),
        head_repository: { full_name: 'x/Liron' },
      },
      run(711, 71, '09:00', { end: 'failure' }),
      run(761, 76, '10:00'),
    ];
    runs.push(['runs?event=pull_request&created=', { workflow_runs: all }]);
    const later = run(712, 71, '09:00');
    later.created_at = later.updated_at = '2026-12-21T09:00:00Z';
    runs.push(['runs?event=pull_request&branch=claude%2F71', { workflow_runs: [later] }]);
    const said = (n: number, hm: string, agent = 'reviewer', pass = true) =>
      JSON.stringify({
        ...{ v: 1, agent, sha: of(n).own, pass, start: null },
        ...{ end: time(hm), kinds: [] },
      });
    put(
      '.git/waymark-verdicts/log',
      [
        // #61 changes what players see, so it needs a play too: its review alone says nothing.
        said(61, '10:45'),
        said(64, '10:30'),
        // A PASS taken back.
        said(66, '10:20'),
        said(66, '10:40', 'reviewer', false),
        // Both are needed: the later of the two first PASSes.
        said(67, '10:10'),
        said(67, '10:30', 'tester'),
        said(67, '10:50'),
      ].join('\n'),
    );
  });
  afterAll(() => rmSync(join(repo, '.git', 'waymark-verdicts'), { recursive: true, force: true }));
  // The first describe’s verdicts are on a commit no piece here has.
  const told = (...more: [string, unknown][]) =>
    report([...more, merged, ...runs, [`commits/${draftSha}/pulls`, []], ...routes]);
  const line = (out: string) => /^#60 \(.*$/m.exec(out)?.[0];

  it('counts each piece’s minutes inside the time the notes were open', () => {
    const r = told();
    // #61: 10:00 (the version) to 11:00. #62: 11:30 to 12:00. #63: merged before. #64: from its
    // review, 10:30, to 11:00. #65: a green draft run, so from the opening to the notes’ merge.
    // #66: the whole hour, its PASS taken back. #67: from the play, 10:30. #68 to #70: from the
    // run on their own merge, 10:40. #76: the whole hour. #71 was finished the next day.
    expect(line(r.out), r.out).toBe(
      '#60 (1.1.0), merged 12-20 12:00: open 120 min, 10 finished piece(s) stood still: 210 min of pieces for players, 240 min of pieces players don’t see; 8 of them an upper limit',
    );
    expect(r.out).not.toContain('## Not read');
  });
  it('names a piece with no green run as unknown, and still gives the rest', () => {
    const r = told(['actions/runs/621/jobs', { jobs: [job(6210, 'races', 'success', '11:30')] }]);
    expect(line(r.out), r.out).toContain(
      '9 finished piece(s) stood still: 210 min of pieces for players, 210 min of pieces players don’t see; 7 of them an upper limit; unknown for #62',
    );
  });
  it('says unknown when the notes’ own commits can’t be read', () => {
    const [path, pulls] = merged as [string, ReturnType<typeof pull>[]];
    const gone = pulls.map((p) =>
      p.number === 60 ? { ...p, head: { ...p.head, sha: '9'.repeat(40) } } : p,
    );
    const r = told([path, gone]);
    expect(line(r.out), r.out).toBe('#60 (1.1.0), merged 12-20 12:00: unknown');
    expect(r.out).toContain('the release notes #60:');
    expect(r.status).toBe(2);
  });
  it('counts from the pull request’s start when the version was committed before it', () => {
    const [path, pulls] = merged as [string, ReturnType<typeof pull>[]];
    const opened = pulls.map((p) => (p.number === 60 ? { ...p, created_at: time('10:30') } : p));
    expect(line(told([path, opened]).out)).toContain(
      'open 90 min, 10 finished piece(s) stood still: 150 min of pieces for players,',
    );
  });
  it('lists only the notes merged into dev in that time', () => {
    const [path, pulls] = merged as [string, ReturnType<typeof pull>[]];
    const notes = pulls[0] as ReturnType<typeof pull>;
    const r = told([
      path,
      [
        ...pulls,
        { ...notes, number: 74, base: { ref: 'main' } },
        { ...notes, number: 75, merged_at: '2026-12-19T12:00:00Z' },
      ],
    ]);
    expect(r.out.match(/^#\d+ \(.*, merged /gm)).toEqual(['#60 (1.1.0), merged ']);
  });
  it('says unknown when a rule it reads from another script has moved', () => {
    const script = join(repo, 'scripts', 'merge-when-green.sh');
    writeFileSync(script, '# no rule here\n');
    const r = told();
    copyFileSync(resolve('scripts/merge-when-green.sh'), script);
    expect(line(r.out), r.out).toBe('#60 (1.1.0), merged 12-20 12:00: unknown');
    expect(r.out).toContain('the rule in scripts/merge-when-green.sh isn’t where it was');
  });
  it('says so when no notes were merged', () => {
    expect(report(routes).out).toContain('no release’s notes were merged in this time');
  });
});
