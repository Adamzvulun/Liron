import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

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

  it('lets the judge write nothing with its tools, and leaves its Bash open', () => {
    for (const file_path of [
      '.claude/agent-memory/judge/MEMORY.md',
      'docs/x.md',
      'none/x.md',
      '/tmp/judge-1/helper.py',
    ])
      for (const tool of ['Write', 'Edit'])
        expect(as('judge', tool, { file_path }), file_path).toBe(2);
    expect(as('judge', 'Bash', { command: 'python3 -I -c "print(1)"' })).toBe(0);
  });

  it('lets the fact checker read GitHub', () => {
    for (const command of [
      `gh api ${repo}/issues/1653`,
      `gh api ${repo}/issues/1653 --jq .body`,
      `gh api --paginate '${repo}/issues/1648/comments?per_page=100' -q '.[].body'`,
      `gh api '${repo}/pulls?state=all' --jq ".[].number, .[].title"`,
      `gh api /${repo} --jq .full_name`,
      'gh api repos/AdamZvulun/Liron/issues/1',
      'gh api repos/adamzvulun/waymark-memory/contents/now.md --jq .content',
      `gh api --paginate ${repo}/issues/1/comments --jq '.[]["created_at","body"]'`,
      `gh api '${repo}/commits?since=2026-12-01T00:00:00Z'`,
      `gh api ${repo}/issues/1653 --jq .body | head -50`,
      `gh api ${repo}/compare/dev...main --jq .status`,
      `gh api ${repo}/pulls -q '.[].number'`,
      'git log --oneline -5',
      'tail -n 40 /tmp/chat.jsonl | grep Adam',
    ])
      expect(checker(command), command).toBe(0);
  });

  it.each([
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
  ])('refuses the fact checker a gh api call that changes something: %s', (flag) => {
    for (const command of [
      `gh api ${repo}/issues/1 ${flag}`,
      `gh api ${flag} ${repo}/issues/1`,
      `gh api ${repo}/issues/1 --jq .body ${flag}`,
    ])
      expect(checker(command), command).toBe(2);
  });

  it.each([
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
  ])('refuses the fact checker every other gh command and way around: %s', (command) => {
    expect(checker(command)).toBe(2);
  });

  it('refuses the fact checker what the reviewer is refused, and gives no one else gh', () => {
    for (const command of [
      'git commit -m x',
      'git log --output=x.md',
      'graphify update .',
      'npx vitest run -u',
      'wc --files0-from=list',
      'sed -i s/a/b/ x',
      'rm -rf x',
      'echo $(id)',
    ])
      for (const agent of ['reviewer', 'fact-checker'])
        expect(as(agent, 'Bash', { command }), `${agent}: ${command}`).toBe(2);
    expect(as('reviewer', 'Bash', { command: `gh api ${repo}` })).toBe(2);
    expect(checker('npx vitest run tests/write-guard.test.ts')).toBe(2);
  });

  it('keeps the fact checker to two repositories, with no search', () => {
    for (const path of [
      'repos/octocat/hello',
      'repos/adamzvulun/other',
      'repos/adamzvulun/liron-x/issues',
      'repos/adamzvulun/liron.wiki',
      'repos/adamzvulun/waymark-memory2',
      'repos/adamzvulun-x/liron',
      'repos/adamzvulun',
      'repos/adamzvulun/liron/../../octocat/hello',
      `${repo}/compare/dev...someone:main`,
      'search/issues?q=repo:adamzvulun/liron',
      '/search/code?q=repo:adamzvulun/liron+OR+x',
    ])
      for (const command of [`gh api ${path}`, `gh api '${path}'`, `gh api "${path}" --jq .id`])
        expect(checker(command), command).toBe(2);
  });

  const call = (agent: string, tool: string, input: object, cwd: string = root) =>
    spawnSync(dispatcher, [], {
      input: JSON.stringify({ agent_type: agent, tool_name: tool, tool_input: input, cwd }),
    }).status;
  const readers = ['reviewer', 'fact-checker'];

  // A folder outside the checkout with links a reviewed change could carry.
  const links = mkdtempSync(join(tmpdir(), 'guard-'));
  symlinkSync('/proc/self', join(links, 'me'));
  symlinkSync('/proc/version', join(links, 'ver'));
  symlinkSync('/', join(links, 'top'));
  afterAll(() => rmSync(links, { recursive: true, force: true }));
  const out = '../'.repeat(12);

  it.each([
    'cat /proc/version',
    'head -n 5 //proc/version',
    'tail /./proc/version',
    'cat /tmp/../proc/version',
    `cat ${out}proc/version`,
    'cat /dev/fd/3',
    'cat /dev/stdin',
    'cat /proc/self/root/etc/hosts',
    'cat /pr"o"c/version',
    "cat ''/proc/version",
    'cat /pr?c/version',
    'cat /[p]roc/version',
    'cat /*/version',
    'cat /p*',
    `cat ${out}pro*/version`,
    'cat /tmp/*/../../proc/version',
    'cat /tmp/.?/proc/version',
    'cat ~/x',
    'ls ~+',
    `cat ${links}/ver`,
    `cat ${links}/v*`,
    `cat ${links}/m?/version`,
    `ls -R ${links}/top`,
    `grep -R x ${links}`,
    `ls -RL ${links}`,
    'grep --dereference-recursive x src',
    'ls -R --dereference src',
    'ls /',
    'ls -R /',
    'grep -r x /',
    'grep -rn x //',
    'grep -f/proc/version x',
    'grep -rf/proc/version x',
    'grep --file=/proc/version x',
    `grep -f${out}proc/version x`,
    `grep --file=${links}/ver x`,
    'git diff --no-index /proc/version x',
    'git blame --contents /proc/version package.json',
    'git blame --contents=/proc/version package.json',
    'graphify query x --graph /proc/version',
    'git log | cat - /proc/version',
    'cat x|head /proc/version',
    'cat (x)',
    `cat ${'x '.repeat(1100)}`,
    'cat "x',
    'ls /home/user/review-1/src/*.ts',
    'cat a?',
    'cat a[b]',
    'head -- -R *',
    'grep -r x --include=*.ts src',
    `gh api ${repo}/pulls -q .[].number`,
    `gh api ${repo}/pulls?state=all`,
    'wc -l --files0-from=list',
    'cat list | wc --files0-from -',
    'wc --f=list',
    'wc "--files0-from=list"',
  ])('refuses the reading agents %s', (command) => {
    for (const agent of readers)
      expect(call(agent, 'Bash', { command }), `${agent}: ${command}`).toBe(2);
  });

  it('judges a file named like a flag', () => {
    symlinkSync('/proc/version', join(links, '-v'));
    expect(call('reviewer', 'Bash', { command: 'cat -- -v' }, links)).toBe(2);
  });

  // The tools take a `..` out of the text first and follow links after, and trim as JavaScript does.
  symlinkSync('/usr/share', join(links, 'deep'));
  symlinkSync('/proc/version', join(links, 'next\u0085'));
  it.each([
    ['Read', { file_path: `${links}/deep/../ver` }],
    ['Read', { file_path: '\uFEFF/proc/version' }],
    ['Read', { file_path: `${links}/next\u0085` }],
    ['Grep', { pattern: 'x', path: '\uFEFF/proc/version' }],
    ['Glob', { pattern: '\uFEFF/proc/version' }],
  ])('reads a path as the tool will: %s %o', (tool, input) => {
    for (const agent of [...readers, 'researcher']) expect(call(agent, tool, input), agent).toBe(2);
  });

  // A hook that times out blocks nothing. A slow stand-in beside a copy of the dispatcher shows it.
  it.each([
    ['is slow', 'sleep 30'],
    ['breaks', 'exit 1'],
  ])(
    'refuses the call when the guard %s',
    (_, body) => {
      const hooks = mkdtempSync(join(links, 'hooks-'));
      copyFileSync(dispatcher, join(hooks, 'agent-guard.sh'));
      writeFileSync(join(hooks, 'write-only-under.sh'), `#!/usr/bin/env bash\n${body}\n`, {
        mode: 0o755,
      });
      const started = Date.now();
      const { status } = spawnSync(join(hooks, 'agent-guard.sh'), [], {
        input: JSON.stringify({ agent_type: 'reviewer', tool_name: 'Read', tool_input: {} }),
        timeout: 15_000,
      });
      expect(status).toBe(2);
      expect(Date.now() - started).toBeLessThan(10_000);
    },
    20_000,
  );

  it('judges a relative path from the folder the call runs in', () => {
    for (const agent of readers) {
      expect(call(agent, 'Bash', { command: 'cat version' }, '/proc')).toBe(2);
      expect(call(agent, 'Bash', { command: 'grep -r x' }, '/')).toBe(2);
      expect(call(agent, 'Bash', { command: 'cat proc/version' }, '/')).toBe(2);
    }
  });

  it('refuses a call whose paths it cannot resolve', () => {
    for (const agent of readers)
      expect(call(agent, 'Bash', { command: 'cat x' }, '/no/such/dir'), agent).toBe(2);
  });

  it.each([
    ['Read', { file_path: '/proc/version' }],
    ['Read', { file_path: ' /proc/version' }],
    ['Read', { file_path: `${out}proc/version` }],
    ['Read', { file_path: '/dev/fd/3' }],
    ['Read', { file_path: `${links}/ver` }],
    ['Read', {}],
    ['Grep', { pattern: 'x', path: 1 }],
    ['Glob', { pattern: 1 }],
    ['Grep', { pattern: 'x', path: '/proc' }],
    ['Grep', { pattern: 'x', path: '/' }],
    ['Grep', { pattern: 'x', path: `${links}/top` }],
    ['Grep', { pattern: 'x', path: `${links}/me` }],
    ['Glob', { pattern: '*', path: '/proc/self' }],
    ['Glob', { pattern: '/proc/*/version' }],
    ['Glob', { pattern: '/**/version' }],
    ['Glob', { pattern: `${out}proc/*` }],
    ['Glob', { pattern: '*/../../proc/*' }],
    ['Glob', { pattern: '{/proc,/tmp}/*' }],
    ['Glob', { pattern: '~/*' }],
    ['Glob', { pattern: '\\.\\./\\.\\./proc/*' }],
    ['Glob', { pattern: 'proc/version', path: '/' }],
    // Without a wildcard the tool still searches the parent folder, at any depth.
    ['Glob', { pattern: '/version' }],
    ['Glob', { pattern: `${links}/top/version` }],
    ['Glob', { pattern: 'docs/..' }],
    // An absolute pattern, or one ending in /, is refused whole: the folder goes in path.
    ['Glob', { pattern: '/version/' }],
    ['Glob', { pattern: '/version/.' }],
    ['Glob', { pattern: '//version' }],
    ['Glob', { pattern: 'top/version/', path: links }],
    ['Glob', { pattern: `${root}/docs/**/*.md` }],
    ['Glob', { pattern: `${root}/docs/process/CI.md` }],
  ])('refuses the reading agents %s %o', (tool, input) => {
    for (const agent of [...readers, 'researcher']) expect(call(agent, tool, input), agent).toBe(2);
  });

  it.each([
    'cat docs/process/CI.md',
    'cat /home/user/x/docs/process/CI.md',
    'cat /home/user/Liron/.git/worktrees/review-1/HEAD',
    'ls /home/user/review-1',
    'ls -la /tmp /home/user/review-1/src',
    "ls '/home/user/review-1/src/*.ts'",
    "ls '/home/user/review-1/src/*/*.test.ts'",
    'cat /home/user/memory/now.md',
    'cat /tmp/chat.jsonl',
    "wc -l '.claude/hooks/*.sh'",
    'grep -rn "function [a-z]*(.*)?" /home/user/review-1/src',
    'grep -n "// TODO" docs/process/CI.md',
    'grep -n "/api/.*" /dev/null',
    'grep -rn "[/]proc" tests',
    'grep -c . docs/process/STATUS.md',
    'git diff 4ca35643...HEAD -- docs/process/CI.md',
    'git show HEAD~1 --stat | head -40',
    'git log --oneline -20 -- src',
    'graphify explain "write-only-under.sh"',
    "grep -r --include='*.ts' x src",
  ])('still lets the reading agents run %s', (command) => {
    for (const agent of readers)
      expect(call(agent, 'Bash', { command }), `${agent}: ${command}`).toBe(0);
  });

  it('still lets the reviewer run one test file', () => {
    const command = 'npx vitest run tests/write-guard.test.ts';
    expect(call('reviewer', 'Bash', { command })).toBe(0);
  });

  it('still lets them use Read, Grep and Glob', () => {
    for (const agent of [...readers, 'researcher'])
      for (const [tool, input] of [
        ['Read', { file_path: join(root, 'docs/process/CI.md') }],
        ['Read', { file_path: '/tmp/chat.jsonl' }],
        ['Grep', { pattern: '/proc/.*' }],
        ['Grep', { pattern: 'a|b', path: '/home/user/review-1/src', glob: '*.ts' }],
        ['Glob', { pattern: '**/*.{ts,tsx}' }],
        ['Glob', { pattern: 'docs/**/*.md', path: root }],
        ['Glob', { pattern: '*.md', path: '/home/user/memory' }],
        ['Glob', { pattern: 'package.json' }],
        ['Glob', { pattern: 'docs/process/CI.md' }],
        ['Glob', { pattern: 'docs/process/CI.md', path: root }],
      ] as const)
        expect(call(agent, tool, input), `${agent}: ${tool}`).toBe(0);
  });

  it('keeps no one else from reading', () => {
    for (const agent of ['', 'builder', 'tester', 'designer', 'release-planner'])
      expect(call(agent, 'Read', { file_path: '/proc/version' }), agent).toBe(0);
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
