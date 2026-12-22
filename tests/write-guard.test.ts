import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

  it('keeps their Bash read-only', () => {
    expect(as('reviewer', 'Bash', { command: 'echo x > .claude/guard-test.md' })).toBe(2);
    expect(as('reviewer', 'Bash', { command: 'graphify update .' })).toBe(2);
    expect(as('reviewer', 'Bash', { command: 'git log --oneline -5' })).toBe(0);
    expect(as('reviewer', 'Bash', { command: 'npx vitest run tests/write-guard.test.ts' })).toBe(0);
  });

  it('refuses another repo, whose own git config could run programs', () => {
    const foreign = mkdtempSync(join(tmpdir(), 'foreign-'));
    spawnSync('git', ['init', '-q', foreign]);
    for (const command of [
      `git -C ${foreign} status`,
      `npx vitest run --root ${foreign} a.test.ts`,
    ])
      expect(as('reviewer', 'Bash', { command }), command).toBe(2);
    rmSync(foreign, { recursive: true, force: true });
  });

  it('lets the reviewer read and test a worktree of this repo, and nothing more', () => {
    const run = (command: string) => as('reviewer', 'Bash', { command });
    for (const command of [
      `git -C ${root} log --oneline -5`,
      `git -C ${root}/tests diff HEAD~1`,
      `npx vitest run --root ${root} tests/write-guard.test.ts`,
      `npx vitest run --root ${root} --maxWorkers=1 tests/a.test.ts tests/b.test.ts`,
    ])
      expect(run(command), command).toBe(0);
    for (const command of [
      `git -C ${root} push`,
      `git -C ${root} -c core.pager=x log`,
      `git -C ${root} -C /tmp log`,
      `git -C ${root} log --output=x`,
      'git -C /tmp status',
      'git -C . status',
      'git -C $HOME status',
      'git -C /nowhere status',
      `npx vitest run --root ${root} --config x.ts`,
      `npx vitest run --root ${root} -u`,
      `npx vitest run --root ${root} --maxWorkers=1 --update`,
      `npx vitest run --root ${root} --maxWorkers=x`,
      `npx vitest run --root ${root} --root /tmp`,
      `npx vitest run --root=${root}`,
      'npx vitest run --root /tmp tests/a.test.ts',
      'npx vitest run --root . tests/a.test.ts',
      'npx vitest run --root',
      'npx vitest run --maxWorkers=1',
    ])
      expect(run(command), command).toBe(2);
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
