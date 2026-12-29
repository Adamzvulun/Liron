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
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

// scripts/pulse.sh: a fake `gh` serves GitHub's answers from files; `send` reads made-up agent
// files and pushes to a local bare repo.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'pulse-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

// Every test starts scripts, some a dozen times over: on a busy machine that passes 5 seconds (#1480).
vi.setConfig({ testTimeout: 30_000 });

// Read once: the lines of a fake chat must not move apart as a second ticks over (#1480). The
// scripts read the real clock, but nothing here comes near their limits while this file runs.
const read = Math.floor(Date.now() / 1000);
const now = () => read;
const ago = (minutes: number) => now() - minutes * 60;
const iso = (minutes: number) => new Date(ago(minutes) * 1000).toISOString();
const sha = (n: number) => n.toString(16).padStart(40, '0');

it('gives two lines of a fake chat the same clock, though a second passes between', () => {
  const first = iso(10);
  onTestFinished(() => void vi.restoreAllMocks());
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  expect(iso(10)).toBe(first);
});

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

type Checkpoint = {
  id: number;
  conclusion: string | null;
  run_attempt?: number;
  jobs?: { name: string; conclusion: string; run_attempt?: number }[] | null;
};
const job = (conclusion: string, name = 'checkpoint', run_attempt = 1) => ({
  name,
  conclusion,
  run_attempt,
});
type World = {
  pieces?: string;
  next?: string;
  // Its `Session` line, and the state labels beside `ask:working` or `part`.
  session?: string;
  labels?: string[];
  // The `Rests until` line of the chat’s ask, or of its part.
  rests?: string;
  part?: boolean;
  prs?: ReturnType<typeof pr>[];
  issues?: object[];
  refs?: string[];
  agents?: object[] | null;
  heads?: object[];
  verdicts?: object[];
  file?: object | null;
  // lead.json, beside it. Left out: a chat whose scripts are from before it.
  lead?: object;
  // Who stands in line for GitHub's places (places.sh).
  line?: object[];
  checks?: 'green' | 'red' | 'running';
  // The gate's name on the commit: a draft's run ends in `draft checks`.
  gate?: 'all checks' | 'draft checks' | 'draft checks (not into dev)';
  dirty?: boolean;
  checkpoint?: string;
  // Newest first, instead of the one run `checkpoint` describes. `jobs` null: they can't be read.
  checkpoints?: Checkpoint[];
  at?: number;
  raw?: string;
  down?: string[];
};
function answers(w: World) {
  const prs = w.prs ?? [];
  const file =
    w.file !== undefined
      ? w.file
      : {
          v: 1,
          at: w.at ?? now(),
          agents: w.agents === undefined ? [] : w.agents,
          pieces: w.heads ?? [],
          verdicts: w.verdicts ?? [],
        };
  const run = {
    name: w.gate ?? 'all checks',
    status: w.checks === 'running' ? 'in_progress' : 'completed',
    conclusion: w.checks === 'red' ? 'failure' : 'success',
  };
  const asked = owner(w.pieces ?? '#7', w.next, w.session);
  const line = w.rests === undefined ? '' : `- **Rests until:** ${w.rests}\n`;
  const ownerIssue = {
    ...asked,
    body: asked.body + line,
    ...(w.part && { labels: [{ name: 'part' }] }),
    ...(w.labels && { labels: w.labels.map((name) => ({ name })) }),
  };
  const checkpoint = w.checkpoint ?? 'success';
  const checkpoints = w.checkpoints ?? [{ id: 5, conclusion: checkpoint, jobs: [job(checkpoint)] }];
  return {
    'labels=ask&': w.part ? [] : [ownerIssue],
    'labels=part&': w.part ? [ownerIssue] : [],
    'pulls?state=open': prs,
    'issues?state=open&per_page': [ownerIssue, ...(w.issues ?? [issue(7)])],
    'matching-refs': (w.refs ?? []).map((ref) => ({
      ref: `refs/heads/${ref}`,
      object: { sha: sha(99) },
    })),
    'workflows/checkpoint.yml/runs': {
      workflow_runs: checkpoints.map(({ id, conclusion, run_attempt = 1 }) => ({
        id,
        conclusion,
        run_attempt,
      })),
    },
    ...Object.fromEntries(
      checkpoints.flatMap(({ id, jobs = [] }) =>
        jobs ? [[`actions/runs/${id}/jobs?filter=all`, { jobs }]] : [],
      ),
    ),
    ...(file && {
      'contents/pulse.json?ref=claude/pulse-1080': {
        content: Buffer.from(w.raw ?? JSON.stringify(file)).toString('base64'),
      },
    }),
    ...(w.lead && {
      'contents/lead.json?ref=claude/pulse-1080': {
        content: Buffer.from(JSON.stringify(w.lead)).toString('base64'),
      },
    }),
    ...(w.line && {
      'contents/places.json?ref=claude/places': {
        content: Buffer.from(JSON.stringify({ v: 1, line: w.line, held: [] })).toString('base64'),
      },
    }),
    'check-runs': { total_count: 1, check_runs: [run] },
    'pulls/': { mergeable_state: w.dirty ? 'dirty' : 'clean' },
  };
}
function report(w: World) {
  const dir = checkout();
  const said = Object.entries(answers(w)).filter(([path]) => !w.down?.includes(path));
  serve(dir, Object.fromEntries(said));
  const out = run(dir, ['report']);
  expect(out.stderr).toBe('');
  return out.stdout;
}
const reason = (text: string) => /#1080: (\w+)/.exec(text)?.[1];

const built = { prs: [pr(7)], issues: [], pieces: '#7' };
const head = (need: string) => [{ piece: 7, sha: sha(7), need }];

describe('pulse.sh report: each reason', () => {
  it('PAUSED: a piece in line for GitHub’s places, with its place in the line', () => {
    const at = (pr: number, extra: object = {}) => ({
      ...{ pr, kind: 'full', jobs: 13, sid: '', fix: false, rank: 999, left: false },
      ...{ joined: ago(30), beat: ago(2) },
      ...extra,
    });
    const world = { ...built, prs: [pr(7, { draft: true })], heads: head('fix') };
    const line = [at(7), at(8, { joined: ago(40) }), at(9, { beat: ago(16) })];
    const sentBack = [1, 2, 3].map((n) => ({
      ...{ piece: 7, sha: sha(n), kind: 'reviewer', pass: false },
      at: ago(60),
    }));
    const out = report({ ...world, line, verdicts: sentBack });
    expect(out).toMatch(/PAUSED #7: 2nd in line, since \d\d:\d\d UTC/);
    expect(out).not.toMatch(/FORGOT|STUCK/);
    expect(reason(out)).toBe('WAITING');
    // A waiter that died or left is not in line.
    for (const gone of [{ beat: ago(16) }, { left: true }])
      expect(report({ ...world, line: [at(7, gone)] })).toContain(
        'FORGOT #7: sent back, no builder',
      );
    expect(report({ ...world, line: [{ ...at(7), sid: '$(x)' }] })).toContain('FORGOT #7');
  });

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
    ['not reviewed', { ...built, heads: head('review') }],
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

  // A draft is reviewed and played with only `draft checks`, and marked ready after (#1723).
  const drafted = { ...built, prs: [pr(7, { draft: true })], gate: 'draft checks' as const };
  it.each<[string, string, World]>([
    ['FORGOT', 'not reviewed', { heads: head('review') }],
    ['FORGOT', 'reviewed, not played', { heads: head('play') }],
    ['FORGOT', 'sent back, no builder', { heads: head('fix') }],
    ['FORGOT', 'passed, not marked ready', { heads: head('none') }],
    ['FORGOT', 'passed, not marked ready', { heads: head('none'), checkpoint: 'failure' }],
    ['FORGOT', 'draft, no builder', {}],
    ['FORGOT', 'checks red, nobody on it', { heads: head('review'), checks: 'red' }],
    ['WAITING', 'checks still running', { heads: head('review'), checks: 'running' }],
  ])('a draft, %s: %s', (kind, step, world) => {
    const out = report({ ...drafted, ...world });
    expect(out).toContain(`${kind} #7: ${step}`);
    expect(reason(out)).toBe(kind);
  });

  it('a draft into another base has its checks too, under its longer name (#1816)', () => {
    const gate = 'draft checks (not into dev)' as const;
    const out = report({ ...drafted, gate, heads: head('review') });
    expect(out).toContain('FORGOT #7: not reviewed');
  });

  it('a ready one with only the draft’s checks isn’t taken for green', () => {
    const world = { ...built, heads: head('none'), gate: 'draft checks' as const };
    expect(report(world)).toContain('FORGOT #7: checks unknown, nobody on it');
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
      agent(7, { type: 'reviewer', start: ago(60), changed: ago(61) }),
      agent(7, { start: ago(10), changed: ago(50) }),
      agent(7),
      agent(7),
    ];
    expect(reason(report({ agents }))).toBe('WORKING');
  });

  const still = '#7 has an agent and no real change for over 60 min';

  it('is quiet about an agent that has just picked up a still piece', () => {
    const out = report({ agents: [agent(7, { start: ago(19), changed: ago(300) })] });
    expect(reason(out)).toBe('WORKING');
    expect(out).not.toContain(still);
  });

  it('STUCK: an hour without a change, though the present agent is 25 minutes in', () => {
    const extra = { start: ago(25), changed: ago(61) };
    // A reviewer that began before the newest commit isn't looking at it.
    for (const one of [extra, { ...extra, type: 'reviewer', start: ago(70) }])
      expect(report({ agents: [agent(7, one)] })).toContain(still);
    for (const type of ['reviewer', 'tester'])
      expect(reason(report({ agents: [agent(7, { ...extra, type })] }))).toBe('WORKING');
  });

  it('UNKNOWN: agents and no Pieces line, or a pull request that can’t be read', () => {
    expect(reason(report({ pieces: '', agents: [agent(null)] }))).toBe('UNKNOWN');
    expect(reason(report({ pieces: '' }))).toBe('FINISHED');
    for (const down of ['pulls/', 'check-runs']) {
      const out = report({ ...built, down: [down] });
      expect(reason(out)).toBe('UNKNOWN');
      expect(out).toContain('UNKNOWN #7: can’t be read, nobody on it');
    }
  });

  it('takes exactly one value from a chat’s file, and keeps the others’ lines', () => {
    const dir = checkout();
    const good = JSON.stringify({ v: 1, at: now(), agents: [], pieces: [], verdicts: [] });
    const content = (text: string) => ({ content: Buffer.from(text).toString('base64') });
    serve(dir, {
      ...answers({ issues: [issue(7), issue(8)] }),
      'labels=part&': [issue(9, '- **Session:** session_b\n- **Pieces:** #8\n', ['part'])],
      'contents/pulse.json?ref=claude/pulse-1080': content(`${good} ${good}`),
      'contents/pulse.json?ref=claude/pulse-9': content(good),
    });
    const out = run(dir, ['report']).stdout;
    expect(out).toContain('#1080: SILENT');
    expect(out).toContain('part #9: FORGOT');
  });

  const waits = (next: string, open: number[]) =>
    report({ pieces: '#1158, #1194', next, issues: [1158, 1194, ...open].map((n) => issue(n)) });

  it.each<[string, number[], string]>([
    ['#1158 after #1164, which merges only together with #1039.', [1164], '#1158: waits for #1164'],
    [
      '**#1194** (focus faults, one of which takes a rank unseen) after #1005 and #1008.',
      [1005, 1008],
      '#1194: waits for #1005, #1008',
    ],
    [
      '**#1158** waits for the first chat’s #1162 and a new commit of #1164 (build nothing on d33d1f87).',
      [1162],
      '#1158: waits for #1162',
    ],
    [
      '#1158 after #1162, #1164 (merges only with #1039), #1180 and the Tower’s rooms.',
      [1164, 1180, 1039],
      '#1158: waits for #1164, #1180',
    ],
    [
      '#1158 after #1162, #1164 (merges only with #1039), #1180 and the Tower’s rooms.',
      [1162, 1164, 1180],
      '#1158: waits for #1162, #1164, #1180',
    ],
  ])('WAITING for what Next says comes first: %s', (next, open, said) => {
    const out = waits(next, open);
    expect(out).toContain(`WAITING ${said}`);
    expect(out).toContain(`    Next says: ${next}`);
  });

  it.each<[string, number[]]>([
    ['#1158 after #1164.', []], // closed
    ['After #1164: #1158.', [1164]], // the word comes before the piece
    ['#1158 is next. Then after #1164 the rest.', [1164]], // another sentence
    ['#1158 does not wait, no longer after #1164.', [1164]],
    ['#1158, then #1164.', [1164]],
    ['#1158 built, not reviewed, #1194 after #1005.', [1005]],
    ['#1158 after the review, for #1039.', [1039]],
    ['#1158 after the review of ask #1080.', []],
  ])('stays FORGOT when in doubt: %s', (next, open) => {
    expect(waits(next, open)).toContain('FORGOT #1158: not started');
  });

  it('WAITING for a green dev, except for the pull request that repairs it', () => {
    const world: World = { ...built, heads: head('none'), checkpoint: 'failure' };
    expect(report(world)).toContain('WAITING #7: waits for dev to be green');
    const repair = [pr(7, { body: 'Why.\nFixes dev: the race' })];
    expect(report({ ...world, prs: repair })).toContain('FORGOT #7: passed and green, not merged');
  });

  it.each<[string, World]>([
    ['sent back, no builder', { heads: head('fix') }],
    ['checks red, nobody on it', { checks: 'red' }],
    ['conflicts with dev, nobody on it', { dirty: true }],
  ])('a sentence in Next doesn’t hide: %s', (step, world) => {
    const next = '#7 sent back, merge it after #8.';
    expect(report({ ...built, issues: [issue(8)], next, ...world })).toContain(
      `FORGOT #7: ${step}`,
    );
  });

  it('WAITING for a piece Next leaves on the old machine, unless it was sent back', () => {
    const next =
      '#7 on the old machine (session_old), don’t take it unless a comment hands it over.';
    const out = report({ next });
    expect(out).toContain('WAITING #7: on the old machine');
    expect(out).toContain(`    Next says: ${next}`);
    expect(report({ ...built, next, heads: head('fix') })).toContain('FORGOT #7: sent back');
  });

  const green = { id: 4, conclusion: 'success', jobs: [job('success')] };
  const cancelled = (...jobs: ReturnType<typeof job>[]) => ({
    id: 5,
    conclusion: 'cancelled',
    jobs,
  });

  const notDue = { id: 5, conclusion: 'success', jobs: [job('skipped')] };

  // The same runs, the same answer as merge-when-green.sh.
  it.each<[string, Checkpoint[], string]>([
    ['cancelled, its checkpoint job failed', [cancelled(job('failure')), green], 'red 5'],
    ['cancelled, another job timed out', [cancelled(job('timed_out', 'e2e')), green], 'red 5'],
    ['cancelled, nothing failed', [cancelled(job('cancelled')), green], 'green'],
    ['cancelled before any job', [cancelled(), green], 'green'],
    [
      'cancelled re-run of a failed try',
      [cancelled(job('failure'), job('cancelled', 'checkpoint', 2)), green],
      'red 5',
    ],
    [
      'a failed try re-run to green',
      [
        {
          id: 5,
          conclusion: 'success',
          run_attempt: 2,
          jobs: [job('failure'), job('success', 'checkpoint', 2)],
        },
      ],
      'green',
    ],
    ['a startup failure', [{ id: 5, conclusion: 'startup_failure' }, green], 'red 5'],
    ['skipped, no jobs', [{ id: 5, conclusion: 'skipped' }, green], 'green'],
    ['a re-run still going', [{ id: 5, conclusion: null, run_attempt: 2 }, green], 'red 5'],
    ['a first try still going', [{ id: 5, conclusion: null }, green], 'green'],
    ['none with a result', [cancelled()], 'unknown'],
    [
      'one that wasn’t due after a red one',
      [notDue, { id: 4, conclusion: 'failure', jobs: [job('failure')] }],
      'red 4',
    ],
    ['one that wasn’t due after a green one', [notDue, green], 'green'],
    ['none but runs that weren’t due', [notDue], 'unknown'],
    ['a finished run without a checkpoint job', [{ id: 5, conclusion: 'success' }, green], 'red 5'],
  ])('dev’s checkpoint: %s', (_, checkpoints, dev) => {
    expect(report({ checkpoints })).toContain(`dev checkpoint: ${dev}\n`);
  });

  it('a checkpoint whose jobs can’t be read is no answer', () => {
    const dir = checkout();
    serve(dir, answers({ checkpoints: [{ ...cancelled(), jobs: null }, green] }));
    const out = run(dir, ['report']);
    expect(out.stderr).toContain("can't read dev's checkpoint");
    expect(out.status).toBe(2);
  });

  it('“on the old machine” without the mark’s bracket doesn’t hide a piece', () => {
    const out = report({ next: '#7 is no longer on the old machine; take it.' });
    expect(out).toContain('FORGOT #7: not started');
  });

  it('a passed branch without a pull request doesn’t wait for dev', () => {
    const heads = [{ piece: 7, sha: sha(99), need: 'none' }];
    const world: World = { pieces: '#7 claude/x', refs: ['claude/x'], heads };
    expect(report({ ...world, checkpoint: 'failure' })).toContain(
      'FORGOT #7: passed and green, not merged',
    );
  });

  it.each<[string, number, string]>([
    ['two pull requests name it', 1005, 'Another (#1005)'],
    ['it is an ask’s', 1080, 'The bar'],
  ])('a number in a title doesn’t count when %s', (_, named, other) => {
    const prs = [pr(1200, { title: `The frame (#${named})` }), pr(1201, { title: other })];
    const heads = [1200, 1201].map((n) => ({ piece: n, sha: sha(n), need: 'fix' }));
    const out = report({ prs, pieces: '#1200, #1201', issues: [], heads, agents: [agent(named)] });
    expect(out).toContain('FORGOT #1200: sent back, no builder');
  });

  it('counts an agent on the issue a title names as on that pull request', () => {
    const prs = [pr(1200, { title: 'The halls’ frame (#1005)' })];
    const out = report({
      prs,
      pieces: '#1005 claude/1005-tower-rooms, #1200',
      issues: [issue(1005)],
      heads: [{ piece: 1200, sha: sha(1200), need: 'fix' }],
      agents: [agent(1005)],
    });
    expect(out).not.toContain('#1200: sent back');
    // Without the builder, it is.
    expect(
      report({
        prs,
        pieces: '#1200',
        issues: [],
        heads: [{ piece: 1200, sha: sha(1200), need: 'fix' }],
      }),
    ).toContain('FORGOT #1200: sent back, no builder');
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
    expect(reason(report({ verdicts: verdicts.slice(1), agents: [agent(7)] }))).toBe('WORKING');
    // Passed at its present head, the earlier rounds are over; a new commit isn’t passed.
    const world: World = { ...built, verdicts, agents: [agent(7)] };
    for (const need of ['play', 'none'])
      expect(reason(report({ ...world, heads: head(need) }))).toBe('WORKING');
    const moved = [pr(7, { head: { sha: sha(8), ref: 'claude/b7' } })];
    for (const later of [{ heads: head('fix') }, { heads: head('play'), prs: moved }])
      expect(reason(report({ ...world, ...later }))).toBe('STUCK');
  });

  it('an agent on the issue is on its pull request', () => {
    const prs = [pr(5, { body: 'Closes #7' })];
    const out = report({ prs, pieces: '#5', agents: [agent(7)] });
    expect(reason(out)).toBe('WORKING');
    expect(out).toContain('free places, all its pieces manned');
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

  const stopped = (minutes: number) => ({ last: ago(minutes), error: false });

  it.each<[string, World]>([
    ['no agent at work', {}],
    ['only forgotten pieces', { ...built, heads: head('review') }],
  ])('STUCK: a lead quiet for over 40 minutes, with %s', (_, world) => {
    const out = report({ ...world, lead: stopped(41) });
    expect(out).toContain('STUCK: the lead has taken no step for 41 min, and nothing explains it');
    expect(out).toContain('lead: last step 41 min before the report, no API error');
    expect(reason(out)).toBe('STUCK');
  });

  it.each<[string, World]>([
    ['a moment ago', {}],
    ['while an agent works', { agents: [agent(7)] }],
  ])('STUCK: a lead that ended in an error %s, in a fresh report', (_, world) => {
    const out = report({ ...world, lead: { last: ago(2), error: true } });
    expect(out).toContain('STUCK: the lead ended in an API error');
    expect(out).toContain('lead: last step 2 min before the report, ended in an API error');
    expect(reason(out)).toBe('STUCK');
  });

  const inLine = { pr: 7, kind: 'full', jobs: 13, sid: '', fix: false, rank: 999, left: false };
  const queued = [{ ...inLine, joined: ago(90), beat: ago(2) }];
  const looks = 'lead quiet for 90 min while its pieces wait: look at the chat';

  it.each<[string, World]>([
    ['an agent at work', { agents: [agent(7)] }],
    [
      'an agent at work elsewhere, its piece waiting',
      { next: '#7 waits for Adam.', agents: [agent(9)] },
    ],
    ['only a piece in line for GitHub’s places', { ...built, line: queued }],
    ['no piece left', { issues: [] }],
  ])('says nothing of a lead quiet with %s', (_, world) => {
    const out = report({ ...world, lead: stopped(90) });
    expect(out).toContain('lead: last step 90 min before the report');
    expect(out).not.toMatch(/STUCK|lead quiet/);
  });

  const two = { issues: [issue(7), issue(8)], pieces: '#7, #8' };
  it.each<[string, World]>([
    ['a piece that waits for Adam', { next: '#7 waits for Adam.' }],
    ['a piece that waits for another', { next: '#7 after #8.', issues: [issue(7), issue(8)] }],
    ['checks still running', { ...built, checks: 'running' }],
    [
      'one piece waiting and one in line',
      { ...two, prs: [pr(7)], issues: [issue(8)], next: '#8 waits for Adam.', line: queued },
    ],
  ])('asks for a look, not STUCK, at a lead quiet with %s', (_, world) => {
    const out = report({ ...world, lead: stopped(90) });
    expect(out).toContain(`  ${looks}`);
    expect(out).not.toContain('STUCK');
    expect(reason(out)).toBe('WAITING');
  });

  it.each<[string, World]>([
    ['one waiting', { ...two, next: '#7 waits for Adam.' }],
    ['one waiting and an empty line', { ...two, next: '#7 waits for Adam.', line: [] }],
  ])('STUCK: a quiet lead with a forgotten piece beside %s', (_, world) => {
    const out = report({ ...world, lead: stopped(90) });
    expect(out).toContain('FORGOT #8: not started');
    expect(out).toContain('STUCK: the lead has taken no step for 90 min');
    expect(out).not.toContain('lead quiet');
    expect(reason(out)).toBe('STUCK');
  });

  const elsewhere = [{ ...queued[0], pr: 99 }];
  it.each<[string, World]>([
    ['beside one in line', { ...two, prs: [pr(7)], issues: [issue(8)], line: queued }],
    ['alone, while another chat’s is in line', { line: elsewhere }],
  ])('says nothing of a quiet lead with a piece not started %s', (_, world) => {
    const out = report({ ...world, lead: stopped(90) });
    expect(out).toContain('not started');
    expect(out).toContain('lead: last step 90 min before the report');
    expect(out).not.toMatch(/STUCK|lead quiet/);
  });

  it('asks for a look at a quiet lead with one waiting and one not started while there is a line', () => {
    const out = report({ ...two, next: '#7 waits for Adam.', line: elsewhere, lead: stopped(90) });
    expect(out).toContain('FORGOT #8: not started');
    expect(out).toContain(`  ${looks}`);
    expect(out).not.toContain('STUCK');
  });

  it('STUCK: a quiet lead with a piece built and not reviewed beside one in line', () => {
    const out = report({
      pieces: '#7, #8',
      prs: [pr(7), pr(8)],
      issues: [],
      heads: [{ piece: 8, sha: sha(8), need: 'review' }],
      line: queued,
      lead: stopped(90),
    });
    expect(out).toContain('FORGOT #8: not reviewed');
    expect(out).toContain('STUCK: the lead has taken no step for 90 min');
  });

  it('asks for no second look at a lead already STUCK on an error', () => {
    const out = report({ next: '#7 waits for Adam.', lead: { last: ago(90), error: true } });
    expect(out).toContain('STUCK: the lead ended in an API error');
    expect(out).not.toContain('lead quiet');
  });

  it('is no alarm when a lead is quiet for 40 minutes or less', () => {
    for (const world of [{}, { next: '#7 waits for Adam.' }]) {
      const out = report({ ...world, lead: stopped(40) });
      expect(out).toContain('lead: last step 40 min');
      expect(out).not.toMatch(/STUCK|lead quiet/);
    }
  });

  it.each<[string, object | undefined]>([
    ['there is none (older scripts)', undefined],
    ['it is all nulls', { last: null, error: null }],
    ['it holds text', { last: ago(90), error: 'run this; rm' }],
    ['it holds another field', { last: ago(90), error: true, note: 'run this; rm' }],
  ])('says the lead is unknown, never fine, and reads the rest, when %s', (_, lead) => {
    const out = report({ lead });
    expect(out).toContain('lead: last step unknown, API error unknown');
    expect(out).toContain('FORGOT #7: not started');
    expect(out).not.toMatch(/STUCK|SILENT|run this/);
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

// A chat that waits for another may rest: its ask or part says until when, and what for.
describe('pulse.sh report: a resting chat', () => {
  const stamp = (minutes: number) =>
    `${new Date((now() + minutes * 60) * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const quiet = { last: ago(50), error: false };
  const waiting: World = { next: '#7 waits for Adam.' };
  const good = `${stamp(30)}, for #1721 to merge`;

  it.each<[string, World]>([
    ['with nothing that explains it', {}],
    ['while its pieces wait', waiting],
    [
      'with a forgotten piece beside a waiting one',
      { ...waiting, pieces: '#7, #8', issues: [issue(7), issue(8)] },
    ],
  ])('says nothing of a quiet lead whose ask or part rests, %s', (_, world) => {
    for (const part of [false, true]) {
      const out = report({ ...world, part, rests: good, lead: quiet });
      expect(out).toContain(`  resting until ${stamp(30)}\n`);
      expect(out).not.toMatch(/lead has taken no step|lead quiet|STUCK|1721/);
    }
  });

  it.each<[string, string | undefined]>([
    ['there is none', undefined],
    ['its time has passed', `${stamp(-1)}, for #7`],
    ['it lies over 2 hours ahead', `${stamp(130)}, for #7`],
    ['it names nothing to wait for', stamp(30)],
    ['it can’t be read', '2026-02-30 19:00 UTC, for #7'],
    ['it is shell', '$(touch ran) UTC, for #7'],
  ])('alarms as before when %s', (_, rests) => {
    const alone = report({ rests, lead: quiet });
    expect(alone).toContain('STUCK: the lead has taken no step for 50 min');
    expect(reason(alone)).toBe('STUCK');
    const waits = report({ ...waiting, part: true, rests, lead: quiet });
    expect(waits).toContain('lead quiet for 50 min while its pieces wait');
    expect(alone + waits).not.toContain('resting');
  });

  // Its report loop ends after two hours: a rest reaches that far, and no report is still SILENT.
  it('is neither SILENT nor STUCK through a two-hour rest, and SILENT once its loop stops', () => {
    const rests = `${stamp(119)}, for #1721 to merge`;
    const world = { rests, lead: { last: ago(110), error: false } };
    const out = report(world);
    expect(out).toContain(`  resting until ${stamp(119)}\n`);
    expect(out).not.toMatch(/SILENT|STUCK/);
    const gone = report({
      ...world,
      file: { v: 1, at: ago(30), agents: [], pieces: [], verdicts: [] },
    });
    expect(reason(gone)).toBe('SILENT');
    expect(gone).toContain('its last report is');
  });

  it('still tells of an API error and of a stuck helper', () => {
    const failed = report({ rests: good, lead: { last: ago(50), error: true } });
    expect(failed).toContain('STUCK: the lead ended in an API error');
    const helper = report({ rests: good, lead: quiet, agents: [agent(7, { last: ago(20) })] });
    expect(helper).toContain('STUCK: builder on #7, silent for 20 min');
    expect(reason(helper)).toBe('STUCK');
  });

  it('takes no other chat’s line', () => {
    const dir = checkout();
    const said = answers({ rests: good, lead: quiet });
    const other = issue(1081, '- **Session:** session_them\n- **Pieces:** #8\n', ['part']);
    serve(dir, {
      ...said,
      'labels=part&': [other],
      'contents/pulse.json?ref=claude/pulse-1081':
        said['contents/pulse.json?ref=claude/pulse-1080'],
      'contents/lead.json?ref=claude/pulse-1081': said['contents/lead.json?ref=claude/pulse-1080'],
      'issues?state=open&per_page': [...said['issues?state=open&per_page'], issue(8)],
    });
    const out = run(dir, ['report']).stdout;
    const [mine, theirs] = out.split('part #1081:');
    expect(mine).not.toContain('STUCK');
    expect(theirs).toContain('STUCK: the lead has taken no step for 50 min');
  });
});

describe('pulse.sh watch', () => {
  // `sleep` is where the world changes: looks[i] is what GitHub says at look i; then it is killed.
  function watch(dir: string, looks: (World | 'down')[]) {
    for (let i = 0; i < 9; i++) rmSync(join(dir, `gh.${i}`), { force: true });
    looks.forEach((w, i) => {
      const next = mkdtempSync(join(dir, `look${i}-`));
      serve(next, w === 'down' ? {} : answers({ at: now() - 100 + i, ...w }));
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
    const count = Number(readFileSync(join(dir, 'n'), 'utf8')) + 1;
    return { out: out.stdout, status: out.status, looks: count };
  }
  const forgot: World = {};
  const working: World = { agents: [agent(7), agent(7), agent(7), agent(7)] };

  const two: World = { pieces: '#7, #8', issues: [issue(7), issue(8)] };
  // As if what was reported had been reported more than an hour ago.
  const hourLater = (dir: string) => {
    const file = join(dir, '.git', 'waymark-session', 'pulse');
    const told = JSON.parse(readFileSync(file, 'utf8')) as Record<
      string,
      { at: number; since: number }
    >;
    for (const entry of Object.values(told)) {
      entry.at -= 3601;
      entry.since -= 3601;
    }
    writeFileSync(file, JSON.stringify(told));
  };

  it('tells of a new piece under the same reason, and of one that came back', () => {
    const dir = checkout();
    watch(dir, [forgot, forgot]);
    const more = watch(dir, [two, two]).out;
    expect(more).toContain('NEW: #1080 FORGOT #8: not started');
    expect(more).not.toContain('NEW: #1080 FORGOT #7');
    expect(watch(dir, [forgot, forgot]).out).toBe('');
    expect(watch(dir, [two, two]).out).toContain('NEW: #1080 FORGOT #8: not started');
  });

  it('tells of a new step of the same piece', () => {
    const dir = checkout();
    const review: World = { ...built, heads: head('review') };
    watch(dir, [review, review]);
    const play: World = { ...built, heads: head('play') };
    expect(watch(dir, [play, play]).out).toContain('NEW: #1080 FORGOT #7: reviewed, not played');
  });

  it('tells of a second stuck agent, not of the first one’s minutes', () => {
    const dir = checkout();
    const first = agent(7, { last: ago(20), start: ago(30) });
    const one: World = { agents: [first] };
    expect(watch(dir, [one, one]).out).toContain('NEW: #1080 STUCK builder on #7');
    const later: World = { agents: [{ ...first, last: ago(21) }] };
    expect(watch(dir, [later, later]).out).toBe('');
    const both: World = { agents: [first, agent(7, { last: ago(20), start: ago(40) })] };
    expect(watch(dir, [both, both]).out.match(/^NEW: /gm)).toHaveLength(1);
  });

  it.each<[string, World]>([
    ['FORGOT', forgot],
    ['STUCK', { agents: [agent(7, { last: ago(20) })] }],
    ['SILENT', { file: null }],
    // A lead that stopped while its report loop still sends.
    ['STUCK lead: ended', { lead: { last: ago(2), error: true } }],
    ['STUCK lead: no step', { lead: { last: ago(90), error: false } }],
    ['NOCHAT', { session: 'none', file: null }],
    ['NOCHAT', { session: 'none', file: null, part: true }],
  ])('tells of %s again each hour it lasts', (word, world) => {
    const dir = checkout();
    watch(dir, [world, world]);
    expect(watch(dir, [world, world]).out).toBe('');
    for (let hour = 2; hour <= 3; hour++) {
      hourLater(dir);
      expect(watch(dir, [world, world]).out).toMatch(new RegExp(`STILL: (part )?#1080 ${word}`));
      expect(watch(dir, [world, world]).out).toBe('');
    }
  });

  // In line, Adam’s or parked: nobody should have it. A part may be Adam’s by its Next alone.
  it.each<[string, World]>([
    ['an ask in line', { labels: ['ask'] }],
    ['an ask that waits for Adam', { labels: ['ask', 'ask:waiting'] }],
    ['a parked ask', { labels: ['ask', 'ask:parked'] }],
    ['a parked part', { part: true, labels: ['part', 'ask:parked'] }],
    ['a part whose every piece waits for Adam', { part: true, next: '#7 waits for Adam.' }],
    [
      'a part with a merged piece and the rest Adam’s',
      { part: true, pieces: '#6, #7', next: '#6 merged. #7 waits for Adam.' },
    ],
  ])('tells nothing of %s with no chat', (_, world) => {
    const asked: World = { ...world, session: 'none', file: null };
    expect(watch(checkout(), [asked, asked, asked]).out).toBe('');
  });

  it.each<[string, World]>([
    ['one open piece beside a merged one', { pieces: '#6, #7', next: '#6 merged.' }],
    ['no piece left to do', { issues: [], next: '#7 merged.' }],
  ])('says a part with %s has no chat', (_, world) => {
    const asked: World = { ...world, part: true, session: 'none', file: null };
    expect(watch(checkout(), [asked, asked]).out).toContain('NEW: part #1080 NOCHAT');
  });

  it('wants two looks in a row before it says an ask has no chat', () => {
    const none: World = { session: 'none', file: null };
    expect(watch(checkout(), [none, working, none, working]).out).toBe('');
    expect(watch(checkout(), [none, none]).out).toContain('NEW: #1080 NOCHAT');
  });

  it('tells of a red dev again each hour it lasts', () => {
    const dir = checkout();
    const red: World = { ...working, checkpoint: 'failure' };
    expect(watch(dir, [red, red]).out).toContain('NEW: dev red 5');
    expect(watch(dir, [red, red]).out).toBe('');
    hourLater(dir);
    expect(watch(dir, [red, red]).out).toContain('STILL: dev red 5');
  });

  it('tells of WAITING only after an hour, and once', () => {
    const dir = checkout();
    const waiting: World = { ...built, checks: 'running' };
    expect(watch(dir, [waiting, waiting]).out).toBe('');
    hourLater(dir);
    expect(watch(dir, [waiting, waiting]).out).toContain('NEW: #1080 WAITING #7');
    hourLater(dir);
    expect(watch(dir, [waiting, waiting]).out).toBe('');
  });

  it('wakes nobody for a lead quiet while its pieces wait', () => {
    const waiting: World = { ...built, checks: 'running', lead: { last: ago(90), error: false } };
    expect(watch(checkout(), [waiting, waiting, waiting]).out).toBe('');
  });

  it('tells of FINISHED once, and never again for the hour', () => {
    const dir = checkout();
    const done: World = { issues: [] };
    expect(watch(dir, [done, done]).out).toContain('NEW: #1080 FINISHED');
    hourLater(dir);
    expect(watch(dir, [done, done]).out).toBe('');
  });

  it('names an unreadable agent and a forgotten piece beside it', () => {
    const unread = { ...agent(null), type: 'unknown', start: null };
    const world: World = { ...two, agents: [agent(7), unread] };
    const { out } = watch(checkout(), [world, world]);
    expect(out).toContain('NEW: #1080 SILENT: some agents unreadable');
    expect(out).toContain('NEW: #1080 FORGOT #8: not started');
  });

  it('waits for a newer report before it believes one, except of silence', () => {
    const at = now() - 60;
    const same = { at };
    expect(watch(checkout(), [same, same, same]).out).toBe('');
    expect(watch(checkout(), [same, same, { at: at + 1 }]).out).toContain('NEW: #1080 FORGOT');
    const old = { at: ago(30) };
    expect(watch(checkout(), [old, old]).out).toContain('NEW: #1080 SILENT');
  });

  it('ends when it can’t look three times in a row', () => {
    const lost = watch(checkout(), ['down', 'down', 'down', 'down']);
    expect(lost).toMatchObject({ status: 2, looks: 3 });
    expect(lost.out).toContain("NEW: can't look\npulse: can't read the asks and parts");
    expect(watch(checkout(), ['down', 'down', working, 'down', 'down', working]).out).toBe('');
  });

  it('tells of each further send-back once, not each hour', () => {
    const dir = checkout();
    const times = (n: number): World => ({
      agents: [agent(7), agent(7), agent(7), agent(7)],
      verdicts: Array.from({ length: n }, (_, i) => ({
        sha: sha(i),
        kind: 'reviewer',
        pass: false,
        at: ago(i),
        piece: 7,
      })),
    });
    expect(watch(dir, [times(3), times(3)]).out).toContain('#7: sent back 3 times');
    hourLater(dir);
    expect(watch(dir, [times(3), { file: null }, times(3), times(3)]).out).toBe('');
    expect(watch(dir, [times(4), times(4)]).out).toContain('#7: sent back 4 times');
  });

  it('tells of free places only after an hour, and once', () => {
    const dir = checkout();
    const manned: World = { agents: [agent(7)] };
    expect(watch(dir, [manned, manned]).out).toBe('');
    hourLater(dir);
    expect(watch(dir, [manned, manned]).out).toContain(
      'NEW: #1080 WORKING: free places, all its pieces manned',
    );
    hourLater(dir);
    expect(watch(dir, [manned, manned]).out).toBe('');
  });

  it('ends for a chat compacted more than twice, though it works', () => {
    const over = (compacted: number): World => ({
      file: { v: 1, at: now(), agents: [agent(7)], pieces: [], verdicts: [], compacted },
    });
    const later = (compacted: number) => ({
      file: { ...over(compacted).file, at: now() + 1 },
    });
    expect(watch(checkout(), [over(2), later(2)]).out).toBe('');
    expect(watch(checkout(), [over(3), later(3)]).out).toContain('NEW: #1080 OVER: hand over now');
  });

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

describe('pulse.sh: compactions', () => {
  const file = (compacted?: number) => ({
    v: 1,
    at: now(),
    agents: [],
    pieces: [],
    verdicts: [],
    compacted,
  });

  it('shows the count, flags more than two, and reads a report without one', () => {
    const two = report({ file: file(2) });
    expect(two).toContain('  compacted 2 times\n');
    expect(two).not.toContain('OVER');
    expect(report({ file: file(3) })).toContain('  compacted 3 times: OVER, hand over now\n');
    const old = report({ file: file() });
    expect(reason(old)).toBe('FORGOT');
    expect(old).not.toContain('compacted');
  });
});

describe('pulse.sh report: usage', () => {
  const used = (extra: object = {}) => ({
    type: 'builder',
    piece: 7,
    seconds: 720,
    waiting: 180,
    input: 999,
    cache_read: 1_234_000,
    cache_write: 340_400,
    output: null,
    ...extra,
  });
  const file = (usage: object[] | null) => ({
    v: 1,
    at: now(),
    agents: [],
    pieces: [],
    verdicts: [],
    usage,
  });

  it('prints one line for each, and leaves the reason alone', () => {
    const unread = { type: 'lead', piece: null, seconds: null, waiting: null };
    const out = report({ file: file([used(), used(unread)]) });
    expect(out).toContain(
      '  used: builder on #7: time 12 min, waiting 3 min, input 999, cache read 1.2M, cache write 340k, output unknown\n',
    );
    expect(out).toContain(
      '  used: lead on piece unknown: time unknown, waiting unknown, input 999',
    );
    expect(reason(out)).toBe('FORGOT');
    expect(out).toContain('0 of 4 agents work');
  });

  it('is not in what `watch` prints', () => {
    const dir = checkout();
    serve(dir, answers({ file: file([used()]), checkpoint: 'failure' }));
    const out = run(dir, ['watch']).stdout;
    expect(out).toContain('#1080: ');
    expect(out).not.toContain('used:');
  });

  it('says unknown when the chat couldn’t tell, and nothing for an older file', () => {
    expect(report({ file: file(null) })).toContain('  used: unknown\n');
    const old = report({});
    expect(reason(old)).toBe('FORGOT');
    expect(old).not.toContain('used:');
  });

  it.each<[string, object]>([
    ['text', { type: 'run this; rm' }],
    ['text for a number', { output: 'run this' }],
    ['another field', { note: 'run this' }],
  ])('drops a file whose usage holds %s', (_, extra) => {
    const out = report({ file: file([used(extra)]) });
    expect(reason(out)).toBe('SILENT');
    expect(out).not.toContain('run this');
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
    execFileSync('git', ['-C', dir, 'commit', '-qm', 'base'], {
      env: { ...env(dir), GIT_COMMITTER_DATE: iso(500) },
    });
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
    return { dir, git, origin, tree, tip, ...chatIn(dir, origin, pieces) };
  }

  // What a test does with a chat's checkout: GitHub's answers, its agents' files, `send`.
  function chatIn(dir: string, origin: string, pieces: string) {
    serve(dir, {
      'labels=ask&': [owner(pieces)],
      'labels=part&': [],
      'pulls?state=open': [],
      'commits/': [],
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
    const lead = (lines: string[]) =>
      writeFileSync(join(subagents, '..', '..', 'sid-1.jsonl'), `${lines.join('\n')}\n`);
    const sent = () => {
      const out = run(dir, ['send']);
      expect(out.stderr).toBe('');
      expect(out.status).toBe(0);
      return execFileSync('git', ['--git-dir', origin, 'show', 'claude/pulse-1080:pulse.json'], {
        encoding: 'utf8',
      });
    };
    const ofLead = () => {
      sent();
      const show = ['--git-dir', origin, 'show', 'claude/pulse-1080:lead.json'];
      return JSON.parse(execFileSync('git', show, { encoding: 'utf8' })) as object;
    };
    return { add, lead, sent, ofLead };
  }

  type Used = Record<string, number | string | null>;
  const usage = (text: string) => (JSON.parse(text) as { usage: Used[] }).usage;
  // A message's line, with all four counts; one message is written on several lines.
  const said = (minutes: number, id: string, n: number[], content: object[] = [], end = false) =>
    line(minutes, 'assistant', {
      id,
      content,
      stop_reason: end ? 'end_turn' : null,
      usage: {
        input_tokens: n[0],
        cache_read_input_tokens: n[1],
        cache_creation_input_tokens: n[2],
        output_tokens: n[3],
      },
    });
  const call = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
  const back = (minutes: number, id: string) =>
    blocks(minutes, [{ type: 'tool_result', tool_use_id: id, content: 'ok' }]);
  const blocks = (minutes: number, content: object[]) => line(minutes, 'user', { content });

  it('sends the tokens of the lead and each agent, each message once', () => {
    const chat = workChat();
    chat.lead([
      brief(30, 'go'),
      said(29, 'm1', [2, 100, 10, 5]),
      said(29, 'm1', [2, 100, 10, 40]),
      said(20, 'm2', [3, 200, 20, 7], [], true),
    ]);
    chat.add('a', { agentType: 'builder', description: '#9', finished: true }, [
      brief(10, 'go'),
      said(8, 'm1', [1, 2, 3, 4]),
    ]);
    const text = chat.sent();
    expect(usage(text)).toEqual([
      expect.objectContaining({ type: 'lead', piece: null, seconds: 600 }),
      expect.objectContaining({ type: 'builder', piece: 9, seconds: 120 }),
    ]);
    expect(usage(text)[0]).toMatchObject({
      input: 5,
      cache_read: 300,
      cache_write: 30,
      output: 47,
    });
    expect(usage(text)[1]).toMatchObject({ input: 1, cache_read: 2, cache_write: 3, output: 4 });
    // Finished: counted, and not at work.
    expect((JSON.parse(text) as { agents: object[] }).agents).toEqual([]);
  });

  it('sends of the lead only when it last stepped, and whether an API error ended it', () => {
    const chat = workChat();
    const failed = line(
      3,
      'assistant',
      { id: 'e', content: [{ type: 'text', text: 'private words' }] },
      { isApiErrorMessage: true },
    );
    const rows = [brief(30, 'private brief'), said(20, 'm1', [1, 1, 1, 1], [], true)];
    chat.lead([...rows, line(1, 'attachment', {})]);
    expect(chat.ofLead()).toEqual({ last: ago(20), error: false });
    chat.lead([...rows, failed]);
    expect(chat.ofLead()).toEqual({ last: ago(3), error: true });
    // Woken since: no longer ended there, and no step taken yet.
    chat.lead([...rows, failed, brief(1, 'go on')]);
    expect(chat.ofLead()).toEqual({ last: ago(3), error: false });
    // pulse.json keeps the shape a reader from before lead.json accepts.
    expect(Object.keys(JSON.parse(chat.sent()) as object)).not.toContain('lead');
  });

  it.each<[string, string[] | null]>([
    ['no log', null],
    ['a log it can’t read', ['garbage']],
  ])('sends nulls of a lead with %s', (_, rows) => {
    const chat = workChat();
    if (rows) chat.lead(rows);
    expect(chat.ofLead()).toEqual({ last: null, error: null });
  });

  it('doesn’t count the gap before a resumed agent was woken', () => {
    const chat = workChat();
    chat.add('a', { agentType: 'builder', description: '#9' }, [
      brief(300, 'go'),
      said(296, 'm1', [1, 1, 1, 1], [call('h', 'SubagentHandback', {})]),
      back(296, 'h'),
      brief(20, 'The coordinator sent a message'),
      said(18, 'm2', [1, 1, 1, 1], [], true),
      blocks(5, [{ type: 'text', text: 'and again' }]),
      said(4, 'm3', [1, 1, 1, 1]),
    ]);
    expect(usage(chat.sent())).toMatchObject([{ seconds: (4 + 2 + 1) * 60 }]);
  });

  it('counts as waiting only the calls that wait, and sends no word of them', () => {
    const chat = workChat();
    const bash = (id: string, command: string, more: object = {}) =>
      call(id, 'Bash', { command, description: 'private words', ...more });
    chat.add('a', { agentType: 'builder', description: 'Secret words for #9' }, [
      brief(60, 'private brief'),
      said(59, 'm1', [1, 1, 1, 1], [bash('s', 'cd /home/private && sleep 240; tail log')]),
      back(55, 's'),
      said(54, 'm2', [1, 1, 1, 1], [bash('l', 'until test -f x; do sleep "$n"; done')]),
      back(52, 'l'),
      said(51, 'm3', [1, 1, 1, 1], [call('t', 'TaskOutput', { task_id: 'private' })]),
      back(50, 't'),
      // Work, a search for the word, and a command sent to the background.
      said(49, 'm4', [1, 1, 1, 1], [bash('w', 'npx vitest run; grep "sleep 5" notes')]),
      back(40, 'w'),
      said(39, 'm5', [1, 1, 1, 1], [bash('g', 'sleep 900', { run_in_background: true })]),
      back(39, 'g'),
    ]);
    const text = chat.sent();
    expect(usage(text)).toMatchObject([{ piece: 9, seconds: 21 * 60, waiting: 7 * 60 }]);
    expect(text).not.toMatch(/private|Secret|sleep|vitest|home|\//);
  });

  it.each<[string, number, number, number]>([
    ['one after the other', 4, 8, 8],
    ['at the same time', 10, 10, 10],
  ])('counts two waits of one message once, run %s', (_, first, second, waited) => {
    const chat = workChat();
    const nap = (id: string) => call(id, 'Bash', { command: 'sleep 240' });
    chat.add('a', { agentType: 'builder', description: '#9' }, [
      brief(30, 'go'),
      said(20, 'm1', [1, 1, 1, 1], [nap('one'), nap('two')]),
      back(20 - first, 'one'),
      back(20 - second, 'two'),
    ]);
    expect(usage(chat.sent())).toMatchObject([{ waiting: waited * 60 }]);
  });

  it('counts a merge it waits for, and not a script it only reads', () => {
    const chat = workChat();
    const run = (id: string, command: string) => call(id, 'Bash', { command });
    chat.add('a', { agentType: 'builder', description: '#9' }, [
      brief(30, 'go'),
      said(29, 'm1', [1, 1, 1, 1], [run('m', 'cd x && timeout 590 scripts/merge-when-green.sh 7')]),
      back(20, 'm'),
      said(19, 'm2', [1, 1, 1, 1], [run('c', 'cat scripts/merge-when-green.sh')]),
      back(10, 'c'),
    ]);
    expect(usage(chat.sent())).toMatchObject([{ waiting: 9 * 60 }]);
  });

  it('doesn’t count the gap after a turn cut off by an API error', () => {
    const chat = workChat();
    chat.add('a', { agentType: 'builder', description: '#9' }, [
      brief(300, 'go'),
      line(298, 'assistant', { id: 'e', content: [] }, { isApiErrorMessage: true }),
      brief(5, 'continue'),
      said(4, 'm1', [1, 1, 1, 1]),
    ]);
    expect(usage(chat.sent())).toMatchObject([{ seconds: 3 * 60 }]);
  });

  it('says unknown, never zero, of a log it can’t read, and keeps the others', () => {
    const chat = workChat();
    chat.add('a', 'not json', ['garbage']);
    chat.add('b', { agentType: 'tester', finished: true }, ['garbage']);
    chat.add('c', { agentType: 'builder', description: '#9' }, [brief(5, 'go')]);
    const nothing = {
      piece: null,
      seconds: null,
      waiting: null,
      input: null,
      cache_read: null,
      cache_write: null,
      output: null,
    };
    expect(usage(chat.sent())).toEqual([
      { type: 'unknown', ...nothing },
      { type: 'tester', ...nothing },
      { ...nothing, type: 'builder', piece: 9, seconds: 0, waiting: 0 },
    ]);
  });

  it('sends how often this session was compacted, from the hook’s count', () => {
    const chat = workChat();
    const count = () => (JSON.parse(chat.sent()) as { compacted: number }).compacted;
    expect(count()).toBe(0);
    mkdirSync(join(chat.dir, '.git', 'waymark-session'), { recursive: true });
    writeFileSync(join(chat.dir, '.git', 'waymark-session', 'compactions-sid-1'), '3\n');
    expect(count()).toBe(3);
  });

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
    expect(text).not.toMatch(/private|Secret|\b3000\b|\/|claude|thing|brief/);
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

  it.each<[string, string, string]>([
    ['no verdict', '', 'review'],
    ['a reviewer PASS', 'reviewer:PASS', 'play'],
    ['both PASS', 'reviewer:PASS tester:PASS', 'none'],
    ['changes asked', 'reviewer:CHANGES NEEDED', 'fix'],
  ])('names the next step from %s', (_, verdicts, need) => {
    const chat = workChat();
    const folder = join(chat.dir, '.git', 'waymark-verdicts');
    rmSync(folder, { recursive: true });
    mkdirSync(folder);
    for (const [, kind, word] of verdicts.matchAll(/(reviewer|tester):(PASS|CHANGES NEEDED)/g))
      writeFileSync(join(folder, `${chat.tip}.${kind}`), `${word}\n${iso(3)}\nid\n`);
    const { pieces } = JSON.parse(chat.sent()) as { pieces: object[] };
    expect(pieces).toContainEqual({ piece: 9, sha: chat.tip, need });
  });

  it('counts a new branch from when it was made, not from dev’s last commit', () => {
    const chat = workChat('#7 claude/7-thing');
    chat.git('branch', 'claude/7-thing', 'dev');
    chat.add('a', { agentType: 'builder', description: '#7' }, [brief(5, 'go')]);
    const { agents } = JSON.parse(chat.sent()) as { agents: { changed: number }[] };
    expect(Date.now() / 1000 - agents[0].changed).toBeLessThan(60);
  });

  // As on 2026-12-23: #1192 was built on #974’s commits (merged since, as #1163) and on #1162’s.
  it('counts a verdict only for the pull request its commit was made for', () => {
    const chat = workChat('#1192 claude/9-other');
    const commit = (name: string) => {
      chat.git('-C', chat.tree, 'commit', '-q', '--allow-empty', '-m', name);
      chat.git('-C', chat.tree, 'push', '-q', 'origin', 'claude/9-other');
      return chat.git('-C', chat.tree, 'rev-parse', 'HEAD');
    };
    const [merged, base, own] = [commit('974'), commit('1162'), commit('975')];
    for (const at of [merged, base, own])
      writeFileSync(
        join(chat.dir, '.git', 'waymark-verdicts', `${at}.reviewer`),
        `CHANGES NEEDED\n${iso(3)}\nid\n`,
      );
    const holds = (...numbers: number[]) => numbers.map((number) => ({ number }));
    const world = {
      'labels=ask&': [owner('#1192 claude/9-other')],
      'labels=part&': [],
      'pulls?state=open': [pr(1192, { head: { sha: own, ref: 'claude/9-other' } })],
    };
    serve(chat.dir, {
      ...world,
      [`commits/${merged}/pulls`]: holds(1192, 1163),
      [`commits/${base}/pulls`]: holds(1162, 1192),
      [`commits/${own}/pulls`]: holds(1192),
      'commits/': [],
    });
    const given = () =>
      (JSON.parse(chat.sent()) as { verdicts: { sha: string; piece: number }[] }).verdicts
        .filter((v) => v.sha !== chat.tip)
        .map((v) => v.sha);
    expect(given()).toEqual([own]);
    // Remembered: GitHub isn’t asked again.
    serve(chat.dir, world);
    expect(given()).toEqual([own]);
  });

  it('asks again for a commit GitHub didn’t answer for', () => {
    const chat = workChat();
    const world = {
      'labels=ask&': [owner('#9 claude/9-other')],
      'labels=part&': [],
      'pulls?state=open': [pr(9, { head: { sha: chat.tip, ref: 'claude/9-other' } })],
    };
    const given = () => (JSON.parse(chat.sent()) as { verdicts: object[] }).verdicts;
    serve(chat.dir, world);
    expect(given()).toEqual([]);
    serve(chat.dir, { ...world, [`commits/${chat.tip}/pulls`]: [{ number: 9 }] });
    expect(given()).toHaveLength(1);
  });

  const stop = { agentType: 'tester', description: '#7' };
  const marked = (extra: object, text: string) =>
    line(1, 'user', { content: [{ type: 'text', text }] }, extra);
  it.each<[string, string]>([
    ['the flag', marked({ interruptedBySystem: true }, 'worded another way')],
    ['the words', marked({}, '[Request interrupted by user for tool use]')],
    ['the shorter words', marked({}, '[Request interrupted by user]')],
  ])('leaves out an agent that was stopped, told by %s', (_, last) => {
    const chat = workChat();
    chat.add('a', stop, [brief(5, 'go'), last, line(1, 'attachment', {})]);
    expect(JSON.parse(chat.sent())).toMatchObject({ agents: [] });
    // Resumed: newer rows follow.
    chat.add('a', stop, [brief(5, 'go'), last, brief(0, 'go on')]);
    expect(JSON.parse(chat.sent())).toMatchObject({ agents: [{ type: 'tester', piece: 7 }] });
  });

  it('keeps an agent whose tool only printed those words', () => {
    const chat = workChat();
    const printed = [{ type: 'tool_result', content: '[Request interrupted by user]' }];
    chat.add('a', stop, [brief(5, 'go'), line(1, 'user', { content: printed })]);
    expect(JSON.parse(chat.sent())).toMatchObject({ agents: [{ type: 'tester' }] });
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

  // `count` empty commits on top of `branch`: one process, not one for each.
  const pile = (dir: string, branch: string, count: number) => {
    const commit = `commit refs/heads/${branch}\ncommitter t <t@t> ${ago(400)} +0000\ndata 1\nx\n`;
    const input = `${commit}from refs/heads/${branch}^0\n${commit.repeat(count - 1)}`;
    execFileSync('git', ['-C', dir, 'fast-import', '--quiet'], { input });
  };
  // More commit ids than one argument holds on Linux (128 KiB, about 3,200 of them).
  const MANY = 3400;
  const touching = (tree: string) => [
    brief(12, 'go'),
    wrote(11, 'm1', 20, [{ type: 'tool_use', name: 'Bash', input: { command: `cd ${tree}` } }]),
  ];

  it('sends for a branch with more commits than fit in an argument', () => {
    const chat = workChat('#9 claude/9-other');
    pile(chat.dir, 'claude/9-other', MANY);
    chat.git('push', '-q', 'origin', 'claude/9-other');
    // Detached at an early commit of the branch: only the list of its commits says whose it is.
    const old = join(chat.dir, 'old');
    chat.git('worktree', 'add', '-q', '--detach', old, `claude/9-other~${MANY - 100}`);
    chat.add('a', { agentType: 'tester' }, touching(old));
    expect(JSON.parse(chat.sent())).toMatchObject({
      agents: [{ type: 'tester', piece: 9 }],
      verdicts: [{ sha: chat.tip, piece: 9 }],
    });
  });

  // As on 2026-12-24, in a new cloud session: dev and the branches had no history in common.
  function shallowChat() {
    const chat = workChat('#9 claude/9-other');
    pile(chat.dir, 'dev', MANY);
    chat.git('-C', chat.tree, 'reset', '-q', '--hard', 'dev');
    chat.git('-C', chat.tree, 'commit', '-q', '--allow-empty', '-m', 'work');
    pile(chat.dir, 'dev', MANY + 100);
    chat.git('push', '-q', '-f', 'origin', 'dev', 'claude/9-other');

    const dir = join(mkdtempSync(join(tmp, 'shallow-')), 'repo');
    const url = `file://${chat.origin}`;
    execFileSync('git', [
      'clone',
      '-q',
      '-b',
      'dev',
      '--depth',
      `${MANY}`,
      '--no-single-branch',
      url,
      dir,
    ]);
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { env: env(dir) });
    const [own, old] = [join(dir, 'own'), join(dir, 'old')];
    git('worktree', 'add', '-q', own, 'claude/9-other');
    // A commit of dev’s, from before the piece began.
    git('worktree', 'add', '-q', '--detach', old, 'claude/9-other~5');
    return { dir, origin: chat.origin, own, old, ...chatIn(dir, chat.origin, '#9 claude/9-other') };
  }

  it('sends from a shallow clone, with only a piece’s own commits as its own', () => {
    const there = shallowChat();
    there.add('a', { agentType: 'builder' }, touching(there.own));
    there.add('b', { agentType: 'tester' }, touching(there.old));
    expect(JSON.parse(there.sent())).toMatchObject({
      agents: [
        { type: 'builder', piece: 9 },
        { type: 'tester', piece: null },
      ],
    });
  });

  it('says so and sends all the same when the history can’t be fetched', () => {
    const there = shallowChat();
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    script(
      join(there.dir, 'git'),
      `for a; do [ "$a" != --unshallow ] || exit 1; done\nexec ${real} "$@"\n`,
    );
    const out = run(there.dir, ['send']);
    expect(out.stderr).toContain("couldn't get the whole history");
    expect(out.status).toBe(0);
    const heads = execFileSync('git', ['--git-dir', there.origin, 'for-each-ref'], {
      encoding: 'utf8',
    });
    expect(heads).toContain('refs/heads/claude/pulse-1080');
  });

  // One pull request’s title alone is longer than an argument may be.
  const long = { title: 'x'.repeat(140_000) };

  it('sends when the open pull requests don’t fit in an argument', () => {
    const chat = workChat('#9 claude/9-other');
    serve(chat.dir, {
      'labels=ask&': [owner('#9 claude/9-other')],
      'labels=part&': [],
      'pulls?state=open': [pr(9, long)],
      'commits/': [],
    });
    expect(JSON.parse(chat.sent())).toMatchObject({ pieces: [{ piece: 9 }] });
  });

  it('reports when the open pull requests don’t fit in an argument', () => {
    expect(reason(report({ ...built, prs: [pr(7, long)] }))).toBeDefined();
  });
});
