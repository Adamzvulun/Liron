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

// scripts/tidy.sh: the forgotten GitHub bookkeeping. A fake `gh` stands in for GitHub's API, and a
// bare repository for its branches.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'tidy-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const ago = (hours: number) =>
  new Date(Date.now() - hours * 3600_000).toISOString().replace(/\.\d+Z/, 'Z');
type Issue = {
  labels?: string[];
  body?: string;
  login?: string;
  subs?: [done: number, total: number];
  reopened?: boolean;
  edited?: number;
};
const issue = (number: number, x: Issue = {}) => ({
  number,
  title: `Title ${number}`,
  state: 'open',
  state_reason: x.reopened ? 'reopened' : null,
  user: { login: x.login ?? 'Adamzvulun' },
  labels: (x.labels ?? []).map((name) => ({ name })),
  body: x.body ?? '',
  updated_at: ago(x.edited ?? 0),
  sub_issues_summary: { completed: x.subs?.[0] ?? 0, total: x.subs?.[1] ?? 0 },
});
type Pull = {
  title?: string;
  body?: string;
  ref?: string;
  base?: string;
  merged?: number | null;
  login?: string;
};
const pull = (number: number, x: Pull = {}) => ({
  number,
  title: x.title ?? `PR ${number}`,
  body: x.body ?? '',
  user: { login: x.login ?? 'adamzvulun' },
  head: { ref: x.ref ?? `claude/pr-${number}`, sha: 'f'.repeat(40) },
  base: { ref: x.base ?? 'dev' },
  merged_at: x.merged == null ? null : ago(x.merged),
});

function setup() {
  const dir = mkdtempSync(join(tmp, 'case-'));
  const origin = join(dir, 'origin.git');
  const repo = join(dir, 'repo');
  const env = {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
    HOME: dir,
    GIT_AUTHOR_NAME: 'a',
    GIT_AUTHOR_EMAIL: 'a@b.invalid',
    GIT_COMMITTER_NAME: 'a',
    GIT_COMMITTER_EMAIL: 'a@b.invalid',
  };
  const git = (args: string[], hours = 0) =>
    execFileSync('git', ['-C', repo, ...args], {
      env: { ...env, GIT_COMMITTER_DATE: ago(hours) },
      encoding: 'utf8',
    }).trim();
  execFileSync('git', ['init', '-q', '--bare', origin]);
  execFileSync('git', ['init', '-q', '-b', 'dev', repo]);
  git(['remote', 'add', 'origin', origin]);
  const commit = (file: string, text: string, message: string, hours = 0) => {
    writeFileSync(join(repo, file), text);
    git(['add', file]);
    git(['commit', '-qm', message], hours);
  };
  commit('a', 'a', 'start', 100);
  commit('a', 'aa', 'second', 99);
  git(['push', '-q', 'origin', 'dev']);
  // A branch on the remote with one commit of its own.
  const branch = (name: string, hours = 10, file = name.replaceAll('/', '-')) => {
    git(['checkout', '-q', '-B', 'work', 'dev']);
    commit(file, name, `work on ${name}`, hours);
    git(['push', '-qf', 'origin', `work:refs/heads/${name}`]);
    git(['checkout', '-q', 'dev']);
  };

  mkdirSync(join(repo, 'scripts'));
  for (const file of ['scripts/asks.sh', 'scripts/tidy.sh'])
    copyFileSync(join(root, file), join(repo, file));
  mkdirSync(join(dir, 'bin'));
  const gh = (script: string) => {
    writeFileSync(join(dir, 'bin', 'gh'), `#!/bin/sh\necho "$*" >>"${dir}/calls"\n${script}\n`);
    chmodSync(join(dir, 'bin', 'gh'), 0o755);
  };
  const serve = (name: string, list: object[]) =>
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(list));
  for (const name of ['issues', 'open', 'closed', 'events']) serve(name, []);
  gh(`case "$*" in
*'/issues?state=open&'*) cat "${dir}/issues.json" ;;
*'/pulls?state=open&'*) cat "${dir}/open.json" ;;
*'/pulls?state=closed&'*) cat "${dir}/closed.json" ;;
*/events?*) cat "${dir}/events.json" ;;
*) exit 1 ;;
esac`);
  const run = (at = repo) =>
    spawnSync('bash', [join(at, 'scripts', 'tidy.sh')], { env, encoding: 'utf8' });
  // The finds, one a line; the exit code must agree with them.
  const finds = () => {
    const out = run();
    const lines = out.stdout.split('\n').filter((l) => l && l !== 'tidy: nothing to tidy');
    expect(out.status, out.stderr).toBe(lines.length ? 1 : 0);
    return lines;
  };
  return { dir, origin, repo, git, commit, branch, gh, serve, run, finds };
}
const starts = (lines: string[]) => lines.map((l) => l.split(/:| has work| names no issue/)[0]);

describe('tidy.sh', () => {
  it('names an open epic or ask whose issues are all closed', () => {
    const { serve, finds } = setup();
    serve('issues', [
      issue(1, { labels: ['ask'], subs: [3, 3] }),
      issue(2, { subs: [4, 4] }),
      issue(3, { subs: [2, 3] }),
      issue(4),
      issue(5, { subs: [1, 1], login: 'stranger' }),
    ]);
    const lines = finds();
    expect(starts(lines)).toEqual(['#1 (ask)', '#2 (epic)']);
    expect(lines[0]).toContain('close it with the proof');
  });

  it('names an issue a merged pull request or a commit on dev says it closes', () => {
    const { serve, commit, git, finds } = setup();
    serve(
      'issues',
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => issue(n)),
    );
    commit('b', 'b', 'Work\n\nResolved #2\n> closes #5');
    git(['push', '-q', 'origin', 'dev']);
    serve('closed', [
      pull(20, { body: 'Closes #1.\nPart of #3, fixes the gap, see #3', merged: 1 }),
      pull(21, { body: '> closes #4\n`fixes #5`\n```\ncloses #6\n```\n“Fixed #7”', merged: 1 }),
      pull(22, { body: 'closes #8', merged: null }),
      pull(23, { body: 'closes #8', base: 'main', merged: 1 }),
      pull(24, { body: 'FIXES: adamzvulun/liron#9', merged: 1 }),
    ]);
    const lines = finds();
    expect(starts(lines)).toEqual(['#1', '#2', '#9']);
    expect(lines[0]).toContain('pull request #20');
    expect(lines[0]).toContain('if something is left, say what there, then close and reopen it');
    expect(lines[1]).toMatch(/commit [0-9a-f]+ on dev/);
  });

  it('leaves an issue reopened after that merge, not one reopened before it', () => {
    const { serve, finds } = setup();
    serve('issues', [issue(1, { reopened: true })]);
    serve('closed', [pull(20, { body: 'Closes #1', merged: 5 })]);
    serve('events', [{ event: 'reopened', created_at: ago(1) }]);
    expect(finds()).toEqual([]);
    serve('events', [{ event: 'reopened', created_at: ago(9) }]);
    expect(starts(finds())).toEqual(['#1']);
  });

  it('names an open pull request that names no issue', () => {
    const { serve, finds } = setup();
    serve('issues', [issue(1)]);
    serve('closed', [pull(9, { merged: 1 })]);
    serve('open', [
      pull(10, { body: 'no number here' }),
      pull(11, { body: 'after #9 and #10' }),
      pull(12, { body: 'Part of #1' }),
      pull(13, { title: 'Words (#1005)' }),
      pull(14, { title: 'Trial, never merge: x' }),
      pull(15, { login: 'stranger' }),
    ]);
    expect(starts(finds())).toEqual(['pull request #10 (PR 10)', 'pull request #11 (PR 11)']);
  });

  it('names a claude/ branch with work not on dev that no open issue names', () => {
    const { serve, branch, commit, git, repo, finds } = setup();
    branch('claude/forgotten');
    branch('claude/named');
    branch('claude/7-by-number');
    branch('claude/open-pr');
    branch('claude/squashed');
    branch('claude/merged-then-changed', 20);
    branch('claude/backup-merged-then-changed', 1);
    branch('claude/same-on-dev', 10, 'same');
    branch('claude/pulse-7');
    branch('claude/premerge-7');
    branch('claude/verdicts');
    branch('claude/listed');
    branch('claude/backup-done', 10);
    branch('claude/twin');
    // Changes a file that dev changes differently.
    branch('claude/conflict', 10, 'a');
    commit('a', 'other', 'dev goes another way');
    git(['push', '-q', 'origin', 'refs/remotes/origin/claude/twin:refs/heads/claude/backup-twin']);
    // The same change reached dev by another way.
    commit('same', 'claude/same-on-dev', 'same change');
    git(['push', '-q', 'origin', 'dev']);
    mkdirSync(join(repo, 'docs', 'archive'), { recursive: true });
    writeFileSync(
      join(repo, 'docs', 'archive', 'branches-2026-01-01.md'),
      `## Old\n| \`claude/listed\` | \`${git(['rev-parse', 'origin/claude/listed'])}\` |\n`,
    );
    serve('issues', [issue(7, { body: 'On `claude/named`, and claude/twin-not.' })]);
    serve('open', [pull(10, { ref: 'claude/open-pr', body: '#7' })]);
    serve('closed', [
      pull(20, { ref: 'claude/squashed', merged: 5 }),
      pull(21, { ref: 'claude/merged-then-changed', merged: 5 }),
      pull(22, { ref: 'claude/done', merged: 5 }),
    ]);
    const lines = finds();
    expect(starts(lines)).toEqual([
      'branch claude/backup-merged-then-changed',
      'branch claude/conflict',
      'branch claude/forgotten',
      'branch claude/twin',
    ]);
    expect(lines[2]).toBe(
      'branch claude/forgotten has work not on dev that no open issue names: write its name, as claude/forgotten, in the text (not a comment) of its issue, opening one if there is none',
    );
  });

  it('reads the whole history in a shallow clone', () => {
    const { dir, origin, serve, git, run, branch } = setup();
    branch('claude/forgotten');
    // Long on dev, but older than the one commit the clone has.
    git(['push', '-q', 'origin', 'dev~1:refs/heads/claude/long-done']);
    const shallow = join(dir, 'shallow');
    execFileSync('git', ['clone', '-q', '--depth', '1', '-b', 'dev', `file://${origin}`, shallow]);
    mkdirSync(join(shallow, 'scripts'));
    for (const file of ['asks.sh', 'tidy.sh'])
      copyFileSync(join(root, 'scripts', file), join(shallow, 'scripts', file));
    serve('issues', []);
    const out = run(shallow);
    expect(starts(out.stdout.trim().split('\n'))).toEqual(['branch claude/forgotten']);
  });

  it('names an issue whose session has shown no sign of life', () => {
    const { serve, branch, finds } = setup();
    const held = (s: string) => `- **Next:** go\r\n- **Session:** ${s}\r\n`;
    branch('claude/pulse-2', 0);
    branch('claude/pulse-7', 30);
    serve('issues', [
      issue(1, { body: held('session_dead'), edited: 5 }),
      issue(2, { body: held('session_pulsing'), edited: 5 }),
      issue(3, { body: held('session_quiet'), edited: 1 }),
      issue(4, { body: held('session_shared (part #5)'), edited: 9 }),
      issue(5, { body: held('cse_shared'), edited: 0 }),
      issue(6, { body: held('session_desk'), labels: ['front-desk'], edited: 30 }),
      issue(7, { body: held('session_oldpulse'), edited: 30 }),
      issue(8, { body: held('none'), edited: 30 }),
      issue(9, { body: held('session_desk'), edited: 30 }),
    ]);
    const lines = finds();
    expect(starts(lines)).toEqual(['#1', '#7']);
    expect(lines[0]).toContain(
      'session_dead has it, but no pulse and no edit of the issue for 5 h',
    );
  });

  it('only reads, and prints no control characters', () => {
    const { dir, serve, finds, run } = setup();
    serve('open', [pull(10, { title: 'a\u001b[2J\nb' })]);
    expect(finds()).toEqual([expect.stringContaining('(a [2J b) names no issue')]);
    expect(readFileSync(join(dir, 'calls'), 'utf8')).not.toMatch(/-X|--method| -f | -F |--input/);
    serve('open', []);
    expect(run().stdout).toBe('tidy: nothing to tidy\n');
  });

  it('says so when anything can’t be read, never "nothing to tidy"', () => {
    for (const [broken, says] of [
      ['issues?state=open', 'the open issues'],
      ['pulls?state=open', 'the open pull requests'],
      ['pulls?state=closed', 'the closed pull requests'],
      ['issues/1/events', 'the history of #1'],
      ['fetch', 'fetch the branches'],
    ] as const) {
      const { dir, serve, gh, run, git } = setup();
      serve('issues', [issue(1, { reopened: true })]);
      serve('closed', [pull(20, { body: 'Closes #1', merged: 5 })]);
      if (broken === 'fetch') git(['remote', 'set-url', 'origin', join(dir, 'gone')]);
      gh(`case "$*" in
*'${broken}'*) echo '{"message":"rate limit"}'; exit 1 ;;
*'/issues?'*) cat "${dir}/issues.json" ;;
*state=closed*) cat "${dir}/closed.json" ;;
*) echo '[]' ;;
esac`);
      const out = run();
      expect(out.status, broken).toBe(2);
      expect(out.stdout, broken).toBe('');
      const what = broken === 'fetch' ? `can't ${says}` : `can't read ${says}`;
      expect(out.stderr.trim().split('\n').at(-1), broken).toBe(`tidy: ${what}`);
    }
  });

  it('says so when git fails, never "nothing to tidy"', () => {
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    for (const [broken, says] of [
      [' log ', "can't read dev's commits"],
      ['--no-merged', "can't list the branches"],
      ['refs/remotes/origin/claude/pulse-*', "can't read the pulses"],
    ] as const) {
      const { dir, serve, run, branch } = setup();
      branch('claude/forgotten');
      serve('issues', []);
      writeFileSync(
        join(dir, 'bin', 'git'),
        `#!/bin/sh\ncase " $* " in *'${broken}'*) exit 128 ;; esac\nexec ${real} "$@"\n`,
      );
      chmodSync(join(dir, 'bin', 'git'), 0o755);
      const out = run();
      expect(out.status, broken).toBe(2);
      expect(out.stdout, broken).toBe('');
      expect(out.stderr.trim().split('\n').at(-1), broken).toBe(`tidy: ${says}`);
    }
  });
});
