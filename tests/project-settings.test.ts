import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The names a project sets in .claude/dashboard.json (#1502). The fake `gh` answers the made-up
// project's addresses and no other, so a name left written into a script fails here.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'settings-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const settings = {
  repository: 'Other/Thing',
  owner: 'Boss',
  devBranch: 'trunk',
  askLabel: 'job',
  partLabel: 'chunk',
  frontDeskLabel: 'desk notes',
  dispatcherLabel: 'runs work',
  branchPrefix: 'bot.v2/',
  checkpointWorkflow: 'nightly.yaml',
  checkpointJob: 'night gate (all)',
};
type Answers = Record<string, unknown>;
const sha = (n: number) => n.toString(16).padStart(40, '0');
const now = () => Math.floor(Date.now() / 1000);
const issue = (number: number, labels: string[], body = '', extra: object = {}) => ({
  number,
  title: `Title ${number}`,
  state: 'open',
  user: { login: 'boss' },
  labels: labels.map((name) => ({ name })),
  body,
  ...extra,
});
const lines = (session: string, pieces: string) =>
  `- **Next:** go\n- **Session:** ${session}\n- **Pieces:** ${pieces}\n`;
const pr = (number: number, extra: object = {}) => ({
  number,
  title: `PR ${number}`,
  draft: false,
  user: { login: 'Boss' },
  head: { sha: sha(number), ref: `bot.v2/b${number}` },
  ...extra,
});

// Every page of one list, a hundred to a page as GitHub gives them.
const list = (path: string, items: object[]): Answers =>
  Object.fromEntries(
    Array.from({ length: Math.floor(items.length / 100) + 1 }, (_, i) => [
      `${path}per_page=100&page=${i + 1}`,
      items.slice(i * 100, i * 100 + 100),
    ]),
  );
const asksAt = (label: string, items: object[]) =>
  list(`issues?state=open&labels=${label}&`, items);

const mine = issue(10, ['job', 'job:working'], lines('session_a', '#12, #13, #14 bot.v2/c'));
// `botXv2/` is not the prefix: a `.` in it is only a dot.
const chunk = issue(30, ['chunk'], lines('none', '#31 botXv2/no'));
const waiting = issue(20, ['job', 'job:waiting'], '- **Waits for:** a word\n');
const run = {
  id: 7,
  conclusion: 'failure',
  updated_at: '2031-01-01T00:00:00Z',
  run_attempt: 1,
  path: '.github/workflows/nightly.yaml',
};
const green = {
  total_count: 1,
  check_runs: [{ name: 'all checks', status: 'completed', conclusion: 'success' }],
};
const pulse = () => ({
  content: Buffer.from(
    JSON.stringify({
      v: 1,
      at: now() - 60,
      agents: [],
      verdicts: [],
      compacted: 0,
      pieces: [12, 13].map((n) => ({ piece: n, sha: sha(n), need: 'none' })),
    }),
  ).toString('base64'),
});
const world = (): Answers => ({
  ...asksAt('job', [mine, waiting]),
  ...asksAt('chunk', [chunk]),
  ...list('pulls?state=open&base=trunk&', [pr(12), pr(13, { body: 'x\nFixes trunk: it' }), pr(40)]),
  ...list('issues?state=open&', [mine, waiting, chunk, issue(14, [])]),
  'issues?state=closed&since=*&per_page=100&page=1': [],
  'git/matching-refs/heads/bot.v2': [
    { ref: 'refs/heads/bot.v2/backup-c', object: { sha: sha(99) } },
  ],
  'git/matching-refs/heads/bot.v2/pulse-': [{ ref: 'refs/heads/bot.v2/pulse-10' }],
  'actions/workflows/nightly.yaml/runs?branch=trunk&per_page=100': { workflow_runs: [run] },
  'actions/runs/7/jobs?filter=all&per_page=100': {
    jobs: [{ name: 'night gate (all)', conclusion: 'failure', run_attempt: 1 }],
  },
  'actions/workflows/nightly.yaml/runs?branch=trunk&event=push&per_page=100': {
    workflow_runs: [run],
  },
  'contents/pulse.json?ref=bot.v2/pulse-10': pulse(),
  ...Object.fromEntries(
    [12, 13, 40].flatMap((n) => [
      [`pulls/${n}`, { mergeable_state: 'clean' }],
      [`commits/${sha(n)}/check-runs?per_page=100`, green],
    ]),
  ),
  'pulls?state=closed&base=trunk&sort=updated&direction=desc&per_page=100&page=1': [],
  'releases?per_page=30': [],
});

const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    encoding: 'utf8',
  }).trim();
// A project with its own copy of the scripts and a fake `gh`. `config` null: no settings file.
function project(config: object | null = settings) {
  const dir = mkdtempSync(join(tmp, 'repo-'));
  execFileSync('git', ['init', '-q', '-b', 'trunk', dir]);
  mkdirSync(join(dir, '.claude'));
  mkdirSync(join(dir, 'scripts'));
  for (const file of ['asks.sh', 'parts.sh', 'pulse.sh', 'dashboard.sh', 'backup-work.sh']) {
    copyFileSync(join(root, 'scripts', file), join(dir, 'scripts', file));
    chmodSync(join(dir, 'scripts', file), 0o755);
  }
  if (config) writeFileSync(join(dir, '.claude', 'dashboard.json'), JSON.stringify(config));
  return dir;
}
function serve(dir: string, answers: Answers, repository = 'Other/Thing') {
  const cases = Object.entries(answers).map(([path, answer], i) => {
    writeFileSync(join(dir, `${i}.json`), JSON.stringify(answer));
    const pattern = `repos/${repository}/${path}`
      .split('*')
      .map((part) => `'${part}'`)
      .join('*');
    return `${pattern}) cat "${dir}/${i}.json" ;;`;
  });
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh\ncase "$*" in *PATCH*) cat >"${dir}/patch.json"; exit ;; esac\ncase "$2" in\n${cases.join('\n')}\n*) echo "no such address: $2" >&2; exit 1 ;;\nesac\n`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
}
function exec(dir: string, script: string, args: string[], env: object = {}, cwd = tmp) {
  return spawnSync(join(dir, 'scripts', script), args, {
    cwd,
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      HOME: dir,
      CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_a',
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
      ...env,
    },
    encoding: 'utf8',
    timeout: 60_000,
  });
}
const ok = (...args: Parameters<typeof exec>) => {
  const out = exec(...args);
  expect(out.status, out.stderr + out.stdout).toBe(0);
  return out.stdout;
};

describe('a made-up project’s settings', () => {
  it('asks.sh lists, claims and prints facts by its repository, owner and labels', () => {
    const dir = project();
    const notes = issue(50, ['desk notes'], '- **Session:** session_a\n');
    serve(dir, {
      ...world(),
      ...asksAt('desk%20notes', [notes]),
      ...asksAt('runs%20work', [issue(51, ['runs work'], '- **Session:** session_d\n')]),
      'issues/20': issue(20, ['job']),
    });
    expect(ok(dir, 'asks.sh', ['list'])).toBe(
      '10\tworking\t-\tTitle 10\tsession_a\n20\twaiting\t-\tTitle 20\t-\n',
    );
    expect(ok(dir, 'asks.sh', ['facts'])).toContain('----- issue #50: Title 50');
    expect(ok(dir, 'asks.sh', ['who', 'dispatcher'])).toBe('session_d\n');
    ok(dir, 'asks.sh', ['claim', '20']);
    expect(JSON.parse(readFileSync(join(dir, 'patch.json'), 'utf8')).labels).toEqual([
      'job',
      'job:working',
    ]);
  });

  it('parts.sh check reads its development branch', () => {
    const dir = project();
    serve(dir, world());
    const out = exec(dir, 'parts.sh', ['check']);
    expect(out.stdout, out.stderr).toBe('pull request #40 has no owner\npart #30 has no Session\n');
  });

  it('pulse.sh report reads its branch, prefix and checkpoint', () => {
    const dir = project();
    serve(dir, world());
    const out = ok(dir, 'pulse.sh', ['report']);
    expect(out).toContain('trunk checkpoint: red 7');
    expect(out).toContain('WAITING #12: waits for trunk to be green');
    expect(out).toContain('FORGOT #13: passed and green, not merged');
    expect(out).toContain('FORGOT #14: started, not pushed, nobody on it');
  });

  it('dashboard.sh gives them all, with no limit left to name', () => {
    const dir = project();
    serve(dir, world());
    const data = JSON.parse(ok(dir, 'dashboard.sh', [], {}, dir));
    expect(data.project).toMatchObject({ repository: 'Other/Thing', devBranch: 'trunk' });
    expect(data.dev).toMatchObject({ state: 'red', run: 7 });
    expect(data.waiting).toMatchObject([{ number: 20, question: 'a word' }]);
    expect(data.chats).toMatchObject([{ number: 10 }]);
    expect(data.working[0].pieces.map((p: { number: number }) => p.number)).toEqual([12, 13, 14]);
    expect(data.limits).toEqual([]);
    expect(Object.values(data.sources).every((s) => (s as { ok: boolean }).ok)).toBe(true);
  });

  it('pulse.sh send and backup-work.sh push under its prefix', () => {
    const dir = project();
    const origin = mkdtempSync(join(tmp, 'origin-'));
    execFileSync('git', ['init', '-q', '--bare', origin]);
    git(dir, 'remote', 'add', 'origin', origin);
    git(dir, 'commit', '-qm', 'a', '--allow-empty');
    git(dir, 'push', '-q', 'origin', 'trunk');
    git(dir, 'checkout', '-qb', 'bot.v2/c');
    serve(dir, world());
    ok(dir, 'pulse.sh', ['send', 'test']);
    ok(dir, 'backup-work.sh', []);
    expect(git(origin, 'for-each-ref', '--format=%(refname:short)')).toBe(
      'bot.v2/backup-c\nbot.v2/pulse-test\ntrunk',
    );
  });

  it('pulse.sh send reads its development branch and the backup under its prefix', () => {
    const dir = project();
    copyFileSync(join(root, 'scripts', 'verdict-ok.sh'), join(dir, 'scripts', 'verdict-ok.sh'));
    chmodSync(join(dir, 'scripts', 'verdict-ok.sh'), 0o755);
    const origin = mkdtempSync(join(tmp, 'origin-'));
    execFileSync('git', ['init', '-q', '--bare', origin]);
    git(dir, 'remote', 'add', 'origin', origin);
    // A commit dated `at`; the branches themselves are made now.
    const commit = (at: number) =>
      execFileSync(
        'git',
        ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t'].concat([
          'commit',
          '-qm',
          `at ${at}`,
          '--allow-empty',
        ]),
        { env: { ...process.env, GIT_COMMITTER_DATE: `@${at} +0000` } },
      );
    commit(1_000_000_000);
    git(dir, 'push', '-q', 'origin', 'trunk');
    git(dir, 'checkout', '-qb', 'bot.v2/c');
    commit(1_100_000_000);
    git(dir, 'push', '-q', 'origin', 'bot.v2/c');
    const tip = git(dir, 'rev-parse', 'HEAD');
    commit(1_200_000_000);
    git(dir, 'push', '-q', 'origin', 'HEAD:refs/heads/bot.v2/backup-c');
    git(dir, 'reset', '-q', '--hard', tip);
    mkdirSync(join(dir, '.git', 'waymark-verdicts'));
    writeFileSync(join(dir, '.git', 'waymark-verdicts', `${tip}.reviewer`), 'PASS\n');
    const subagents = join(dir, '.claude', 'projects', 'p', 's1', 'subagents');
    mkdirSync(subagents, { recursive: true });
    const line = {
      type: 'assistant',
      timestamp: new Date().toISOString(),
      message: { content: [] },
    };
    writeFileSync(join(subagents, 'agent-a.jsonl'), `${JSON.stringify(line)}\n`);
    writeFileSync(
      join(subagents, 'agent-a.meta.json'),
      JSON.stringify({ agentType: 'builder', description: '#14' }),
    );
    serve(dir, world());
    ok(dir, 'pulse.sh', ['send'], { CLAUDE_CODE_SESSION_ID: 's1' });
    const sent = JSON.parse(git(origin, 'show', 'bot.v2/pulse-10:pulse.json'));
    expect(sent.pieces).toContainEqual({ piece: 14, sha: tip, need: 'none' });
    // The backup’s date: not the branch’s, nor the day the branch was made.
    expect(sent.agents).toMatchObject([{ piece: 14, changed: 1_200_000_000 }]);
  });

  it('pulse.sh report waits for the user on a piece with its waiting label', () => {
    const dir = project();
    serve(dir, {
      ...world(),
      ...list('issues?state=open&', [mine, waiting, chunk, issue(14, ['job:waiting'])]),
    });
    expect(ok(dir, 'pulse.sh', ['report'])).toContain('WAITING #14: waits for Adam');
  });

  it('pulse.sh watch names its development branch when the checkpoint is red', () => {
    const dir = project();
    serve(dir, world());
    // With nothing to tell, the watch would sleep and look again: end it there.
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nkill $PPID\n');
    chmodSync(join(dir, 'sleep'), 0o755);
    expect(exec(dir, 'pulse.sh', ['watch']).stdout).toContain('NEW: trunk red 7');
  });

  it('parts.sh progress finds a branch and its backup under its prefix', () => {
    const dir = project();
    const at = (minutes: number) => ({
      commit: {
        committer: {
          date: new Date((now() - minutes * 60) * 1000).toISOString().replace(/\.\d+Z$/, 'Z'),
        },
      },
    });
    serve(dir, {
      ...world(),
      'issues/14': issue(14, []),
      'issues/31': issue(31, []),
      [`commits/${sha(12)}`]: at(300),
      [`commits/${sha(13)}`]: at(300),
      [`commits/${sha(99)}`]: at(12),
    });
    expect(ok(dir, 'parts.sh', ['progress'])).toMatch(/· #14 Title 14 · 1\d min\n/);
  });

  it('backup-work.sh still backs up, under claude/, when the settings can’t be read', () => {
    const dir = project({ branchPrefix: '-x' });
    const origin = mkdtempSync(join(tmp, 'origin-'));
    execFileSync('git', ['init', '-q', '--bare', origin]);
    git(dir, 'remote', 'add', 'origin', origin);
    git(dir, 'commit', '-qm', 'a', '--allow-empty');
    git(dir, 'checkout', '-qb', 'claude/one');
    const out = exec(dir, 'backup-work.sh', []);
    expect([out.status, git(origin, 'for-each-ref', '--format=%(refname:short)')]).toEqual([
      0,
      'claude/backup-one',
    ]);
    expect(out.stderr).toContain('the settings couldn’t be read');
  });

  it.each([
    ['asks', 101, 0],
    ['parts', 1, 101],
  ])('reads every one of 101 %s', (_, asks, parts) => {
    const dir = project();
    const many = (n: number, label: string, from: number) =>
      Array.from({ length: n }, (_, i) =>
        issue(from + i, [label], lines(`session_${from + i}`, `#${from + i + 1000}`)),
      );
    const last = issue(900, ['chunk'], '- **Session:** session_z\n- **Pieces:** #1\n');
    serve(dir, {
      ...world(),
      ...asksAt('job', many(asks, 'job', 100)),
      ...asksAt('chunk', parts ? [...many(parts - 1, 'chunk', 300), last] : []),
      ...list('pulls?state=open&base=trunk&', []),
    });
    if (parts) expect(exec(dir, 'parts.sh', ['check']).stdout).toBe('part #900 has no Next line\n');
    else expect(ok(dir, 'asks.sh', ['list']).trim().split('\n')).toHaveLength(101);
  });

  it('takes the settings of the script’s checkout, not of the folder it is run from', () => {
    const dir = project();
    serve(dir, world());
    const elsewhere = project({ askLabel: 'nothing' });
    expect(ok(dir, 'asks.sh', ['front'], {}, elsewhere)).toContain('"number":10');
  });

  it.each<[string, (other: string) => object]>([
    ['GIT_DIR and GIT_WORK_TREE', (o) => ({ GIT_DIR: join(o, '.git'), GIT_WORK_TREE: o })],
    ['GIT_DIR alone', (o) => ({ GIT_DIR: join(o, '.git') })],
  ])('dashboard.sh --project is not led away by %s', (_, env) => {
    const dir = project(null);
    const wanted = project(null);
    git(wanted, 'remote', 'add', 'origin', 'https://github.com/Want/Ed.git');
    const other = project(null);
    git(other, 'remote', 'add', 'origin', 'https://github.com/Not/This.git');
    serve(dir, asksAt('ask', []), 'Want/Ed');
    const out = ok(dir, 'dashboard.sh', ['--project', wanted], env(other), other);
    expect(JSON.parse(out).project.repository).toBe('Want/Ed');
  });

  it('works as before with no settings file', () => {
    const dir = project(null);
    const one = issue(1, ['ask'], '', { user: { login: 'AdamZvulun' } });
    serve(dir, asksAt('ask', [one]), 'adamzvulun/liron');
    expect(ok(dir, 'asks.sh', ['list'])).toBe('1\topen\t-\tTitle 1\t-\n');
  });

  it.each([
    ['repository', 'a b/c'],
    ['repository', 'owner/..'],
    ['owner', '-x'],
    ['devBranch', '-x'],
    ['devBranch', 'a..b'],
    ['devBranch', 'dev\n'],
    ['devBranch', 'dev&x=1'],
    ['branchPrefix', '$(id)/'],
    ['askLabel', 'a,b'],
    ['askLabel', ''],
    ['partLabel', 'a`id`'],
    ['checkpointWorkflow', '../ci.yml'],
    ['checkpointJob', 'a; rm'],
    ['liveUrl', 'https://a b'],
    ['testUrl', "https://a'"],
  ])('every script refuses %s %j, saying why', (key, value) => {
    const dir = project({ [key]: value });
    serve(dir, {});
    for (const script of ['asks.sh', 'parts.sh', 'pulse.sh', 'dashboard.sh']) {
      const out = exec(dir, script, script === 'dashboard.sh' ? [] : ['check'], {}, dir);
      expect([out.status, out.stdout]).toEqual([2, '']);
      expect(out.stderr).toContain(`${key} has a value it can’t have`);
    }
  });

  // The gate has its names written in: an unmerged branch’s settings can’t steer it.
  it.each(['merge-when-green.sh', 'verdict-ok.sh', 'ready.sh'])('%s reads no settings', (file) => {
    const text = readFileSync(join(root, 'scripts', file), 'utf8');
    expect(text).not.toMatch(/dashboard\.json|(asks|parts|pulse)\.sh"|source /);
  });
});
