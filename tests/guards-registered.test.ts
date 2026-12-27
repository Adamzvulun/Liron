import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A guard that isn't in .claude/settings.json never runs.
const root = join(import.meta.dirname, '..');
type Entry = { matcher?: string; hooks: { command: string }[] };
const settings = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8')) as {
  hooks: Record<string, Entry[]>;
};
const merges = 'mcp__.*(merge_pull_request|enable_pr_auto_merge|actions_run_trigger|run_workflow)';

describe('registered guards', () => {
  it.each([
    ['PreToolUse', 'Write|Edit|MultiEdit|NotebookEdit|Bash|Read|Grep|Glob', 'agent-guard.sh'],
    ['PreToolUse', 'Write|Edit|MultiEdit|NotebookEdit|Bash|Agent', 'lead-guard.sh'],
    ['PreToolUse', merges, 'lead-guard.sh'],
    ['SessionStart', 'startup|resume|clear|compact', 'session-start.sh'],
    ['Stop', undefined, 'keep-going.sh'],
    ['SubagentStop', undefined, 'record-verdict.sh'],
    ['PreCompact', 'manual|auto', 'clear-itself.sh'],
  ])('%s %s runs %s', (event, matcher, script) => {
    const commands = (settings.hooks[event] ?? [])
      .filter((entry) => entry.matcher === matcher)
      .flatMap((entry) => entry.hooks.map((hook) => hook.command));
    expect(commands).toContain(`"$CLAUDE_PROJECT_DIR"/.claude/hooks/${script}`);
    // Executable, or the hook fails without blocking anything.
    expect(statSync(join(root, '.claude', 'hooks', script)).mode & 0o111).not.toBe(0);
  });

  it('matches the merge tools by name', () => {
    expect('mcp__github__merge_pull_request').toMatch(new RegExp(merges));
    expect('mcp__github__enable_pr_auto_merge').toMatch(new RegExp(merges));
  });

  it('matches the tools that start a workflow', () => {
    expect('mcp__github__actions_run_trigger').toMatch(new RegExp(merges));
    expect('mcp__github__run_workflow').toMatch(new RegExp(merges));
  });
});

describe('the team', () => {
  const agents = join(root, '.claude', 'agents');
  const rules = readFileSync(join(root, '.claude', 'CLAUDE.md'), 'utf8');

  // The hooks pick an agent by the name in its file, so it, the file and the table must agree.
  it.each(readdirSync(agents))('%s has its name and its row in the team table', (file) => {
    const head = readFileSync(join(agents, file), 'utf8').split('---')[1] ?? '';
    const field = (key: string) => new RegExp(`^${key}: *(.+)$`, 'm').exec(head)?.[1]?.trim();
    const name = field('name');
    expect(`${name}.md`).toBe(file);
    const row = rules.split('\n').find((line) => line.startsWith(`| \`${name}\` |`));
    expect(row?.split('|').at(-2)?.trim()).toBe(field('model'));
  });
});
