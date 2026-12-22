import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The main session's guard (.claude/hooks/lead-guard.sh, PreToolUse): exit 2 blocks the call.
const hook = join(import.meta.dirname, '..', '.claude', 'hooks', 'lead-guard.sh');
let tmp: string;
let repo: string; // a stand-in Waymark checkout
let other: string; // a git checkout that isn't Waymark

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'lead-'));
  repo = join(tmp, 'repo');
  other = join(tmp, 'other');
  for (const dir of [repo, other]) {
    mkdirSync(join(dir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'docs'));
    execFileSync('git', ['init', '-q', dir]);
  }
  mkdirSync(join(repo, '.claude', 'hooks'), { recursive: true });
  copyFileSync(hook, join(repo, '.claude', 'hooks', 'lead-guard.sh'));
  chmodSync(join(repo, '.claude', 'hooks', 'lead-guard.sh'), 0o755);
  symlinkSync(join(repo, 'src'), join(repo, 'docs', 'link'));
  writeFileSync(join(repo, 'src', 'a.ts'), '');
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const guard = (input: string, from?: string) =>
  spawnSync(hook, [], { input, encoding: 'utf8', cwd: from });
const call = (tool_name: string, tool_input: object, agent_type?: string) =>
  guard(JSON.stringify({ tool_name, tool_input, agent_type, cwd: repo })).status;
const write = (path: string, agent?: string) => call('Write', { file_path: path }, agent);
const bash = (command: string, agent?: string) => call('Bash', { command }, agent);

describe('lead guard: edits', () => {
  it('lets the main session write docs, team files and root Markdown', () => {
    for (const path of [
      'docs/process/STATUS.md',
      'docs/new/deep/x.md',
      '.claude/CLAUDE.md',
      '.claude/hooks/x.sh',
      '.github/README.md',
      'README.md',
    ])
      expect(write(join(repo, path)), path).toBe(0);
  });

  it('refuses app code, however the path is spelled', () => {
    for (const path of [
      'src/a.ts',
      'api/x.ts',
      'package.json',
      '.github/workflows/ci.yml',
      'content/README.md',
      'docs/../src/x.ts',
      'docs/link/x.ts',
    ])
      expect(write(`${repo}/${path}`), path).toBe(2);
    expect(write('src/relative.ts')).toBe(2);
    for (const tool of ['Edit', 'MultiEdit'])
      expect(call(tool, { file_path: join(repo, 'src/x.ts') }), tool).toBe(2);
    expect(call('NotebookEdit', { notebook_path: join(repo, 'src/x.ipynb') })).toBe(2);
    expect(call('Write', {})).toBe(2);
    const refusal = guard(
      JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(repo, 'src/x') } }),
    );
    expect(refusal.stderr).toContain('builder');
  });

  it('leaves subagents and other folders alone', () => {
    expect(write(join(repo, 'src/x.ts'), 'builder')).toBe(0);
    expect(bash('rm -rf src', 'builder')).toBe(0);
    expect(write(join(other, 'src/x.ts'))).toBe(0);
    expect(write(join(tmp, 'scratch/src/x.ts'))).toBe(0);
  });
});

describe('lead guard: Bash', () => {
  it.each([
    'echo x > src/a.ts',
    'echo x >src/a.ts',
    'cat a >> api/b.ts',
    'echo x 1> src/a',
    'npm test 2> tests/log',
    'echo x &> src/a',
    'echo x >| src/a',
    "cat > src/a.ts <<'EOF'\nx\nEOF",
    'echo x | tee -a content/a.json',
    "sed -i 's/a/b/' src/a.ts",
    'sed -Ei -e s/a/b/ docs/x.md src/a.ts',
    "sed --in-place 's/a/b/' package.json",
    "perl -pi -e 's/a/b/' supabase/a.sql",
    'cp /tmp/x src/a.ts',
    'cp -t public /tmp/a /tmp/b',
    'mv src/a.ts /tmp/a.ts',
    'rm -rf scripts/old',
    'rm index.html',
    'cd src && rm a.ts',
    'ls; sudo rm art/x.svg',
    'git status\nrm tests/a.test.ts',
    'echo "a b" > "src/a b.ts"',
  ])('refuses: %s', (command) => {
    expect(bash(command)).toBe(2);
  });

  it.each([
    'cat src/a.ts',
    'grep -rn "x > y" src',
    "rg '>' src/ 2>/dev/null",
    'ls src tests 2>&1 | head -5',
    'echo done >&2',
    'sed -n 1,20p src/a.ts',
    "sed 's/a/b/' src/a.ts",
    'perl -ne print src/a.ts',
    'git add src/a.ts && git commit -m "rm src/a.ts > x"',
    'git checkout origin/dev -- src tests',
    'git merge origin/dev',
    'git rm src/a.ts',
    'git mv src/a.ts src/b.ts',
    'git commit -m "$(cat <<\'EOF\'\nSay "no\n> src/a.ts\nrm src\nEOF\n)"',
    "cat > docs/x.md <<'EOF'\nrm -rf src\necho > src/a\nEOF",
    'npm install && npm run build',
    'npx prettier --write src/a.ts',
    'node scripts/x.mjs > /tmp/src-tests-package.json',
    'npx vitest run tests/a.test.ts > /tmp/out.log 2>&1',
    'cp src/a.ts /tmp/a.ts',
    'rm /tmp/api-content.txt',
    'cd /tmp && rm -rf src',
    'echo x > "$OUT/src/a"',
    'diff <(cat src/a) <(cat src/b)',
    'ls # > src/a',
    'echo x > docs/a.md',
    'rm -rf graphify-out dist',
    "perl -Mstrict -ne 'print' src/a.ts",
    'perl -MList::Util -Ilib -e 1 src/a.ts',
    'cat .git/waymark-verdicts/x',
  ])('allows: %s', (command) => {
    expect(bash(command)).toBe(0);
  });

  it('judges the target by its checkout, following cd', () => {
    expect(bash(`cd ${other} && rm -rf src`)).toBe(0);
    expect(bash(`cp a ${repo}/src/a`)).toBe(2);
  });
});

describe('lead guard: merging only through the script', () => {
  it.each([
    'gh pr merge 5 --squash',
    'gh -R o/r pr merge 5',
    'gh pr -R o/r merge 5',
    'gh api -X PUT repos/o/r/pulls/5/merge',
    'gh api repos/o/r/pulls/5/merge -X PUT',
    'gh api --method PUT /repos/o/r/pulls/5/merge -f sha=abc',
    'gh api --method=put "repos/o/r/pulls/$pr/merge"',
    'gh api -XPUT repos/o/r/pulls/5/ccr/auto_merge',
    'gh api -f base=dev -f head=x repos/o/r/merges',
    'gh api -X POST repos/o/r/merges',
    "gh api graphql -f query='mutation{mergePullRequest(input:{}){x}}'",
    'timeout 60 gh pr merge 5',
    'cd /tmp && GH_TOKEN=x gh pr merge 5',
    'echo $(gh pr merge 5)',
    'git push origin dev',
    'git push -u origin HEAD:dev',
    'git push origin HEAD:refs/heads/main',
    'git push origin +feature:main',
    'git push --force origin main',
    'git -C /tmp push origin dev',
    'git push origin --delete dev',
    'git push --all origin',
  ])('refuses the lead and every subagent: %s', (command) => {
    for (const agent of [undefined, 'builder']) {
      const out = guard(
        JSON.stringify({
          tool_name: 'Bash',
          tool_input: { command },
          agent_type: agent,
          cwd: repo,
        }),
      );
      expect(out.status, agent ?? 'lead').toBe(2);
      expect(out.stderr).toContain('scripts/merge-when-green.sh');
    }
  });

  it.each([
    'scripts/merge-when-green.sh 5 abc squash "gh pr merge"',
    'git commit -m "gh pr merge; git push origin dev"',
    'grep -rn "gh pr merge" docs',
    'gh api repos/o/r/pulls/5/merge',
    'gh api repos/o/r/pulls/5',
    'gh api -X PUT repos/o/r/pulls/5/update-branch',
    'gh api -f title=x repos/o/r/pulls',
    'gh api repos/o/r/issues/1/comments -f body="the guard refuses mergePullRequest"',
    'gh pr view 5',
    'git push -u origin claude/dev-tools',
    'git push origin dev:claude/copy',
    'git push -o ci.skip origin claude/x',
    'git merge origin/dev',
    'git fetch origin dev',
    'git log origin/main',
  ])('allows: %s', (command) => {
    expect(bash(command, 'builder')).toBe(0);
    expect(bash(command)).toBe(0);
  });

  it('knows which branch a push without a target would send', () => {
    for (const [branch, status] of [
      ['dev', 2],
      ['main', 2],
      ['claude/x', 0],
    ] as const) {
      execFileSync('git', ['-C', other, 'symbolic-ref', 'HEAD', `refs/heads/${branch}`]);
      for (const command of ['git push', 'git push origin', 'git push origin HEAD'])
        expect(bash(`cd ${other} && ${command}`), `${command} on ${branch}`).toBe(status);
    }
  });

  it('lets a push pass when it can’t tell the directory, even from a checkout on dev', () => {
    execFileSync('git', ['-C', repo, 'symbolic-ref', 'HEAD', 'refs/heads/dev']);
    expect(bash('git push -u origin HEAD')).toBe(2);
    for (const command of [
      'cd "$WT" && git push -u origin HEAD',
      'cd ~/x && git push',
      'git -C "$WT" push origin HEAD',
      'git -C ~/x push',
    ]) {
      // The hook itself runs in a checkout on dev too: that branch mustn't stand in.
      const input = { tool_name: 'Bash', tool_input: { command }, cwd: repo };
      expect(guard(JSON.stringify(input), repo).status, command).toBe(0);
    }
    expect(bash('cd "$WT" && git push origin dev')).toBe(2);
  });

  it('refuses the merge tools', () => {
    for (const tool of ['mcp__github__merge_pull_request', 'mcp__x__enable_pr_auto_merge'])
      for (const agent of [undefined, 'builder']) expect(call(tool, {}, agent), tool).toBe(2);
    expect(guard('{"tool_name":"mcp__github__merge_pull_request", broken').status).toBe(2);
    expect(call('mcp__github__get_pull_request', {})).toBe(0);
  });

  it('keeps the main session out of the verdicts', () => {
    const file = `${repo}/.git/waymark-verdicts/abc.reviewer`;
    expect(write(file)).toBe(2);
    for (const command of [
      `echo PASS > ${file}`,
      'echo PASS > "$common/waymark-verdicts/x"',
      'cd .git/waymark-verdicts && echo PASS > x',
      `cp /tmp/x ${file}`,
      `rm ${file}`,
    ])
      expect(bash(command), command).toBe(2);
  });
});

describe('lead guard: agents and unreadable calls', () => {
  it('refuses a stand-in agent', () => {
    for (const subagent_type of [undefined, '', 'general-purpose', 'claude', 'fork'])
      expect(call('Agent', { subagent_type }), String(subagent_type)).toBe(2);
    for (const subagent_type of ['builder', 'reviewer', 'tester', 'designer'])
      expect(call('Agent', { subagent_type }), subagent_type).toBe(0);
  });

  it('fails closed only for an unreadable edit', () => {
    expect(guard('{"tool_name":"Write", broken').status).toBe(2);
    expect(guard('{"tool_name":"Bash", broken').status).toBe(0);
    expect(guard('not json').status).toBe(0);
    expect(guard('').status).toBe(0);
  });
});
