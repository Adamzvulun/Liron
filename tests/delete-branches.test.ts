import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/delete-branches.sh against a bare repo on disk as origin, with a fake gh.
const script = resolve('scripts/delete-branches.sh');
const LIST = 'docs/archive/branches-2026-12-26.md';
const ARCHIVE = 'claude/archive-2026-12-26';
const PHRASE = 'delete 147 branches';
let tmp: string;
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
const row = (name: string, commit = '0'.repeat(40)) => `| \`${name}\` | \`${commit}\` |  |`;

type Options = {
  /** Listed rows that are real branches on the remote. */
  there?: string[];
  total?: number;
  /** A branch listed at a commit the archive doesn't hold. */
  unheld?: string;
  extra?: string;
};

// The remote and the checkout, built once: each test gets a copy of its own.
let listed: string;
let archive: string;
let outside: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'delete-branches-'));
  const origin = join(tmp, 'template', 'origin.git');
  const dir = join(tmp, 'template', 'work');
  execFileSync('git', ['init', '-q', '--bare', origin]);
  execFileSync('git', ['init', '-q', '-b', 'dev', dir]);
  git(dir, 'commit', '-qm', 'start', '--allow-empty');
  listed = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'commit', '-qm', 'later', '--allow-empty');
  archive = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'commit', '-qm', 'not in the archive', '--allow-empty');
  outside = git(dir, 'rev-parse', 'HEAD');
  // Relative, so that a copy points at its own remote.
  git(dir, 'remote', 'add', 'origin', '../origin.git');
  git(
    dir,
    'push',
    '-q',
    'origin',
    `${archive}:refs/heads/${ARCHIVE}`,
    `${listed}:refs/tags/v1`,
    ...['main', 'dev', 'claude/unlisted'].map((n) => `${listed}:refs/heads/${n}`),
    // Sent only so that the remote holds it; the branch goes again.
    `${outside}:refs/heads/outside`,
  );
  git(origin, 'update-ref', '-d', 'refs/heads/outside');
  // The script itself, told this repo's archive commit.
  mkdirSync(join(dir, 'scripts'));
  writeFileSync(
    join(dir, 'scripts', 'delete-branches.sh'),
    readFileSync(script, 'utf8').replace(/^archive_sha=.*$/m, `archive_sha=${archive}`),
  );
});

function setup({ there = ['claude/a', 'claude/b', 'release/1.0'], ...o }: Options = {}) {
  const base = mkdtempSync(join(tmp, 'w-'));
  const origin = join(base, 'origin.git');
  const dir = join(base, 'work');
  const bin = join(base, 'bin');
  cpSync(join(tmp, 'template'), base, { recursive: true });
  execFileSync('git', ['-C', origin, 'update-ref', '--stdin'], {
    input: there
      .map((n) => `create refs/heads/${n} ${n === o.unheld ? outside : listed}\n`)
      .join(''),
  });

  const names = [...there];
  while (names.length < (o.total ?? 147)) names.push(`claude/long-gone-${names.length}`);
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
  // The line for GitHub's places: base/places is what it says, "fail" an error, none means empty.
  writeFileSync(
    join(dir, 'scripts', 'places.sh'),
    `[ "$1" = list ] || exit 2
f='${base}'/places
[ -f "$f" ] || { echo 'nobody holds a place or waits'; exit 0; }
[ "$(cat "$f")" != fail ] || exit 2
cat "$f"`,
  );

  mkdirSync(bin);
  const fake = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  // Page N of the open pull requests is base/page-N: none means empty, "fail" means an error.
  fake(
    'gh',
    `if [[ $2 == */actions/runs?* ]]; then
  f='${base}'/runs
  [ -f "$f" ] || { echo '{"workflow_runs":[]}'; exit 0; }
else
  f='${base}'/page-\${2##*&page=}
fi
[ -f "$f" ] || { echo '[]'; exit 0; }
[ "$(cat "$f")" != fail ] || { echo 'HTTP 403' >&2; exit 1; }
cat "$f"`,
  );

  // No real wait: each sleep is noted, and \`then\` can end what was going.
  const sleeps = (then = '') => fake('sleep', `echo "$1" >>'${base}'/slept\n${then}`);
  sleeps();

  const heads = () =>
    git(origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').sort();
  return {
    origin,
    listed,
    archive,
    fake,
    // A shell function in the script's place of git: a program in PATH would start a shell at
    // every git call. `first` runs before each call.
    beforeGit: (first: string) =>
      writeFileSync(join(base, 'bash-env'), `git() {\n${first}\ncommand git "$@"\n}\n`),
    heads,
    sleeps,
    slept: () => {
      const file = join(base, 'slept');
      return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [];
    },
    // Another workflow's run unless told; a path of null is a run that names none.
    runs: (...runs: [id: number, status: string, path?: string | null][]) =>
      writeFileSync(
        join(base, 'runs'),
        JSON.stringify({
          workflow_runs: runs.map(([id, status, path = '.github/workflows/ci.yml']) => ({
            id,
            status,
            path,
            name: 'CI',
            html_url: `https://example.invalid/runs/${id}`,
          })),
        }),
      ),
    say: (what: 'runs' | 'places', text: string) => writeFileSync(join(base, what), text),
    base,
    page: (n: number, ref: string, onto = 'dev') =>
      writeFileSync(
        join(base, `page-${n}`),
        ref === 'fail' ? ref : JSON.stringify([{ head: { ref }, base: { ref: onto } }]),
      ),
    run: (CONFIRM = '') => {
      const out = spawnSync('bash', [join(dir, 'scripts', 'delete-branches.sh')], {
        env: {
          ...env,
          BASH_ENV: join(base, 'bash-env'),
          CONFIRM,
          PATH: `${bin}${delimiter}${process.env.PATH}`,
        },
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
  it('reads 147 rows from the real list', () => {
    const out = spawnSync('bash', [script, '--list'], { encoding: 'utf8' });
    expect(out.status).toBe(0);
    const rows = out.stdout.trim().split('\n');
    expect(rows).toHaveLength(147);
    expect(rows.every((r) => /^(claude|release)\/\S+ [0-9a-f]{40}$/.test(r))).toBe(true);
    expect(new Set(rows.map((r) => r.split(' ')[0])).size).toBe(147);
  });

  it('deletes nothing on a dry run, and says what would go', () => {
    const repo = setup();
    const out = repo.run();
    expect(out.status).toBe(0);
    expect(out.text).toContain('3 would go, 144 would be skipped');
    expect(out.text).toContain('  claude/a\n');
    expect(repo.heads()).toEqual(ALL);
  });

  it.each(['yes', 'delete 147 branches ', 'Delete 147 branches', '$(id)'])(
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
    expect(out.text).toContain('1 deleted, 146 skipped, 0 failed');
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
    repo.beforeGit(
      `[ "$1" != push ] || command git -C '${repo.origin}' update-ref ${change.replace('ARCHIVE', repo.archive)} 2>/dev/null`,
    );
    const out = repo.run(PHRASE);
    expect(out.text).toContain('2 deleted, 145 skipped, 0 failed');
    expect(out.status).toBe(0);
    expect(repo.heads()).toEqual([...KEPT, ...left].sort());
  });

  it('goes one by one when the remote refuses a push of many branches', () => {
    const repo = setup();
    const hook = join(repo.origin, 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\n[ "$(wc -l)" -le 1 ]\n');
    chmodSync(hook, 0o755);
    const out = repo.run(PHRASE);
    expect(out.text).toContain('3 deleted, 144 skipped, 0 failed');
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
    expect(out.text).toContain('2 deleted, 144 skipped, 1 failed');
    expect(out.text).toContain('start a new run for these) (1):\n  claude/b');
    expect(repo.heads()).toEqual([...KEPT, 'claude/b'].sort());

    rmSync(hook);
    const again = repo.run(PHRASE);
    expect(again.status).toBe(0);
    expect(again.text).toContain('1 deleted, 146 skipped, 0 failed');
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
    repo.fake(
      'gh',
      `[[ $2 != */actions/runs?* ]] || { echo '{"workflow_runs":[]}'; exit 0; }\necho '${text}'`,
    );
    refused(repo, 'page 1 of the open pull requests');
  });

  it('refuses all when the branches on the remote can’t be read', () => {
    const repo = setup();
    repo.beforeGit('[ "$1" != ls-remote ] || return 128');
    refused(repo, "couldn't read the branches");
  });

  it.each([146, 148])('refuses all on a list of %i rows', (total) => {
    refused(setup({ total }), `the list has ${total} branches`);
  });

  const gitTakes = (name: string) =>
    spawnSync('git', ['check-ref-format', `refs/heads/${name}`]).status === 0;

  // One for each way a name of the allowed characters can break git's rules.
  it.each([
    'claude/a..b',
    'claude//a',
    'claude/.a',
    'claude/a.lock',
    'claude/a.lock/b',
    'release/a/',
    'release/a.',
  ])('refuses all when the list names %s, as git would', (name) => {
    expect(gitTakes(name)).toBe(false);
    refused(setup({ extra: row(name) }), `names ${name}, which must never go`);
  });

  it('deletes branches with odd names that git takes', () => {
    const there = [
      'claude/-a',
      'claude/a.b',
      'claude/a./b',
      'claude/lock',
      'claude/x.locked',
      'claude/y.lock-z',
      'release/_.0',
    ];
    expect(there.filter((n) => !gitTakes(n))).toEqual([]);
    const repo = setup({ there });
    const out = repo.run(PHRASE);
    expect(out.text).toContain('7 deleted, 140 skipped, 0 failed');
    expect(repo.heads()).toEqual(KEPT);
  });

  it.each(['main', 'dev', ARCHIVE, 'claude/archive-2026-12-25', 'refs/tags/v1', 'v1'])(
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

describe('delete-branches.sh waits for a quiet moment', { timeout: 60_000 }, () => {
  const HELD = 'holds  #7 full, 13 jobs, since 11:00 UTC';

  it('deletes once the other run is done', () => {
    const repo = setup();
    repo.runs([5, 'in_progress'], [6, 'completed']);
    repo.sleeps(`rm '${repo.base}'/runs`);
    const out = repo.run(PHRASE);
    expect(repo.slept()).toEqual(['30']);
    expect(out.status).toBe(0);
    expect(repo.heads()).toEqual(KEPT);
  });

  it('skips a branch whose pull request opened during the wait', () => {
    const repo = setup();
    repo.runs([5, 'in_progress']);
    repo.sleeps(`rm '${repo.base}'/runs
echo '[{"head":{"ref":"claude/b"},"base":{"ref":"dev"}}]' >'${repo.base}'/page-1`);
    expect(repo.run(PHRASE).status).toBe(0);
    expect(repo.heads()).toEqual([...KEPT, 'claude/b'].sort());
  });

  it.each(['in_progress', 'queued', 'waiting', 'pending'])(
    'gives up after 20 minutes of a run that is %s, and names it',
    (status) => {
      const repo = setup();
      repo.runs([5, status]);
      refused(
        repo,
        `still busy after 20 minutes:\n  run CI, ${status}: https://example.invalid/runs/5`,
      );
      expect(repo.slept()).toHaveLength(40);
    },
  );

  it('gives up while somebody holds a place or waits, and says who', () => {
    const repo = setup();
    repo.say('places', `${HELD}\n1st    #8 draft, 4 jobs, since 11:01 UTC`);
    refused(repo, `  ${HELD}\n  1st    #8 draft`);
    expect(repo.slept()).toHaveLength(40);
  });

  // GitHub holds a second start of the button until this run ends: waiting for it never ends.
  it('doesn’t count its own workflow: this run, and a second start held behind it', () => {
    const own = '.github/workflows/delete-branches.yml';
    const repo = setup();
    repo.runs([111, 'in_progress', own], [112, 'pending', own]);
    const out = repo.run(PHRASE);
    expect(repo.slept()).toEqual([]);
    expect(out.status).toBe(0);
    expect(repo.heads()).toEqual(KEPT);
  });

  it('counts a run that names no workflow', () => {
    const repo = setup();
    repo.runs([5, 'in_progress', null]);
    refused(repo, 'run CI, in_progress: https://example.invalid/runs/5');
  });

  it.each([
    ['runs', 'fail', "couldn't read the runs"],
    ['runs', '', "couldn't read the runs"],
    ['runs', '{"message":"Not Found"}', "couldn't read the runs"],
    ['runs', '[]', "couldn't read the runs"],
    ['runs', '{"workflow_runs":[{}]}', "couldn't read the runs"],
    ['places', 'fail', "couldn't read the line for places"],
    ['places', '', 'said something else'],
    ['places', 'all is well', 'said something else'],
  ] as const)('refuses at once when %s answers %j', (what, text, why) => {
    const repo = setup();
    repo.say(what, text);
    refused(repo, why);
    expect(repo.slept()).toEqual([]);
  });

  it.each([
    ['', '', 'Now is a good moment to delete'],
    ['places', HELD, `GitHub is busy:\n  ${HELD}`],
    ['runs', 'fail', "Couldn't tell whether now is a good moment"],
  ] as const)('looks once on a dry run (%s %s)', (what, text, said) => {
    const repo = setup();
    if (what) repo.say(what, text);
    const out = repo.run();
    expect(out.text).toContain(said);
    expect(out.text).toContain('3 would go');
    expect(out.status).toBe(0);
    expect(repo.slept()).toEqual([]);
    expect(repo.heads()).toEqual(ALL);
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
