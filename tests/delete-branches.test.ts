import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/delete-branches.sh against a bare repo on disk as origin, with a fake gh.
const script = resolve('scripts/delete-branches.sh');
const LIST = 'docs/archive/branches-2026-12-25.md';
const ARCHIVE = 'claude/archive-2026-12-25';
const PHRASE = 'delete 916 branches';
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'delete-branches-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
  GITHUB_STEP_SUMMARY: '',
};
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { env, encoding: 'utf8' }).trim();
const realGit = execFileSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const row = (name: string, commit = '0'.repeat(40)) => `| \`${name}\` | \`${commit}\` |  |`;

type Options = {
  /** Listed rows that are real branches on the remote. */
  there?: string[];
  total?: number;
  /** A branch listed at a commit the archive doesn't hold. */
  unheld?: string;
  extra?: string;
};

function setup({ there = ['claude/a', 'claude/b', 'release/1.0'], ...o }: Options = {}) {
  const base = mkdtempSync(join(tmp, 'w-'));
  const origin = join(base, 'origin.git');
  const dir = join(base, 'work');
  const bin = join(base, 'bin');
  execFileSync('git', ['init', '-q', '--bare', origin]);
  execFileSync('git', ['init', '-q', '-b', 'dev', dir]);
  git(dir, 'commit', '-qm', 'start', '--allow-empty');
  const listed = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'commit', '-qm', 'later', '--allow-empty');
  const archive = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'commit', '-qm', 'not in the archive', '--allow-empty');
  const outside = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'remote', 'add', 'origin', origin);
  git(
    dir,
    'push',
    '-q',
    'origin',
    `${archive}:refs/heads/${ARCHIVE}`,
    `${listed}:refs/tags/v1`,
    ...['main', 'dev', 'claude/unlisted'].map((n) => `${listed}:refs/heads/${n}`),
    ...there.map((n) => `${n === o.unheld ? outside : listed}:refs/heads/${n}`),
  );

  const names = [...there];
  while (names.length < (o.total ?? 916)) names.push(`claude/long-gone-${names.length}`);
  mkdirSync(join(dir, 'docs', 'archive'), { recursive: true });
  writeFileSync(
    join(dir, LIST),
    [
      '| | Branches |',
      '|---|---|',
      '| `main` and `dev` | 2 |',
      '## In use now',
      '| Branch | What |',
      '|---|---|',
      '| `claude/in-use` | being built |',
      '## Finished work (1)',
      '<details><summary>The list</summary>',
      '',
      '| Branch | Commit | Pull request |',
      '|---|---|---|',
      ...names.map((n) => row(n, n === o.unheld ? outside : listed)),
      o.extra ?? '',
      '</details>',
    ].join('\n'),
  );
  // The script itself, told this repo's archive commit.
  mkdirSync(join(dir, 'scripts'));
  writeFileSync(
    join(dir, 'scripts', 'delete-branches.sh'),
    readFileSync(script, 'utf8').replace(/^archive_sha=.*$/m, `archive_sha=${archive}`),
  );

  mkdirSync(bin);
  const fake = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  // Page N of the open pull requests is base/page-N: none means empty, "fail" means an error.
  fake(
    'gh',
    `n=\${2##*&page=}; f='${base}'/page-$n
[ -f "$f" ] || { echo '[]'; exit 0; }
[ "$(cat "$f")" != fail ] || { echo 'HTTP 403' >&2; exit 1; }
cat "$f"`,
  );

  const heads = () =>
    git(origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').sort();
  return {
    origin,
    listed,
    archive,
    fake,
    heads,
    page: (n: number, ref: string, onto = 'dev') =>
      writeFileSync(
        join(base, `page-${n}`),
        ref === 'fail' ? ref : JSON.stringify([{ head: { ref }, base: { ref: onto } }]),
      ),
    run: (CONFIRM = '') => {
      const out = spawnSync('bash', [join(dir, 'scripts', 'delete-branches.sh')], {
        env: { ...env, CONFIRM, PATH: `${bin}${delimiter}${process.env.PATH}` },
        encoding: 'utf8',
      });
      return { status: out.status, text: out.stdout + out.stderr };
    },
  };
}

const KEPT = [ARCHIVE, 'claude/unlisted', 'dev', 'main'].sort();
const ALL = [...KEPT, 'claude/a', 'claude/b', 'release/1.0'].sort();

function refused(repo: ReturnType<typeof setup>, why: string) {
  const before = repo.heads();
  const out = repo.run(PHRASE);
  expect(out.text).toContain(why);
  expect(out.status).toBe(1);
  expect(repo.heads()).toEqual(before);
}

describe('delete-branches.sh', { timeout: 60_000 }, () => {
  it('reads 916 rows from the real list', () => {
    const out = spawnSync('bash', [script, '--list'], { encoding: 'utf8' });
    expect(out.status).toBe(0);
    const rows = out.stdout.trim().split('\n');
    expect(rows).toHaveLength(916);
    expect(rows.every((r) => /^(claude|release)\/\S+ [0-9a-f]{40}$/.test(r))).toBe(true);
    expect(new Set(rows.map((r) => r.split(' ')[0])).size).toBe(916);
  });

  it('deletes nothing on a dry run, and says what would go', () => {
    const repo = setup();
    const out = repo.run();
    expect(out.status).toBe(0);
    expect(out.text).toContain('3 would go, 913 would be skipped');
    expect(out.text).toContain('  claude/a\n');
    expect(repo.heads()).toEqual(ALL);
  });

  it.each(['yes', 'delete 916 branches ', 'Delete 916 branches', '$(id)'])(
    'deletes nothing on the confirmation %j',
    (typed) => {
      const repo = setup();
      const out = repo.run(typed);
      expect(out.status).toBe(1);
      expect(out.text).toContain('REFUSED');
      expect(repo.heads()).toEqual(ALL);
    },
  );

  it('deletes only listed branches at their listed commit, and names the rest', () => {
    const skipped = ['claude/in-use', 'claude/moved', 'claude/open', 'claude/second-page'];
    const repo = setup({ there: ['claude/a', ...skipped] });
    git(repo.origin, 'update-ref', 'refs/heads/claude/moved', repo.archive);
    repo.page(1, 'claude/open');
    repo.page(2, 'claude/second-page');
    const out = repo.run(PHRASE);
    expect(out.status).toBe(0);
    expect(out.text).toContain('1 deleted, 915 skipped, 0 failed');
    expect(out.text).toContain('in use now (1):\n  claude/in-use');
    expect(out.text).toContain('open pull request (2):\n  claude/open\n  claude/second-page');
    expect(out.text).toContain('since the list was made (1):\n  claude/moved');
    expect(repo.heads()).toEqual([...KEPT, ...skipped].sort());
    expect(git(repo.origin, 'tag')).toBe('v1');
  });

  it('skips a listed branch that an open pull request is only based on', () => {
    const repo = setup();
    repo.page(1, 'claude/unlisted', 'claude/b');
    const out = repo.run(PHRASE);
    expect(out.text).toContain('open pull request (1):\n  claude/b');
    expect(out.status).toBe(0);
    expect(repo.heads()).toEqual([...KEPT, 'claude/b'].sort());
  });

  // The remote changes after the script has looked, just before its push.
  it.each([
    ['moves', 'refs/heads/claude/b ARCHIVE', ['claude/b']],
    ['vanishes', '-d refs/heads/claude/b', []],
  ])('leaves a branch that %s mid-run, and deletes the others', (_, change, left) => {
    const repo = setup();
    repo.fake(
      'git',
      `[ "$1" != push ] || '${realGit}' -C '${repo.origin}' update-ref ${change.replace('ARCHIVE', repo.archive)} 2>/dev/null
exec '${realGit}' "$@"`,
    );
    const out = repo.run(PHRASE);
    expect(out.text).toContain('2 deleted, 914 skipped, 0 failed');
    expect(out.status).toBe(0);
    expect(repo.heads()).toEqual([...KEPT, ...left].sort());
  });

  it('goes one by one when the remote refuses a push of many branches', () => {
    const repo = setup();
    const hook = join(repo.origin, 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\n[ "$(wc -l)" -le 1 ]\n');
    chmodSync(hook, 0o755);
    const out = repo.run(PHRASE);
    expect(out.text).toContain('3 deleted, 913 skipped, 0 failed');
    expect(out.status).toBe(0);
    expect(repo.heads()).toEqual(KEPT);
  });

  it('ends red when a delete is refused, after deleting the others; a second run finishes', () => {
    const repo = setup();
    const hook = join(repo.origin, 'hooks', 'update');
    writeFileSync(hook, '#!/bin/sh\n[ "$1" != refs/heads/claude/b ]\n');
    chmodSync(hook, 0o755);
    const out = repo.run(PHRASE);
    expect(out.status).toBe(1);
    expect(out.text).toContain('2 deleted, 913 skipped, 1 failed');
    expect(out.text).toContain('start a new run for these) (1):\n  claude/b');
    expect(repo.heads()).toEqual([...KEPT, 'claude/b'].sort());

    rmSync(hook);
    const again = repo.run(PHRASE);
    expect(again.status).toBe(0);
    expect(again.text).toContain('1 deleted, 915 skipped, 0 failed');
    expect(repo.heads()).toEqual(KEPT);
  });

  it('refuses all when the archive lacks one listed commit', () => {
    refused(setup({ unheld: 'claude/b' }), "doesn't hold");
  });

  it('refuses all when the archive is not at the expected commit, or gone', () => {
    const repo = setup();
    git(repo.origin, 'update-ref', `refs/heads/${ARCHIVE}`, repo.listed);
    refused(repo, `${ARCHIVE} is at`);
    git(repo.origin, 'update-ref', '-d', `refs/heads/${ARCHIVE}`);
    refused(repo, "couldn't fetch");
  });

  it('refuses all when a later page of pull requests can’t be read', () => {
    const repo = setup();
    repo.page(1, 'claude/a');
    repo.page(2, 'fail');
    refused(repo, "couldn't read page 2");
  });

  it.each(['{"message":"Not Found"}', ''])('refuses all on the pull request answer %j', (text) => {
    const repo = setup();
    repo.fake('gh', `echo '${text}'`);
    refused(repo, 'page 1 of the open pull requests');
  });

  it('refuses all when the branches on the remote can’t be read', () => {
    const repo = setup();
    repo.fake('git', `[ "$1" != ls-remote ] || exit 128\nexec '${realGit}' "$@"`);
    refused(repo, "couldn't read the branches");
  });

  it.each([915, 917])('refuses all on a list of %i rows', (total) => {
    refused(setup({ total }), `the list has ${total} branches`);
  });

  it.each(['main', 'dev', ARCHIVE, 'refs/tags/v1', 'v1'])(
    'refuses all when the list names %s',
    (name) => {
      refused(setup({ extra: row(name) }), `names ${name}, which must never go`);
    },
  );

  it.each([
    ['a short commit', '| `claude/short` | `abc123` |  |'],
    ['a heading it doesn’t know', `## Something else\n${row('claude/x')}`],
  ])('refuses all on a row with %s', (_, extra) => {
    refused(setup({ extra }), "can't be read");
  });
});

describe('delete-branches.yml', () => {
  it('is started only by hand, by the owner, from dev, with one permission', () => {
    const yml = readFileSync('.github/workflows/delete-branches.yml', 'utf8');
    expect(yml).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(yml).not.toMatch(/^ {2}(push|schedule|pull_request|workflow_run):/m);
    expect(yml).toContain('github.actor == github.repository_owner &&');
    expect(yml).toContain('github.triggering_actor == github.repository_owner &&');
    expect(yml).toContain("github.ref == 'refs/heads/dev' &&");
    expect(yml).toContain('github.run_attempt == 1\n');
    expect(yml).toContain('permissions: {}');
    expect(yml.match(/: write/g)).toEqual([': write']);
    // The typed text reaches the script through the environment only.
    expect(yml.match(/inputs\./g)).toEqual(['inputs.']);
    expect(yml).toContain('CONFIRM: ${{ inputs.confirm }}');
  });
});
