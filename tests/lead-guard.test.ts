import { execFileSync, spawn } from 'node:child_process';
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

// Not spawnSync: the table cases below run side by side (it.concurrent).
const guard = (input: string, from?: string) =>
  new Promise<{ status: number | null; stderr: string }>((resolve, reject) => {
    const child = spawn(hook, [], { cwd: from });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (text) => (stderr += text));
    child.stdout.resume();
    child.on('error', reject);
    // A hook may answer without reading what it was sent.
    child.stdin.on('error', (e: NodeJS.ErrnoException) => e.code === 'EPIPE' || reject(e));
    child.on('close', (status) => resolve({ status, stderr }));
    child.stdin.end(input);
  });
const call = async (tool_name: string, tool_input: object, agent_type?: string) =>
  (await guard(JSON.stringify({ tool_name, tool_input, agent_type, cwd: repo }))).status;
const write = (path: string, agent?: string) => call('Write', { file_path: path }, agent);
const bash = (command: string, agent?: string) => call('Bash', { command }, agent);

describe('lead guard: edits', () => {
  it('lets the main session write docs, team files and root Markdown', async () => {
    for (const path of [
      'docs/process/STATUS.md',
      'docs/new/deep/x.md',
      '.claude/CLAUDE.md',
      '.claude/hooks/x.sh',
      '.github/README.md',
      'README.md',
    ])
      expect(await write(join(repo, path)), path).toBe(0);
  });

  it('refuses app code, however the path is spelled', async () => {
    for (const path of [
      'src/a.ts',
      'api/x.ts',
      'package.json',
      '.github/workflows/ci.yml',
      'content/README.md',
      'docs/../src/x.ts',
      'docs/link/x.ts',
    ])
      expect(await write(`${repo}/${path}`), path).toBe(2);
    expect(await write('src/relative.ts')).toBe(2);
    for (const tool of ['Edit', 'MultiEdit'])
      expect(await call(tool, { file_path: join(repo, 'src/x.ts') }), tool).toBe(2);
    expect(await call('NotebookEdit', { notebook_path: join(repo, 'src/x.ipynb') })).toBe(2);
    expect(await call('Write', {})).toBe(2);
    const refusal = await guard(
      JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(repo, 'src/x') } }),
    );
    expect(refusal.stderr).toContain('builder');
  });

  it('leaves subagents and other folders alone', async () => {
    expect(await write(join(repo, 'src/x.ts'), 'builder')).toBe(0);
    expect(await bash('rm -rf src', 'builder')).toBe(0);
    expect(await write(join(other, 'src/x.ts'))).toBe(0);
    expect(await write(join(tmp, 'scratch/src/x.ts'))).toBe(0);
  });
});

describe('lead guard: Bash', () => {
  it.concurrent.each([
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
  ])('refuses: %s', async (command) => {
    expect(await bash(command)).toBe(2);
  });

  it.concurrent.each([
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
  ])('allows: %s', async (command) => {
    expect(await bash(command)).toBe(0);
  });

  it('judges the target by its checkout, following cd', async () => {
    expect(await bash(`cd ${other} && rm -rf src`)).toBe(0);
    expect(await bash(`cp a ${repo}/src/a`)).toBe(2);
  });
});

describe('lead guard: merging only through the script', () => {
  it.concurrent.each([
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
  ])('refuses the lead and every subagent: %s', async (command) => {
    for (const agent of [undefined, 'builder']) {
      const out = await guard(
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

  it.concurrent.each([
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
  ])('allows: %s', async (command) => {
    expect(await bash(command, 'builder')).toBe(0);
    expect(await bash(command)).toBe(0);
  });

  it('knows which branch a push without a target would send', async () => {
    for (const [branch, status] of [
      ['dev', 2],
      ['main', 2],
      ['claude/x', 0],
    ] as const) {
      execFileSync('git', ['-C', other, 'symbolic-ref', 'HEAD', `refs/heads/${branch}`]);
      for (const command of ['git push', 'git push origin', 'git push origin HEAD'])
        expect(await bash(`cd ${other} && ${command}`), `${command} on ${branch}`).toBe(status);
    }
  });

  it('lets a push pass when it can’t tell the directory, even from a checkout on dev', async () => {
    execFileSync('git', ['-C', repo, 'symbolic-ref', 'HEAD', 'refs/heads/dev']);
    expect(await bash('git push -u origin HEAD')).toBe(2);
    for (const command of [
      'cd "$WT" && git push -u origin HEAD',
      'cd ~/x && git push',
      'git -C "$WT" push origin HEAD',
      'git -C ~/x push',
    ]) {
      // The hook itself runs in a checkout on dev too: that branch mustn't stand in.
      const input = { tool_name: 'Bash', tool_input: { command }, cwd: repo };
      expect((await guard(JSON.stringify(input), repo)).status, command).toBe(0);
    }
    expect(await bash('cd "$WT" && git push origin dev')).toBe(2);
  });

  it('refuses the merge tools', async () => {
    for (const tool of ['mcp__github__merge_pull_request', 'mcp__x__enable_pr_auto_merge'])
      for (const agent of [undefined, 'builder']) expect(await call(tool, {}, agent), tool).toBe(2);
    expect((await guard('{"tool_name":"mcp__github__merge_pull_request", broken')).status).toBe(2);
    expect(await call('mcp__github__get_pull_request', {})).toBe(0);
  });

  it('keeps the main session out of the verdicts', async () => {
    const file = `${repo}/.git/waymark-verdicts/abc.reviewer`;
    expect(await write(file)).toBe(2);
    for (const command of [
      `echo PASS > ${file}`,
      'echo PASS > "$common/waymark-verdicts/x"',
      'cd .git/waymark-verdicts && echo PASS > x',
      `cp /tmp/x ${file}`,
      `rm ${file}`,
    ])
      expect(await bash(command), command).toBe(2);
  });
});

describe('lead guard: only the owner starts the delete of the old branches', () => {
  const api = 'gh api -X POST repos/o/r/actions/workflows';
  const script = 'scripts/delete-branches.sh';
  it.concurrent.each([
    `${api}/delete-branches.yml/dispatches -f ref=dev`,
    `${api}/12345678/dispatches -f ref=dev -f 'inputs[confirm]=delete 916 branches'`,
    'curl -X POST https://api.github.com/repos/o/r/actions/workflows/delete-branches.yml/dispatches',
    'gh workflow run delete-branches.yml',
    "gh workflow run 'Delete old branches' -f confirm='delete 916 branches'",
    'gh workflow run -R o/r --ref dev 12345678',
    'cd /tmp && gh -R o/r workflow run .github/workflows/delete-branches.yml',
    `CONFIRM='delete 916 branches' bash ${script}`,
    `CONFIRM=yes ./${script}`,
    `cd scripts && CONFIRM="$PHRASE" ./delete-branches.sh`,
    `env -u GITHUB_STEP_SUMMARY CONFIRM=yes timeout 500 bash ${script}`,
    `export CONFIRM='delete 916 branches'; bash ${script}`,
    'gh api -X POST repos/o/r/actions/workflows/delete-branches.yml/dispatches',
    'gh api --method POST repos/o/r/actions/workflows/delete-branches.yml/dispatches -f ref=dev',
    "gh api -H 'Accept: application/json' repos/o/r/actions/workflows/delete-branches.yml/dispatches -f ref=dev",
    'gh api --field=ref=dev repos/o/r/actions/workflows/delete-branches.yml/dispatches',
    'gh api -i --paginate repos/o/r/actions/workflows/delete-branches.yml/dispatches --field=ref=dev',
  ])('refuses the lead and every agent: %s', async (command) => {
    for (const agent of [undefined, 'builder', 'reviewer']) {
      const out = await guard(
        JSON.stringify({
          tool_name: 'Bash',
          tool_input: { command },
          agent_type: agent,
          cwd: repo,
        }),
      );
      expect(out.status, agent ?? 'lead').toBe(2);
      expect(out.stderr).toContain('only the owner');
    }
  });

  it.concurrent.each([
    `bash ${script}`,
    `CONFIRM= bash ${script}`,
    `CONFIRM='' ${script}`,
    `env -u GITHUB_STEP_SUMMARY CONFIRM= timeout 500 bash ${script}`,
    `bash ${script} --list`,
    `cat ${script} .github/workflows/delete-branches.yml`,
    `grep -n 'CONFIRM=yes' ${script}`,
    "grep -rn 'actions/workflows/delete-branches.yml/dispatches' docs",
    'echo "gh workflow run delete-branches.yml"',
    'npx vitest run tests/delete-branches.test.ts',
    'CONFIRM=yes node other.js',
    'gh workflow run backup.yml',
    'gh workflow run races.yml --ref dev',
    `${api}/tarab.yml/dispatches -f ref=dev`,
    `${api}/release-tags.yml/dispatches -f ref=main`,
    'gh api repos/o/r/actions/workflows/12345678/runs',
    'gh workflow view delete-branches.yml',
    "gh api repos/o/r/issues/1477/comments -f body='see repos/o/r/actions/workflows/delete-branches.yml/dispatches'",
  ])('allows %s', async (command) => {
    for (const agent of [undefined, 'builder']) expect(await bash(command, agent), command).toBe(0);
  });

  const trigger = 'mcp__github__actions_run_trigger';
  it.each([
    [trigger, { method: 'run_workflow', workflow_id: 'delete-branches.yml' }],
    [trigger, { method: 'run_workflow', workflow_id: 'Delete old branches' }],
    [trigger, { method: 'run_workflow', workflow_id: '12345678' }],
    [trigger, { method: 'run_workflow', workflow_id: 12345678 }],
    ['mcp__github__run_workflow', { workflow_id: 'delete-branches.yml' }],
  ])('refuses the lead and every agent the tool %s %j', async (tool, input) => {
    for (const agent of [undefined, 'builder', 'reviewer'])
      expect(await call(tool, input, agent), agent ?? 'lead').toBe(2);
  });

  it.each([
    [trigger, { method: 'run_workflow', workflow_id: 'backup.yml' }],
    [trigger, { method: 'cancel_workflow_run', run_id: 12345678 }],
    [trigger, { method: 'rerun_failed_jobs', run_id: 12345678 }],
    ['mcp__github__run_workflow', { workflow_id: 'backup.yml' }],
  ])('allows the tool %s %j', async (tool, input) => {
    for (const agent of [undefined, 'builder']) expect(await call(tool, input, agent)).toBe(0);
  });
});

describe('lead guard: agents and unreadable calls', () => {
  it('refuses a stand-in agent', async () => {
    for (const subagent_type of [undefined, '', 'general-purpose', 'claude', 'fork'])
      expect(await call('Agent', { subagent_type }), String(subagent_type)).toBe(2);
    for (const subagent_type of ['reviewer', 'tester', 'designer', 'release-planner'])
      expect(await call('Agent', { subagent_type }), subagent_type).toBe(0);
    const prompt = 'Fixes dev: the build';
    expect(await call('Agent', { subagent_type: 'builder', prompt })).toBe(0);
  });

  it('fails closed only for an unreadable edit', async () => {
    expect((await guard('{"tool_name":"Write", broken')).status).toBe(2);
    for (const name of ['actions_run_trigger', 'run_workflow'])
      expect((await guard(`{"tool_name":"mcp__github__${name}", broken`)).status, name).toBe(2);
    expect((await guard('{"tool_name":"Bash", broken')).status).toBe(0);
    expect((await guard('not json')).status).toBe(0);
    expect((await guard('')).status).toBe(0);
  });
});

describe('lead guard: no builder before the plan', () => {
  const plan = '## The plan\n1. a\n2. b\n3. c\n4. d\n5. e\n';
  const url = 'https://api.github.com/repos/Adamzvulun/Liron/issues';
  const one = (number: number, body: string, extra: object = {}) => ({
    number,
    body,
    user: { login: 'Adamzvulun' },
    labels: [] as object[],
    ...extra,
  });
  const ask = (number: number, body: string, extra: object = {}) =>
    one(number, body, { labels: [{ name: 'ask' }], ...extra });
  const issues = [
    ask(1, plan),
    one(2, '', { parent_issue_url: `${url}/1` }),
    one(3, '', { parent_issue_url: `${url}/2` }),
    ask(4, '> words'),
    one(5, 'Done when: x', { parent_issue_url: `${url}/4` }),
    ask(6, plan, { user: { login: 'stranger' } }),
  ];
  let bin: string;

  beforeAll(() => {
    mkdirSync(join(repo, 'scripts'));
    copyFileSync(
      join(import.meta.dirname, '..', 'scripts', 'asks.sh'),
      join(repo, 'scripts', 'asks.sh'),
    );
    bin = join(tmp, 'bin');
    mkdirSync(bin);
    for (const i of issues) writeFileSync(join(bin, `${i.number}.json`), JSON.stringify(i));
  });

  // The hook of the stand-in checkout, with a fake gh first on PATH.
  const start = (
    prompt: string | undefined,
    gh = `cat "${bin}/\${2##*/}.json"`,
    type = 'builder',
  ) => {
    const dir = mkdtempSync(join(tmp, 'gh-'));
    writeFileSync(join(dir, 'gh'), `#!/bin/sh\n${gh}\n`);
    chmodSync(join(dir, 'gh'), 0o755);
    const tool_input = { subagent_type: type, prompt };
    return new Promise<{ status: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(join(repo, '.claude', 'hooks', 'lead-guard.sh'), [], {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      });
      let stderr = '';
      child.stderr.setEncoding('utf8').on('data', (text) => (stderr += text));
      child.stdout.resume();
      child.on('error', reject);
      child.on('close', (status) => resolve({ status, stderr }));
      child.stdin.end(JSON.stringify({ tool_name: 'Agent', tool_input, cwd: repo }));
    });
  };

  it('starts one on an issue whose ask has a plan, also two steps below it', async () => {
    for (const prompt of ['Issue: #1', 'Build it.\r\nIssue: #2\r\nGo.', 'Issues: #2, #3'])
      expect(await start(prompt), prompt).toEqual({ status: 0, stderr: '' });
  });

  it('refuses one whose ask has none, naming the ask and what is missing', async () => {
    for (const prompt of ['Issue: #5', 'Issues: #2, #5']) {
      const out = await start(prompt);
      expect(out.status, prompt).toBe(2);
      expect(out.stderr).toContain("#5 can't be built yet: its ask #4 has no plan");
      expect(out.stderr).toContain('## The plan');
    }
    expect((await start('Issue: #6')).status).toBe(2);
  });

  it('refuses a brief that names no issue, saying which line to add', async () => {
    for (const prompt of [
      undefined,
      '',
      'build #1',
      'See Issue: #1',
      'Issue: none',
      'Fixes dev:',
    ]) {
      const out = await start(prompt);
      expect(out.status, prompt).toBe(2);
      expect(out.stderr).toContain("'Issue: #<number>'");
    }
  });

  it.each([
    ['fails', 'exit 1'],
    ['answers nonsense', 'echo nonsense'],
    ['answers nothing', 'true'],
    ['hangs', 'exec /bin/sleep 30'],
    ['hangs, deaf to the stop', 'trap "" TERM; exec /bin/sleep 30'],
    [
      'is slow at every step',
      `/bin/sleep 1.8; echo '{"number":2,"labels":[],"parent_issue_url":"${url}/2"}'`,
    ],
  ])(
    'refuses, inside the hook’s 10 seconds, when gh %s',
    async (_, gh) => {
      const began = Date.now();
      const out = await start('Issues: #1, #2, #3', gh);
      expect(out.status).toBe(2);
      expect(out.stderr).toContain('blocked:');
      expect(Date.now() - began).toBeLessThan(10_000);
    },
    15_000,
  );

  it('starts the repair of a red dev while GitHub can’t be read', async () => {
    const out = await start('Fixes dev: the checkpoint\nIssue: #5', 'exit 1');
    expect(out).toEqual({ status: 0, stderr: '' });
  });

  it('lets the other agents start without a look', async () => {
    expect((await start('Issue: #5', 'exit 1', 'tester')).status).toBe(0);
  });
});
