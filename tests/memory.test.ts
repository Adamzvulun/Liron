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

// The front desk's memory: scripts/memory.sh and the hooks that call it or clear the chat for it, on made-up pages. A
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
// Read once: the same call must give the same words after the minute turns.
const clock = Date.now();
const ago = (minutes: number) => new Date(clock - minutes * 60_000).toISOString();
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
    '.claude/hooks/clear-itself.sh',
  ]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(root, file), join(dir, file));
    chmodSync(join(dir, file), 0o755);
  }
  // A window of its own, so the hook is seen to read it.
  writeFileSync(join(dir, '.claude', 'settings.json'), '{ "autoCompactWindow": 1000 }\n');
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
    compact: (input: object | string = {}, extra: Record<string, string> = {}) =>
      run(
        '.claude/hooks/clear-itself.sh',
        [],
        typeof input === 'string'
          ? input
          : JSON.stringify({
              session_id: 'log-1',
              transcript_path: join(base, '.claude', 'projects', 'p', 'log-1.jsonl'),
              trigger: 'auto',
              custom_instructions: null,
              ...input,
            }),
        extra,
      ),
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
// A call that filled the chat this far, in the three counts that add up to it.
const full = (tokens: number, extra: object = {}) => ({
  type: 'assistant',
  timestamp: ago(4),
  message: {
    id: `full-${tokens}`,
    usage: {
      input_tokens: 1,
      cache_creation_input_tokens: 9,
      cache_read_input_tokens: tokens - 10,
    },
  },
  ...extra,
});
const flying = (words: string) => `${NOW}\n## In flight\n\n${words}\n`;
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

  const other = (repo: ReturnType<typeof setup>) => {
    const dir = join(repo.base, 'other');
    clone(repo.origin, dir);
    return dir;
  };
  const clean = (repo: ReturnType<typeof setup>) => {
    expect(git(repo.memory, 'status')).not.toContain('rebas');
    expect(git(repo.memory, 'stash', 'list')).toBe('');
  };

  // Entries that share their header, their blank lines and their words: a union merge would fold them.
  it('keeps both chats’ new entries of decisions.md whole', () => {
    const repo = setup();
    const theirs = other(repo);
    const header = entry(1, 'Yes').split('\n')[0];
    const a = `${header}\n\n> Yes\n\nabout the lamp\n\n`;
    const b = `${header}\n\n> Yes\n\nabout the door\n\n`;
    commit(theirs, { 'decisions.md': OLD + a });
    repo.write('decisions.md', OLD + b);
    const out = repo.run('save', 'x');
    expect(out.status, out.stdout).toBe(0);
    expect(repo.pushed('decisions.md')).toBe(OLD + a + b);
    expect(repo.read('decisions.md')).toBe(OLD + a + b);
    expect(repo.run('check')).toMatchObject({ status: 0, stdout: '' });
    git(theirs, 'pull', '-q');
    expect(repo.runWith({ WAYMARK_MEMORY: theirs }, 'check')).toMatchObject({ status: 0 });
    clean(repo);
  });

  it('pushes two unpushed commits’ entries after the other chat’s', () => {
    const repo = setup();
    const [a, b, c] = [entry(3, 'theirs'), entry(2, 'one'), entry(1, 'two')];
    commit(other(repo), { 'decisions.md': OLD + a });
    repo.write('decisions.md', OLD + b);
    git(repo.memory, 'commit', '-q', '-a', '-m', 'one');
    repo.write('decisions.md', OLD + b + c);
    expect(repo.run('save', 'two').status).toBe(0);
    expect(repo.pushed('decisions.md')).toBe(OLD + a + b + c);
  });

  it.each([
    ['refused', `${'x'.repeat(6001)}\n`, 'save', 1],
    ['not committed', 'mine\n', 'asked', 0],
  ])(
    'gets the decision up when our now.md is %s and the other chat rewrote it',
    (_, mine, how, status) => {
      const repo = setup();
      const [a, b, c] = [entry(3, 'theirs'), entry(2, 'mine'), entry(1, 'later')];
      commit(other(repo), { 'now.md': 'theirs\n', 'decisions.md': OLD + a });
      repo.write('now.md', mine);
      repo.write('decisions.md', OLD + b);
      if (how === 'asked') git(repo.memory, 'commit', '-q', '-m', 'd', 'decisions.md');
      const out = repo.run(...(how === 'save' ? ['save', 'x'] : ['asked', '1', '0', '0']));
      expect(out.status, out.stdout).toBe(status);
      expect(out.stdout).toContain('the other chat changed now.md too');
      expect(repo.pushed('decisions.md')).toBe(OLD + a + b);
      expect(repo.pushed('now.md')).toBe('theirs\n');
      expect(repo.read('now.md')).toBe(mine);
      clean(repo);
      // The next decision goes up too.
      repo.write('decisions.md', OLD + b + c);
      repo.run('save', 'y');
      expect(repo.pushed('decisions.md')).toBe(OLD + a + b + c);
      expect(repo.pushed('now.md')).toBe('theirs\n');
      expect(repo.read('now.md')).toBe(mine);
    },
  );

  it('still stops when our refused decisions.md edits an old entry', () => {
    const repo = setup();
    commit(other(repo), { 'decisions.md': OLD + entry(2, 'theirs') });
    const edited = OLD.replace('green', 'red');
    repo.write('decisions.md', edited);
    repo.write('history/a.md', 'a\n');
    const out = repo.run('save', 'x');
    expect(out.status).toBe(2);
    expect(out.stdout).toContain('changes an old entry');
    expect(repo.read('decisions.md')).toBe(edited);
    clean(repo);
  });

  it('sees that both changed a file with a space in its name', () => {
    const repo = setup({ 'history/a b.md': 'old\n' });
    commit(other(repo), { 'history/a b.md': 'theirs\n' });
    repo.write('history/a b.md', 'mine\n');
    const out = repo.run('asked', '1', '0', '0');
    expect(out.stdout).toContain('changed history/a b.md too');
    expect(repo.read('history/a b.md')).toBe('mine\n');
    clean(repo);
  });

  // Runs the command `push` printed, as a chat would.
  const runRemedy = (repo: ReturnType<typeof setup>, out: string, memory = repo.memory) => {
    const remedy = /^to join them: (.*)$/m.exec(out)?.[1] ?? 'exit 9';
    const env = {
      PATH: `${join(repo.base, 'bin')}:${process.env.PATH}`,
      HOME: repo.base,
      WAYMARK_MEMORY: memory,
    };
    return spawnSync('bash', ['-c', remedy], { cwd: repo.dir, env, encoding: 'utf8' });
  };

  it('quotes the folder and the file in the commands it prints', () => {
    const file = "history/it's a b.md";
    const repo = setup({ [file]: 'old\n' });
    const memory = join(repo.base, "the desk's memory");
    clone(repo.origin, memory);
    commit(other(repo), { [file]: 'theirs\n' });
    writeFileSync(join(memory, file), 'mine\n');
    const out = repo.runWith({ WAYMARK_MEMORY: memory }, 'asked', '1', '0', '0');
    const shown = /theirs: (git .*)$/m.exec(out.stdout)?.[1] ?? 'exit 9';
    expect(spawnSync('bash', ['-c', shown], { encoding: 'utf8' }).stdout).toBe('theirs\n');
    const joined = runRemedy(repo, out.stdout, memory);
    expect(joined.status, joined.stdout + joined.stderr).toBe(0);
    expect(readFileSync(join(memory, file), 'utf8')).toBe('theirs\n');
    expect(readFileSync(join(memory, `${file}.mine`), 'utf8')).toBe('mine\n');
  });

  const F = 'history/a.md';
  it.each([
    // what: the file at the start, theirs, ours; null is no file.
    ['we deleted it', 'old\n', 'theirs\n', null],
    ['both added it', null, 'theirs\n', 'mine\n'],
    ['they deleted it', 'old\n', null, 'mine\n'],
  ])('prints a remedy that works when %s', (_, start, theirs, mine) => {
    const repo = setup(start === null ? {} : { [F]: start });
    const dir = other(repo);
    if (theirs === null) {
      git(dir, 'rm', '-q', F);
      commit(dir, {});
    } else commit(dir, { [F]: theirs });
    if (mine === null) rmSync(join(repo.memory, F));
    else repo.write(F, mine);
    const out = repo.run('save', 'x');
    expect(out.stdout).toContain(
      theirs === null ? `the other chat deleted ${F}` : `the other chat changed ${F} too`,
    );
    const joined = runRemedy(repo, out.stdout);
    expect(joined.status, joined.stdout + joined.stderr).toBe(0);
    expect(existsSync(join(repo.memory, F)) ? repo.read(F) : null).toBe(theirs);
    if (mine !== null) expect(repo.read(`${F}.mine`)).toBe(mine);
    expect(repo.run('save', 'joined').status).toBe(0);
    clean(repo);
  });

  it('never overwrites an earlier copy set aside', () => {
    const repo = setup();
    repo.write('now.md.mine', 'earlier\n');
    commit(other(repo), { 'now.md': 'theirs\n' });
    repo.write('now.md', 'mine\n');
    const out = repo.run('save', 'x').stdout;
    expect(runRemedy(repo, out).status).toBe(0);
    expect(repo.read('now.md.mine')).toBe('earlier\n');
    expect(repo.read('now.md.2.mine')).toBe('mine\n');
    // Run again, it stops: nothing is moved onto the copy.
    repo.write('now.md', 'later\n');
    expect(runRemedy(repo, out).status).not.toBe(0);
    expect(repo.read('now.md.2.mine')).toBe('mine\n');
    expect(repo.read('now.md')).toBe('later\n');
  });

  it.each(['the rebase', 'the join without the folder', 'the commit of the rest'])(
    'says the two chats’ commits can’t be joined when %s fails',
    (which) => {
      const repo = setup({ [F]: 'old\n' });
      const edited = which !== 'the commit of the rest';
      commit(other(repo), {
        'decisions.md': OLD + entry(2, 'theirs'),
        ...(which === 'the rebase' ? {} : { [F]: 'theirs\n' }),
      });
      // An old entry changed and committed by hand can't be appended to theirs.
      if (edited) {
        repo.write('decisions.md', OLD.replace('green', 'red'));
        git(repo.memory, 'commit', '-q', '-a', '-m', 'by hand');
      }
      if (which === 'the join without the folder') repo.write(F, 'mine\n');
      if (which === 'the commit of the rest') {
        repo.write(F, 'mine\n');
        git(repo.memory, 'commit', '-q', '-a', '-m', 'mine');
        writeFileSync(
          join(repo.memory, '.git', 'hooks', 'commit-msg'),
          '#!/bin/sh\n! grep -q "^All but" "$1"\n',
          { mode: 0o755 },
        );
        repo.write('history/b.md', 'b\n');
        git(repo.memory, 'add', 'history/b.md');
        git(repo.memory, 'commit', '-q', '-m', 'b');
      }
      const out = repo.run('asked', '1', '0', '0');
      expect(out.status).toBe(2);
      expect(out.stdout).toContain('commits can’t be joined. Nothing is lost');
      expect(out.stdout).not.toContain('reached');
      expect(git(repo.memory, 'status')).not.toContain('rebas');
    },
  );

  it('keeps our now.md when both chats committed one, and says how to join them', () => {
    const repo = setup();
    commit(other(repo), { 'now.md': 'theirs\n' });
    repo.write('now.md', 'mine\n');
    repo.write('decisions.md', OLD + entry(1, 'mine'));
    const out = repo.run('save', 'x');
    expect(out.status).toBe(2);
    expect(out.stdout).toContain('the other chat changed now.md too');
    expect(repo.pushed('now.md')).toBe('theirs\n');
    expect(repo.pushed('decisions.md')).toBe(OLD + entry(1, 'mine'));
    expect(repo.read('now.md')).toBe('mine\n');
    clean(repo);
    const joined = runRemedy(repo, out.stdout);
    expect(joined.status, joined.stdout + joined.stderr).toBe(0);
    expect(repo.read('now.md')).toBe('theirs\n');
    expect(repo.read('now.md.mine')).toBe('mine\n');
    repo.write('now.md', 'theirs and mine\n');
    expect(repo.run('save', 'joined').status).toBe(0);
    expect(repo.pushed('now.md')).toBe('theirs and mine\n');
    expect(git(repo.memory, 'ls-files')).not.toContain('.mine');
    clean(repo);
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
    expect(out.stdout).toContain(
      'not in decisions.md, save it word for word under this header: ## ',
    );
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

  // jq 1.7 takes quadratic time on one long string: the old look needed over 90 seconds here.
  it('finds a message against a page of 300,000 characters in time', () => {
    const old = entry(9000, 'Paint the lamp green, please; then (maybe) move the door. No!');
    const repo = setup({ 'decisions.md': OLD + old.repeat(3000) });
    repo.log(said('Yes'));
    const began = Date.now();
    const out = run(repo);
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/under this header: ## .* UTC Yes$/m);
    expect(Date.now() - began).toBeLessThan(30_000);
  }, 200_000);

  it('takes no long message that only two entries together hold', () => {
    const repo = setup({
      'decisions.md': `${OLD}${entry(9, 'please move the lamp the big one')}${entry(8, 'to the other side of the door')}`,
    });
    repo.log(said('please move the lamp the big one to the other side of the door'));
    expect(run(repo).line.slice(5, 7)).toEqual(['1', '1']);
  });

  const slash = (args: string) =>
    said(
      `<command-message>ponytail</command-message>\n<command-name>/ponytail</command-name>${args}`,
    );

  it('takes what Adam typed after a slash command for his words', () => {
    const repo = setup();
    repo.log(slash('\n<command-args>Make the lamp red</command-args>'));
    expect(run(repo).stdout).toMatch(/under this header: ## .* UTC Make the lamp red$/m);
  });

  it('takes no bare slash command for his words', () => {
    const repo = setup();
    repo.log(slash(''), slash('<command-args> </command-args>'));
    expect(run(repo).line.slice(5, 7)).toEqual(['0', '0']);
  });

  it('says under which header a message belongs, and that a long one is cut', () => {
    const repo = setup();
    repo.log(said('a'.repeat(300), {}, 90));
    const out = run(repo).stdout;
    const header = `## ${ago(90).slice(0, 16).replace('T', ' ')} UTC`;
    expect(out).toContain(`under this header: ${header} ${'a'.repeat(200)} (cut at 200 characters`);
    repo.write('decisions.md', `${OLD}${header}\n\n> ${'a'.repeat(300)}\n`);
    expect(run(repo).line.slice(5, 7)).toEqual(['1', '0']);
  });

  // A made-up row: the shape is from the tool’s schema, no real one has been seen.
  const card = (toolUseResult: unknown) =>
    said([{ type: 'tool_result', content: 'ran' }], { toolUseResult });
  const questions = [{ question: 'Which lamp?' }];

  it('takes the answers on a question card for Adam’s words', () => {
    const repo = setup();
    repo.log(card({ questions, answers: { 'Which lamp?': 'The tall one' } }));
    const out = run(repo);
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/under this header: ## .* UTC The tall one$/m);
    expect(out.line.slice(5, 7)).toEqual(['1', '1']);
  });

  it('takes no dismissed card and no other tool’s result for his words', () => {
    const repo = setup();
    repo.log(
      card('User dismissed the question'),
      card({ questions }),
      card({ questions, answers: {} }),
      card({ answers: { a: 'from another tool' } }),
      card({ questions, answers: 'text' }),
      card({ stdout: 'ran' }),
    );
    expect(run(repo).line.slice(5, 7)).toEqual(['0', '0']);
  });

  it('reads only the end of a long log, and says so when that isn’t 48 hours', () => {
    const repo = setup();
    const end = { MEMORY_LOG_BYTES: '2000' };
    const filler = { type: 'attachment', text: 'x'.repeat(3000) };
    repo.log(said('Long ago in the file'), call('a', 10), filler, call('b', 5));
    const short = repo.runWith(end, 'score');
    expect(short.stdout).toContain('Calls: 1, tokens re-read: 5.');
    expect(short.stdout).toContain('doesn’t reach back 48 hours');
    expect(short.status).toBe(2);
    repo.log(filler, { type: 'attachment', timestamp: ago(49 * 60) }, call('c', 7));
    const long = repo.runWith(end, 'score');
    expect(long.stdout).not.toContain('doesn’t reach back');
    expect(long.status).toBe(0);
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

  const role = (repo: ReturnType<typeof setup>, name: string) => {
    mkdirSync(join(repo.dir, '.git', 'waymark-session'), { recursive: true });
    writeFileSync(join(repo.dir, '.git', 'waymark-session', 'role'), `${name}\n`);
  };

  it('session-start gives a dispatcher its own issue after a compaction or a /clear', () => {
    const repo = setup();
    role(repo, 'dispatcher');
    const issues = join(repo.base, 'a.json');
    writeFileSync(
      issues,
      JSON.stringify([
        {
          number: 21,
          title: 'Dispatch',
          user: { login: 'adamzvulun' },
          labels: [{ name: 'dispatcher' }],
          body: '- **Next:** watch\n- **Session:** session_me\n',
        },
      ]),
    );
    for (const source of ['compact', 'clear']) {
      const out = repo.start({ source, session_id: 'log-1' }, { ASKS_JSON: issues }).stdout;
      expect(out, source).toContain('- **Next:** watch');
      expect(out, source).toContain('`scripts/memory.sh show 9000`');
      expect(out, source).not.toContain('----- now.md -----');
    }
    const plain = repo.start({ source: 'startup', session_id: 'log-1' }, { ASKS_JSON: issues });
    expect(plain.stdout).toContain('----- now.md -----');
    expect(plain.stdout).not.toContain('Facts from GitHub');
  }, 30_000);

  it('keep-going never looks at the memory for a dispatcher', () => {
    const repo = setup();
    repo.log(said('Yes'));
    role(repo, 'dispatcher');
    const running = { background_tasks: [{ status: 'running' }] };
    expect(repo.stop(running)).toMatchObject({ status: 0, stderr: '' });
    expect(existsSync(join(repo.memory, LOG))).toBe(false);
    role(repo, 'front-desk');
    expect(repo.stop(running).status).toBe(2);
  });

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

  it('keep-going holds the chat for a fault found before a slow push was cut short', () => {
    const running = { background_tasks: [{ status: 'running' }] };
    for (const [message, status] of [
      ['Yes', 2],
      [null, 0],
    ] as const) {
      const repo = setup();
      writeFileSync(join(repo.origin, 'hooks', 'pre-receive'), '#!/bin/sh\nexec /bin/sleep 30\n', {
        mode: 0o755,
      });
      repo.log(message ? said(message) : call('a', 1));
      const out = repo.stop(running, { LOOK_TIMEOUT: '3' });
      expect(out.status, out.stderr).toBe(status);
      expect(out.stderr).toContain(message ? 'found a fault' : 'couldn’t finish');
    }
  }, 30_000);

  it('keep-going holds the chat once when the other chat changed a page too, and says how to join', () => {
    const repo = setup();
    const other = join(repo.base, 'other');
    clone(repo.origin, other);
    commit(other, { 'now.md': 'theirs\n' });
    repo.write('now.md', 'mine\n');
    const running = { background_tasks: [{ status: 'running' }] };
    const out = repo.stop(running);
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('to join them: (cd ');
    expect(repo.read('now.md')).toBe('mine\n');
    expect(repo.stop({ stop_hook_active: true, ...running }).status).toBe(0);
  });

  it('keep-going holds the chat once when nothing could be pushed', () => {
    const repo = setup();
    writeFileSync(join(repo.origin, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', {
      mode: 0o755,
    });
    const running = { background_tasks: [{ status: 'running' }] };
    const out = repo.stop(running);
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('not pushed');
    expect(git(repo.memory, 'show', `HEAD:${LOG}`)).toContain('look');
    expect(repo.stop({ stop_hook_active: true, ...running }).status).toBe(0);
  });

  // GitHub slow for the ask and hung for the rest: the hold stands, inside the hook’s 30 seconds.
  it('keep-going still holds a work session, in time, when GitHub hangs', () => {
    const repo = setup();
    const ask = JSON.stringify([
      { number: 7, title: 'Desk', user: { login: 'adamzvulun' }, labels: [{ name: 'ask' }] },
    ]);
    // The push hangs too: unlike a hung `gh`, its `git` holds the hook’s own output open.
    writeFileSync(join(repo.origin, 'hooks', 'pre-receive'), '#!/bin/sh\nexec /bin/sleep 30\n', {
      mode: 0o755,
    });
    repo.fake(
      'gh',
      `case "$*" in *labels=ask*) /bin/sleep 7; echo '${ask}' ;; *labels=*) exec /bin/sleep 30 ;; *) echo '[{"number":5}]' ;; esac`,
    );
    mkdirSync(join(repo.dir, '.git', 'waymark-session'), { recursive: true });
    writeFileSync(join(repo.dir, '.git', 'waymark-session', 'role'), 'work\n');
    const began = Date.now();
    const out = repo.stop({}, { LOOK_TIMEOUT: '2' });
    expect(out.status, out.stderr).toBe(2);
    expect(out.stderr).toContain('Ask #7');
    // 2 for the look and 9 for the reads; waiting for the look’s push and reading in turn took 19.
    expect(Date.now() - began).toBeLessThan(15_000);
  }, 60_000);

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

describe('the front desk clears itself', () => {
  const role = (repo: ReturnType<typeof setup>, name: string) => {
    mkdirSync(join(repo.dir, '.git', 'waymark-session'), { recursive: true });
    writeFileSync(join(repo.dir, '.git', 'waymark-session', 'role'), `${name}\n`);
  };
  const mark = (repo: ReturnType<typeof setup>) =>
    join(repo.dir, '.git', 'waymark-session', 'cleared-log-1');
  const flight = (repo: ReturnType<typeof setup>) =>
    join(repo.dir, '.git', 'waymark-session', 'flight-log-1');
  const stop = (repo: ReturnType<typeof setup>, input: object = {}) =>
    repo.stop({
      transcript_path: join(repo.base, '.claude', 'projects', 'p', 'log-1.jsonl'),
      background_tasks: [{ status: 'running' }],
      ...input,
    });
  const write = (repo: ReturnType<typeof setup>, page: string) => {
    repo.write('now.md', page);
    expect(repo.run('save', 'x').status).toBe(0);
  };
  // A front desk whose memory holds all that Adam said, not yet asked what it has in hand.
  const fresh = (page = NOW) => {
    const repo = setup({ 'now.md': page, 'decisions.md': OLD + entry(5, 'Yes, the tall lamp') });
    role(repo, 'front-desk');
    repo.log(said('Yes, the tall lamp'), call('a', 1));
    return repo;
  };
  // One that was asked at 70%, and wrote it down.
  const desk = () => {
    const repo = fresh();
    repo.log(full(700));
    expect(stop(repo).status).toBe(2);
    write(repo, flying('- painting; next, the door'));
    return repo;
  };
  const after = (repo: ReturnType<typeof setup>) =>
    repo.start({ source: 'compact', session_id: 'log-1' }).stdout;
  const CLEARED = 'This chat was cleared on purpose';

  it('asks for a two-line summary when all is saved, and then tells the chat to go on', () => {
    const repo = desk();
    const out = repo.compact();
    expect(out).toMatchObject({ status: 0, stderr: '' });
    expect(out.stdout).toContain('write only these two lines');
    expect(out.stdout).toContain('word for word');
    expect(out.stdout.length).toBeLessThan(10_000);
    expect(existsSync(mark(repo))).toBe(true);
    const next = after(repo);
    expect(next).toContain(CLEARED);
    expect(next).toContain('Don’t replace yourself');
    expect(next).toContain('go on from *In flight* in `now.md`');
    expect(next).toContain('read that file in full if it is cut here');
    expect(next).toContain('first three clearings is tested before anything that can’t be undone');
    expect(next).toContain('skill `run-asks`, *The front desk’s memory*');
    expect(next).toContain('`Clearing <n> of 3 tested`');
    expect(next).toContain('----- now.md -----');
    // The mark is used once.
    expect(existsSync(mark(repo))).toBe(false);
    expect(after(repo)).not.toContain(CLEARED);
  });

  it('still prints under 10,000 characters after a clearing, with a long memory', () => {
    const repo = desk();
    repo.compact();
    repo.write('now.md', `${NOW}${'n'.repeat(12_000)}\n`);
    repo.write('decisions.md', entry(1, 'é'.repeat(12_000)));
    const next = after(repo);
    expect(next).toContain(CLEARED);
    expect(next.length).toBeLessThanOrEqual(10_000);
  });

  // A log longer than the part that is read, which the variable makes small.
  const filler = { type: 'attachment', text: 'x'.repeat(3000) };
  const boundary = { type: 'system', subtype: 'compact_boundary', timestamp: ago(3) };
  const END = { MEMORY_LOG_BYTES: '2000' };

  it('clears on the end of a long log that reaches the last compaction', () => {
    const repo = desk();
    repo.log(said('Said before the part read'), filler, boundary, call('b', 1));
    const out = repo.compact({}, END);
    expect(out).toMatchObject({ status: 0, stderr: '' });
    expect(out.stdout).toContain('write only these two lines');
  });

  it.each<[string, object[], string]>([
    ['doesn’t reach the last compaction', [boundary, filler, call('b', 1)], 'log can’t be read'],
    ['has only a helper’s compaction', [filler, { ...boundary, isSidechain: true }], 'be read'],
    ['holds an unsaved message', [filler, boundary, said('And the door')], 'decisions.md: 1'],
  ])('leaves the ordinary summary when the end of a long log %s', (_, rows, why) => {
    const repo = desk();
    repo.log(...rows, call('c', 1));
    ordinary(repo, repo.compact({}, END), why);
  });

  it.each([{ trigger: 'manual' }, { trigger: undefined }])(
    'clears only at an automatic compaction: %j',
    (input) => {
      const repo = desk();
      repo.compact(); // a mark from a compaction that never came
      ordinary(repo, repo.compact(input), 'not an automatic compaction');
    },
  );

  it('keeps the mark through a helper’s compaction', () => {
    const repo = desk();
    repo.compact();
    repo.start({ source: 'compact', session_id: 'log-1', agent_id: 'a1' });
    expect(existsSync(mark(repo))).toBe(true);
    expect(existsSync(flight(repo))).toBe(true);
  });

  it('holds the chat once at 70% of the window, even while a task runs', () => {
    const repo = fresh();
    repo.log(full(700));
    const out = stop(repo);
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('## In flight');
    expect(out.stderr).toContain('scripts/memory.sh save "<message>"');
    expect(out.stderr).toContain(
      'rewrite and save it whenever this changes, until you are cleared',
    );
    expect(existsSync(flight(repo))).toBe(true);
    // A second stop, and a fuller chat, are not held for it again.
    expect(stop(repo, { stop_hook_active: true }).stderr).not.toContain('## In flight');
    repo.log(full(900));
    expect(stop(repo).stderr).not.toContain('## In flight');
  });

  it.each<[string, (repo: ReturnType<typeof setup>) => unknown]>([
    ['below 70%', (r) => r.log(full(699))],
    ['a helper’s row is the full one', (r) => r.log(full(100), full(900, { isSidechain: true }))],
    ['the chat was emptied since', (r) => r.log(full(900), full(100))],
    ['the dispatcher', (r) => (r.log(full(900)), role(r, 'dispatcher'))],
    ['a work chat', (r) => (r.log(full(900)), role(r, 'work'))],
    ['a chat with no mark', (r) => (r.log(full(900)), role(r, ''))],
    ['a helper’s stop', (r) => (r.log(full(900)), { agent_id: 'a1' })],
    ['no log is named', (r) => (r.log(full(900)), { transcript_path: undefined })],
    ['the log isn’t there', (r) => ({ transcript_path: join(r.base, 'none') })],
    [
      'the window can’t be read',
      (r) => (r.log(full(900)), writeFileSync(join(r.dir, '.claude', 'settings.json'), 'x')),
    ],
    ['now.md can’t be read', (r) => (r.log(full(900)), rmSync(join(r.memory, 'now.md')))],
  ])('holds no chat for In flight: %s', (_, spoil) => {
    const repo = fresh();
    const input = spoil(repo);
    expect(stop(repo, Object(input)).stderr).not.toContain('## In flight');
    expect(existsSync(flight(repo))).toBe(false);
  });

  it('asks again after the next filling, whichever summary was written', () => {
    const repo = desk();
    repo.log(said('And paint the door'));
    expect(repo.compact().stdout).toBe('');
    after(repo);
    expect(existsSync(flight(repo))).toBe(false);
    expect(stop(repo).stderr).toContain('## In flight');
  });

  it.each<[string, string, string | null, string]>([
    ['it was never asked', flying('- painting'), null, 'wasn’t asked'],
    ['there is no In flight', NOW, `${NOW}- #6 the door\n`, 'nothing under In flight'],
    ['In flight is empty', NOW, `${NOW}## In flight\n\n## Later\n- door\n`, 'nothing under'],
    ['In flight is older than the call', flying('- painting'), '', 'isn’t written since'],
    [
      'only another line of now.md changed',
      flying('- painting'),
      `- #6 the door\n${flying('- painting')}\n## Later\n\n- glass\n`,
      'isn’t written since',
    ],
  ])('leaves the ordinary summary when %s', (_, before, later, why) => {
    const repo = fresh(before);
    if (later !== null) {
      repo.log(full(700));
      expect(stop(repo).status).toBe(2);
      if (later) write(repo, later);
    }
    ordinary(repo, repo.compact(), why);
  });

  type Repo = ReturnType<typeof setup>;
  const ordinary = (repo: Repo, out: ReturnType<Repo['compact']>, why: string) => {
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toBe('');
    expect(out.stderr).toContain(why);
    expect(out.stderr.trim().split('\n')).toHaveLength(1);
    expect(existsSync(mark(repo))).toBe(false);
  };

  it.each<[string, (repo: Repo) => void, string]>([
    ['now.md is not committed', (r) => r.write('now.md', 'new\n'), 'isn’t committed'],
    [
      'decisions.md is not committed',
      (r) => r.write('decisions.md', `${r.read('decisions.md')}more\n`),
      'isn’t committed',
    ],
    [
      'a commit is not pushed',
      (r) => {
        r.write('now.md', `${r.read('now.md')}new\n`);
        git(r.memory, 'commit', '-q', '-a', '-m', 'm');
      },
      'isn’t pushed',
    ],
    [
      'a message of Adam’s is not in decisions.md',
      (r) => r.log(said('And paint the door')),
      'not in decisions.md: 1',
    ],
    ['offline', (r) => rmSync(r.origin, { recursive: true }), 'can’t be reached'],
    [
      'the chat’s log is missing',
      (r) => rmSync(join(r.base, '.claude'), { recursive: true }),
      'log can’t be read',
    ],
    [
      'the log has a shape nobody knows',
      (r) => writeFileSync(join(r.base, '.claude', 'projects', 'p', 'log-1.jsonl'), 'x\n'),
      'log can’t be read',
    ],
    [
      'the memory is no checkout',
      (r) => rmSync(join(r.memory, '.git'), { recursive: true }),
      'not a git checkout',
    ],
    ['there is no memory', (r) => rmSync(r.memory, { recursive: true }), 'there is no memory'],
    ['it is switched off', (r) => r.write('no-clearing', ''), 'no-clearing'],
  ])('leaves the ordinary summary when %s, and says no clearing', (_, spoil, why) => {
    const repo = desk();
    repo.compact(); // a mark from a compaction that never came
    spoil(repo);
    ordinary(repo, repo.compact(), why);
    expect(after(repo)).not.toContain(CLEARED);
  });

  it('leaves the ordinary summary when the check is too slow', () => {
    const repo = desk();
    git(repo.memory, 'config', 'remote.origin.uploadpack', 'exec /bin/sleep 3 #');
    const began = Date.now();
    ordinary(repo, repo.compact({}, { CLEAR_TIMEOUT: '1' }), 'took too long');
    expect(Date.now() - began).toBeLessThan(2500);
  });

  it.each([
    ['', 'input can’t be read'],
    ['not json', 'input can’t be read'],
    ['{}', 'no session id'],
  ])('leaves the ordinary summary for the input %j', (input, why) => {
    const repo = desk();
    ordinary(repo, repo.compact(input), why);
  });

  it.each<[string, string, object]>([
    ['the dispatcher', 'dispatcher', {}],
    ['a work chat', 'work', {}],
    ['a chat with no mark', '', {}],
    ['a helper', 'front-desk', { agent_id: 'a1', agent_type: 'researcher' }],
    ['a chat run as an agent', 'front-desk', { agent_type: 'researcher' }],
  ])('says nothing to %s', (_, name, input) => {
    const repo = desk();
    role(repo, name);
    expect(repo.compact(input)).toMatchObject({ status: 0, stdout: '', stderr: '' });
    expect(existsSync(mark(repo))).toBe(false);
  });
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
