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

// `routes`: a part of the request path, and what GitHub says to it; anything else fails.
function serve(routes: [string, unknown][]) {
  const cases = routes.map(([path, answer], i) => {
    writeFileSync(join(tmp, `${i}.json`), JSON.stringify(answer));
    return `*'${path}'*) cat "${tmp}/${i}.json" ;;`;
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
const draftSha = 'd'.repeat(40);
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'why-'));
  repo = join(tmp, 'work');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  copyFileSync(resolve('scripts/why-lost.ts'), join(repo, 'scripts', 'why-lost.ts'));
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
    expect(red(2)).toContain('brought by #11 (the one merge');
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
  it('gives GitHub its own cause, and lets the repair’s line settle which merge', () => {
    expect(red(7)).toContain('browser (2 of 8): GitHub failed, no test did');
    expect(red(7)).toContain('brought by #15');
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
  it('lists an issue of the owner’s that says what brought a fault, and no stranger’s', () => {
    expect(out).toContain('#50 brought by #12');
    expect(out).not.toContain('#51');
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
