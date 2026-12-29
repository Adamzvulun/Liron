import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/dashboard.sh: a fake `gh` serves GitHub's answers from files. All numbers are made up.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'dashboard-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const now = () => Math.floor(Date.now() / 1000);
const ago = (minutes: number) => now() - minutes * 60;
const sha = (n: number) => n.toString(16).padStart(40, '0');
const hostile = 'He said "no" $(touch pwned) `touch pwned` <!-- --> <b>&amp;</b> \\n';

const issue = (number: number, labels: string[] = [], body = '', extra: object = {}) => ({
  number,
  title: `Title ${number}`,
  state: 'open',
  user: { login: 'made' },
  labels: labels.map((name) => ({ name })),
  body,
  ...extra,
});
const asks = [
  issue(10, ['ask', 'ask:working'], '- **Session:** session_a\n- **Pieces:** #11, #12, #13\n'),
  issue(20, ['ask', 'ask:waiting'], '- **Waits for:** his word\n'),
  issue(30, ['ask', 'ask:first'], '', { title: hostile }),
];
const merged = (number: number, at: string, title = `PR ${number}`) => ({
  number,
  title,
  merged_at: at,
  updated_at: at,
});
const agent = (extra: object = {}) => ({
  type: 'builder',
  piece: 11,
  start: ago(30),
  last: ago(2),
  changed: ago(5),
  tokens: 1,
  ...extra,
});
const pulse = (agents: object[], at = ago(1)) => ({
  content: Buffer.from(
    JSON.stringify({ v: 1, at, agents, pieces: [], verdicts: [], compacted: 0 }),
  ).toString('base64'),
});
const run = (id: number, conclusion: string, updated_at: string) => ({
  id,
  conclusion,
  updated_at,
  run_attempt: 1,
  path: '.github/workflows/checkpoint.yml',
});
const onDev = (n: number, tree: string, message = `Change (#${n})`) => ({
  sha: sha(n),
  commit: { message, tree: { sha: tree }, committer: { date: '2031-01-01T00:00:00Z' } },
});

type Answers = Record<string, unknown>;
const runs = {
  workflow_runs: [
    run(3, 'failure', '2031-01-03T00:00:00Z'),
    run(2, 'failure', '2031-01-02T00:00:00Z'),
    run(1, 'success', '2031-01-01T00:00:00Z'),
  ],
};
const world = (more: Answers = {}): Answers => ({
  'labels=ask&': asks,
  'labels=part&': [],
  'pulls?state=open': [
    {
      number: 12,
      title: 'PR 12',
      draft: true,
      user: { login: 'Made' },
      head: { sha: sha(12), ref: 'claude/b' },
    },
  ],
  'issues?state=open&per_page': [...asks, issue(11)],
  'issues?state=closed': [issue(13)],
  'matching-refs/heads/claude/pulse-': [{ ref: 'refs/heads/claude/pulse-10' }],
  'matching-refs': [],
  'actions/runs?branch': runs,
  'actions/runs/3/jobs': { jobs: [{ name: 'checkpoint', conclusion: 'failure', run_attempt: 1 }] },
  'actions/runs/1/jobs': { jobs: [{ name: 'checkpoint', conclusion: 'success', run_attempt: 1 }] },
  'workflows/checkpoint.yml/runs': runs,
  'contents/pulse.json?ref=claude/pulse-10': pulse([agent()]),
  'pulls/12': { mergeable_state: 'clean' },
  // #12 is a draft whose own checks are done: with none yet it would read as waiting for them.
  'check-runs': {
    total_count: 1,
    check_runs: [{ name: 'draft checks', status: 'completed', conclusion: 'success' }],
  },
  'pulls?state=closed': [merged(9, '2031-06-01T23:30:00Z', hostile)],
  'releases?per_page': [
    { tag_name: 'v2.0.0-rc', published_at: '2031-02-01T00:00:00Z', prerelease: true },
    { tag_name: 'v1.0.0', published_at: '2031-01-01T00:00:00Z' },
  ],
  'commits/v1.0.0': { commit: { tree: { sha: 'live' } } },
  // The release was made from a branch: dev has its files in a commit of its own, sha 2.
  'commits?sha=dev': [onDev(3, 'new'), onDev(2, 'live'), onDev(1, 'old')],
  ...more,
});

function checkout(config: object | null = { timeZone: 'Asia/Jerusalem' }) {
  const dir = mkdtempSync(join(tmp, 'repo-'));
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/Made/Up.git']);
  mkdirSync(join(dir, '.claude'));
  if (config) writeFileSync(join(dir, '.claude', 'dashboard.json'), JSON.stringify(config));
  mkdirSync(join(dir, 'scripts'));
  for (const file of ['asks.sh', 'parts.sh', 'pulse.sh', 'dashboard.sh']) {
    copyFileSync(join(root, 'scripts', file), join(dir, 'scripts', file));
    chmodSync(join(dir, 'scripts', file), 0o755);
  }
  return dir;
}
// `answers` maps a part of the request path to what GitHub says; `undefined` and the rest fail.
// Anything but a plain GET fails too.
function serve(dir: string, answers: Answers) {
  const cases = Object.entries(answers).flatMap(([path, answer], i) => {
    if (answer === undefined) return [];
    // What gh says of an address GitHub doesn't have.
    if (answer === 404) return [`*'${path}'*) echo 'gh: Not Found (HTTP 404)' >&2; exit 1 ;;`];
    writeFileSync(join(dir, `${i}.json`), JSON.stringify(answer));
    return [`*'${path}'*) cat "${dir}/${i}.json" ;;`];
  });
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh\n[ $# = 2 ] && [ "$1" = api ] || { echo "not a GET: $*" >&2; exit 1; }\ncase "$2" in\n${cases.join('\n')}\n*) echo "gh: down" >&2; exit 1 ;;\nesac\n`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
}
const dashboardIn = (env: Record<string, string>, dir: string, ...args: string[]) =>
  spawnSync(join(dir, 'scripts', 'dashboard.sh'), args, {
    cwd: dir,
    env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, ...env },
    encoding: 'utf8',
    timeout: 30_000,
  });
const dashboard = (dir: string, ...args: string[]) => dashboardIn({}, dir, ...args);
function read(answers: Answers, ...args: string[]) {
  const dir = checkout();
  serve(dir, answers);
  const out = dashboard(dir, ...args);
  expect(out.stdout, out.stderr).not.toBe('');
  return { dir, data: JSON.parse(out.stdout) };
}
const outside = () => join(mkdtempSync(join(tmp, 'out-')), 'out.json');
const file = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

describe('dashboard.sh', () => {
  it('prints each field', () => {
    const { data } = read(world());
    expect(Object.values(data.sources).map((s) => (s as { ok: boolean }).ok)).toEqual(
      Array(7).fill(true),
    );
    expect(data.waiting).toMatchObject([{ number: 20, question: 'his word' }]);
    expect(data.line.map((a: { number: number }) => a.number)).toEqual([30, 10, 20]);
    expect(data.working).toMatchObject([
      {
        number: 10,
        title: 'Title 10',
        pieces: [
          { number: 11, title: 'Title 11', state: 'open' },
          { number: 12, title: 'PR 12', state: 'draft' },
          { number: 13, title: 'Title 13', state: 'closed' },
        ],
      },
    ]);
    expect(data.chats).toMatchObject([
      { number: 10, state: 'working', agents: [{ type: 'builder', piece: 11, state: 'working' }] },
    ]);
    expect(data.live).toMatchObject({ tag: 'v1.0.0', at: '2031-01-01T00:00:00Z' });
    expect(data.dev).toEqual({ state: 'red', run: 3, since: '2031-01-02T00:00:00Z' });
    expect(data.usage).toBeNull();
  });

  it('gives green since the first green after the last red', () => {
    const green = {
      workflow_runs: [
        run(5, 'success', '2031-01-05T00:00:00Z'),
        run(4, 'success', '2031-01-04T00:00:00Z'),
        ...runs.workflow_runs,
      ],
    };
    const { data } = read(
      world({
        'actions/runs?branch': green,
        'workflows/checkpoint.yml/runs': green,
        'actions/runs/5/jobs': {
          jobs: [{ name: 'checkpoint', conclusion: 'success', run_attempt: 1 }],
        },
        'actions/runs/4/jobs': {
          jobs: [{ name: 'checkpoint', conclusion: 'success', run_attempt: 1 }],
        },
      }),
    );
    expect(data.dev).toMatchObject({ state: 'green', since: '2031-01-04T00:00:00Z' });
  });

  it.each([
    // Newest first: s is a run that wasn't due, g and r ran everything.
    ['green since the first green run, not a skipped one while red', 'sgsr', 'green', 3],
    ['red since the first red, past runs that weren’t due', 'srsrg', 'red', 2],
  ])('gives %s', (_, letters, state, since) => {
    const all = [...letters].map((c, i) => ({
      c,
      id: letters.length - i,
      at: `2031-02-0${letters.length - i}T00:00:00Z`,
    }));
    const list = {
      workflow_runs: all.map(({ c, id, at }) => run(id, c === 'r' ? 'failure' : 'success', at)),
    };
    const jobs = Object.fromEntries(
      all.map(({ c, id }) => [
        `actions/runs/${id}/jobs`,
        {
          jobs: [
            {
              name: 'checkpoint',
              conclusion: c === 's' ? 'skipped' : c === 'r' ? 'failure' : 'success',
              run_attempt: 1,
            },
          ],
        },
      ]),
    );
    const { data } = read(world({ ...jobs, 'workflows/checkpoint.yml/runs': list }));
    expect(data.dev).toMatchObject({ state, since: `2031-02-0${since}T00:00:00Z` });
  });

  it('counts on dev only what came after the release’s files', () => {
    expect(read(world()).data.ahead).toMatchObject({
      exact: true,
      count: 1,
      commits: [{ sha: sha(3), pull: 3 }],
    });
  });

  it('says when it can only compare commits', () => {
    const { data } = read(
      world({
        'commits/v1.0.0': { commit: { tree: { sha: 'elsewhere' } } },
        'compare/v1.0.0...dev': { total_commits: 2, commits: [onDev(2, 'live'), onDev(3, 'new')] },
      }),
    );
    expect(data.ahead).toMatchObject({
      exact: false,
      count: 2,
      commits: [{ pull: 3 }, { pull: 2 }],
    });
  });

  it('names a source that fails and leaves it null, not empty', () => {
    const { data } = read(world({ 'pulls?state=closed': undefined }));
    expect(data.sources.done).toMatchObject({ ok: false, why: expect.any(String) });
    expect(data.done).toBeNull();
    expect(data.line).toHaveLength(3);
  });

  it('keeps the old output when nothing can be read', () => {
    const dir = checkout();
    serve(dir, {});
    const out = outside();
    writeFileSync(out, 'old');
    expect(dashboard(dir, '-o', out).status).toBe(2);
    expect(readFileSync(out, 'utf8')).toBe('old');
  });

  it('never shows an old report as working', () => {
    const old = pulse([agent()], ago(40));
    const { data } = read(world({ 'contents/pulse.json?ref=claude/pulse-10': old }));
    expect(data.chats).toMatchObject([
      { state: 'silent', report_age_minutes: 40, agents: [{ state: 'silent' }] },
    ]);
  });

  it('never shows a chat with no report, or a quiet agent, as working', () => {
    const none = read(world({ 'contents/pulse.json?ref=claude/pulse-10': undefined }));
    expect(none.data.chats).toMatchObject([{ state: 'silent', report_at: null, agents: null }]);
    const quiet = pulse([agent({ last: ago(20) })]);
    const { data } = read(world({ 'contents/pulse.json?ref=claude/pulse-10': quiet }));
    expect(data.chats).toMatchObject([{ state: 'stuck', agents: [{ state: 'silent' }] }]);
  });

  it('counts a merge on Adam’s day, on both sides of the clock change', () => {
    const answers = world({
      'pulls?state=closed': [
        merged(9, '2031-06-01T23:30:00Z'),
        // Israel's clocks go back on 2031-10-26: UTC+3 the night before, UTC+2 the night after.
        merged(8, '2031-10-25T21:30:00Z'),
        merged(7, '2031-10-26T21:30:00Z'),
      ],
    });
    const days = (data: { done: { day: string; pulls: { number: number }[] }[] }) =>
      data.done.map((d) => [d.day, d.pulls.map((p) => p.number)]);
    expect(days(read(answers).data)).toEqual([
      ['2031-10-26', [7, 8]],
      ['2031-06-02', [9]],
    ]);
    expect(days(read(answers, '--tz', 'UTC').data)).toEqual([
      ['2031-10-26', [7]],
      ['2031-10-25', [8]],
      ['2031-06-01', [9]],
    ]);
  });

  it('refuses a time zone it doesn’t know', () => {
    const out = dashboard(checkout(), '--tz', 'Asia/Jerusalm');
    expect([out.status, out.stderr]).toEqual([2, 'dashboard: no such time zone: Asia/Jerusalm\n']);
  });

  it('passes GitHub’s text through unchanged and runs none of it', () => {
    const { dir, data } = read(world());
    expect(data.done[0].pulls[0].title).toBe(hostile);
    expect(data.line[0].title).toBe(hostile);
    expect(existsSync(join(dir, 'pwned'))).toBe(false);
  });

  it('writes only outside a worktree or where git ignores', () => {
    const dir = checkout();
    serve(dir, world());
    writeFileSync(join(dir, '.gitignore'), 'private/\n');
    mkdirSync(join(dir, 'private'));
    const refused = dashboard(dir, '-o', 'out.json');
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('not ignored');
    expect(existsSync(join(dir, 'out.json'))).toBe(false);
    for (const out of [join(dir, 'private', 'out.json'), outside()]) {
      expect(dashboard(dir, '-o', out).status).toBe(0);
      expect(file(out).v).toBe(1);
    }
  });

  it('carries the private file into usage, or names it as unread', () => {
    const usage = outside();
    writeFileSync(usage, '{"chats":[{"session":"session_a","made_up":7}]}');
    expect(read(world(), '--private', usage).data.usage).toEqual(file(usage));
    writeFileSync(usage, 'not json');
    const { data } = read(world(), '--private', usage);
    expect([data.usage, data.sources.usage.ok]).toEqual([null, false]);
  });

  it('keeps what has gone from GitHub, once, with its first date', () => {
    const dir = checkout();
    const out = outside();
    const again = (answers: Answers) => {
      serve(dir, answers);
      expect(dashboard(dir, '-o', out, '--history', out).status).toBe(0);
      return file(out).history;
    };
    const same = world();
    const first = again(same);
    expect(first.done).toMatchObject([{ number: 9, day: '2031-06-02' }]);
    // Seen again: nothing doubled.
    const second = again(same);
    expect([second.done.length, second.chats.length, second.agents.length]).toEqual([1, 1, 1]);
    // A source fails: nothing is taken as ended.
    const down = again(world({ 'labels=part&': undefined }));
    expect([down.chats[0].ended, down.agents[0].finished]).toEqual([false, false]);
    // The ask is closed and the pull request is no longer listed.
    const gone = again(world({ 'labels=ask&': [], 'pulls?state=closed': [] }));
    expect(gone.done).toEqual(first.done);
    expect(gone.chats).toMatchObject([
      { number: 10, ended: true, first_seen: first.chats[0].first_seen },
    ]);
    expect(gone.agents).toMatchObject([{ type: 'builder', finished: true }]);
  });

  it('marks an agent finished when its chat’s fresh list drops it', () => {
    const dir = checkout();
    const out = outside();
    for (const agents of [[agent()], []]) {
      serve(dir, world({ 'contents/pulse.json?ref=claude/pulse-10': pulse(agents) }));
      dashboard(dir, '-o', out, '--history', out);
    }
    expect(file(out).history.agents).toMatchObject([{ finished: true }]);
  });

  it('writes nothing over a history it can’t read', () => {
    const dir = checkout();
    serve(dir, world());
    const out = outside();
    writeFileSync(out, '{"history":');
    expect(dashboard(dir, '-o', out, '--history', out).status).toBe(2);
    expect(readFileSync(out, 'utf8')).toBe('{"history":');
  });

  it('names an empty state for a project with no asks, pulses, releases or checkpoint', () => {
    const none = { workflow_runs: [] };
    const { data } = read(
      world({
        'labels=ask&': [],
        'matching-refs/heads/claude/pulse-': [],
        'releases?per_page': [],
        'actions/runs?branch': none,
        'workflows/checkpoint.yml/runs': 404,
      }),
    );
    expect(data.sources).toMatchObject({
      asks: { ok: true, empty: 'no open asks' },
      chats: { ok: true, empty: 'no pulses' },
      live: { ok: true, empty: 'no releases' },
      ahead: { ok: true, empty: 'no releases' },
      dev: { ok: true, empty: 'no checkpoint result' },
    });
    expect([data.waiting, data.line, data.chats, data.live, data.ahead]).toEqual([
      [],
      [],
      [],
      null,
      null,
    ]);
    expect(data.dev).toMatchObject({ state: 'unknown', since: null });
  });

  it('reads the working branch and the links the project’s file names', () => {
    const dir = checkout({ devBranch: 'trunk', liveUrl: 'https://example.com' });
    serve(
      dir,
      world({
        'pulls?state=closed': undefined,
        'commits?sha=dev': undefined,
        'pulls?state=closed&base=trunk&': [merged(5, '2031-06-01T23:30:00Z')],
        'commits?sha=trunk&': [onDev(4, 'live')],
      }),
    );
    const data = JSON.parse(dashboard(dir).stdout);
    expect(data.project).toMatchObject({
      repository: 'Made/Up',
      devBranch: 'trunk',
      liveBranch: 'main',
      liveUrl: 'https://example.com',
      testUrl: null,
    });
    expect(data.zone).toBe('UTC');
    expect(data.done).toMatchObject([{ day: '2031-06-01', pulls: [{ number: 5 }] }]);
    expect(data.ahead).toMatchObject({ exact: true, count: 0 });
    expect([data.dev?.state, data.limits]).toEqual(['red', []]);
  });

  it('runs from another folder, on the project it is given', () => {
    const plugin = checkout(null);
    const project = checkout(null);
    serve(plugin, world());
    const out = spawnSync(join(plugin, 'scripts', 'dashboard.sh'), ['--project', project], {
      cwd: tmp,
      env: { PATH: `${plugin}:${process.env.PATH}`, HOME: plugin },
      encoding: 'utf8',
    });
    expect(JSON.parse(out.stdout).line[0].url).toBe('https://github.com/Made/Up/issues/30');
  });

  it.each([
    ['{"devbranch": "x"}', 'unknown key devbranch'],
    ['{"liveUrl": 3}', 'liveUrl must be a string'],
    ['{"devBranch": "a b"}', 'devBranch has a value it can’t have'],
    ['[]', 'it must be one JSON object'],
  ])('refuses the settings %s', (text, says) => {
    const dir = checkout();
    serve(dir, world());
    writeFileSync(join(dir, '.claude', 'dashboard.json'), text);
    const out = dashboard(dir);
    expect([out.status, out.stdout]).toEqual([2, '']);
    expect(out.stderr).toContain(says);
  });

  it('accepts this repo’s own settings', () => {
    const dir = checkout(file(join(root, '.claude', 'dashboard.json')));
    serve(dir, world());
    expect(dashboard(dir).status).toBe(0);
  });

  // Linux refuses a single argument over 128 KiB.
  it('takes a history longer than one argument may be', () => {
    const done = Array.from({ length: 1500 }, (_, i) => ({
      number: 1000 + i,
      title: 'A made-up title that is about as long as a real one is, more or less',
      url: `https://github.com/Made/Up/pull/${1000 + i}`,
      merged_at: '2030-01-01T00:00:00Z',
      day: '2030-01-01',
    }));
    const history = outside();
    writeFileSync(history, JSON.stringify({ history: { done, chats: [], agents: [] } }));
    const dir = checkout();
    serve(dir, world());
    const out = dashboard(dir, '--history', history);
    expect(out.status, out.stderr).toBe(0);
    expect(JSON.parse(out.stdout).history.done).toHaveLength(1501);
  });

  const twice = (...reports: Answers[]) => {
    const dir = checkout();
    const out = outside();
    for (const answers of reports) {
      serve(dir, answers);
      const ran = dashboard(dir, '-o', out, '--history', out);
      expect(ran.status, ran.stderr).toBe(0);
    }
    return file(out);
  };
  const reporting = (...agents: object[]) =>
    world({ 'contents/pulse.json?ref=claude/pulse-10': pulse(agents) });

  it.each([
    ['on two pieces', 11, 12],
    ['whose pieces aren’t known', null, null],
  ])('keeps two agents of one type started in the same second, %s', (_, a, b) => {
    const start = ago(30);
    const both = reporting(agent({ start, piece: a }), agent({ start, piece: b }));
    expect(twice(both).history.agents).toHaveLength(2);
    expect(twice(both, both).history.agents).toHaveLength(2);
  });

  it('counts an agent once when its piece gets known, or is lost again', () => {
    const start = ago(30);
    const unknown = reporting(agent({ start, piece: null }));
    const known = reporting(agent({ start }));
    expect(twice(unknown, known).history.agents).toMatchObject([{ piece: 11, finished: false }]);
    expect(twice(known, unknown).history.agents).toMatchObject([{ piece: 11, finished: false }]);
  });

  it.each<[string, Answers]>([
    [
      'no pulse at all',
      {
        'matching-refs/heads/claude/pulse-': [],
        'contents/pulse.json?ref=claude/pulse-10': undefined,
      },
    ],
    ['a pulse that can’t be read', { 'contents/pulse.json?ref=claude/pulse-10': undefined }],
    [
      'an agent that can’t be read',
      {
        'contents/pulse.json?ref=claude/pulse-10': pulse([
          { type: 'unknown', piece: null, start: null, last: null, changed: null, tokens: null },
        ]),
      },
    ],
  ])('ends nothing in the history on %s', (_, missing) => {
    const data = twice(world(), world(missing));
    expect(data.chats).toMatchObject([{ number: 10, state: 'silent' }]);
    expect(data.history.chats).toMatchObject([{ number: 10, ended: false }]);
    expect(data.history.agents).toMatchObject([{ finished: false }]);
  });

  it('says why a chat is silent when there is no pulse at all', () => {
    const { data } = read(
      world({
        'matching-refs/heads/claude/pulse-': [],
        'contents/pulse.json?ref=claude/pulse-10': undefined,
      }),
    );
    expect(data.chats).toMatchObject([{ number: 10, state: 'silent', why: 'no report' }]);
    expect(data.sources.chats).toMatchObject({ ok: true, empty: 'no pulses' });
  });

  it('refuses to write when git can’t tell whether the folder is in a repository', () => {
    const dir = checkout();
    serve(dir, world());
    const git = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    writeFileSync(
      join(dir, 'git'),
      `#!/bin/sh\ncase "$*" in *--is-inside-work-tree*) echo "fatal: detected dubious ownership in repository" >&2; exit 128 ;; esac\nexec ${git} "$@"\n`,
    );
    chmodSync(join(dir, 'git'), 0o755);
    const out = outside();
    const ran = dashboard(dir, '-o', out);
    expect([ran.status, existsSync(out)]).toEqual([2, false]);
    expect(ran.stderr).toContain('dubious ownership');
  });

  it.each(['file', 'folder'])('refuses -o through a symlinked %s into the repo', (what) => {
    const dir = checkout();
    serve(dir, world());
    const link = join(mkdtempSync(join(tmp, 'link-')), 'link');
    symlinkSync(what === 'file' ? join(dir, 'out.json') : dir, link);
    const ran = dashboard(dir, '-o', what === 'file' ? link : join(link, 'out.json'));
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain('not ignored');
    expect(existsSync(join(dir, 'out.json'))).toBe(false);
  });

  it.each([
    ['running long', agent({ type: 'tester', start: ago(100) }), 'running long'],
    ['no real change', agent({ start: ago(60), changed: ago(50) }), 'no real change'],
  ])('shows an agent stuck: %s', (_, one, why) => {
    const { data } = read(reporting(one));
    expect(data.chats).toMatchObject([{ state: 'stuck', agents: [{ state: 'stuck', why }] }]);
  });

  it('writes by a file beside the target, and leaves the old one whole if that fails', () => {
    const dir = checkout();
    serve(dir, world());
    const out = outside();
    const folder = join(out, '..');
    writeFileSync(out, 'old');
    // A rename from another folder may cross disks, and then isn’t one step.
    writeFileSync(
      join(dir, 'mv'),
      `#!/bin/sh\nfor last; do from=$to; to=$last; done\necho "$from" >"${dir}/moved"\nexit 1\n`,
    );
    chmodSync(join(dir, 'mv'), 0o755);
    expect(dashboard(dir, '-o', out).status).toBe(2);
    expect(join(readFileSync(join(dir, 'moved'), 'utf8').trim(), '..')).toBe(folder);
    expect(readFileSync(out, 'utf8')).toBe('old');
    expect(readdirSync(folder)).toEqual(['out.json']);
  });

  it('refuses a target whose temporary file git wouldn’t ignore', () => {
    const dir = checkout();
    serve(dir, world());
    writeFileSync(join(dir, '.gitignore'), '/out.json\n');
    expect(dashboard(dir, '-o', 'out.json').status).toBe(2);
    expect(existsSync(join(dir, 'out.json'))).toBe(false);
  });

  it('names the folder that is no checkout', () => {
    const out = dashboard(checkout(), '--project', '/nowhere/at/all');
    expect(out.stderr).toBe('dashboard: not a git checkout: /nowhere/at/all\n');
  });

  // Whatever git prints beside its answer, or the caller has set, the repo stays closed.
  const refuses = (dir: string, env: Record<string, string>, to = 'out.json') => {
    const ran = dashboardIn(env, dir, '-o', to);
    expect(ran.stderr).toContain('not ignored');
    expect([ran.status, existsSync(join(dir, to))]).toEqual([2, false]);
  };

  it('refuses when git also prints a warning', () => {
    const dir = checkout();
    serve(dir, world());
    const git = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    writeFileSync(
      join(dir, 'git'),
      `#!/bin/sh\ncase "$*" in *--is-inside-work-tree*) echo "warning: something" >&2; echo true; exit 0 ;; esac\nexec ${git} "$@"\n`,
    );
    chmodSync(join(dir, 'git'), 0o755);
    refuses(dir, {});
  });

  it('refuses when git traces what it does, and still writes outside', () => {
    const dir = checkout();
    serve(dir, world());
    refuses(dir, { GIT_TRACE: '1' });
    expect(dashboardIn({ GIT_TRACE: '1' }, dir, '-o', outside()).status).toBe(0);
  });

  it.each<[string, (dir: string) => Record<string, string>]>([
    ['the search stops at the repo root', (dir) => ({ GIT_CEILING_DIRECTORIES: dir })],
    [
      'git is pointed at another repository',
      () => {
        const other = checkout();
        return { GIT_DIR: join(other, '.git'), GIT_WORK_TREE: other };
      },
    ],
  ])('refuses when %s', (_, env) => {
    const dir = checkout();
    serve(dir, world());
    mkdirSync(join(dir, 'sub'));
    refuses(dir, env(dir), join('sub', 'out.json'));
  });

  it('refuses a tracked file though another index doesn’t hold it', () => {
    const dir = checkout();
    serve(dir, world());
    writeFileSync(join(dir, '.gitignore'), '*.json\n');
    writeFileSync(join(dir, 'out.json'), 'old');
    execFileSync('git', ['-C', dir, 'add', '-f', 'out.json']);
    const ran = dashboardIn({ GIT_INDEX_FILE: join(dir, 'empty-index') }, dir, '-o', 'out.json');
    expect([ran.status, readFileSync(join(dir, 'out.json'), 'utf8')]).toEqual([2, 'old']);
  });

  it('writes nothing over a history of two values', () => {
    const dir = checkout();
    serve(dir, world());
    const out = outside();
    const two = '{"history":{"done":[],"chats":[],"agents":[]}}\n'.repeat(2);
    writeFileSync(out, two);
    expect(dashboard(dir, '-o', out, '--history', out).status).toBe(2);
    expect(readFileSync(out, 'utf8')).toBe(two);
  });

  it('doesn’t take a private file of two values', () => {
    const usage = outside();
    writeFileSync(usage, '{"made_up":1}\n{"made_up":2}\n');
    const { data } = read(world(), '--private', usage);
    expect([data.usage, data.sources.usage.ok]).toEqual([null, false]);
  });
});
