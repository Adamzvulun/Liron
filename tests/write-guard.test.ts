import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The agents' write guard (.claude/hooks/write-only-under.sh): exit 2 blocks the tool call.
const root = join(import.meta.dirname, '..');
const guard = join(root, '.claude', 'hooks', 'write-only-under.sh');
const run = (input: object, ...args: string[]) =>
  spawnSync(guard, ['.claude/agent-memory/reviewer', ...args], {
    input: JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  }).status;
const write = (file_path: string) => run({ tool_name: 'Write', tool_input: { file_path } });
const bash = (command: string) =>
  run({ tool_name: 'Bash', tool_input: { command } }, '--bash-read-only');

describe('write guard', () => {
  it('lets writes in its folder through', () => {
    expect(write('.claude/agent-memory/reviewer/MEMORY.md')).toBe(0);
    expect(write(join(root, '.claude/agent-memory/reviewer/notes.md'))).toBe(0);
  });

  it('blocks writes anywhere else, including escapes and look-alike folders', () => {
    expect(write('.claude/CLAUDE.md')).toBe(2);
    expect(write('.claude/agent-memory/reviewer/../../settings.json')).toBe(2);
    expect(write('.claude/agent-memory/reviewer-evil/x.md')).toBe(2);
    expect(write('/etc/passwd')).toBe(2);
    expect(run({ tool_name: 'Edit', tool_input: {} })).toBe(2);
  });

  it('allows only read-only Bash when asked to', () => {
    expect(bash('git log --oneline -20')).toBe(0);
    expect(bash('git show HEAD --stat | head -40')).toBe(0);
    expect(bash('graphify query "where is the log"')).toBe(0);
    expect(bash('git commit -m x')).toBe(2);
    expect(bash('git log > .claude/CLAUDE.md')).toBe(2);
    expect(bash('cat a; rm -rf b')).toBe(2);
    expect(bash('echo $(id)')).toBe(2);
    expect(bash('sed -i s/a/b/ x')).toBe(2);
    expect(bash('graphify update .')).toBe(2);
  });

  it('allows a single test run, but no flags or other npx commands', () => {
    expect(bash('npx vitest run tests/write-guard.test.ts')).toBe(0);
    expect(bash('npx vitest run tests/a.test.ts -u')).toBe(2);
    expect(bash('npx vitest run --update')).toBe(2);
    expect(bash('npx vitest')).toBe(2);
    expect(bash('npx cowsay hi')).toBe(2);
    expect(bash('npx vitest run "-u"')).toBe(2);
    expect(bash("npx vitest run '--update'")).toBe(2);
    expect(bash('npx vitest run ""-u')).toBe(2);
    expect(bash('npx vitest run {-u,a}')).toBe(2);
    expect(bash('npx vitest run x --config=y')).toBe(2);
  });

  it('closes the known bypasses of read-only Bash', () => {
    expect(bash('git log --output=x.md')).toBe(2);
    expect(bash('git diff --ext-diff')).toBe(2);
    expect(bash('git log --out""put=x.md')).toBe(2);
    expect(bash('git diff --outpu{t,t}=x.md HEAD~1')).toBe(2);
    expect(bash('git log --outp=x.md')).toBe(2);
    expect(bash('git diff --ext')).toBe(2);
    expect(bash("git log --out''put=x.md")).toBe(2);
    expect(bash('git log\nrm -rf x')).toBe(2);
    expect(bash('cat <(touch x)')).toBe(2);
    expect(bash('cat $HOME/.ssh/id_rsa')).toBe(2);
    expect(bash('sort -o x.md y')).toBe(2);
    expect(bash('uniq a b')).toBe(2);
    expect(bash('')).toBe(2);
  });

  it('fails closed when it cannot read the call', () => {
    expect(run({ tool_input: { file_path: '.claude/CLAUDE.md' } })).toBe(2);
    expect(
      spawnSync(guard, ['.claude/improve'], {
        input: 'not json',
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
      }).status,
    ).toBe(2);
  });

  it('leaves Bash alone without the flag, and other tools alone', () => {
    expect(run({ tool_name: 'Bash', tool_input: { command: 'npm test' } })).toBe(0);
    expect(run({ tool_name: 'Read', tool_input: { file_path: '/etc/hosts' } })).toBe(0);
  });
});

// The settings-level dispatcher (.claude/hooks/agent-guard.sh) picks the guard by agent_type.
const dispatcher = join(root, '.claude', 'hooks', 'agent-guard.sh');
const as = (agent_type: string | undefined, tool_name: string, tool_input: object) =>
  spawnSync(dispatcher, [], {
    input: JSON.stringify({ agent_type, tool_name, tool_input }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  }).status;

describe('agent guard', () => {
  it('confines each read-only agent to its own folder', () => {
    expect(as('reviewer', 'Write', { file_path: '.claude/agent-memory/reviewer/MEMORY.md' })).toBe(
      0,
    );
    expect(as('reviewer', 'Write', { file_path: '.claude/guard-test.md' })).toBe(2);
    expect(as('reviewer', 'Edit', { file_path: '.claude/agent-memory/researcher/MEMORY.md' })).toBe(
      2,
    );
    expect(as('reviewer', 'Edit', { file_path: 'src/core/App.tsx' })).toBe(2);
    expect(
      as('researcher', 'Write', { file_path: '.claude/agent-memory/researcher/MEMORY.md' }),
    ).toBe(0);
    expect(as('researcher', 'Write', { file_path: 'docs/x.md' })).toBe(2);
  });

  it('confines release-planner to its folder and leaves its Bash open', () => {
    const planner = (tool: string, input: object) => as('release-planner', tool, input);
    const own = '.claude/agent-memory/release-planner/plan.md';
    expect(planner('Write', { file_path: own })).toBe(0);
    expect(planner('Edit', { file_path: own })).toBe(0);
    for (const file_path of [
      'docs/x.md',
      'src/core/App.tsx',
      '.claude/agent-memory/researcher/MEMORY.md',
    ])
      expect(planner('Write', { file_path }), file_path).toBe(2);
    const command = `gh api -X PATCH repos/{owner}/{repo}/issues/1508 -F body=@${own}`;
    expect(planner('Bash', { command })).toBe(0);
  });

  it('keeps their Bash read-only', () => {
    expect(as('reviewer', 'Bash', { command: 'echo x > .claude/guard-test.md' })).toBe(2);
    expect(as('reviewer', 'Bash', { command: 'graphify update .' })).toBe(2);
    expect(as('reviewer', 'Bash', { command: 'git log --oneline -5' })).toBe(0);
    expect(as('reviewer', 'Bash', { command: 'npx vitest run tests/write-guard.test.ts' })).toBe(0);
  });

  // The fact checker reads and reports: no writes, the reviewer's Bash, and plain reads of GitHub.
  const checker = (command: string) => as('fact-checker', 'Bash', { command });
  const repo = 'repos/adamzvulun/liron';

  it('lets the fact checker write nothing at all', () => {
    for (const file_path of [
      '.claude/agent-memory/fact-checker/MEMORY.md',
      '.claude/agent-memory/reviewer/MEMORY.md',
      'docs/x.md',
      'none/x.md',
      '/tmp/now.md',
    ])
      for (const tool of ['Write', 'Edit'])
        expect(as('fact-checker', tool, { file_path }), file_path).toBe(2);
  });

  it('lets the fact checker read GitHub', () => {
    for (const command of [
      `gh api ${repo}/issues/1653`,
      `gh api ${repo}/issues/1653 --jq .body`,
      `gh api --paginate ${repo}/issues/1648/comments?per_page=100 -q '.[].body'`,
      `gh api '${repo}/pulls?state=all' --jq ".[].number, .[].title"`,
      `gh api "/search/issues?q=repo:adamzvulun/liron+is:open" --jq .total_count`,
      `gh api ${repo}/issues/1653 --jq .body | head -50`,
      `gh api ${repo}/compare/dev...main --jq .status`,
      'git log --oneline -5',
      'tail -n 40 /tmp/chat.jsonl | grep Adam',
    ])
      expect(checker(command), command).toBe(0);
  });

  it('refuses the fact checker a gh api call that changes something, however it is written', () => {
    const flags = [
      '-X POST',
      '-XPOST',
      '-X=DELETE',
      '--method PUT',
      '--method=PUT',
      '--meth PATCH',
      '-iXPOST',
      '-f state=closed',
      '-fstate=closed',
      '-F body=@x',
      '--field a=b',
      '--field=a=b',
      '--raw-field a=b',
      '--raw-field=a=b',
      '--input x.json',
      '--input=x.json',
      '-H X-HTTP-Method-Override:DELETE',
      '--header=a:b',
      '"-XPOST"',
      "'-XPOST'",
      "'--method=PUT'",
      '-"X"POST',
      '""-XPOST',
      "--meth''od=PUT",
      '--hostname example.com',
      '--verbose',
      '--jq=.body',
    ];
    for (const flag of flags)
      for (const command of [
        `gh api ${repo}/issues/1 ${flag}`,
        `gh api ${flag} ${repo}/issues/1`,
        `gh api ${repo}/issues/1 --jq .body ${flag}`,
      ])
        expect(checker(command), command).toBe(2);
  });

  it('refuses the fact checker every other gh command and way around', () => {
    for (const command of [
      'gh',
      'gh api',
      'gh api graphql',
      'gh api /graphql',
      "gh api 'graphql'",
      'gh api gr""aphql',
      'gh api https://example.com/repos/x',
      'gh api example.com',
      'gh api repos/../user/emails',
      'gh api /search/../user',
      'gh api repos/../graphql',
      "gh api 'repos/a/..'",
      'gh api "repos/a/..?per_page=1"',
      `gh api ${repo}/../../../user --jq .login`,
      'gh api repos/%2e%2e/user',
      'gh api repos/.%2E/user',
      'gh issue close 1',
      'gh pr merge 1',
      'gh auth token',
      'gh -R a/b api repos/a/b',
      '"gh" api repos/a/b',
      'GH_HOST=example.com gh api repos/a/b',
      `gh api ${repo} -X {a,POST}`,
      `gh api ${repo} --jq env`,
      `gh api ${repo} -q 'env.GH_TOKEN'`,
      `gh api ${repo} -q ".a, env"`,
      `gh api ${repo} -q [-]XPOST`,
      `gh api ${repo} --jq '.[] | .body'`,
      `gh api ${repo} | gh issue close 1`,
      `cat x | gh api -XPOST ${repo}`,
      `cat 'a|b' -x | gh api ${repo} -XPOST`,
      `gh api ${repo} > x.md`,
      `gh api ${repo}; gh issue close 1`,
    ])
      expect(checker(command), command).toBe(2);
  });

  it('refuses the fact checker what the reviewer is refused, and gives no one else gh', () => {
    for (const command of [
      'git commit -m x',
      'git log --output=x.md',
      'graphify update .',
      'npx vitest run -u',
      'sed -i s/a/b/ x',
      'rm -rf x',
      'echo $(id)',
    ])
      for (const agent of ['reviewer', 'fact-checker'])
        expect(as(agent, 'Bash', { command }), `${agent}: ${command}`).toBe(2);
    expect(as('reviewer', 'Bash', { command: `gh api ${repo}` })).toBe(2);
  });

  it('leaves the main session and the other agents alone', () => {
    expect(as(undefined, 'Write', { file_path: 'src/core/App.tsx' })).toBe(0);
    expect(as(undefined, 'Bash', { command: 'graphify update .' })).toBe(0);
    expect(as('builder', 'Write', { file_path: 'src/core/App.tsx' })).toBe(0);
    expect(as('fullstack-dev-skills:scout', 'Write', { file_path: 'x.md' })).toBe(0);
  });

  it('fails closed on an unreadable call that names an agent', () => {
    const raw = (input: string) =>
      spawnSync(dispatcher, [], { input, env: { ...process.env, CLAUDE_PROJECT_DIR: root } })
        .status;
    expect(raw('{"agent_type":"scout", broken')).toBe(2);
    expect(raw('not json')).toBe(0);
  });
});
