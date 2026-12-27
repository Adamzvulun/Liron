// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The one record #1724 adds: record-verdict.sh notes each verdict, backup-work.sh sends the lines.
vi.setConfig({ testTimeout: 30_000 });
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
  CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_me',
};
let tmp = '';
let repo = '';
const git = (dir: string, ...args: string[]) => {
  const r = spawnSync('git', ['-C', dir, ...args], { env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const bare = () => join(tmp, 'bare');
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'why-record-'));
  repo = join(tmp, 'work');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  copyFileSync(resolve('scripts/backup-work.sh'), join(repo, 'scripts', 'backup-work.sh'));
  chmodSync(join(repo, 'scripts', 'backup-work.sh'), 0o755);
  spawnSync('git', ['init', '-q', '--bare', bare()], { env });
  git(repo, 'init', '-qb', 'dev');
  git(repo, 'remote', 'add', 'origin', bare());
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'start');
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

const sha = 'a'.repeat(40);
const log = () => join(repo, '.git', 'waymark-verdicts', 'log');
const lines = () =>
  readFileSync(log(), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as Record<string, unknown>);
const row = (timestamp: string, type: string, content: unknown) =>
  JSON.stringify({ timestamp, type, message: { content } });
const handback = (timestamp: string, message: string) =>
  row(timestamp, 'assistant', [{ type: 'tool_use', name: 'SubagentHandback', input: { message } }]);
function hook(transcript: string[], last = 'Done.') {
  const path = join(tmp, 'agent.jsonl');
  writeFileSync(path, transcript.join('\n'));
  const r = spawnSync(resolve('.claude/hooks/record-verdict.sh'), [], {
    env,
    input: JSON.stringify({
      agent_type: 'reviewer',
      agent_id: 'a1',
      agent_transcript_path: path,
      cwd: repo,
      last_assistant_message: last,
    }),
  });
  expect(r.status).toBe(0);
}
const brief = row('2026-12-20T07:00:00.123Z', 'user', 'Review it. KINDS: security');

describe('record-verdict.sh’s line', () => {
  it('has the start, the end, the verdict, the session and only the listed kinds', () => {
    hook([
      brief,
      handback(
        '2026-12-20T07:05:00.000Z',
        `Secret words.\n**KINDS:** Tests, docs, nonsense, tests\nVERDICT: CHANGES NEEDED ${sha}`,
      ),
    ]);
    expect(lines()).toEqual([
      {
        ...{ v: 1, id: 'a1', sid: 'session_me', agent: 'reviewer', sha, pass: false },
        ...{ start: '2026-12-20T07:00:00Z', kinds: ['docs', 'tests'] },
        end: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:]{8}Z$/),
      },
    ]);
    expect(readFileSync(log(), 'utf8')).not.toContain('Secret');
  });

  it('says the kinds were not said without the line, and records the verdict all the same', () => {
    hook([brief], `VERDICT: PASS ${sha}`);
    expect(lines()).toMatchObject([{ pass: true, kinds: null }]);
    expect(
      readFileSync(join(repo, '.git', 'waymark-verdicts', `${sha}.reviewer`), 'utf8'),
    ).toContain('PASS\n');
  });

  it('notes a turn longer than one argument may be', () => {
    hook([
      brief,
      handback('2026-12-20T07:05:00.000Z', `${'x'.repeat(200_000)}\nVERDICT: PASS ${sha}`),
    ]);
    expect(lines()).toMatchObject([{ pass: true, start: '2026-12-20T07:00:00Z' }]);
  });

  it('adds none for an agent that stops again without a new verdict, and one for a new one', () => {
    const first = [brief, handback('2026-12-20T07:05:00.000Z', `VERDICT: PASS ${sha}`)];
    hook(first);
    hook(first);
    expect(lines()).toHaveLength(1);
    // Resumed after the first verdict’s time: the new turn starts at the message that woke it.
    const later = new Date(Date.now() + 60_000).toISOString();
    hook([...first, row(later, 'user', 'Again.'), handback(later, `VERDICT: PASS ${sha}`)]);
    expect(lines()).toHaveLength(2);
    expect(lines()[1]?.start).toBe(later.replace(/\.\d+Z$/, 'Z'));
  });
});

const line = (id: string, end: string) => JSON.stringify({ v: 1, id, end });
const note = (...add: string[]) => {
  mkdirSync(join(repo, '.git', 'waymark-verdicts'), { recursive: true });
  writeFileSync(log(), add.map((l) => `${l}\n`).join(''), { flag: 'a' });
};
const send = () => {
  const r = spawnSync(join(repo, 'scripts', 'backup-work.sh'), [], { env, encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  return r.stderr;
};
const sent = (day = '2026-12-20') =>
  git(bare(), 'show', `claude/verdicts:${day}.jsonl`).split('\n');
const one = line('one', '2026-12-20T01:00:00Z');
const two = line('two', '2026-12-20T02:00:00Z');
const three = line('three', '2026-12-21T01:00:00Z');

describe('backup-work.sh sends the verdicts', () => {
  it('a file a day, with a vercel.json that stops a deploy, and each line once', () => {
    note(one, three);
    send();
    expect(sent()).toEqual([one]);
    expect(sent('2026-12-21')).toEqual([three]);
    expect(git(bare(), 'show', 'claude/verdicts:vercel.json')).toContain(
      '"deploymentEnabled":false',
    );
    note(two);
    send();
    expect(sent()).toEqual([one, two]);
    // The count of what arrived is lost: nothing doubles.
    rmSync(`${log()}.sent`);
    send();
    expect(sent()).toEqual([one, two]);
    expect(sent('2026-12-21')).toEqual([three]);
  });

  it('keeps a line whose push was refused, or that had no network, for next time', () => {
    note(one);
    const guard = join(bare(), 'hooks', 'pre-receive');
    writeFileSync(guard, '#!/bin/sh\nexit 1\n');
    chmodSync(guard, 0o755);
    expect(send()).toContain('go next time');
    git(repo, 'remote', 'set-url', 'origin', join(tmp, 'nowhere'));
    expect(send()).toContain('go next time');
    expect(existsSync(`${log()}.sent`)).toBe(false);
    git(repo, 'remote', 'set-url', 'origin', bare());
    rmSync(guard);
    note(two);
    send();
    expect(sent()).toEqual([one, two]);
  });

  it('writes on top of another machine’s lines, also when that one got there first', () => {
    note(one);
    send();
    // Another machine writes between this one's read and its push: the push is refused once.
    const other = join(tmp, 'other');
    git(tmp, 'clone', '-q', '-b', 'claude/verdicts', bare(), other);
    writeFileSync(join(other, '2026-12-20.jsonl'), `${one}\n${three.replace('21T', '20T')}\n`);
    git(other, 'commit', '-qam', 'theirs');
    git(other, 'push', '-q', 'origin', 'HEAD:refs/heads/theirs');
    const theirs = git(other, 'rev-parse', 'HEAD');
    const hookFile = join(repo, '.git', 'hooks', 'pre-push');
    writeFileSync(
      hookFile,
      `#!/bin/sh\n[ -e "${tmp}/raced" ] || { touch "${tmp}/raced"; env -u GIT_DIR git -C "${bare()}" update-ref refs/heads/claude/verdicts ${theirs}; }\n`,
    );
    chmodSync(hookFile, 0o755);
    note(two);
    send();
    expect(sent()).toEqual([one, three.replace('21T', '20T'), two]);
  });
});
