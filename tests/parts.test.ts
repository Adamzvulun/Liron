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

// Several work chats: scripts/parts.sh, and `asks.sh claim` on a part. A fake `gh` serves
// GitHub's answers from files.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'parts-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const issue = (number: number, labels: string[], body: string, extra: object = {}) => ({
  number,
  title: `Title ${number}`,
  state: 'open',
  user: { login: 'adamzvulun' },
  labels: labels.map((name) => ({ name })),
  body,
  ...extra,
});
const body = (pieces: string, session = 'session_a') =>
  `- **Next:** go\r\n- **Session:** ${session}\r\n- **Pieces:** ${pieces}\r\n`;
const ask = (pieces: string, session?: string) =>
  issue(1080, ['ask', 'ask:working'], body(pieces, session));
const part = (number: number, pieces: string, session = 'session_b') =>
  issue(number, ['part'], body(pieces, session));
const pr = (number: number, extra: object = {}) => ({
  number,
  title: `PR ${number}`,
  draft: false,
  user: { login: 'Adamzvulun' },
  head: { sha: `sha${number}`, ref: `claude/b${number}` },
  ...extra,
});
const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString().replace(/\.\d+Z/, 'Z');
const commit = (minutes: number) => ({ commit: { committer: { date: ago(minutes) } } });

// `answers` maps a part of the request path to what GitHub says; anything else fails.
function setup(answers: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmp, 'repo-'));
  execFileSync('git', ['init', '-q', dir]);
  mkdirSync(join(dir, 'scripts'));
  for (const file of ['asks.sh', 'parts.sh']) {
    copyFileSync(join(root, 'scripts', file), join(dir, 'scripts', file));
    chmodSync(join(dir, 'scripts', file), 0o755);
  }
  const cases = Object.entries(answers).map(([path, answer], i) => {
    writeFileSync(join(dir, `${i}.json`), JSON.stringify(answer));
    return `*'${path}'*) cat "${dir}/${i}.json" ;;`;
  });
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh\ncase "$*" in\n*PATCH*) cat >"${dir}/patch.json" ;;\n${cases.join('\n')}\n*) exit 1 ;;\nesac\n`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
  const run = (script: string, ...args: string[]) =>
    spawnSync(join(dir, 'scripts', script), args, {
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        HOME: dir,
        CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_me',
      },
      encoding: 'utf8',
    });
  const patch = () => JSON.parse(readFileSync(join(dir, 'patch.json'), 'utf8')) as object;
  return { run, patch };
}
const world = (asks: object[], parts: object[], prs: object[], more: object = {}) =>
  setup({ 'labels=ask&': asks, 'labels=part&': parts, 'pulls?state=open': prs, ...more });

describe('asks.sh claim of a part', () => {
  it('writes the session and leaves the labels alone', () => {
    const repo = setup({ 'issues/7': issue(7, ['part'], '- **Session:** none\n') });
    expect(repo.run('asks.sh', 'claim', '7').status).toBe(0);
    expect(repo.patch()).toEqual({ body: '- **Session:** session_me\n' });
  });

  it('is refused when another session has it', () => {
    const repo = setup({ 'issues/7': part(7, '#1') });
    const out = repo.run('asks.sh', 'claim', '7');
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('session_b has it');
  });
});

describe('parts.sh check', () => {
  it('is silent when every pull request has one owner; strangers and trials don’t count', () => {
    const trial = pr(3, { draft: true, title: 'Trial, never merge: a probe' });
    const prs = [pr(1), pr(2), trial, pr(4, { user: { login: 'stranger' } })];
    const out = world([ask('#1')], [part(9, '#2')], prs).run('parts.sh', 'check');
    expect(out).toMatchObject({ status: 0, stdout: '' });
  });

  it('asks for no owners before there is a part', () => {
    const out = world([ask('')], [], [pr(1)]).run('parts.sh', 'check');
    expect(out).toMatchObject({ status: 0, stdout: '' });
  });

  it('wants an owner for a draft too', () => {
    const prs = [pr(1), pr(3, { draft: true })];
    const out = world([ask('#1')], [part(9, '#2')], prs).run('parts.sh', 'check');
    expect([out.stdout, out.status]).toEqual(['pull request #3 has no owner\n', 1]);
  });

  it('names each fault', () => {
    const bare = issue(9, ['part'], '- **Session:** none\n');
    const out = world(
      [ask('#1, #2', 'cse_x')],
      [part(8, '#2', 'session_x'), bare],
      [pr(1), pr(5)],
    ).run('parts.sh', 'check');
    expect(out.status).toBe(1);
    expect(out.stdout.trim().split('\n')).toEqual([
      '#2 has two owners: #1080, part #8',
      'pull request #5 has no owner',
      'part #9 has no Next line',
      'part #9 has no Pieces line',
      'part #9 has no Session',
      'session_x holds two: #1080, part #8',
    ]);
  });
});

describe('parts.sh overlap', () => {
  it('names the pair that shares a file, past the first 100, and no other', () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ filename: `f${i}` }));
    const out = world([ask('#1')], [part(9, '#2')], [pr(1), pr(2, { draft: true }), pr(3)], {
      'pulls/1/files?per_page=100&page=1': many,
      'pulls/1/files?per_page=100&page=2': [{ filename: 'late.ts' }],
      'pulls/2/files': [{ filename: 'late.ts' }],
      'pulls/3/files': [{ filename: 'alone.ts' }],
    }).run('parts.sh', 'overlap');
    expect(out.status).toBe(0);
    expect(out.stdout).toBe('#1 + #2, different owners (#1080, part #9): late.ts\n');
  });
});

describe('parts.sh progress', () => {
  it('marks a still piece and not a fresh, merged or newly built one', () => {
    const merged = issue(3, [], '', {
      state: 'closed',
      pull_request: { merged_at: ago(200) },
    });
    const out = world([ask('#1, #2, #3, #4 claude/four, #5, #6')], [], [pr(1), pr(2), pr(5)], {
      'commits/sha1': commit(300),
      'commits/sha2': commit(5),
      'issues/3': merged,
      'issues/4': issue(4, [], ''),
      'issues/6': issue(6, [], '', { user: { login: 'stranger' } }),
      'matching-refs': [
        { ref: 'refs/heads/claude/four', object: { sha: 'tip4' } },
        { ref: 'refs/heads/claude/backup-b5', object: { sha: 'copy5' } },
      ],
      'commits/sha5': commit(300),
      'commits/copy5': commit(20),
      'commits/tip4': commit(10),
    }).run('parts.sh', 'progress');
    expect(out.status).toBe(0);
    expect(out.stdout.split('\n')).toEqual([
      expect.stringMatching(/^#1080 · #1 PR 1 · 30\d min STILL$/),
      expect.stringMatching(/^#1080 · #2 PR 2 · \d min$/),
      expect.stringMatching(/^#1080 · #3 Title 3 · merged 20\d min ago$/),
      expect.stringMatching(/^#1080 · #4 Title 4 · 1\d min$/),
      // Unfinished work, copied: newer than the pull request's last commit.
      expect.stringMatching(/^#1080 · #5 PR 5 · 2\d min$/),
      // A stranger's title is not printed.
      "#1080 · #6 is somebody else's: take it off the Pieces line",
      '#1080: 1 merged in the last 24 hours',
      '',
    ]);
  });
});

describe('parts.sh when GitHub can’t be read', () => {
  it.each(['check', 'overlap', 'progress'])('%s exits 2 and says nothing is fine', (cmd) => {
    const lists = { 'labels=ask&': [ask('#1')], 'labels=part&': [] };
    // No pull request list; then a list, and no answer about what is in it.
    for (const answers of [lists, { ...lists, 'pulls?state=open': { message: 'Not Found' } }]) {
      const out = setup(answers).run('parts.sh', cmd);
      expect(out).toMatchObject({ status: 2, stdout: '' });
    }
    if (cmd === 'check') return;
    const out = setup({ ...lists, 'pulls?state=open': [pr(1)] }).run('parts.sh', cmd);
    expect(out).toMatchObject({ status: 2, stdout: '' });
  });
});
