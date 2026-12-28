import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POLLED } from './polled.ts';

// No merge without a review of that exact commit: the hook that records verdicts, and the gate.
const root = join(import.meta.dirname, '..');
const recorder = join(root, '.claude', 'hooks', 'record-verdict.sh');
const gate = join(root, 'scripts', 'verdict-ok.sh');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

let repo: string;
const git = (...args: string[]) => {
  const r = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}${r.stdout}`);
  return r.stdout.trim();
};
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
};
const commit = (path: string, text = path) => {
  put(path, text);
  git('add', '-A');
  git('commit', '-qm', path);
  return git('rev-parse', 'HEAD');
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'merge-gate-'));
  git('init', '-qb', 'dev');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  commit('shared.txt', 'start\n');
  git('checkout', '-qb', 'feature');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

const verdictFile = (sha: string, agent: string) =>
  join(repo, '.git', 'waymark-verdicts', `${sha}.${agent}`);
const verdict = (sha: string, agent = 'reviewer', text = 'PASS') => {
  mkdirSync(join(repo, '.git', 'waymark-verdicts'), { recursive: true });
  writeFileSync(verdictFile(sha, agent), `${text}\n`);
};

describe('record-verdict hook', () => {
  const a = 'a'.repeat(40);
  const b = 'b'.repeat(40);
  const handback = (message: string) =>
    JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', name: 'SubagentHandback', input: { message } }] },
    });
  const record = (input: object, ...transcript: string[]) => {
    const path = join(repo, '.git', 'agent.jsonl');
    writeFileSync(path, transcript.join('\n'));
    const r = spawnSync(recorder, [], {
      input: JSON.stringify({
        agent_type: 'reviewer',
        agent_id: 'agent-1',
        agent_transcript_path: path,
        cwd: repo,
        ...input,
      }),
      env,
    });
    expect(r.status).toBe(0);
  };
  const read = (sha: string, agent = 'reviewer') =>
    existsSync(verdictFile(sha, agent))
      ? readFileSync(verdictFile(sha, agent), 'utf8').split('\n')
      : null;

  it('reads the last message, with markdown around the line', () => {
    record({ last_assistant_message: `Fine.\n**VERDICT: PASS ${a}**\nLessons: None` });
    expect(read(a)).toEqual(['PASS', expect.stringMatching(/^\d{4}-/), 'agent-1', '']);
    record({
      agent_type: 'tester',
      last_assistant_message: `\`VERDICT: CHANGES NEEDED ${a}\``,
    });
    expect(read(a, 'tester')?.[0]).toBe('CHANGES NEEDED');
  });

  it('reads the handback in the transcript, past a broken line', () => {
    record({ last_assistant_message: 'Done.' }, 'not json', handback(`x\nVERDICT: PASS ${a}`));
    expect(read(a)?.[0]).toBe('PASS');
  });

  it('takes the last verdict line, and a later one overwrites', () => {
    record({}, handback(`VERDICT: PASS ${a}\nVERDICT: CHANGES NEEDED ${a}`));
    expect(read(a)?.[0]).toBe('CHANGES NEEDED');
    record({ last_assistant_message: `VERDICT: PASS ${a}` });
    expect(read(a)?.[0]).toBe('PASS');
  });

  it('lets no reviewer’s PASS replace another’s CHANGES NEEDED', () => {
    const say = (agent_id: string, text: string) =>
      record({ agent_id, last_assistant_message: `VERDICT: ${text} ${a}` });
    const now = () => read(a)?.[0];
    say('one', 'CHANGES NEEDED');
    say('two', 'PASS');
    expect(now()).toBe('CHANGES NEEDED');
    say('one', 'PASS');
    expect(now()).toBe('PASS');
    say('two', 'PASS');
    say('one', 'CHANGES NEEDED');
    expect(now()).toBe('CHANGES NEEDED');
    // Both object: each one's PASS answers only its own.
    say('two', 'CHANGES NEEDED');
    say('two', 'PASS');
    expect(now()).toBe('CHANGES NEEDED');
    say('one', 'PASS');
    expect(now()).toBe('PASS');
  });

  it('ignores the example in the brief and in other tool calls', () => {
    const brief = JSON.stringify({
      type: 'user',
      message: { content: `End with:\nVERDICT: PASS ${b}` },
    });
    const other = JSON.stringify({
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', name: 'Write', input: { message: `VERDICT: PASS ${b}` } },
          { type: 'text', text: `VERDICT: PASS ${b}` },
        ],
      },
    });
    record({ last_assistant_message: 'No verdict.' }, brief, other);
    expect(read(b)).toBeNull();
  });

  it('writes nothing for other agents, a line inside a sentence or a short sha', () => {
    record({ agent_type: 'builder', last_assistant_message: `VERDICT: PASS ${a}` });
    record({ last_assistant_message: `I would say VERDICT: PASS ${a}` });
    record({ last_assistant_message: 'VERDICT: PASS abc1234' });
    record({ last_assistant_message: `VERDICT: PASS ${a} with nits` });
    expect(existsSync(join(repo, '.git', 'waymark-verdicts'))).toBe(false);
  });

  it('records from a worktree into the shared git folder, and never blocks', () => {
    const tree = join(repo, '.git', 'tree');
    git('worktree', 'add', '-q', '--detach', tree);
    record({ cwd: tree, last_assistant_message: `VERDICT: PASS ${a}` });
    expect(read(a)?.[0]).toBe('PASS');
    expect(spawnSync(recorder, [], { input: 'not json', env }).status).toBe(0);
  });
});

describe('merge gate', () => {
  const run = (sha: string) => {
    const r = spawnSync(gate, [sha, 'dev'], { cwd: repo, env, encoding: 'utf8' });
    return r.status === 0 ? 'ok' : r.stdout.trim();
  };
  const refused = expect.stringMatching(/^NOT MERGED: /);
  const onBase = (path: string, text = path) => {
    git('checkout', '-q', 'dev');
    commit(path, text);
    git('checkout', '-q', 'feature');
  };
  const mergeBase = () => {
    git('merge', '-q', '--no-edit', 'dev');
    return git('rev-parse', 'HEAD');
  };

  it('needs a reviewer PASS on the commit', () => {
    const sha = commit('docs/a.md');
    expect(run(sha)).toEqual(refused);
    verdict(sha);
    expect(run(sha)).toBe('ok');
    verdict(sha, 'reviewer', 'CHANGES NEEDED');
    expect(run(sha)).toEqual(refused);
    verdict(sha);
    verdict(sha, 'tester', 'CHANGES NEEDED');
    expect(run(sha)).toEqual(refused);
    expect(run('c'.repeat(40))).toEqual(refused);
  });

  it('keeps a tester’s refusal across a clean merge, needed or not', () => {
    const sha = commit('docs/a.md');
    verdict(sha, 'tester', 'CHANGES NEEDED');
    onBase('docs/base.md');
    const merged = mergeBase();
    verdict(merged);
    expect(run(merged)).toEqual(expect.stringContaining('the tester asked for changes'));
    verdict(merged, 'tester');
    expect(run(merged)).toBe('ok');
  });

  it('refuses a new ordinary commit after the PASS', () => {
    verdict(commit('docs/a.md'));
    expect(run(commit('docs/b.md'))).toEqual(refused);
  });

  it('keeps the PASS across clean merges of the base, but not over a later refusal', () => {
    verdict(commit('docs/a.md'));
    onBase('docs/base1.md');
    const first = mergeBase();
    onBase('docs/base2.md');
    const second = mergeBase();
    expect(run(second)).toBe('ok');
    verdict(first, 'reviewer', 'CHANGES NEEDED');
    expect(run(second)).toEqual(refused);
  });

  it('refuses a base merge with an extra edit', () => {
    verdict(commit('docs/a.md'));
    onBase('docs/base.md');
    git('merge', '-q', '--no-commit', '--no-ff', 'dev');
    expect(run(commit('docs/extra.md'))).toEqual(refused);
  });

  it('refuses a base merge with a conflict resolution, even one that keeps our side', () => {
    verdict(commit('shared.txt', 'ours\n'));
    onBase('shared.txt', 'theirs\n');
    expect(spawnSync('git', ['merge', 'dev'], { cwd: repo, env }).status).toBe(1);
    expect(run(commit('shared.txt', 'ours\n'))).toEqual(refused);
  });

  it('refuses a merge of another branch', () => {
    verdict(commit('docs/a.md'));
    git('checkout', '-qb', 'other', 'dev');
    commit('docs/other.md');
    git('checkout', '-q', 'feature');
    git('merge', '-q', '--no-edit', 'other');
    expect(run(git('rev-parse', 'HEAD'))).toEqual(refused);
  });

  it.each([
    'src/core/A.tsx',
    'src/a.css',
    'content/core/guide.json',
    'public/a b"é.png',
    'index.html',
    'welcome/index.html',
  ])('needs the tester too for %s', (path) => {
    const sha = commit(path);
    verdict(sha);
    expect(run(sha)).toEqual(expect.stringContaining('no tester PASS'));
    verdict(sha, 'tester');
    expect(run(sha)).toBe('ok');
  });

  it('needs no tester for code players don’t see, or for what only the base changed', () => {
    commit('src/core/logic.ts');
    onBase('src/core/Base.tsx');
    const sha = mergeBase();
    verdict(sha);
    expect(run(sha)).toBe('ok');
  });

  it('counts a player-facing file moved away', () => {
    onBase('src/Old.tsx', 'moved\n');
    mergeBase();
    git('mv', 'src/Old.tsx', 'old.txt');
    git('commit', '-qm', 'move');
    const sha = git('rev-parse', 'HEAD');
    verdict(sha);
    expect(run(sha)).toEqual(expect.stringContaining('no tester PASS'));
  });

  describe('merge-when-green', () => {
    let sha: string;
    let calls: string;
    // What GitHub answers, poll by poll: each run's name and conclusion (null: not finished).
    // An array is several runs on one commit, each its own check suite.
    type Runs = Record<string, string | null>;
    const split = (n: number) => Array.from({ length: n }, (_, i) => `${i + 1} of ${n}`);
    const specs = (n: number) => split(n).map((p) => `changed specs ${p}`);
    // A made-up ci.yml as far as the script reads it, laid out as the real one: the draft's matrix
    // lines, then the full run's. With no draft lines it is as before #1567, the draft's on one line.
    const workflow = (parts: string[], draft: string[] = []) => {
      const list = (names: string[]) =>
        names.map((p) => `          {"part":"${p}","args":"x"}`).join(',\n');
      const first = draft.length ? `'[\n${list(draft)}]'` : `'[{"part":"changed specs"}]'`;
      return `          \${{ fromJSON(draft && ${first} || '[\n${list(parts)}]') }}\n`;
    };
    const CI = '.github/workflows/ci.yml';
    // What ci.yml's full run makes, and what it made before #1567, with the changed specs whole.
    // "Now" is the real file, so that the script is tried on what it will really read.
    const real = readFileSync(join(root, CI), 'utf8');
    const then = split(8);
    // Everything but the gate, as a pull request that isn't a draft makes it.
    const done: Runs = Object.fromEntries(
      [
        'check',
        'planted bugs',
        'races',
        ...[...split(8), 'timing', ...specs(2)].map((part) => `browser (${part})`),
      ].map((name) => [name, 'success']),
    );
    const green: Runs = { ...done, 'all checks': 'success' };
    // A draft's run (#1393): no full browser parts, and no `all checks`.
    const draftRun: Runs = {
      check: 'success',
      'planted bugs': 'success',
      races: 'success',
      ...Object.fromEntries(specs(3).map((p) => [`browser (${p})`, 'success'])),
      'draft checks': 'success',
    };
    const without = (name: string): Runs =>
      Object.fromEntries(Object.entries(green).filter(([n]) => n !== name));
    const github = (...polls: (Runs | Runs[])[]) => {
      rmSync(calls, { force: true });
      rmSync(`${calls}.seen`, { force: true });
      for (let n = 1; n <= 9; n++) rmSync(`${calls}.${n}`, { force: true });
      polls.forEach((runs, i) => {
        const check_runs = [runs].flat().flatMap((suite, id) =>
          Object.entries(suite).map(([name, conclusion]) => ({
            name,
            conclusion,
            status: conclusion ? 'completed' : 'queued',
            check_suite: { id: id + 1 },
          })),
        );
        const snapshot = { total_count: check_runs.length, check_runs };
        put(`.git/gh-calls.${i + 1}`, JSON.stringify(snapshot));
      });
    };
    const answer = (name: string, value: object) =>
      put(`.git/gh-calls.${name}`, JSON.stringify(value));
    const says = (body: string | null) => answer('pull', { body });
    /**
     * The runs of pushes to dev, newest first: the run's conclusion (null: still going) and its
     * `checkpoint` job's (none: the run never made it). `check`: another job of the same try.
     * `first`: the checkpoint job of an earlier try, when this is a re-run.
     */
    type Run = [run: string | null, job?: string, more?: { check?: string; first?: string }];
    const checkpoints = (...runs: Run[]) => {
      const workflow_runs = runs.map(([conclusion, , more], i) => ({
        id: i + 1,
        path: '.github/workflows/checkpoint.yml',
        status: conclusion ? 'completed' : 'queued',
        conclusion,
        run_attempt: more?.first ? 2 : 1,
      }));
      // Another workflow's run on the same push is no checkpoint.
      const other = { id: 99, path: '.github/workflows/backup.yml', status: 'completed' };
      answer('runs', {
        workflow_runs: [{ ...other, conclusion: 'failure', run_attempt: 1 }, ...workflow_runs],
      });
      runs.forEach(([, job, more], i) => {
        const run_attempt = more?.first ? 2 : 1;
        const jobs = [{ name: 'full / check', conclusion: more?.check ?? 'success', run_attempt }];
        // The old try first, so that taking the first `checkpoint` in the list would read it.
        if (more?.first)
          jobs.unshift({ name: 'checkpoint', conclusion: more.first, run_attempt: 1 });
        if (job) jobs.push({ name: 'checkpoint', conclusion: job, run_attempt });
        answer(`jobs-${i + 1}`, { jobs });
      });
    };
    const merge = () =>
      spawnSync(join(repo, 'scripts', 'merge-when-green.sh'), ['1', sha, 'squash', 'Title'], {
        env: { ...env, PATH: `${join(repo, '.git', 'bin')}:${process.env.PATH}` },
        encoding: 'utf8',
        // A script that never stops waiting fails the test instead of hanging it.
        timeout: 20_000,
      }).stdout;
    const merged = () => / \S*\/merge /.test(readFileSync(calls, 'utf8'));

    beforeEach(() => {
      // dev has this ci.yml, and the branch starts there.
      git('checkout', '-q', 'dev');
      commit(CI, real);
      git('checkout', '-qB', 'feature');
      sha = commit('docs/a.md');
      for (const name of ['merge-when-green.sh', 'verdict-ok.sh']) {
        mkdirSync(join(repo, 'scripts'), { recursive: true });
        copyFileSync(join(root, 'scripts', name), join(repo, 'scripts', name));
        chmodSync(join(repo, 'scripts', name), 0o755);
      }
      // The line for GitHub's places has its own tests (places.test.ts); here it says what it was
      // asked, and `waited` happens to dev while it waits.
      writeFileSync(
        join(repo, 'scripts', 'places.sh'),
        `#!/bin/sh
echo "places $*" >>"${join(repo, '.git', 'gh-calls')}"
[ ! -f "${join(repo, '.git', 'waited')}" ] || sh "${join(repo, '.git', 'waited')}"
`,
        { mode: 0o755 },
      );
      git('remote', 'add', 'origin', repo);
      // So that a later commit on dev doesn't take the copied scripts with it.
      put('.git/info/exclude', 'scripts/\n');
      calls = join(repo, '.git', 'gh-calls');
      put(
        '.git/bin/gh',
        `#!/bin/sh
  echo "$*" >>"${calls}"
  for filter; do :; done
${POLLED}  case "$*" in
  *mergeable_state*) echo clean ;;
  *base.ref*) echo dev ;;
  *head.ref*) echo feature ;;
  *.draft*) cat "${calls}.draft" 2>/dev/null || echo false ;;
  *pulls\\?state=open*)
  # dev moves during the call that brings calls.moves-open down to 0.
  n=$(cat "${calls}.moves-open" 2>/dev/null || echo 0)
  if [ "$n" -gt 0 ]; then
    echo $((n - 1)) >"${calls}.moves-open"
    [ "$n" != 1 ] || git -C "${repo}" update-ref refs/heads/dev "$(git -C "${repo}" commit-tree 'dev^{tree}' -p dev -m moved)"
  fi
  # Page 1 of the open pull requests into dev; none unless a test says so.
  [ -f "${calls}.open" ] || { echo '[]' | jq -r "$filter"; exit; }
  jq -r "$filter" "${calls}.open" ;;
  *contents/package.json*) jq -r "$filter" "${calls}.pkg-\${2##*ref=}" ;;
  *compare/dev...*) jq -r "$filter" "${calls}.compare" ;;
  *.body*)
  # A review's answer that arrives while the script waits.
  [ ! -f "${calls}.late" ] || cp "${calls}.late" "${repo}/.git/waymark-verdicts/$(cat "${calls}.late-sha").reviewer"
  n=$(cat "${calls}.moves" 2>/dev/null || echo 0)
  if [ "$n" -gt 0 ]; then
    echo $((n - 1)) >"${calls}.moves"
    git -C "${repo}" update-ref refs/heads/dev "$(git -C "${repo}" commit-tree 'dev^{tree}' -p dev -m moved)"
  fi
  jq -r "$filter" "${calls}.pull" ;;
  *head_sha=*event=pull_request*) jq -r "$filter" "${calls}.own" ;;
  *head_sha=*event=push*)
  # The test of a merge: GitHub runs what was pushed to the branch, and only that.
  m=\${2#*head_sha=}; m=\${m%%&*}
  # Built-ins here and below: this is asked 180 times, and each program started costs.
  have=
  { read -r have <"${repo}/.git/refs/heads/claude/premerge-1"; } 2>/dev/null
  if [ "$have" != "$m" ]; then
    echo read
    exit 0
  fi
  # One letter of calls.reads for each poll: f, the call fails; q, the run is still queued.
  reads=
  { read -r reads <"${calls}.reads"; } 2>/dev/null
  if [ -n "$reads" ]; then
    echo "\${reads#?}" >"${calls}.reads"
    case $reads in
    f*) exit 1 ;;
    q*) echo read; echo 7:queued:null; exit ;;
    esac
  fi
  seen=
  { while read -r had _; do [ "$had" != "$m" ] || seen=1; done <"${calls}.pushed"; } 2>/dev/null
  [ "$seen" ] || echo "$m $(git -C "${repo}" log -1 --format=%P "$m")" >>"${calls}.pushed"
  if [ -f "${calls}.premerge" ]; then polled "${calls}.premerge"; exit; fi
  # The two pieces: each passes without the other.
  c=success
  if git -C "${repo}" cat-file -e "$m:docs/a.md" 2>/dev/null &&
    git -C "${repo}" cat-file -e "$m:tests/rule.test.ts" 2>/dev/null; then c=failure; fi
  echo '{"workflow_runs":[{"id":7,"path":".github/workflows/premerge.yml","status":"completed","conclusion":"'$c'"}]}' |
    jq -r "$filter" ;;
  *issues/1/events*) jq -r "$filter" "${calls}.events" ;;
  *annotations*) jq -r "$filter" "${calls}.notes" ;;
  *actions/runs\\?*)
  # As GitHub: status=completed leaves out what is still running.
  case "$*" in *status=completed*) only='.workflow_runs |= map(select(.status == "completed"))' ;; *) only=. ;; esac
  out=$(jq "$only" "${calls}.runs") || exit 1
  [ -z "$out" ] || echo "$out" | jq -r "$filter" ;;
*/jobs*)
  # As GitHub: only the last try's jobs, unless filter=all.
  id=\${2%%/jobs*}
  case "$2" in *filter=all*) only=. ;; *) only='(.jobs | map(.run_attempt) | max) as $last | .jobs |= map(select(.run_attempt == $last))' ;; esac
  out=$(jq "$only" "${calls}.jobs-\${id##*/}") || exit 1
  [ -z "$out" ] || echo "$out" | jq -r "$filter" ;;
*check-runs*)
    # Each call sees the next snapshot (the last one stays), read with the script's own filter.
    n=$(($(cat "${calls}.seen" 2>/dev/null || echo 0) + 1)); echo "$n" >"${calls}.seen"
    while [ ! -f "${calls}.$n" ]; do n=$((n - 1)); done
    jq -r "$filter" "${calls}.$n" ;;
  */merge*) echo 'merged: true' ;;
  esac
  `,
      );
      chmodSync(join(repo, '.git', 'bin', 'gh'), 0o755);
      // No real waiting between polls.
      put('.git/bin/sleep', '#!/usr/bin/true\n');
      chmodSync(join(repo, '.git', 'bin', 'sleep'), 0o755);
      github(green);
      says(null);
      checkpoints();
    });

    it('records second tries on the way out, and no failure there changes what it decided', () => {
      // A recorder that says what it was asked and fails.
      put(
        'scripts/second-tries.ts',
        "console.log('record', ...process.argv.slice(3));\nprocess.exit(1);\n",
      );
      const first = sha;
      sha = commit('docs/b.md');
      git('update-ref', 'refs/heads/feature', sha);
      verdict(sha);
      const run = () =>
        spawnSync(join(repo, 'scripts', 'merge-when-green.sh'), ['1', sha, 'squash', 'Title'], {
          env: { ...env, PATH: `${join(repo, '.git', 'bin')}:${process.env.PATH}` },
          encoding: 'utf8',
          timeout: 20_000,
        });
      const ok = run();
      // The head, then the pull request's commits, newest first.
      expect(ok.stdout).toContain(`record ${sha} ${sha} ${first}\n`);
      expect(ok.stdout).toContain('SECOND TRIES NOT RECORDED');
      expect([ok.status, merged()]).toEqual([0, true]);
      github({ ...done, lint: 'failure' });
      const red = run();
      expect(red.stdout).toContain(`record ${sha}`);
      expect([red.status, merged()]).toEqual([1, false]);
    });

    it('is asked for a review before it waits for CI', () => {
      expect(merge()).toContain('NOT MERGED: no reviewer PASS');
      expect(readFileSync(calls, 'utf8')).not.toContain('check-runs');
      verdict(sha);
      expect(merge()).toContain('merged: true');

      // Every run has finished, but `all checks` isn't made yet, then is queued: it waits for it.
      const queued = { ...done, 'all checks': null };
      github(done, done, queued, queued, green);
      expect(merge()).toContain('merged: true');

      for (const conclusion of ['failure', 'skipped', 'neutral']) {
        github({ ...done, 'all checks': conclusion });
        expect(merge(), conclusion).toContain('NOT MERGED: red checks: all checks');
        expect(readFileSync(calls, 'utf8')).not.toContain('/merge ');
      }
      github({ ...green, check: 'cancelled' });
      expect(merge()).toContain('NOT MERGED: red checks: check');

      // A PR whose CI ran before the job existed: refused, with what to do, and nothing merged.
      github(done);
      expect(merge()).toContain("NOT MERGED: no 'all checks' run");
      expect(readFileSync(calls, 'utf8')).not.toContain('/merge ');
    });

    describe('the full checks on a commit (#1393)', () => {
      beforeEach(() => verdict(sha));
      const refused = (says: string) => {
        expect(merge()).toContain(says);
        expect(merged()).toBe(false);
      };

      it.each(['skipped', 'neutral'])('refuses a browser part that ended %s', (conclusion) => {
        github({ ...green, 'browser (3 of 8)': conclusion });
        refused(`NOT MERGED: the full checks didn't run: browser (3 of 8) (${conclusion})`);
      });

      it('refuses a missing browser part, and names it', () => {
        github(without('browser (8 of 8)'));
        refused("NOT MERGED: the full checks didn't run: browser (8 of 8) (missing)");
      });

      it('refuses a cancelled browser part', () => {
        github({ ...green, 'browser (timing)': 'cancelled' });
        refused('NOT MERGED: red checks: browser (timing)');
      });

      it('refuses a commit with only a draft’s run', () => {
        github(draftRun);
        refused("NOT MERGED: no 'all checks' run");
      });

      it('merges a draft’s run and a full green run on one commit', () => {
        github([draftRun, green]);
        expect(merge()).toContain('merged: true');
      });

      it('refuses a browser part that is green only in another run', () => {
        github([{ 'browser (2 of 8)': 'success' }, without('browser (2 of 8)')]);
        refused("NOT MERGED: the full checks didn't run: browser (2 of 8) (missing)");
      });

      // A run from before #1816 has a `proof` job: nothing waits for it, and it doesn't stand in the way.
      it('merges a commit whose run still has a `proof` job', () => {
        github({ ...green, proof: 'success' });
        expect(merge()).toContain('merged: true');
      });

      it.each(['planted bugs', 'browser (changed specs 1 of 2)'])(
        'refuses a full run whose %s is missing, skipped or cancelled',
        (name) => {
          const unrun = `NOT MERGED: the full checks didn't run: ${name}`;
          github(without(name));
          refused(`${unrun} (missing)`);
          github({ ...green, [name]: 'skipped' });
          refused(`${unrun} (skipped)`);
          github({ ...green, [name]: 'cancelled' });
          refused(`NOT MERGED: red checks: ${name}`);
        },
      );

      it('merges two full green runs on one commit', () => {
        github([green, green]);
        expect(merge()).toContain('merged: true');
      });

      // The changed specs, once whole and now in two halves (#1567): which set is full goes by the
      // commit's own ci.yml.
      describe('and the changed specs’ halves', () => {
        const whole: Runs = {
          ...Object.fromEntries(
            Object.entries(green).filter(([n]) => !n.startsWith('browser (changed specs')),
          ),
          'browser (changed specs)': 'success',
        };
        const judge = (next: string) => {
          sha = next;
          verdict(sha);
        };
        /** A branch from before the halves, and dev as it was then. */
        const before = () => {
          git('checkout', '-q', 'dev');
          commit(CI, workflow(then));
          git('checkout', '-qB', 'feature');
          judge(commit('docs/a.md', 'from before\n'));
        };
        const unfit = `NOT MERGED: ${CI} of `;
        const unrun = "NOT MERGED: the full checks didn't run: browser (changed specs ";

        it.each(['1 of 2', '2 of 2'])('refuses a run with half %s missing', (half) => {
          github(without(`browser (changed specs ${half})`));
          refused(`${unrun}${half}) (missing)`);
        });

        it('refuses a red half, and a skipped one', () => {
          github({ ...green, 'browser (changed specs 2 of 2)': 'failure' });
          refused('NOT MERGED: red checks: browser (changed specs 2 of 2)');
          github({ ...green, 'browser (changed specs 1 of 2)': 'skipped' });
          refused(`${unrun}1 of 2) (skipped)`);
        });

        it('refuses a draft’s three parts offered as a full run', () => {
          const full = Object.entries(green).filter(([n]) => !n.includes('changed specs'));
          const thirds = Object.entries(draftRun).filter(([n]) => n.includes('changed specs'));
          github(Object.fromEntries([...full, ...thirds]));
          refused(`${unrun}1 of 2) (missing)`);
          expect(merge()).toContain('browser (changed specs 1 of 3) (from another split)');
        });

        // dev before the change: its own pull requests, one that edits ci.yml included.
        it.each(['docs/b.md', CI])('merges it whole while dev has it whole (%s edited)', (path) => {
          before();
          judge(commit(path, `${workflow(then)}# edited\n`));
          github(whole);
          expect(merge()).toContain('merged: true');
        });

        it('takes a pull request that makes the halves on a dev without, with both only', () => {
          before();
          judge(commit(CI, real));
          github(whole);
          refused('browser (changed specs 2 of 2) (missing)');
          github(without('browser (changed specs 1 of 2)'));
          refused(`${unrun}1 of 2) (missing)`);
          github(green);
          expect(merge()).toContain('merged: true');
        });

        /** The halves merged into dev after the branch's run. */
        const dev = () => onBase(CI, real);

        it('tests the two together for a whole run once dev makes the halves', () => {
          before();
          dev();
          answer('own', {
            workflow_runs: [{ path: CI, created_at: '2000-01-01T00:00:00Z' }],
          });
          github(whole);
          const said = merge();
          expect(said).toContain('testing the two together');
          expect(said).toContain('merged: true');
        });

        it('refuses a whole run on a commit whose ci.yml makes the halves', () => {
          github(whole);
          refused(
            "NOT MERGED: the full checks didn't run: browser (changed specs 1 of 2) (missing)",
          );
          expect(merge()).toContain('browser (changed specs) (from another split)');
        });

        it('refuses a pull request that puts its own ci.yml back to whole', () => {
          judge(commit(CI, workflow(then)));
          github(whole);
          refused(unfit);
        });

        it('refuses a commit from before whose branch edited ci.yml, once dev makes halves', () => {
          before();
          judge(commit(CI, `${workflow(then)}# edited\n`));
          dev();
          github(whole);
          refused(unfit);
        });

        it.each([
          ['four parts', split(4), []],
          ['one part missing', [...split(8).slice(1), ...specs(2)], specs(3)],
          ['one half only', [...then, 'changed specs 1 of 2'], specs(3)],
          ['three on a full run', [...then, ...specs(3)], specs(3)],
          ['two on a draft', [...then, ...specs(2)], specs(2)],
          ['one of a draft\u2019s three missing', [...then, ...specs(2)], specs(3).slice(1)],
          ['none', [], []],
        ])('refuses a ci.yml with %s, even one dev has too', (_, parts, draft) => {
          git('checkout', '-q', 'dev');
          commit(CI, workflow(parts, draft));
          git('checkout', '-qB', 'feature');
          judge(commit('docs/a.md', 'again\n'));
          github(green);
          refused(unfit);
        });

        it('refuses a commit with no ci.yml to read', () => {
          git('rm', '-q', CI);
          git('commit', '-qm', 'gone');
          judge(git('rev-parse', 'HEAD'));
          refused(`NOT MERGED: couldn't read ${CI}`);
        });

        it('refuses both splits in one run', () => {
          github({ ...green, 'browser (changed specs)': 'success' });
          refused('browser (changed specs) (from another split)');
          before();
          github({ ...whole, 'browser (changed specs 1 of 2)': 'success' });
          refused('browser (changed specs) (from another split)');
        });

        it('refuses a commit from before with its changed specs not run', () => {
          before();
          github({ ...whole, 'browser (changed specs)': 'skipped' });
          refused("NOT MERGED: the full checks didn't run: browser (changed specs) (skipped)");
        });

        it('merges a commit from before on its whole run', () => {
          before();
          github(whole);
          expect(merge()).toContain('merged: true');
        });

        // Its run tested the merge with today's dev, so it made the halves.
        it('holds a commit from before to both halves when its run made either', () => {
          before();
          github(without('browser (changed specs 2 of 2)'));
          refused('browser (changed specs 2 of 2) (missing)');
          github(green);
          expect(merge()).toContain('merged: true');
        });
      });

      // Only a clear `false` goes on.
      it.each(['true', 'null', ''])('refuses a draft pull request at once (“%s”)', (draft) => {
        put('.git/gh-calls.draft', `${draft}\n`);
        refused('NOT MERGED: #1 is a draft');
        expect(readFileSync(calls, 'utf8')).not.toContain('check-runs');
      });
    });

    it.each([
      [
        'the last one is green',
        [
          ['success', 'success'],
          ['failure', 'failure'],
        ],
      ],
      ['none has run yet', []],
      ['one is still running after a green one', [[null], ['success', 'success']]],
      ['a cancelled one follows a green one', [['cancelled'], ['success', 'success']]],
      ['a red one was re-run and is green', [['success', 'success', { first: 'failure' }]]],
    ] as const)('merges when %s', (_, runs) => {
      verdict(sha);
      checkpoints(...(runs as unknown as Run[]));
      expect(merge()).toContain('merged: true');
      expect(readFileSync(calls, 'utf8')).toContain('actions/runs?branch=dev&event=push');
    });

    it.each([
      [
        'the last one is red',
        [
          ['failure', 'failure'],
          ['success', 'success'],
        ],
      ],
      ['one is still running after a red one', [[null], ['failure', 'failure']]],
      ['a cancelled one follows a red one', [['cancelled'], ['failure', 'failure']]],
      ['the last one never started its jobs', [['startup_failure'], ['success', 'success']]],
      [
        'a red one is being re-run',
        [
          [null, undefined, { first: 'failure' }],
          ['success', 'success'],
        ],
      ],
      [
        'one was cancelled by hand after a job failed',
        [
          ['cancelled', undefined, { check: 'failure' }],
          ['success', 'success'],
        ],
      ],
      [
        'the re-run of a red one was cancelled',
        [
          ['cancelled', undefined, { first: 'failure' }],
          ['success', 'success'],
        ],
      ],
    ] as const)('refuses when %s, unless the text says it fixes dev', (_, runs) => {
      verdict(sha);
      checkpoints(...(runs as unknown as Run[]));
      expect(merge()).toContain('NOT MERGED: the checkpoint on dev is red');
      expect(merge()).toContain('see docs/process/CI.md');
      expect(merged()).toBe(false);
      says('Why.\r\nThis is no line that Fixes dev: it');
      expect(merge()).toContain('NOT MERGED: the checkpoint on dev is red');
      says('Why.\r\nFixes dev: the two tests\r\n');
      expect(merge()).toContain('merged: true');
    });

    it('reads a page of 100 checks, and never takes a longer list for green', () => {
      verdict(sha);
      const check_runs = Array.from({ length: 100 }, (_, i) => ({
        name: i ? `job ${i}` : 'all checks',
        conclusion: 'success',
        status: 'completed',
      }));
      put('.git/gh-calls.1', JSON.stringify({ total_count: 101, check_runs }));
      expect(merge()).toContain(`NOT MERGED: ${sha} has 101 checks`);
      expect(merged()).toBe(false);
      expect(readFileSync(calls, 'utf8')).toContain('check-runs?per_page=100');
    });

    it.each(['pull', 'runs', 'jobs-1'])('never takes an unreadable %s for green', (name) => {
      verdict(sha);
      checkpoints(['success', 'success']);
      for (const text of ['not json', '', null]) {
        if (text === null) rmSync(`${calls}.${name}`);
        else put(`.git/gh-calls.${name}`, text);
        expect(merge(), String(text)).toContain('NOT MERGED: couldn');
        expect(merged()).toBe(false);
      }
    });

    describe('while a release’s notes are open (#1596)', () => {
      const NOTES = 'b'.repeat(40);
      const MORE = 'c'.repeat(40);
      const FORK = 'd'.repeat(40);
      // As GitHub: the base64 comes in lines of 60.
      const version = (at: string, v: string) => {
        const text = JSON.stringify({ name: 'a name long enough for a second line', version: v });
        const content = Buffer.from(text).toString('base64').replace(/.{60}/g, '$&\n');
        answer(`pkg-${at}`, { content });
      };
      type Head = { sha: string; repo: { full_name: string } | null };
      type Open = { number: number; body?: string | null; head: Head };
      const open = (...list: Open[]) => answer('open', list as unknown as object);
      const notes = (body: string | null = null, number = 2, at = NOTES): Open => ({
        number,
        body,
        head: { sha: at, repo: { full_name: 'Adamzvulun/Liron' } },
      });
      const from = (full_name: string | null): Open => ({
        ...notes(),
        head: { sha: NOTES, repo: full_name === null ? null : { full_name } },
      });
      const log = () => readFileSync(calls, 'utf8');
      /** The piece under test: these files, on top of a dev that has version 2.1.0. */
      const piece = (...paths: string[]) => {
        for (const path of paths) sha = commit(path);
        git('update-ref', 'refs/heads/feature', sha);
        verdict(sha);
        verdict(sha, 'tester');
      };
      const merges = () => {
        expect(merge()).toContain('merged: true');
      };
      const waits = (says = 'NOT MERGED: #1 waits for #2, the open notes of release 2.2.0') => {
        expect(merge()).toContain(says);
        expect(merged()).toBe(false);
      };

      beforeEach(() => {
        onBase('package.json', '{"version":"2.1.0"}');
        mergeBase();
        sha = git('rev-parse', 'HEAD');
        answer('own', { workflow_runs: [] });
        answer('events', [] as unknown as object);
        answer('compare', { merge_base_commit: { sha: FORK } });
        version(FORK, '2.1.0');
        version(NOTES, '2.2.0');
        version(MORE, '3.0.0');
        open(notes());
      });

      it('refuses a piece for players before any wait or place', () => {
        piece('src/core/logic.ts');
        waits();
        expect(merge()).toContain('Lands before: #1');
        expect(log()).not.toContain('check-runs');
        expect(log()).not.toContain('places');
        open();
        merges();
      });

      it('lets through a piece of docs, tools and tests only, and asks nothing', () => {
        // The fixture keeps git off scripts/, where its own copies are.
        put('scripts/new.sh', 'x');
        git('add', '-f', 'scripts/new.sh');
        piece(
          'docs/b.md',
          '.claude/skills/x.md',
          '.github/x.yml',
          'tests/x.ts',
          'src/core/a.test.ts',
          'src/core/A.test.tsx',
        );
        merges();
        expect(log()).not.toContain('state=open');
      });

      it.each(['src/core/logic.ts', 'public/a.test.ts', 'docs.md', 'a b"é.txt', 'vercel.json'])(
        'refuses docs mixed with %s',
        (path) => {
          piece('docs/b.md', path);
          waits();
        },
      );

      it('counts a renamed file by both its names', () => {
        onBase('src/old.ts', 'moved\n');
        mergeBase();
        mkdirSync(join(repo, 'docs'), { recursive: true });
        git('mv', 'src/old.ts', 'docs/old.ts');
        git('commit', '-qm', 'move');
        sha = git('rev-parse', 'HEAD');
        piece();
        waits();
      });

      it.each(['Lands before: #1', 'Why.\r\nLands before: #7, #1\r\n', 'Lands before: #10, #1.'])(
        'merges when the notes say “%s”',
        (body) => {
          piece('src/core/logic.ts');
          open(notes(body));
          merges();
        },
      );

      it.each([
        'Lands before: #10, #12',
        'Lands before: 1',
        'It Lands before: #1',
        'Lands before:\n#1',
        null,
      ])('still waits when the notes say “%s”', (body) => {
        piece('src/core/logic.ts');
        open(notes(body));
        waits();
      });

      it('merges the notes themselves, last', () => {
        piece('package.json');
        open(notes(null, 1, sha));
        merges();
      });

      it('takes a change of package.json that keeps the version for no notes', () => {
        piece('src/core/logic.ts');
        version(NOTES, '2.1.0');
        merges();
      });

      it('takes a branch from before the last release for no notes', () => {
        piece('src/core/logic.ts');
        version(FORK, '2.2.0');
        merges();
      });

      it('needs both of two notes to name it', () => {
        piece('src/core/logic.ts');
        open(notes('Lands before: #1'), notes(null, 3, MORE));
        waits('waits for #3, the open notes of release 3.0.0');
        open(notes(), notes('Lands before: #1', 3, MORE));
        waits();
        open(notes('Lands before: #1'), notes('Lands before: #1', 3, MORE));
        merges();
      });

      it('lets “Fixes dev:” through only while dev is red', () => {
        piece('src/core/logic.ts');
        says('Why.\nFixes dev: the race');
        waits();
        checkpoints(['success', 'success']);
        waits();
        checkpoints(['failure', 'failure']);
        merges();
        github(green);
        says('This says nothing of it');
        waits();
      });

      it('leaves a base other than dev alone', () => {
        piece('src/core/logic.ts');
        git('branch', 'main', 'dev');
        const gh = join(repo, '.git', 'bin', 'gh');
        writeFileSync(gh, readFileSync(gh, 'utf8').replace('echo dev ;;', 'echo main ;;'));
        merges();
        expect(log()).not.toContain('state=open');
      });

      it('catches notes that open during the wait, right before the merge', () => {
        piece('src/core/logic.ts');
        open();
        // The wait for a place, for the test of the two: dev has moved.
        onBase('docs/other.md');
        answer('opened', [notes()] as unknown as object);
        put('.git/waited', `cp "${calls}.opened" "${calls}.open"\n`);
        const said = merge();
        expect(said).toContain('testing the two together');
        expect(said).toContain('NOT MERGED: #1 waits for #2');
        expect(merged()).toBe(false);
      });

      it('tests the two together when dev moves during the last look at the notes', () => {
        piece('src/core/logic.ts');
        open();
        put('.git/gh-calls.moves-open', '2');
        const said = merge();
        expect(said).toContain('testing the two together');
        expect(said).toContain('merged: true');
        expect(readFileSync(`${calls}.pushed`, 'utf8')).toContain(
          `${git('rev-parse', 'dev')} ${sha}`,
        );
      });

      it.each(['someone/Liron', null])('is not held by the notes of a fork (%s)', (name) => {
        piece('src/core/logic.ts');
        open(from(name));
        merges();
        // Nor by one whose package.json can't be read.
        put(`.git/gh-calls.pkg-${NOTES}`, 'not json');
        merges();
      });

      it('knows its own repo in any letter case', () => {
        piece('src/core/logic.ts');
        open(from('adamzvulun/LIRON'));
        waits();
      });

      it.each(['open', `pkg-${NOTES}`, `pkg-${FORK}`, 'compare'])(
        'refuses on an unreadable %s',
        (name) => {
          piece('src/core/logic.ts');
          for (const text of ['not json', '', '{}', null]) {
            // No file for the list means none open.
            if (name === 'open' && text === null) continue;
            if (text === null) rmSync(`${calls}.${name}`);
            else put(`.git/gh-calls.${name}`, text);
            waits('NOT MERGED: couldn');
          }
        },
      );

      it('refuses a list that may be cut off', () => {
        piece('src/core/logic.ts');
        // Forks count: the page is full whoever opened them.
        open(...Array.from({ length: 100 }, (_, i) => ({ ...from('a/fork'), number: i + 2 })));
        waits("NOT MERGED: couldn't read the open pull requests");
      });

      it.each(['package.json on dev', 'the text'])('refuses on an unreadable %s', (what) => {
        piece('src/core/logic.ts');
        if (what === 'the text') put('.git/gh-calls.pull', 'not json');
        else {
          onBase('package.json', 'not json');
          mergeBase();
          sha = git('rev-parse', 'HEAD');
          piece();
        }
        waits('NOT MERGED: couldn');
      });
    });

    describe('when dev has moved since the green run (#1236)', () => {
      const BEFORE = '2000-01-01T00:00:00Z';
      const AFTER = '2100-01-01T00:00:00Z';
      const ran = (created_at: string) =>
        answer('own', { workflow_runs: [{ path: '.github/workflows/ci.yml', created_at }] });
      const read = (name: string) =>
        existsSync(`${calls}.${name}`) ? readFileSync(`${calls}.${name}`, 'utf8') : '';
      const pushed = () => read('pushed').split('\n').filter(Boolean);
      const branches = () => git('for-each-ref', '--format=%(refname:short)', 'refs/heads/claude');
      const run = (status: string, conclusion: string | null) =>
        answer('premerge', {
          workflow_runs: [{ id: 7, path: '.github/workflows/premerge.yml', status, conclusion }],
        });
      /** Another piece, merged into dev after this one's run. */
      const other = (path: string) => {
        onBase(path);
        ran(BEFORE);
      };
      const event = (name: string, created_at: string) =>
        answer('events', [{ event: name, created_at }] as unknown as object);
      beforeEach(() => {
        verdict(sha);
        event('labeled', AFTER);
      });

      it('refuses the second of two pieces that pass alone and fail together', () => {
        other('tests/rule.test.ts');
        answer('jobs-7', {
          jobs: [
            { id: 54, name: 'merge / races', conclusion: 'success' },
            { id: 55, name: 'merge / check', conclusion: 'failure' },
          ],
        });
        answer('notes', [
          { annotation_level: 'failure', path: '.github', start_line: 1, message: 'exit code 1' },
          {
            annotation_level: 'failure',
            path: 'tests/rule.test.ts',
            start_line: 3,
            title: 'every picture is small',
          },
          // One with no title, as `::error file=…::message` makes: empty or null.
          ...['', null].map((title, i) => ({
            annotation_level: 'failure',
            path: 'scripts/first-load.ts',
            start_line: i + 1,
            title,
            message: `over by ${i + 1} kB`,
          })),
        ] as unknown as object);
        const said = merge();
        expect(said).toContain('NOT MERGED: dev and #1 disagree');
        expect(said).toContain('  tests/rule.test.ts:3 every picture is small\n');
        expect(said).toContain('  scripts/first-load.ts:1 over by 1 kB\n');
        expect(said).toContain('  scripts/first-load.ts:2 over by 2 kB\n');
        expect(said).not.toContain('exit code 1');
        expect(said).toContain('actions/runs/7');
        expect(merged()).toBe(false);
        expect(read('pushed')).toContain(`${git('rev-parse', 'dev')} ${sha}`);
        expect(branches()).toBe('');
        // The pull request that repairs dev is held to the same.
        says('Fixes dev: the picture');
        expect(merge()).toContain('disagree');
        expect(merged()).toBe(false);
      });

      it('merges when the two pass together, with no commit on the branch', () => {
        other('docs/base.md');
        expect(merge()).toContain('merged: true');
        expect(pushed()).toEqual([expect.stringContaining(`${git('rev-parse', 'dev')} ${sha}`)]);
        expect(git('rev-parse', 'feature')).toBe(sha);
        expect(branches()).toBe('');
      });

      it('pushes and waits for nothing when its own run had dev as it is', () => {
        expect(merge()).toContain('merged: true');
        expect(readFileSync(calls, 'utf8')).not.toContain('head_sha=');
        onBase('tests/rule.test.ts');
        ran(AFTER);
        expect(merge()).toContain('merged: true');
        expect(pushed()).toEqual([]);
      });

      it('counts dev as moved when no run of its own is listed', () => {
        onBase('docs/base.md');
        answer('own', { workflow_runs: [] });
        expect(merge()).toContain('merged: true');
        expect(pushed()).toHaveLength(1);
      });

      it('goes by the first of its own runs', () => {
        onBase('docs/base.md');
        const path = '.github/workflows/ci.yml';
        answer('own', {
          workflow_runs: [AFTER, BEFORE].map((created_at) => ({ path, created_at })),
        });
        expect(merge()).toContain('merged: true');
        expect(pushed()).toHaveLength(1);
      });

      it.each([
        [30, 1],
        [90, 0],
      ])('takes a run made %i s after dev’s tip for %i test of the merge', (later, tests) => {
        onBase('docs/base.md');
        const at = Number(git('log', '-1', '--format=%ct', 'dev')) + later;
        ran(new Date(at * 1000).toISOString().replace('.000Z', 'Z'));
        expect(merge()).toContain('merged: true');
        expect(pushed()).toHaveLength(tests);
      });

      it.each([
        ['base_ref_changed', AFTER, 1],
        ['automatic_base_change_succeeded', AFTER, 1],
        ['base_ref_changed', '2049-12-31T23:59:59Z', 0],
        ['base_ref_changed', '2050-01-01T00:00:00Z', 1],
      ])('counts %s at %s, its run made in 2050, as %i move', (name, at, moves) => {
        onBase('docs/base.md');
        ran('2050-01-01T00:00:00Z');
        event(name, at);
        expect(merge()).toContain('merged: true');
        expect(pushed()).toHaveLength(moves);
      });

      it('never merges when the pull request’s events can’t be read', () => {
        onBase('docs/base.md');
        ran(AFTER);
        for (const text of ['not json', '']) {
          put('.git/gh-calls.events', text);
          expect(merge(), text).toContain("NOT MERGED: couldn't read the events of #1");
          expect(merged()).toBe(false);
        }
      });

      it.each([
        ['one failed read', 'f'],
        ['four in a row, twice', 'ffffqffff'],
      ])('waits out %s of the run', (_, reads) => {
        other('docs/base.md');
        put('.git/gh-calls.reads', reads);
        expect(merge()).toContain('merged: true');
      });

      it('refuses after five failed reads of the run in a row', () => {
        other('docs/base.md');
        put('.git/gh-calls.reads', 'fffff');
        expect(merge()).toContain("NOT MERGED: couldn't read the run on ");
        expect(merged()).toBe(false);
      });

      it('asks for the verdicts again after the wait', () => {
        other('docs/base.md');
        put('.git/gh-calls.late', 'CHANGES NEEDED\n');
        put('.git/gh-calls.late-sha', sha);
        const said = merge();
        expect(said).toContain('testing the two together');
        expect(said).toContain('NOT MERGED: the reviewer asked for changes');
        expect(merged()).toBe(false);
      });

      it.each([BEFORE, AFTER])('tests again when dev moves during the merge (%s)', (made) => {
        onBase('docs/base.md');
        ran(made);
        put('.git/gh-calls.moves', '1');
        expect(merge()).toContain('merged: true');
        expect(pushed()).toHaveLength(made === BEFORE ? 2 : 1);
        expect(pushed().at(-1)).toContain(`${git('rev-parse', 'dev')} ${sha}`);
      });

      it('gives up when dev has moved after each of 3 runs', () => {
        other('docs/base.md');
        put('.git/gh-calls.moves', '9');
        expect(merge()).toContain('NOT MERGED: dev moved again after each of 3 runs');
        expect(pushed()).toHaveLength(3);
        expect(merged()).toBe(false);
      });

      it.each([
        ['queued', null, 'NOT MERGED: after 30 minutes', 180],
        ['completed', 'cancelled', "ended 'cancelled'", 1],
        ['completed', 'skipped', "ended 'skipped'", 1],
      ])(
        'never merges on a run that is %s: %s',
        (status, conclusion, said, polls) => {
          other('docs/base.md');
          run(status, conclusion);
          expect(merge()).toContain(said);
          expect(readFileSync(calls, 'utf8').match(/head_sha=\w+&event=push/g)).toHaveLength(polls);
          expect(merged()).toBe(false);
          // 180 polls of real processes.
        },
        30_000,
      );

      it('gives up on a run that never appears', () => {
        other('docs/base.md');
        answer('premerge', { workflow_runs: [] });
        expect(merge()).toMatch(
          /NOT MERGED: no run started on claude\/premerge-1 .*; merge dev into the branch/,
        );
        expect(merged()).toBe(false);
      });

      it.each(['own', 'premerge'])('never takes an unreadable %s run for green', (name) => {
        other('docs/base.md');
        for (const text of ['not json', '']) {
          put(`.git/gh-calls.${name}`, text);
          expect(merge(), text).toContain('NOT MERGED: couldn');
          expect(merged()).toBe(false);
        }
      });

      it('refuses when the two can’t be merged', () => {
        // Its own text: the piece's, made the same second, would be the very same commit.
        onBase('docs/a.md', 'theirs\n');
        ran(BEFORE);
        expect(merge()).toContain("NOT MERGED: couldn't merge");
        expect(merged()).toBe(false);
      });

      it('takes a place only for the test of the two, and tests what dev is after the wait', () => {
        ran(AFTER);
        expect(merge()).toContain('merged: true');
        expect(readFileSync(calls, 'utf8')).not.toContain('places');
        other('docs/base.md');
        const tree = join(repo, '.git', 'late');
        git('worktree', 'add', '-q', '--detach', tree, 'dev');
        // Once: dev gets one more commit while the piece stands in line.
        put(
          '.git/waited',
          `rm "${join(repo, '.git', 'waited')}"
git -C "${tree}" commit -qm while-waiting --allow-empty && git -C "${tree}" update-ref refs/heads/dev HEAD`,
        );
        expect(merge()).toContain('merged: true');
        const log = readFileSync(calls, 'utf8');
        expect(log.match(/^places take 1 merge$/gm)).toHaveLength(1);
        expect(log.indexOf('places take')).toBeLessThan(log.search(/head_sha=\w+&event=push/));
        expect(git('log', '-1', '--format=%s', 'dev')).toBe('while-waiting');
        expect(pushed()).toEqual([expect.stringContaining(`${git('rev-parse', 'dev')} ${sha}`)]);
      });

      it('refuses when the merge can’t be pushed', () => {
        other('docs/base.md');
        put('.git/hooks/pre-receive', '#!/bin/sh\nexit 1\n');
        chmodSync(join(repo, '.git', 'hooks', 'pre-receive'), 0o755);
        expect(merge()).toContain("NOT MERGED: couldn't push claude/premerge-1");
        expect(merged()).toBe(false);
      });
    });
  });
});
