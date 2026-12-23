import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/pulse.sh: a fake `gh` serves GitHub's answers from files; `send` reads made-up agent
// files and pushes to a local bare repo.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'pulse-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const now = () => Math.floor(Date.now() / 1000);
const ago = (minutes: number) => now() - minutes * 60;
const iso = (minutes: number) => new Date(ago(minutes) * 1000).toISOString();
const sha = (n: number) => n.toString(16).padStart(40, '0');

const issue = (number: number, body = '', labels: string[] = [], extra: object = {}) => ({
  number,
  title: `Title ${number}`,
  state: 'open',
  user: { login: 'adamzvulun' },
  labels: labels.map((name) => ({ name })),
  body,
  ...extra,
});
const owner = (pieces: string, next = 'go', session = 'session_me') =>
  issue(1080, `- **Next:** ${next}\n- **Session:** ${session}\n- **Pieces:** ${pieces}\n`, [
    'ask',
    'ask:working',
  ]);
const pr = (number: number, extra: object = {}) => ({
  number,
  title: `PR ${number}`,
  body: '',
  draft: false,
  user: { login: 'Adamzvulun' },
  head: { sha: sha(number), ref: `claude/b${number}` },
  ...extra,
});
const agent = (piece: number | null, extra: object = {}) => ({
  type: 'builder',
  piece,
  start: ago(20),
  last: ago(2),
  changed: ago(5),
  tokens: 100,
  ...extra,
});

const script = (path: string, text: string) => {
  writeFileSync(path, `#!/bin/sh\n${text}`);
  chmodSync(path, 0o755);
};
function checkout() {
  const dir = mkdtempSync(join(tmp, 'repo-'));
  execFileSync('git', ['init', '-q', '-b', 'dev', dir]);
  mkdirSync(join(dir, 'scripts'));
  for (const file of ['asks.sh', 'parts.sh', 'pulse.sh', 'verdict-ok.sh']) {
    copyFileSync(join(root, 'scripts', file), join(dir, 'scripts', file));
    chmodSync(join(dir, 'scripts', file), 0o755);
  }
  return dir;
}
// `answers` maps a part of the request path to what GitHub says; anything else fails.
function serve(dir: string, answers: Record<string, unknown>) {
  const cases = Object.entries(answers).map(([path, answer], i) => {
    writeFileSync(join(dir, `${i}.json`), JSON.stringify(answer));
    return `*'${path}'*) cat "${dir}/${i}.json" ;;`;
  });
  script(join(dir, 'gh'), `case "$*" in\n${cases.join('\n')}\n*) exit 1 ;;\nesac\n`);
}
const env = (dir: string) => ({
  PATH: `${dir}:${process.env.PATH}`,
  HOME: dir,
  CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_me',
  CLAUDE_CODE_SESSION_ID: 'sid-1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
});
const run = (dir: string, args: string[], more: object = {}) =>
  spawnSync(join(dir, 'scripts', 'pulse.sh'), args, {
    env: { ...env(dir), ...more },
    encoding: 'utf8',
    timeout: 30_000,
  });

type World = {
  pieces?: string;
  next?: string;
  prs?: ReturnType<typeof pr>[];
  issues?: object[];
  refs?: string[];
  agents?: object[] | null;
  heads?: object[];
  verdicts?: object[];
  file?: object | null;
  checks?: 'green' | 'red' | 'running';
  dirty?: boolean;
  checkpoint?: string;
};
function answers(w: World) {
  const prs = w.prs ?? [];
  const file =
    w.file !== undefined
      ? w.file
      : {
          v: 1,
          at: now(),
          agents: w.agents === undefined ? [] : w.agents,
          pieces: w.heads ?? [],
          verdicts: w.verdicts ?? [],
        };
  const run = {
    name: 'all checks',
    status: w.checks === 'running' ? 'in_progress' : 'completed',
    conclusion: w.checks === 'red' ? 'failure' : 'success',
  };
  const ownerIssue = owner(w.pieces ?? '#7', w.next);
  return {
    'labels=ask&': [ownerIssue],
    'labels=part&': [],
    'pulls?state=open': prs,
    'issues?state=open&per_page': [ownerIssue, ...(w.issues ?? [issue(7)])],
    'matching-refs': (w.refs ?? []).map((ref) => ({
      ref: `refs/heads/${ref}`,
      object: { sha: sha(99) },
    })),
    'actions/runs': {
      workflow_runs: [
        { id: 5, path: '.github/workflows/checkpoint.yml', conclusion: w.checkpoint ?? 'success' },
      ],
    },
    ...(file && {
      'contents/pulse.json?ref=claude/pulse-1080': {
        content: Buffer.from(JSON.stringify(file)).toString('base64'),
      },
    }),
    'check-runs': { total_count: 1, check_runs: [run] },
    'pulls/': { mergeable_state: w.dirty ? 'dirty' : 'clean' },
  };
}
function report(w: World) {
  const dir = checkout();
  serve(dir, answers(w));
  const out = run(dir, ['report']);
  expect(out.stderr).toBe('');
  return out.stdout;
}
const reason = (text: string) => /#1080: (\w+)/.exec(text)?.[1];

const built = { prs: [pr(7)], issues: [], pieces: '#7' };
const head = (need: string) => [{ piece: 7, sha: sha(7), need }];

describe('pulse.sh report: each reason', () => {
  it('FINISHED: no listed piece is open', () => {
    const out = report({ pieces: '#7, #8', issues: [] });
    expect(reason(out)).toBe('FINISHED');
    expect(out).toContain('0 of 4 agents work');
    expect(out).toContain('no listed piece is left');
  });

  it.each<[string, World, string]>([
    [
      'an open dependency',
      { issues: [issue(7, '**Depends on:**\n- After #8 (the words, #9)\n'), issue(8)] },
      'waits for #8',
    ],
    ['checks', { ...built, checks: 'running' }, 'checks still running'],
    ['Adam, by the label', { issues: [issue(7, '', ['ask:waiting'])] }, 'waits for Adam'],
    ['Adam, by Next', { next: 'other work; #7 waits for Adam.' }, 'waits for Adam'],
  ])('WAITING for %s', (_, world, why) => {
    const out = report(world);
    expect(reason(out)).toBe('WAITING');
    expect(out).toContain(`WAITING #7: ${why}`);
  });

  it('a closed dependency holds nothing', () => {
    const out = report({ issues: [issue(7, '**Depends on:**\n- After #8\n')] });
    expect(out).toContain('FORGOT #7: not started');
  });

  it.each<[string, World]>([
    ['not started', {}],
    ['started, not pushed, nobody on it', { refs: ['claude/backup-x'], pieces: '#7 claude/x' }],
    ['review state unknown, nobody on it', { refs: ['claude/x'], pieces: '#7 claude/x' }],
    ['built, not reviewed', { ...built, heads: head('review') }],
    ['reviewed, not played', { ...built, heads: head('play') }],
    ['passed and green, not merged', { ...built, heads: head('none') }],
    ['sent back, no builder', { ...built, heads: head('fix') }],
    ['checks red, nobody on it', { ...built, heads: head('review'), checks: 'red' }],
    ['conflicts with dev, nobody on it', { ...built, dirty: true }],
    ['draft, no builder', { issues: [], prs: [pr(7, { draft: true })] }],
  ])('FORGOT: %s', (step, world) => {
    const out = report(world);
    expect(reason(out)).toBe('FORGOT');
    expect(out).toContain(`FORGOT #7: ${step}`);
  });

  it('a verdict on an older commit says nothing about the head', () => {
    const heads = [{ piece: 7, sha: sha(6), need: 'none' }];
    expect(report({ ...built, heads })).toContain('review state unknown');
  });

  it('prints what Next says of a forgotten piece, from all its lines', () => {
    const next =
      'now:\n  1. #70, built.\n  2. #7 is held until the spring; then more.\n- **X:** #7';
    const out = report({ next });
    expect(out).toContain('    Next says: #7 is held until the spring;\n');
    expect(out).not.toContain('#70');
  });

  it.each<[string, object, string]>([
    ['silent', { last: ago(16) }, 'silent for 16 min'],
    ['long without a change', { start: ago(60), changed: ago(46) }, '46 min with no real change'],
    ['a builder on an unknown piece', { piece: null, start: ago(91) }, 'running for 91 min'],
    ['a reviewer for long', { type: 'reviewer', start: ago(91) }, 'running for 91 min'],
  ])('STUCK: %s, even with four at work', (_, extra, why) => {
    const agents = [agent(7, extra), agent(7), agent(7), agent(7)];
    const out = report({ agents });
    expect(reason(out)).toBe('STUCK');
    expect(out).toContain(why);
  });

  it('a reviewer changes no files, and a new agent has had no time', () => {
    const agents = [
      agent(7, { type: 'reviewer', start: ago(60), changed: ago(300) }),
      agent(7, { start: ago(10), changed: ago(300) }),
      agent(7),
      agent(7),
    ];
    expect(reason(report({ agents }))).toBe('WORKING');
  });

  it('STUCK: sent back a third time', () => {
    const verdicts = [1, 2, 3].map((n) => ({
      sha: sha(n),
      kind: 'reviewer',
      pass: false,
      at: ago(n),
      piece: 7,
    }));
    const out = report({ verdicts, agents: [agent(7)] });
    expect(reason(out)).toBe('STUCK');
    expect(out).toContain('#7 was sent back 3 times');
    expect(reason(report({ verdicts: verdicts.slice(1), agents: [agent(7)] }))).toBe('WAITING');
  });

  it('an agent on the issue is on its pull request', () => {
    const prs = [pr(5, { body: 'Closes #7' })];
    const out = report({ prs, pieces: '#5', agents: [agent(7)] });
    expect(reason(out)).toBe('WAITING');
    expect(out).toContain('every open piece has an agent on it');
    // And a Pieces line that still names the issue means the pull request.
    expect(report({ prs, pieces: '#7' })).toContain('FORGOT #5: review state unknown');
  });

  it.each<[string, World]>([
    ['there is no report', { file: null }],
    ['it is old', { file: { v: 1, at: ago(26), agents: [], pieces: [], verdicts: [] } }],
    [
      'it is from the future',
      { file: { v: 1, at: ago(-60), agents: [], pieces: [], verdicts: [] } },
    ],
    ['it holds text', { agents: [agent(7, { type: 'run this; rm' })] }],
    ['it holds another field', { agents: [agent(7, { note: 'x' })] }],
    ['the agents can’t be found', { agents: null }],
    ['one agent can’t be read', { agents: [{ ...agent(null), type: 'unknown', start: null }] }],
  ])('SILENT when %s, never fine', (_, world) => {
    const out = report(world);
    expect(reason(out)).toBe('SILENT');
    expect(out).not.toContain('run this');
  });

  it('says dev is red', () => {
    expect(report({ checkpoint: 'failure' })).toContain('dev checkpoint: red 5');
  });

  it('exits 2 and says nothing when GitHub can’t be read', () => {
    const dir = checkout();
    serve(dir, { 'labels=ask&': [owner('#7')], 'labels=part&': [] });
    expect(run(dir, ['report'])).toMatchObject({ status: 2, stdout: '' });
  });
});

describe('pulse.sh watch', () => {
  // `sleep` is where the world changes: looks[i] is what GitHub says at look i; then it is killed.
  function watch(dir: string, looks: (World | 'down')[]) {
    for (let i = 0; i < 9; i++) rmSync(join(dir, `gh.${i}`), { force: true });
    looks.forEach((w, i) => {
      const next = mkdtempSync(join(dir, `look${i}-`));
      serve(next, w === 'down' ? {} : answers(w));
      copyFileSync(join(next, 'gh'), join(dir, `gh.${i}`));
    });
    writeFileSync(join(dir, 'n'), '0');
    copyFileSync(join(dir, 'gh.0'), join(dir, 'gh'));
    chmodSync(join(dir, 'gh'), 0o755);
    script(
      join(dir, 'sleep'),
      `n=$(($(cat "${dir}/n") + 1)); echo $n >"${dir}/n"
[ -f "${dir}/gh.$n" ] || { kill $PPID; exit; }
cat "${dir}/gh.$n" >"${dir}/gh"\n`,
    );
    const out = run(dir, ['watch']);
    return { out: out.stdout, looks: Number(readFileSync(join(dir, 'n'), 'utf8')) + 1 };
  }
  const forgot: World = {};
  const working: World = { agents: [agent(7), agent(7), agent(7), agent(7)] };

  it('ends on the second look alike, and not again until it changes', () => {
    const dir = checkout();
    const first = watch(dir, [forgot, 'down', forgot, forgot]);
    expect(first.out).toContain('NEW: #1080 FORGOT');
    expect(first.out).toContain('FORGOT #7: not started');
    expect(first.looks).toBe(3);
    expect(watch(dir, [forgot, forgot, forgot]).out).toBe('');
    // Changed, and back: news again.
    expect(watch(dir, [working, working, forgot, forgot]).out).toContain('NEW: #1080 FORGOT');
  });

  it('is quiet while a chat changes its reason or works', () => {
    expect(watch(checkout(), [forgot, working, forgot, working, working]).out).toBe('');
  });

  it('ends at once when dev is red, once for each red run', () => {
    const dir = checkout();
    const red = { ...working, checkpoint: 'failure' };
    expect(watch(dir, [red]).out).toContain('NEW: dev red 5');
    expect(watch(dir, [red, red]).out).toBe('');
  });
});

describe('pulse.sh send', () => {
  const line = (minutes: number, type: string, message: object, extra: object = {}) =>
    JSON.stringify({ timestamp: iso(minutes), type, message, ...extra });
  const wrote = (minutes: number, id: string, tokens: number, content: object[] = []) =>
    line(minutes, 'assistant', { id, content, usage: { output_tokens: tokens } });
  const brief = (minutes: number, text: string) => line(minutes, 'user', { content: text });

  function workChat(pieces = '#7 claude/7-thing, #9 claude/9-other, #3 claude/3-gone') {
    const dir = checkout();
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', dir, ...args], { env: env(dir), encoding: 'utf8' }).trim();
    const origin = mkdtempSync(join(tmp, 'origin-'));
    execFileSync('git', ['init', '-q', '--bare', origin]);
    git('remote', 'add', 'origin', origin);
    git('add', 'scripts');
    git('commit', '-qm', 'base');
    git('push', '-q', 'origin', 'dev');
    // A piece's worktree with a commit 30 minutes old, and a review that sent it back.
    const tree = join(dir, 'wt9');
    git('worktree', 'add', '-q', '-b', 'claude/9-other', tree);
    mkdirSync(join(tree, 'src'));
    writeFileSync(join(tree, 'src', 'a.tsx'), 'x');
    git('-C', tree, 'add', 'src');
    execFileSync('git', ['-C', tree, 'commit', '-qm', 'work'], {
      env: { ...env(dir), GIT_COMMITTER_DATE: iso(30) },
    });
    git('push', '-q', 'origin', 'claude/9-other');
    const tip = git('rev-parse', 'claude/9-other');
    mkdirSync(join(dir, '.git', 'waymark-verdicts'));
    writeFileSync(
      join(dir, '.git', 'waymark-verdicts', `${tip}.reviewer`),
      `CHANGES NEEDED\n${iso(3)}\nid\n`,
    );
    serve(dir, {
      'labels=ask&': [owner(pieces)],
      'labels=part&': [],
      'pulls?state=open': [],
    });
    const subagents = join(dir, '.claude', 'projects', 'p', 'sid-1', 'subagents');
    mkdirSync(subagents, { recursive: true });
    const add = (id: string, meta: object | string, lines: string[], written?: number) => {
      const log = join(subagents, `agent-${id}.jsonl`);
      writeFileSync(log, `${lines.join('\n')}\n{"half a li`);
      const info = join(subagents, `agent-${id}.meta.json`);
      writeFileSync(info, typeof meta === 'string' ? meta : JSON.stringify(meta));
      if (written !== undefined) utimesSync(log, ago(written), ago(written));
      return info;
    };
    const sent = () => {
      const out = run(dir, ['send']);
      expect(out.stderr).toBe('');
      expect(out.status).toBe(0);
      return git('--git-dir', origin, 'show', 'claude/pulse-1080:pulse.json');
    };
    return { dir, git, origin, tree, tip, add, sent };
  }

  it('publishes the running agents and verdicts, in numbers only', () => {
    const chat = workChat();
    chat.add('a', { agentType: 'builder', description: 'Secret words for #3000 and #7' }, [
      brief(40, 'private brief'),
      wrote(25, 'm1', 50),
      wrote(25, 'm1', 50),
      wrote(1, 'm2', 7),
    ]);
    // No number in the description: the worktree its tools touched.
    chat.add('b', { agentType: 'tester', description: 'private' }, [
      brief(12, 'go'),
      wrote(11, 'm1', 20, [
        { type: 'tool_use', name: 'Bash', input: { command: `cd ${chat.tree} && ls` } },
      ]),
    ]);
    const text = chat.sent();
    const file = JSON.parse(text) as { agents: object[]; pieces: object[]; verdicts: object[] };
    expect(file.agents).toEqual([
      expect.objectContaining({ type: 'builder', piece: 7, changed: null, tokens: null }),
      expect.objectContaining({ type: 'tester', piece: 9, tokens: 20 }),
    ]);
    expect(file.verdicts).toEqual([
      expect.objectContaining({ sha: chat.tip, kind: 'reviewer', pass: false, piece: 9 }),
    ]);
    expect(file.pieces).toContainEqual({ piece: 9, sha: chat.tip, need: 'fix' });
    expect(text).not.toMatch(/private|Secret|3000|\/|claude|thing|brief/);
    // Vercel must not build the branch, and nothing else moved.
    const show = chat.git('--git-dir', chat.origin, 'show', 'claude/pulse-1080:vercel.json');
    expect(JSON.parse(show)).toEqual({ git: { deploymentEnabled: false } });
    const heads = chat.git('--git-dir', chat.origin, 'for-each-ref', '--format=%(refname:short)');
    expect(heads.split('\n')).toEqual(['claude/9-other', 'claude/pulse-1080', 'dev']);
    expect(chat.git('--git-dir', chat.origin, 'log', '--format=%P', 'claude/pulse-1080')).toBe('');

    // Replaced, not added to; and it is what `report` accepts.
    chat.sent();
    expect(chat.git('--git-dir', chat.origin, 'rev-list', '--count', 'claude/pulse-1080')).toBe(
      '1',
    );
    const content = Buffer.from(chat.sent()).toString('base64');
    serve(chat.dir, {
      ...answers({ pieces: '#7, #9', issues: [issue(7), issue(9)], refs: ['claude/9-other'] }),
      'contents/pulse.json?ref=claude/pulse-1080': { content },
    });
    expect(run(chat.dir, ['report']).stdout).toContain('2 of 4 agents work');
  });

  it('counts tokens since the last change, each message once', () => {
    const chat = workChat();
    chat.add('a', { agentType: 'builder', description: '#9' }, [
      brief(60, 'go'),
      wrote(40, 'old', 500),
      wrote(20, 'm1', 50),
      wrote(20, 'm1', 50),
      wrote(10, 'm2', 7),
    ]);
    expect(JSON.parse(chat.sent())).toMatchObject({ agents: [{ piece: 9, tokens: 57 }] });
  });

  it('leaves out who has ended, and keeps who was woken again', () => {
    const chat = workChat();
    const done = { agentType: 'builder', description: '#7', finished: true };
    chat.add('ended', done, [brief(5, 'go')]);
    // Its meta says finished, but its log went on 10 minutes later.
    const meta = chat.add('woken', { ...done, agentType: 'reviewer' }, [
      brief(200, 'first'),
      wrote(190, 'm1', 1, [{ type: 'tool_use', name: 'SubagentHandback', input: {} }]),
      brief(10, 'The coordinator sent a message'),
      wrote(2, 'm2', 1),
      wrote(2, 'm3', 1),
      wrote(2, 'm4', 1),
    ]);
    utimesSync(meta, ago(12), ago(12));
    // No `finished`, but untouched since before the machine started.
    chat.add('leftover', { agentType: 'tester' }, [brief(5, 'go')], 60 * 24 * 365 * 20);
    const { agents } = JSON.parse(chat.sent()) as { agents: { type: string; start: number }[] };
    expect(agents.map((a) => a.type)).toEqual(['reviewer']);
    expect(now() - agents[0].start).toBeLessThan(11 * 60);
  });

  it('says unknown for what it can’t read', () => {
    const chat = workChat();
    chat.add('a', 'not json', [brief(5, 'go')]);
    expect(JSON.parse(chat.sent())).toMatchObject({ agents: [{ type: 'unknown', start: null }] });
    rmSync(join(chat.dir, '.claude'), { recursive: true });
    expect(JSON.parse(chat.sent())).toMatchObject({ agents: null });
  });

  it('publishes nothing when no ask or part is this chat’s', () => {
    const chat = workChat();
    serve(chat.dir, {
      'labels=ask&': [owner('#7', 'go', 'session_other')],
      'labels=part&': [],
      'pulls?state=open': [],
    });
    expect(run(chat.dir, ['send']).status).toBe(2);
    expect(chat.git('ls-remote', 'origin', 'refs/heads/claude/pulse-*')).toBe('');
  });
});
