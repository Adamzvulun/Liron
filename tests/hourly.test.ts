import { execFileSync, spawnSync } from 'node:child_process';
import {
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
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// scripts/hourly.sh: the looks are stubs that say what a test writes, and a bare repository holds
// the pulse branches.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'hourly-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
vi.setConfig({ testTimeout: 30_000 });

type Look = 'check' | 'front' | 'tidy' | 'pulse' | 'parts' | 'overlap';
type Says = { out?: string; code?: number; err?: string };
const front = (next: string, session = 'session_w') =>
  `${JSON.stringify({ number: 7, title: 'Seven', state: 'working', next, session })}\n`;
const report = (...chats: string[]) => `${['dev checkpoint: green', ...chats].join('\n\n')}\n`;
const working = (minutes = 3) =>
  `#7: WORKING (session_w)\n  compacted 0 times\n  builder on #9: ${minutes} min, last step 0 min before the report\n  used: lead on piece unknown: time 5 min, output 18k`;

function setup() {
  const dir = mkdtempSync(join(tmp, 'case-'));
  const repo = join(dir, 'repo');
  const origin = join(dir, 'origin.git');
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  };
  execFileSync('git', ['init', '-q', '--bare', origin]);
  execFileSync('git', ['init', '-q', '-b', 'dev', repo]);
  const git = (args: string[], more: object = {}) =>
    execFileSync('git', ['-C', repo, ...args], { env: { ...env, ...more }, encoding: 'utf8' });
  git(['remote', 'add', 'origin', origin]);
  const tree = git(['write-tree']).trim();
  const pulse = (name: string, minutes: number) => {
    const at = `${Math.floor(Date.now() / 1000) - minutes * 60} +0000`;
    const commit = git(['commit-tree', tree, '-m', 'pulse'], { GIT_COMMITTER_DATE: at }).trim();
    git(['push', '-qf', 'origin', `${commit}:refs/heads/claude/pulse-${name}`]);
  };

  const scripts = join(repo, 'scripts');
  mkdirSync(scripts);
  copyFileSync(join(root, 'scripts', 'hourly.sh'), join(scripts, 'hourly.sh'));
  const stub = (file: string, text: string) => writeFileSync(join(scripts, file), text);
  const says = (name: Look) => `cat "${dir}/${name}.out"; cat "${dir}/${name}.err" >&2
exit "$(cat "${dir}/${name}.code")"`;
  // Sourced, asks.sh gives hourly.sh its names and the parts that are open.
  stub(
    'asks.sh',
    `#!/usr/bin/env bash
root="${repo}" dev_branch=dev branch_prefix=claude/ part_label=part
asks() { cat "${dir}/parts.json"; }
[ "\${BASH_SOURCE[0]}" = "$0" ] || return 0
case $1 in
check) ${says('check')} ;;
front) ${says('front')} ;;
esac
`,
  );
  stub('tidy.sh', `#!/usr/bin/env bash\n${says('tidy')}\n`);
  stub('pulse.sh', `#!/usr/bin/env bash\n${says('pulse')}\n`);
  stub(
    'parts.sh',
    `#!/usr/bin/env bash
case $1 in
check) ${says('parts')} ;;
overlap) ${says('overlap')} ;;
esac
`,
  );
  for (const file of ['asks.sh', 'hourly.sh', 'tidy.sh', 'pulse.sh', 'parts.sh'])
    chmodSync(join(scripts, file), 0o755);

  const set = (name: Look, { out = '', code = 0, err = '' }: Says) => {
    writeFileSync(join(dir, `${name}.out`), out);
    writeFileSync(join(dir, `${name}.err`), err);
    writeFileSync(join(dir, `${name}.code`), String(code));
  };
  for (const name of ['check', 'parts', 'overlap'] as const) set(name, {});
  set('tidy', { out: 'tidy: nothing to tidy\n' });
  set('front', { out: front('10:00 building') });
  set('pulse', { out: report(working()) });
  writeFileSync(join(dir, 'parts.json'), '[]');
  pulse('7', 4);

  const state = join(repo, '.git', 'waymark-session');
  const memory = join(state, 'hourly.json');
  const run = () => {
    const r = spawnSync(join(scripts, 'hourly.sh'), [], { env, encoding: 'utf8', timeout: 25_000 });
    return { code: r.status, out: r.stdout, err: r.stderr, lines: r.stdout.trim().split('\n') };
  };
  // Makes what is remembered that many minutes older.
  const age = (minutes: number) => {
    const held = JSON.parse(readFileSync(memory, 'utf8')) as Record<
      string,
      { since: number; at: number }
    >;
    for (const one of Object.values(held)) {
      one.since -= minutes * 60;
      one.at -= minutes * 60;
    }
    writeFileSync(memory, JSON.stringify(held));
  };
  return { dir, repo, set, run, age, pulse, memory, full: join(state, 'hourly.txt') };
}

const TIDY =
  '#5: s has it, but no pulse and no edit of the issue for 2 h: look at that chat (get_session)';

describe('hourly.sh', () => {
  it('shows everything on the first run, and one line when the same comes again', () => {
    const w = setup();
    w.set('check', { out: '#3 is working without a Next line\n', code: 1 });
    w.set('tidy', { out: `${TIDY}\n`, code: 1 });
    const first = w.run();
    expect(first.err).toBe('');
    expect(first.code).toBe(0);
    expect(first.lines.slice(0, 4)).toEqual([
      expect.stringMatching(/^#7 WORKING · report [45] min old · session_w$/),
      'new · asks check: #3 is working without a Next line',
      'new · front: #7 (working) session_w Seven',
      `new · tidy: ${TIDY}`,
    ]);
    expect(first.lines[4]).toBe(`hourly: 3 new, 0 gone · 0 unchanged · front #7 · full: ${w.full}`);
    const second = w.run();
    expect(second.lines).toEqual([
      `hourly: nothing new or gone · 2 unchanged (oldest 0 min) · front #7 · full: ${w.full}`,
    ]);
  });

  it('keeps every line of every look in the file, and no usage line on the screen', () => {
    const w = setup();
    const long = `#3 ${'x'.repeat(400)}`;
    w.set('check', { out: `${long}\u001b[31m\n`, code: 1 });
    const { out } = w.run();
    expect(out).not.toContain('used:');
    expect(out).not.toContain('\u001b');
    expect(out).toContain('…');
    expect(
      Math.max(
        ...out
          .split('\n')
          .slice(0, -2)
          .map((l) => l.length),
      ),
    ).toBeLessThanOrEqual(200);
    const full = readFileSync(w.full, 'utf8');
    expect(full).toContain(`${long}[31m`);
    expect(full).toContain('used: lead on piece unknown');
    expect(full).not.toContain('\u001b');
    expect(existsSync(join(w.repo, 'hourly.txt'))).toBe(false);
  });

  it('does not call a fault new when only its minutes, tokens or times changed', () => {
    const w = setup();
    const chat = (n: number, at: string) =>
      report(
        `#7: STUCK (session_w)\n  STUCK: builder on #9, silent for ${n} min\n  WAITING #8: ${n}th in line, since ${at}`,
      );
    w.set('pulse', { out: chat(16, '10:00 UTC') });
    w.set('tidy', { out: `${TIDY}\n`, code: 1 });
    w.set('front', { out: front('10:00 building') });
    w.run();
    w.set('pulse', { out: chat(77, '11:30 UTC') });
    w.set('tidy', { out: `${TIDY.replace('2 h', '3 h')}\n`, code: 1 });
    w.set('front', { out: front('11:00 reviewing') });
    const { lines, out } = w.run();
    expect(out).not.toContain('new ·');
    expect(out).not.toMatch(/^gone ·/m);
    // The chat isn’t fine, so it is named, though nothing is new.
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('#7 STUCK');
  });

  it('shows a new fault and a gone one', () => {
    const w = setup();
    w.set('parts', { out: '#1 has two owners: #7, part #8\n', code: 1 });
    writeFileSync(join(w.dir, 'parts.json'), '[{"number":8}]');
    w.run();
    w.set('parts', { out: 'pull request #2 has no owner\n', code: 1 });
    const { out } = w.run();
    expect(out).toContain('new · parts check: pull request #2 has no owner');
    expect(out).toContain('gone · parts check: #1 has two owners: #7, part #8');
    expect(out).toContain('1 new, 1 gone');
  });

  it('asks parts.sh only with a part open', () => {
    const w = setup();
    w.set('parts', { out: 'pull request #2 has no owner\n', code: 1 });
    expect(w.run().out).not.toContain('parts check');
    expect(readFileSync(w.full, 'utf8')).not.toContain('== parts');
  });

  it('counts two open pull requests once while they only gain shared files', () => {
    const w = setup();
    writeFileSync(join(w.dir, 'parts.json'), '[{"number":8}]');
    const pair = '#1 + #2, different owners (#7, part #8)';
    w.set('overlap', { out: `${pair}: a.ts\n#3 + #4, same owner (#7): b.ts\n` });
    expect(w.run().out).toContain(`new · parts overlap: ${pair}: a.ts`);
    expect(readFileSync(w.full, 'utf8')).toContain('same owner');
    w.set('overlap', { out: `${pair}: a.ts c.ts\n` });
    const { out } = w.run();
    expect(out).toContain('nothing new or gone');
    expect(out).not.toContain('same owner');
  });

  it('says on every run that a look could not be read, and keeps what it had', () => {
    const w = setup();
    w.set('tidy', { out: `${TIDY}\n`, code: 1 });
    w.run();
    w.set('tidy', { code: 2, err: 'tidy: can’t read the open issues\n' });
    for (const again of [w.run(), w.run()]) {
      expect(again.code).toBe(2);
      expect(again.out).toContain('FAILED · tidy (exit 2): tidy: can’t read the open issues');
      expect(again.out).toContain('1 NOT READ');
      expect(again.out).not.toMatch(/^gone ·/m);
    }
    w.set('tidy', { out: `${TIDY}\n`, code: 1 });
    expect(w.run().lines).toEqual([expect.stringContaining('nothing new or gone · 1 unchanged')]);
  });

  it.each<[Look, Says]>([
    ['check', { code: 1, err: 'jq: broken\n' }],
    ['front', { out: 'not json\n' }],
    ['pulse', { out: '' }],
    ['pulse', { code: 1, out: report(working()) }],
    ['overlap', { code: 124 }],
  ])('does not take a broken %s for a quiet one', (name, broken) => {
    const w = setup();
    writeFileSync(join(w.dir, 'parts.json'), '[{"number":8}]');
    w.set(name, broken);
    const { code, out } = w.run();
    expect(code).toBe(2);
    expect(out).toContain('FAILED · ');
    expect(out).toContain('1 NOT READ');
  });

  it('says on every run what pulse.sh can’t read', () => {
    const w = setup();
    w.set('pulse', {
      out: report('#7: UNKNOWN (session_w)\n  UNKNOWN #9: can’t be read, nobody on it'),
    });
    w.run();
    expect(w.run().out).toContain('unread · pulse: #7: UNKNOWN #9: can’t be read, nobody on it');
  });

  it('tells a standing fault again after an hour if urgent, after six if not', () => {
    const w = setup();
    w.set('pulse', {
      out: report('#7: FORGOT (session_w)\n  FORGOT #9: not started'),
    });
    w.set('tidy', { out: `${TIDY}\n`, code: 1 });
    w.run();
    w.age(30);
    expect(w.run().out).not.toContain('still');
    w.age(30);
    const hour = w.run().out;
    expect(hour).toContain('still 1 h · pulse: #7: FORGOT #9: not started');
    expect(hour).not.toContain('· tidy:');
    expect(hour).toContain('1 unchanged (oldest 60 min)');
    w.age(300);
    expect(w.run().out).toContain(`still 6 h · tidy: ${TIDY}`);
    expect(w.run().out).not.toContain('still');
  });

  it('shows a STUCK line and a SILENT chat as new, and again an hour on', () => {
    const w = setup();
    const stuck = 'STUCK: the lead ended in an API error';
    w.set('pulse', {
      out: report(`#7: STUCK (session_w)\n  ${stuck}`, '#8: SILENT (session_x)\n  its last report'),
    });
    const first = w.run().out;
    expect(first).toContain(`new · pulse: #7: ${stuck}`);
    expect(first).toContain('new · pulse: #8: SILENT');
    w.age(60);
    const later = w.run().out;
    expect(later).toContain(`still 1 h · pulse: #7: ${stuck}`);
    expect(later).toContain('still 1 h · pulse: #8: SILENT');
  });

  it.each(['last step unknown, API error unknown', 'last step 5 min before, API error unknown'])(
    'tells on every run a lead it knows nothing of: %s',
    (said) => {
      const w = setup();
      w.set('pulse', { out: report(`${working()}\n  lead: ${said}`) });
      expect(w.run().out).toContain(`new · pulse: #7: lead: ${said}`);
      for (const again of [w.run(), w.run()]) {
        expect(again.out).toContain(`unread · pulse: #7: lead: ${said}`);
        expect(again.lines[0]).toContain('#7 WORKING');
      }
    },
  );

  it('tells each hour of a lead quiet while its pieces wait, and names the chat', () => {
    const w = setup();
    const quiet = (min: number) =>
      `lead quiet for ${min} min while its pieces wait: look at the chat`;
    const chat = (min: number) => ({
      out: report(
        `#7: WAITING (session_w)\n  lead: last step ${min} min before the report, no API error\n  ${quiet(min)}`,
      ),
    });
    w.set('pulse', chat(41));
    const first = w.run();
    expect(first.out).toContain(`new · pulse: #7: ${quiet(41)}`);
    expect(first.lines[0]).toContain('#7 WAITING');
    expect(first.out).not.toContain('last step');
    w.age(60);
    w.set('pulse', chat(101));
    expect(w.run().out).toContain(`still 1 h · pulse: #7: ${quiet(101)}`);
  });

  it('tells a red checkpoint, a chat too often compacted and an ask with no chat', () => {
    const w = setup();
    w.set('pulse', {
      out: 'dev checkpoint: red 12\n\n#3: no chat has it\n\n#7: WORKING (session_w)\n  compacted 3 times: OVER, hand over now\n',
    });
    const { out } = w.run();
    expect(out).toContain('new · pulse: dev checkpoint: red 12');
    expect(out).toContain('new · pulse: #3: no chat has it');
    expect(out).toContain('new · pulse: #7: OVER, compacted 3 times');
    expect(out).not.toContain('#3 no chat');
  });

  it.each(['not json', '[]', '{"a":1}', '{"a":{"since":1}}', ''])(
    'shows everything when what it remembers is broken (%j)',
    (text) => {
      const w = setup();
      w.set('tidy', { out: `${TIDY}\n`, code: 1 });
      w.run();
      writeFileSync(w.memory, text);
      expect(w.run().out).toContain(`new · tidy: ${TIDY}`);
    },
  );

  it('says when the reports’ ages can’t be fetched', () => {
    const w = setup();
    rmSync(join(w.dir, 'origin.git'), { recursive: true });
    const { code, out } = w.run();
    expect(code).toBe(2);
    expect(out).toContain('#7 WORKING · report age unknown');
    expect(out).toContain('FAILED · report ages:');
  });
});
