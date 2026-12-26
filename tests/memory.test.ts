import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The front desk's memory: scripts/memory.sh and the two hooks that call it, on made-up pages. A
// fake `gh` stands in for GitHub, and a bare repository next door for the memory's own.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'memory-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const LOG = 'history/scores.tsv';
const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: 'pipe' });
const clone = (from: string, to: string) => {
  execFileSync('git', ['clone', '-q', from, to], { stdio: 'pipe' });
  git(to, 'config', 'user.email', 'desk@example.test');
  git(to, 'config', 'user.name', 'Desk');
};
const commit = (dir: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'made up');
  git(dir, 'push', '-q', 'origin', 'HEAD');
};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const entry = (minutes: number, words: string) =>
  `## ${ago(minutes).slice(0, 16).replace('T', ' ')} UTC\n\n> ${words}\n\n`;
const NOW = '# Now\n\n- #5 the lamp is being painted\n';
const OLD = `# Decisions\n\n${entry(9000, 'Paint the lamp green.')}`;

// A checkout with the scripts and hooks, the memory beside it, and issues 5 and 6 open.
function setup(files: Record<string, string> = {}) {
  const base = mkdtempSync(join(tmp, 'm-'));
  const dir = join(base, 'Liron');
  execFileSync('git', ['init', '-q', dir]);
  for (const file of [
    'scripts/asks.sh',
    'scripts/memory.sh',
    '.claude/hooks/keep-going.sh',
    '.claude/hooks/session-start.sh',
  ]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(root, file), join(dir, file));
    chmodSync(join(dir, file), 0o755);
  }
  const origin = join(base, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'memory', origin]);
  const memory = join(base, 'waymark-memory');
  clone(origin, memory);
  git(memory, 'checkout', '-q', '-b', 'memory');
  commit(memory, { 'now.md': NOW, 'decisions.md': OLD, ...files });

  const bin = join(base, 'bin');
  mkdirSync(bin);
  const fake = (name: string, script: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  fake('gh', `echo '[{"number":5},{"number":6}]'`);
  // Stand-ins for session-start, so nothing is installed or built.
  fake('uv', 'echo 0.9.108');
  fake('graphify', 'echo 0.9.108');
  fake('sleep', 'exec /bin/sleep 0.02');

  const env = (extra: Record<string, string> = {}) => ({
    PATH: `${bin}:${process.env.PATH}`,
    HOME: base,
    CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_me',
    CLAUDE_CODE_SESSION_ID: 'log-1',
    ...extra,
  });
  const run = (file: string, args: string[], input = '', extra: Record<string, string> = {}) =>
    spawnSync(join(dir, file), args, { env: env(extra), input, encoding: 'utf8' });
  const read = (file: string) => readFileSync(join(memory, file), 'utf8');
  return {
    base,
    dir,
    origin,
    memory,
    fake,
    read,
    write(file: string, text: string) {
      mkdirSync(dirname(join(memory, file)), { recursive: true });
      writeFileSync(join(memory, file), text);
    },
    pushed: (file: string) => git(origin, 'show', `memory:${file}`),
    run: (...args: string[]) => run('scripts/memory.sh', args),
    runWith: (extra: Record<string, string>, ...args: string[]) =>
      run('scripts/memory.sh', args, '', extra),
    stop: (input: object = {}, extra: Record<string, string> = {}) =>
      run(
        '.claude/hooks/keep-going.sh',
        [],
        JSON.stringify({ session_id: 'log-1', ...input }),
        extra,
      ),
    start: (input: object, extra: Record<string, string> = {}) =>
      run('.claude/hooks/session-start.sh', [], JSON.stringify(input), extra),
    // This chat's log, as Claude Code writes it.
    log(...rows: object[]) {
      const at = join(base, '.claude', 'projects', 'p');
      mkdirSync(at, { recursive: true });
      appendFileSync(
        join(at, 'log-1.jsonl'),
        rows.map((row) => `${JSON.stringify(row)}\n`).join(''),
      );
    },
  };
}
const said = (content: unknown, extra: object = {}, minutes = 5) => ({
  type: 'user',
  timestamp: ago(minutes),
  message: { role: 'user', content },
  ...extra,
});
const queued = (prompt: string, extra: object = {}) => ({
  type: 'attachment',
  timestamp: ago(5),
  attachment: { type: 'queued_command', commandMode: 'prompt', prompt, ...extra },
});
const call = (id: string, cache: number) => ({
  type: 'assistant',
  timestamp: ago(4),
  message: { id, usage: { cache_read_input_tokens: cache } },
});
const lines = (text: string) =>
  text
    .trimEnd()
    .split('\n')
    .map((line) => line.split('\t'));

describe('memory.sh check and save', () => {
  it('refuses a now.md that is too long, and still pushes the new decision', () => {
    const repo = setup();
    const long = `${NOW}${'é'.repeat(6000)}\n`;
    repo.write('now.md', long);
    repo.write('decisions.md', OLD + entry(1, 'Yes, blue lamp.'));
    repo.write('history/old.md', 'kept\n');
    const out = repo.run('save', 'the lamp');
    expect(out.status).toBe(1);
    expect(out.stdout).toContain(`${long.length} characters long`);
    expect(out.stdout).toContain('refused, and not saved: now.md');
    expect(repo.pushed('decisions.md')).toContain('Yes, blue lamp.');
    expect(repo.pushed('history/old.md')).toBe('kept\n');
    expect(repo.pushed('now.md')).toBe(NOW);
    expect(repo.read('now.md')).toBe(long);
  });

  it('counts characters, not bytes: 6,000 is allowed', () => {
    const repo = setup({ 'now.md': 'é'.repeat(6000) });
    expect(repo.run('check')).toMatchObject({ status: 0, stdout: '' });
  });

  it('names a line about a closed piece, not one that only mentions it later', () => {
    const repo = setup({
      'now.md': [
        '- #4 the door waits',
        '- #5 the lamp, after #4',
        '2. [#3](x) the roof',
        'plain words about #2',
      ].join('\n'),
    });
    const out = repo.run('check');
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('line 1 is about #4');
    expect(out.stdout).toContain('line 3 is about #3');
    expect(out.stdout.trim().split('\n')).toHaveLength(2);
  });

  it('refuses an edit to an old entry of decisions.md, or its removal', () => {
    const repo = setup();
    for (const text of [OLD.replace('green', 'red') + entry(1, 'more'), OLD.slice(0, -9), null]) {
      if (text === null) rmSync(join(repo.memory, 'decisions.md'));
      else repo.write('decisions.md', text);
      repo.write('now.md', `${NOW}- changed\n`);
      const out = repo.run('save', 'x');
      expect(out.status).toBe(1);
      expect(out.stdout).toContain('decisions.md no longer begins');
      expect(out.stdout).toContain('refused, and not saved: decisions.md');
      expect(repo.pushed('decisions.md')).toBe(OLD);
      expect(repo.pushed('now.md')).toContain('- changed');
    }
  });

  it('saves, and says what it couldn’t check, when GitHub is down', () => {
    const repo = setup();
    repo.fake('gh', 'exit 1');
    repo.write('now.md', `${NOW}- more\n`);
    expect(repo.run('check')).toMatchObject({ status: 2 });
    const out = repo.run('save', 'x');
    expect(out.status).toBe(2);
    expect(out.stdout).toContain('unknown: GitHub can’t be read');
    expect(repo.pushed('now.md')).toContain('- more');
  });

  it('takes the other chat’s commit in when the push lost a race', () => {
    const repo = setup();
    const other = join(repo.base, 'other');
    clone(repo.origin, other);
    commit(other, { 'history/theirs.md': 'theirs\n' });
    repo.write('decisions.md', OLD + entry(1, 'mine'));
    repo.write('now.md', 'x'.repeat(6001)); // refused: stays as it is through the rebase
    const out = repo.run('save', 'x');
    expect(out.status).toBe(1);
    expect(repo.pushed('decisions.md')).toContain('mine');
    expect(repo.pushed('history/theirs.md')).toBe('theirs\n');
    expect(repo.read('now.md')).toBe('x'.repeat(6001));
  });

  it('stops, losing nothing, when both chats changed the same file', () => {
    const repo = setup();
    const other = join(repo.base, 'other');
    clone(repo.origin, other);
    commit(other, { 'now.md': 'theirs\n' });
    repo.write('now.md', 'mine\n');
    const out = repo.run('save', 'x');
    expect(out.status).toBe(2);
    expect(out.stdout).toContain('changed the same file: now.md');
    expect(repo.pushed('now.md')).toBe('theirs\n');
    expect(git(repo.memory, 'show', 'HEAD:now.md')).toBe('mine\n');
    expect(git(repo.memory, 'status')).not.toContain('rebas');
  });

  it('says a push was refused, and keeps the commit', () => {
    const repo = setup();
    writeFileSync(join(repo.origin, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', {
      mode: 0o755,
    });
    repo.write('now.md', 'mine\n');
    const out = repo.run('save', 'x');
    expect(out.status).toBe(2);
    expect(out.stdout).toContain('not pushed');
    expect(git(repo.memory, 'show', 'HEAD:now.md')).toBe('mine\n');
  });

  it('never commits into a checkout around a folder that isn’t one', () => {
    const repo = setup();
    const inside = join(repo.dir, 'memory');
    mkdirSync(inside);
    writeFileSync(join(inside, 'now.md'), 'x\n');
    const out = repo.runWith({ WAYMARK_MEMORY: inside }, 'save', 'x');
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('not a git checkout');
    expect(git(repo.dir, 'status', '--porcelain', '-uall')).toContain('?? memory/now.md');
  });
});

describe('memory.sh show', () => {
  const many = Array.from({ length: 200 }, (_, i) =>
    entry(5000 - i, `word ${i} ${'é'.repeat(99)}`),
  );
  const decisions = `# Decisions\n\n${many.join('')}${entry(1, 'THE NEWEST')}`;

  it('shows now.md and the newest decisions whole, within what it was given', () => {
    const repo = setup({ 'decisions.md': decisions });
    for (const room of [9000, 1500, 600, 200, 10]) {
      const out = repo.run('show', String(room));
      expect(out.status).toBe(0);
      expect(out.stdout.length, String(room)).toBeLessThanOrEqual(room);
      if (room < 600) continue;
      expect(out.stdout).toContain('the lamp is being painted');
      expect(out.stdout).toContain('THE NEWEST');
    }
    const out = repo.run('show', '9000').stdout;
    const shown = out.match(/^## /gm)?.length ?? 0;
    expect(out.length).toBeGreaterThan(8500);
    expect(out).toContain(`not shown: ${201 - shown})`);
    expect(out).toContain('word 199 ');
    expect(out).toContain((many[199] ?? '').trimEnd());
  });

  it('keeps the newest decision in when now.md or the decision itself is too big', () => {
    const repo = setup({ 'now.md': `START ${'x'.repeat(9000)}`, 'decisions.md': decisions });
    const out = repo.run('show', '3000').stdout;
    expect(out.length).toBeLessThanOrEqual(3000);
    expect(out).toContain('START');
    expect(out).toContain('cut: read now.md in full');
    expect(out).toContain('THE NEWEST');
    repo.write('decisions.md', entry(1, `HUGE ${'y'.repeat(9000)}`));
    const huge = repo.run('show', '3000').stdout;
    expect(huge.length).toBeLessThanOrEqual(3000);
    expect(huge).toContain('HUGE');
    expect(huge).toContain('cut: read decisions.md in full');
  });
});

describe('memory.sh score', () => {
  const run = (repo: ReturnType<typeof setup>) => {
    const out = repo.run('score');
    return { ...out, line: lines(repo.read(LOG)).at(-1) ?? [] };
  };

  it('logs one line and pushes it, with calls counted once per message id', () => {
    const repo = setup();
    repo.log(call('a', 10), call('a', 30), call('b', 5));
    const out = run(repo);
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('heard in 48 hours: 0');
    expect(out.line.slice(1)).toEqual([
      'look',
      'session_me',
      String(NOW.length),
      '0',
      '0',
      '0',
      '2',
      '35',
    ]);
    expect(repo.pushed(LOG)).toBe(repo.read(LOG));
  });

  it.each([
    ['a short one', said('Yes')],
    ['a long one', said('Please move the lamp to the other side of the door')],
    [
      'one in blocks',
      said([{ type: 'text', text: 'No, leave it' }], { origin: { kind: 'human' } }),
    ],
    ['one typed while the chat worked', queued('Stop the painting')],
  ])('finds Adam’s message that is not in decisions.md: %s', (_, row) => {
    const repo = setup();
    repo.log(row);
    const out = run(repo);
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('not in decisions.md, save it word for word:');
    expect(out.line.slice(5, 7)).toEqual(['1', '1']);
  });

  it('takes no other chat, schedule, tool or hook for Adam', () => {
    const repo = setup();
    const peer = { origin: { kind: 'peer' }, isMeta: true };
    repo.log(
      said('from another chat', peer),
      said('a task ended', { origin: { kind: 'task-notification' } }),
      said('the hourly check', { promptSource: 'system' }),
      said('Stop hook feedback', { isMeta: true }),
      said('the summary', { isCompactSummary: true }),
      said('a helper’s brief', { isSidechain: true }),
      said([{ type: 'tool_result', content: 'ran' }]),
      said('<command-name>/clear</command-name>'),
      said('[Request interrupted by user]'),
      said('<system-reminder>\nhook words\n</system-reminder>'),
      said('<agent-message from="x">hi</agent-message>'),
      said('too long ago', {}, 49 * 60),
      queued('from a coordinator', { origin: { kind: 'coordinator' }, isMeta: true }),
      queued('a task ended', {
        commandMode: 'task-notification',
        origin: { kind: 'task-notification' },
      }),
    );
    const out = run(repo);
    expect(out.status).toBe(0);
    expect(out.line.slice(5, 7)).toEqual(['0', '0']);
  });

  it('counts a saved message as saved, without case, punctuation or spacing', () => {
    const long = 'Please move the lamp, the BIG one, to the other side of the door!';
    const repo = setup({
      'decisions.md':
        OLD +
        entry(9000, 'please move the lamp the big one\n> to the other side of the door') +
        entry(12, '“Yes.”'),
    });
    repo.log(said(long), said('yes'), said(`<system-reminder>x</system-reminder>\n${long}`, {}, 9));
    expect(run(repo).line.slice(5, 7)).toEqual(['3', '0']);
  });

  it('reads a long line of accented words whole', () => {
    const words = `a${'é'.repeat(9000)}`;
    const repo = setup({ 'decisions.md': OLD + entry(9000, words) });
    repo.log(said(words));
    expect(run(repo).line.slice(5, 7)).toEqual(['1', '0']);
  });

  it('wants a short message in an entry of its own time, as a whole word', () => {
    const repo = setup({
      'decisions.md': `${OLD}${entry(40, 'Yes')}${entry(5, 'Yesterday was fine')}`,
    });
    repo.log(said('Yes'));
    expect(run(repo).line.slice(5, 7)).toEqual(['1', '1']);
  });

  it('says unknown, not 0, with no log and with GitHub down', () => {
    const repo = setup();
    repo.fake('gh', 'exit 1');
    const out = run(repo);
    expect(out.status).toBe(2);
    expect(out.stdout).toContain('this chat’s log can’t be read');
    expect(out.stdout).toContain('GitHub can’t be read');
    expect(out.line.slice(4)).toEqual(['unknown', 'unknown', 'unknown', 'unknown', 'unknown']);
  });

  it('loses neither chat’s line in a race, with a page half written here', () => {
    const repo = setup({ [LOG]: 'first\n' });
    const other = join(repo.base, 'other');
    clone(repo.origin, other);
    commit(other, { [LOG]: 'first\ntheirs\n', 'history/theirs.md': 'x\n' });
    repo.write('now.md', 'half written\n');
    const out = repo.run('asked', '18', '1', '1');
    expect(out.status).toBe(0);
    const log = lines(repo.pushed(LOG));
    expect(log.map((line) => line[0]).slice(0, 2)).toEqual(['first', 'theirs']);
    expect(log[2]?.slice(1)).toEqual(['asked', 'session_me', '18', '1', '1']);
    expect(repo.pushed('now.md')).toBe(NOW);
    expect(repo.read('now.md')).toBe('half written\n');
    expect(git(repo.memory, 'status')).not.toContain('rebas');
    expect(repo.run('asked', '1', 'two', '3').status).toBe(2);
  });

  it('never runs or publishes what a message says', () => {
    const repo = setup();
    repo.log(said('$(touch ran) `touch ran` \'; touch ran; "'));
    expect(run(repo).status).toBe(1);
    expect(existsSync(join(repo.dir, 'ran'))).toBe(false);
    expect(git(repo.memory, 'log', '--format=%B')).not.toContain('touch');
  });
});

describe('the hooks with a memory', () => {
  it('session-start shows it at every start, in place of the facts, under 10,000 characters', () => {
    const repo = setup({
      'now.md': `${NOW}${'n'.repeat(5000)}\n`,
      'decisions.md': `${entry(900, 'é'.repeat(8000))}${entry(1, 'THE NEWEST')}`,
    });
    for (const source of ['startup', 'resume', 'compact', 'clear']) {
      const out = repo.start({ source, session_id: 'log-1' });
      expect(out.status, source).toBe(0);
      expect(out.stdout, source).toContain('----- now.md -----');
      expect(out.stdout, source).toContain('THE NEWEST');
      expect(out.stdout, source).toContain('Session setup');
      expect(out.stdout, source).not.toContain('Facts from GitHub');
      expect(out.stdout.length, source).toBeLessThanOrEqual(10_000);
    }
    const helper = repo.start({ source: 'compact', session_id: 'log-1', agent_id: 'a1' });
    expect(helper.stdout).not.toContain('now.md');
  }, 30_000);

  it('keep-going holds the chat once for a fault, even while a task runs', () => {
    const repo = setup();
    repo.log(said('Yes'));
    const running = { background_tasks: [{ status: 'running' }] };
    expect(repo.stop({ agent_id: 'a1', ...running }).status).toBe(0);
    expect(existsSync(join(repo.memory, LOG))).toBe(false);
    const out = repo.stop(running);
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('found a fault');
    expect(out.stderr).toContain('save it word for word');
    // Looked a moment ago: no second look, so no loop.
    expect(repo.stop({ stop_hook_active: true, ...running }).status).toBe(0);
    expect(repo.stop(running).status).toBe(0);
    expect(lines(repo.read(LOG))).toHaveLength(1);
    // Two hours on, it looks again.
    execFileSync('touch', [
      '-d',
      '121 minutes ago',
      join(repo.dir, '.git', 'waymark-session', 'looked-log-1'),
    ]);
    expect(repo.stop(running).status).toBe(2);
  });

  it('keep-going lets the stop through when the look is clean, unsure or too slow', () => {
    const running = { background_tasks: [{ status: 'running' }] };
    expect(setup().stop(running).status).toBe(0);
    const down = setup();
    down.fake('gh', 'exit 1');
    const unsure = down.stop(running);
    expect(unsure.status).toBe(0);
    expect(unsure.stderr).toContain('couldn’t finish');
    const slow = setup();
    slow.fake('gh', 'exec /bin/sleep 30');
    const began = Date.now();
    const out = slow.stop(running, { LOOK_TIMEOUT: '1' });
    expect(out.status).toBe(0);
    expect(out.stderr).toContain('couldn’t finish');
    expect(Date.now() - began).toBeLessThan(12_000);
  }, 30_000);
});

describe('with no memory folder', () => {
  it('the script does nothing', () => {
    const repo = setup();
    const none = { WAYMARK_MEMORY: join(repo.base, 'none') };
    for (const args of [['check'], ['save', 'x'], ['show', '9000'], ['score'], ['asked', '1']]) {
      expect(repo.runWith(none, ...args)).toMatchObject({ status: 0, stdout: '', stderr: '' });
    }
    expect(repo.runWith(none, 'dir').status).toBe(1);
  });

  it('both hooks behave as before', () => {
    const repo = setup();
    const none = { WAYMARK_MEMORY: join(repo.base, 'none'), ASKS_JSON: join(repo.base, 'a.json') };
    writeFileSync(
      none.ASKS_JSON,
      JSON.stringify([
        {
          number: 7,
          title: 'Desk',
          user: { login: 'adamzvulun' },
          labels: [{ name: 'front-desk' }],
          body: '- **Session:** session_me\n',
        },
      ]),
    );
    const out = repo.start({ source: 'compact', session_id: 'log-1' }, none);
    expect(out.stdout).toContain('Facts from GitHub');
    expect(out.stdout).not.toContain('now.md');
    repo.log(said('Yes'));
    expect(repo.stop({ background_tasks: [{ status: 'running' }] }, none)).toMatchObject({
      status: 0,
      stderr: '',
    });
    expect(existsSync(join(repo.dir, '.git', 'waymark-session', 'looked-log-1'))).toBe(false);
  }, 30_000);
});
