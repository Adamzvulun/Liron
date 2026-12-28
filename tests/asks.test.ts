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
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Adam's asks as GitHub issues: scripts/asks.sh, and the hooks that read them
// (.claude/hooks/keep-going.sh and session-start.sh). A fake `gh` stands in for GitHub.
const root = join(import.meta.dirname, '..');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'asks-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

type Extra = { labels?: string[]; body?: string | null; login?: string; state?: string };
const issue = (number: number, extra: Extra = {}) => ({
  number,
  title: `Title ${number}`,
  state: extra.state ?? 'open',
  user: { login: extra.login ?? 'adamzvulun' },
  labels: ['ask', ...(extra.labels ?? [])].map((name) => ({ name })),
  body: extra.body === undefined ? `> words\r\n\r\n- **Next:** step ${number}\r\n` : extra.body,
});
const plan = '## The plan (2026-12-25)\r\n\r\n1. a\r\n2. b\r\n3. c\r\n- [ ] d\r\n  - [x] e\r\n';
const held = (session: string) => `- **Next:** go\n- **Session:** ${session}\n`;

// A throwaway checkout with the scripts and a fake gh that serves `issues`.
function setup(issues: object[] | null) {
  const dir = mkdtempSync(join(tmp, 'repo-'));
  execFileSync('git', ['init', '-q', dir]);
  for (const file of [
    'scripts/asks.sh',
    '.claude/hooks/keep-going.sh',
    '.claude/hooks/session-start.sh',
  ]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(root, file), join(dir, file));
    chmodSync(join(dir, file), 0o755);
  }
  const bin = join(dir, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  const fake = (name: string, script: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  // GET serves list.json or one.json; PATCH saves what it was sent.
  fake(
    'gh',
    `case "$*" in
*PATCH*) [ -z "$FAIL_PATCH" ] || exit 1; cat >"${dir}/patch.json" ;;
*'state=open&labels=part&'*)
  [ -z "$FAIL_PARTS" ] || exit 1
  cat "${dir}/parts.json" 2>/dev/null || echo '[]' ;;
*'/issues?'*) cat "${dir}/list.json" ;;
*) cat "${dir}/one.json" ;;
esac`,
  );
  // Stand-ins for session-start, so nothing is installed or built.
  fake('uv', 'echo 0.9.108');
  fake('graphify', 'echo 0.9.108');
  // session-start looks once a second for its (fake, instant) build to end. The first 30 looks of a
  // repo come fast; the rest take their second, so a slow machine still has the time it needs.
  fake(
    'sleep',
    `[ "$1" = 1 ] || exec /bin/sleep "$@"
echo >>"${dir}/slept"
[ "$(wc -l <"${dir}/slept")" -gt 30 ] && exec /bin/sleep 1
exec /bin/sleep 0.02`,
  );
  if (issues) writeFileSync(join(dir, 'list.json'), JSON.stringify(issues));

  const env = (extra: Record<string, string> = {}) => ({
    PATH: `${bin}:${process.env.PATH}`,
    HOME: dir,
    CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_me',
    ...extra,
  });
  const run = (file: string, args: string[], input = '', extra: Record<string, string> = {}) =>
    spawnSync(join(dir, file), args, { env: env(extra), input, encoding: 'utf8' });
  const state = join(dir, '.git', 'waymark-session');
  return {
    dir,
    fake,
    state,
    asks: (...args: string[]) => run('scripts/asks.sh', args),
    asksWith: (extra: Record<string, string>, ...args: string[]) =>
      run('scripts/asks.sh', args, '', extra),
    stop: (input: object | string = {}, extra: Record<string, string> = {}) =>
      run(
        '.claude/hooks/keep-going.sh',
        [],
        typeof input === 'string' ? input : JSON.stringify({ session_id: 's1', ...input }),
        extra,
      ),
    start: (input: object | string = '', extra: Record<string, string> = {}) =>
      run(
        '.claude/hooks/session-start.sh',
        [],
        typeof input === 'string' ? input : JSON.stringify(input),
        extra,
      ),
    mark(file: string, text: string) {
      mkdirSync(state, { recursive: true });
      writeFileSync(join(state, file), text);
    },
  };
}
const front = (issues: object[]) => {
  const out = setup(issues).asks('front');
  expect(out.status).toBe(0);
  return out.stdout ? (JSON.parse(out.stdout) as { number: number }).number : null;
};

describe('asks.sh', () => {
  it('takes the oldest ask in line or working, a `first` one before it', () => {
    expect(front([issue(9), issue(4), issue(7, { labels: ['ask:working'] })])).toBe(4);
    expect(front([issue(4), issue(9, { labels: ['ask:first'] })])).toBe(9);
    expect(
      front([issue(9, { labels: ['ask:first'] }), issue(7, { labels: ['ask:first'] }), issue(4)]),
    ).toBe(7);
  });

  it('skips a waiting or parked ask, which gets its place back', () => {
    const waiting = issue(4, { labels: ['ask:waiting', 'ask:first'] });
    expect(front([waiting, issue(5, { labels: ['ask:parked'] }), issue(9)])).toBe(9);
    expect(front([issue(4), issue(9)])).toBe(4);
    expect(front([waiting])).toBeNull();
    expect(front([])).toBeNull();
  });

  it('ignores other authors, pull requests and issues without `ask`', () => {
    const pr = { ...issue(2), pull_request: {} };
    const plain = { ...issue(3), labels: [] };
    expect(front([issue(1, { login: 'stranger' }), pr, plain, issue(8)])).toBe(8);
  });

  it('prints the front ask and lists all in order', () => {
    const { asks } = setup([
      issue(5, { labels: ['ask:first', 'ask:working'], body: held('session_a') }),
      issue(2, { body: null }),
    ]);
    expect(JSON.parse(asks('front').stdout)).toEqual({
      number: 5,
      title: 'Title 5',
      state: 'working',
      next: 'go',
      session: 'session_a',
      rests: '',
    });
    expect(asks('list').stdout).toBe(
      '2\topen\t-\tTitle 2\t-\n5\tworking\tfirst\tTitle 5\tsession_a\n',
    );
    expect(asks('line').stdout).toBe('asks: 1 working, 1 in line · in front: #5 Title 5\n');
  });

  it('reads ASKS_JSON when set', () => {
    const { dir, asksWith } = setup(null);
    writeFileSync(join(dir, 'file.json'), JSON.stringify([issue(3)]));
    expect(asksWith({ ASKS_JSON: join(dir, 'file.json') }, 'list').stdout).toContain('Title 3');
  });

  it('fails, never "no asks", on an error, an empty answer or a hang', () => {
    for (const body of ['exit 1', 'true', `echo '{"message":"Not Found"}'`, `sleep 5; echo '[]'`]) {
      const { fake, asksWith } = setup(null);
      fake('gh', body);
      const out = asksWith({ ASKS_TIMEOUT: '1' }, 'front');
      expect(out.status, body).toBe(2);
      expect(out.stdout, body).toBe('');
    }
  }, 20_000);

  it('checks a clean list', () => {
    const { asks } = setup([
      issue(1, { labels: ['ask:waiting'], body: '- **Waits for:** a key\n' }),
      issue(2, { labels: ['ask:working'], body: `- **Next:** x\n${plan}` }),
      issue(3, { body: plan }),
    ]);
    expect(asks('check')).toMatchObject({ status: 0, stdout: '' });
  });

  it.each([
    [
      'more than one is working: #1, #2',
      [issue(1, { labels: ['ask:working'] }), issue(2, { labels: ['ask:working'] })],
    ],
    ['#2 is working but #1 is in front', [issue(1), issue(2, { labels: ['ask:working'] })]],
    ['#1 is waiting without a Waits for line', [issue(1, { labels: ['ask:waiting'] })]],
    [
      '#1 is parked without a Waits for line',
      [issue(1, { labels: ['ask:parked'], body: '- **Waits for:**\r\n- **Next:** x\n' })],
    ],
    ['#1 is working without a Next line', [issue(1, { labels: ['ask:working'], body: '' })]],
  ])('check says: %s', (fault, issues) => {
    const out = setup(issues).asks('check');
    expect(out.status).toBe(1);
    expect(out.stdout).toContain(fault);
  });
});

describe('asks.sh: planned before built', () => {
  const noPlan = 'has no plan: its text needs the heading "## The plan" with at least five checks';
  const list = (n: number) => Array.from({ length: n }, (_, i) => `${i + 1}. c\n`).join('');

  it('check names each ask in line or working without a plan, no waiting or parked one', () => {
    const out = setup([
      issue(1, { labels: ['ask:working'] }),
      issue(2),
      issue(3, { body: plan }),
      issue(4, { labels: ['ask:waiting'], body: '- **Waits for:** a key\n' }),
      issue(5, { labels: ['ask:parked'], body: '- **Waits for:** him\n' }),
    ]).asks('check');
    expect(out.status).toBe(1);
    expect(out.stdout.match(/#\d+ has no plan/g)).toEqual(['#1 has no plan', '#2 has no plan']);
    expect(out.stdout).toContain(`#2 ${noPlan}`);
  });

  it.each([
    ['only four checks', `## The plan\n${list(4)}`],
    ['another heading', `## The planning\n${list(5)}`],
    ['a quoted heading', `> ## The plan\n${list(5)}`],
    ['quoted checks', `## The plan\n${list(5).replace(/^/gm, '> ')}`],
    ['the list under another heading', `## The plan\n${list(2)}## Later\n${list(5)}`],
    ['the list above it', `${list(5)}## The plan\n`],
    ['plain bullets', `## The plan\n${'- c\n'.repeat(5)}`],
  ])('is not a plan: %s', (_, body) => {
    const out = setup([issue(1, { body })]).asks('check');
    expect(out.stdout).toContain(`#1 ${noPlan}`);
  });

  // A fake gh that serves each issue by its number.
  type One = ReturnType<typeof issue> & { parent_issue_url?: string | null; pull_request?: object };
  const under = (one: One, parent: number, path = 'Adamzvulun/Liron'): One => ({
    ...one,
    parent_issue_url: `https://api.github.com/repos/${path}/issues/${parent}`,
  });
  const sub = (n: number, extra: Extra = {}): One => ({ ...issue(n, extra), labels: [] });
  const planned = (issues: One[], ...args: string[]) => {
    const repo = setup(null);
    for (const one of issues)
      writeFileSync(join(repo.dir, `${one.number}.json`), JSON.stringify(one));
    repo.fake('gh', `cat "${repo.dir}/\${2##*/}.json"`);
    return repo.asks('planned', ...args);
  };
  const ask = issue(1, { login: 'Adamzvulun', body: plan });

  it('passes an issue whose ask has a plan, one or two steps below it', () => {
    const issues = [ask, under(sub(2), 1), under(sub(3), 2)];
    expect(planned(issues, '1', '2', '3')).toMatchObject({ status: 0, stdout: '' });
  });

  it('passes a plan in a smaller issue of a long ask without one', () => {
    const out = planned([issue(1), under(sub(2, { body: plan }), 1)], '2');
    expect(out).toMatchObject({ status: 0, stdout: '' });
  });

  it('refuses an issue whose ask has none, naming both; one of several is enough', () => {
    const out = planned([ask, issue(4), under(sub(5, { body: 'Done when: x' }), 4)], '1', '5');
    expect(out.status).toBe(1);
    expect(out.stdout).toContain(`#5 can't be built yet: its ask #4 ${noPlan}`);
    expect(out.stdout).not.toContain('#1 ');
  });

  it('asks an issue with no ask above it for its own “Done when”', () => {
    const done = sub(2, { body: '**DONE WHEN**\n' });
    expect(planned([done], '2')).toMatchObject({ status: 0, stdout: '' });
    expect(planned([sub(3), under(done, 3)], '2').status).toBe(0);
    for (const body of ['why', '> done when', null]) {
      const out = planned([sub(2, { body })], '2');
      expect(out.status, String(body)).toBe(1);
      expect(out.stdout, String(body)).toContain('no “Done when”');
    }
    // A parent's doesn't count for the one below.
    expect(planned([done, under(sub(3), 2)], '3').status).toBe(1);
  });

  it('never counts a stranger’s plan or “Done when”', () => {
    const theirs = { login: 'stranger', body: `${plan}Done when: x` };
    for (const issues of [[sub(2, theirs)], [issue(2, theirs)]]) {
      const out = planned(issues, '2');
      expect(out.status).toBe(1);
      expect(out.stdout).toContain("isn't the owner's");
    }
    expect(planned([issue(1, theirs), under(sub(2), 1)], '2').status).toBe(1);
  });

  it('is unreadable, never planned: a missing parent, nonsense, a hang, another repo, a loop', () => {
    const cases: [string, One[]][] = [
      ['nothing there', []],
      ['a missing parent', [under(sub(2, { body: 'done when' }), 9)]],
      ['another repository', [ask, under(sub(2), 1, 'other/repo')]],
      ['a loop', [under(sub(2), 2)]],
    ];
    for (const [what, issues] of cases) {
      const out = planned(issues, '2');
      expect(out, what).toMatchObject({ status: 2, stdout: '' });
      expect(out.stderr, what).toMatch(/can't read issue|parent/);
    }
    for (const body of ['true', `echo '{"message":"Not Found"}'`, `exec /bin/sleep 5`]) {
      const repo = setup(null);
      repo.fake('gh', body);
      const out = repo.asksWith({ ASKS_TIMEOUT: '1' }, 'planned', '2');
      expect(out, body).toMatchObject({ status: 2, stdout: '' });
      expect(out.stderr, body).toContain("can't read issue #2");
    }
  }, 20_000);

  it('says to name the issue for a pull request’s number', () => {
    const out = planned([{ ...sub(2, { body: 'done when' }), pull_request: {} }], '2');
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('name its issue');
  });

  it('wants one or more numbers', () => {
    for (const args of [[], ['x'], ['1', '2; rm'], ['#1']]) {
      const out = planned([ask], ...args);
      expect(out.status, args.join()).toBe(2);
      expect(out.stderr).toContain('usage: asks.sh planned');
    }
  });
});

describe('asks.sh claim', () => {
  const claim = (one: object, extra: Record<string, string> = {}) => {
    const repo = setup(null);
    writeFileSync(join(repo.dir, 'one.json'), JSON.stringify(one));
    const out = repo.asksWith(extra, 'claim', '7');
    const sent = join(repo.dir, 'patch.json');
    return {
      ...out,
      patch: existsSync(sent)
        ? (JSON.parse(readFileSync(sent, 'utf8')) as { body: string; labels: string[] })
        : null,
      marked: existsSync(join(repo.state, 'role')),
    };
  };

  it('replaces only the Session line, keeps the labels and marks the container', () => {
    const body = '> his “words”  \r\n\r\n- **Session:** none\r\n- **Next:** x\r\n\r\n';
    const out = claim(issue(7, { body, labels: ['ask:first'] }));
    expect(out.status).toBe(0);
    expect(out.patch).toEqual({
      body: body.replace('none', 'session_me'),
      labels: ['ask', 'ask:first', 'ask:working'],
    });
    expect(out.marked).toBe(true);
  });

  it.each([
    ['> words', '> words\n- **Session:** session_me\n'],
    ['> words\n', '> words\n- **Session:** session_me\n'],
    ['', '- **Session:** session_me\n'],
    [null, '- **Session:** session_me\n'],
    ['- **Session:** none', '- **Session:** session_me'],
    ['- **Session:** session_me\n', '- **Session:** session_me\n'],
  ])('adds or replaces the line in %j', (body, expected) => {
    const out = claim(issue(7, { body, labels: ['ask:working'] }));
    expect(out.patch).toEqual({ body: expected, labels: ['ask', 'ask:working'] });
  });

  it('refuses an ask another session has', () => {
    for (const id of ['session_them', 'cse_them']) {
      const out = claim(issue(7, { body: held(id) }));
      expect(out).toMatchObject({ status: 2, patch: null, marked: false });
      expect(out.stderr).toContain(`${id} has it`);
    }
  });

  it.each([
    ['closed', issue(7, { state: 'closed' })],
    ['someone else’s', issue(7, { login: 'stranger' })],
    ['not an ask', { ...issue(7), labels: [] }],
    ['waiting', issue(7, { labels: ['ask:waiting'] })],
    ['parked', issue(7, { labels: ['ask:parked'] })],
  ])('refuses an issue that is %s', (_, one) => {
    const out = claim(one);
    expect(out).toMatchObject({ status: 2, patch: null, marked: false });
  });

  it('writes no marker when GitHub refuses, or without a session id', () => {
    expect(claim(issue(7), { FAIL_PATCH: '1' })).toMatchObject({ status: 2, marked: false });
    expect(claim(issue(7), { CLAUDE_CODE_REMOTE_SESSION_ID: '' })).toMatchObject({
      status: 2,
      patch: null,
      marked: false,
    });
    expect(setup(null).asks('claim', '7; rm').status).toBe(2);
  });
});

// The front desk’s or the dispatcher’s own issue, held by `session`.
const chatIssue = (n: number, label: string, session: string, extra: Extra = {}) => ({
  ...issue(n, { body: held(session), ...extra }),
  labels: [{ name: label }],
});

describe('asks.sh who', () => {
  it('prints the session each chat’s own issue names', () => {
    const { asks } = setup([
      chatIssue(20, 'front-desk', 'session_desk (the front desk)'),
      chatIssue(21, 'dispatcher', 'cse_disp'),
    ]);
    expect(asks('who', 'front-desk')).toMatchObject({ status: 0, stdout: 'session_desk\n' });
    expect(asks('who', 'dispatcher')).toMatchObject({ status: 0, stdout: 'session_disp\n' });
  });

  it.each([
    ['there is no issue', [], 'no open issue'],
    [
      'it is another’s',
      [chatIssue(21, 'dispatcher', 'session_x', { login: 'x' })],
      'no open issue',
    ],
    ['it is closed', [chatIssue(21, 'dispatcher', 'session_x', { state: 'closed' })], 'no open'],
    ['nobody is there', [chatIssue(21, 'dispatcher', 'none')], 'no chat is named'],
    ['the line holds no id', [chatIssue(21, 'dispatcher', 'soon')], 'no chat is named'],
    [
      'two chats are named',
      [chatIssue(21, 'dispatcher', 'session_a'), chatIssue(22, 'dispatcher', 'session_b')],
      'more than one',
    ],
    ['GitHub can’t be read', null, "can't read"],
  ])('fails with a reason and no id when %s', (_, issues, why) => {
    const out = setup(issues).asks('who', 'dispatcher');
    expect(out).toMatchObject({ status: 2, stdout: '' });
    expect(out.stderr).toContain(why);
  });

  it.each([
    ['there is no dispatcher’s issue', []],
    ['the only one is closed', [chatIssue(21, 'dispatcher', 'session_x', { state: 'closed' })]],
    ['the only one is another’s', [chatIssue(21, 'dispatcher', 'session_x', { login: 'x' })]],
  ])('names the front desk as dispatcher while %s', (_, others) => {
    const { asks } = setup([chatIssue(20, 'front-desk', 'session_desk'), ...others]);
    expect(asks('who', 'dispatcher')).toMatchObject({ status: 0, stdout: 'session_desk\n' });
  });

  it('never takes a failed read, or a dispatcher’s issue naming nobody, for no dispatcher', () => {
    const desk = chatIssue(20, 'front-desk', 'session_desk');
    const changing = setup([desk, chatIssue(21, 'dispatcher', 'none')]).asks('who', 'dispatcher');
    expect(changing).toMatchObject({ status: 2, stdout: '' });
    const down = setup([desk]);
    down.fake(
      'gh',
      `case "$*" in *labels=dispatcher*) exit 1 ;; *) cat "${down.dir}/list.json" ;; esac`,
    );
    const out = down.asks('who', 'dispatcher');
    expect(out).toMatchObject({ status: 2, stdout: '' });
    expect(out.stderr).toContain("can't read");
    // The front desk is never stood in for.
    const none = setup([chatIssue(21, 'dispatcher', 'session_d')]).asks('who', 'front-desk');
    expect(none).toMatchObject({ status: 2, stdout: '' });
  });

  it('wants one of the two names', () => {
    for (const args of [[], ['work']]) {
      const out = setup([]).asks('who', ...args);
      expect(out.status).toBe(2);
      expect(out.stderr).toContain('usage: asks.sh who');
    }
  });
});

describe('asks.sh claim of a front desk’s or dispatcher’s issue', () => {
  const claim = (one: object) => {
    const repo = setup(null);
    writeFileSync(join(repo.dir, 'one.json'), JSON.stringify(one));
    const out = repo.asks('claim', '7');
    const file = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
    return {
      ...out,
      patch: file(join(repo.dir, 'patch.json')),
      role: file(join(repo.state, 'role')),
    };
  };

  it.each(['front-desk', 'dispatcher'])('marks the chat as %s and keeps the labels', (label) => {
    const out = claim(chatIssue(7, label, 'none'));
    expect(out.status, out.stderr).toBe(0);
    expect(JSON.parse(out.patch ?? 'null')).toEqual({ body: held('session_me') });
    expect(out.role).toBe(`${label}\n`);
  });

  it('marks a work session as work', () => {
    expect(claim(issue(7)).role).toBe('work\n');
  });

  it.each([
    ['another chat’s', chatIssue(7, 'dispatcher', 'session_them'), 'session_them has it'],
    ['a stranger’s', chatIssue(7, 'front-desk', 'none', { login: 'stranger' }), 'not an open'],
    ['closed', chatIssue(7, 'dispatcher', 'none', { state: 'closed' }), 'not an open'],
  ])('refuses one that is %s', (_, one, why) => {
    const out = claim(one);
    expect(out).toMatchObject({ status: 2, patch: null, role: null });
    expect(out.stderr).toContain(why);
  });
});

describe('keep-going.sh', () => {
  const mine = [issue(3, { labels: ['ask:working'], body: held('session_me') })];
  const theirs = [issue(3, { labels: ['ask:working'], body: held('session_them') })];

  it('keeps a work session on its ask, saying the ways out', () => {
    const { status, stderr } = setup(mine).stop();
    expect(status).toBe(2);
    for (const text of [
      'Ask #3 still has work: Title 3',
      'Next: go',
      'ask:waiting',
      'close it with proof',
      'send the front desk the question',
      'send the front desk the report',
      'If your setup is incomplete, tell the dispatcher and stop.',
    ])
      expect(stderr).toContain(text);
    // Again on a repeat: Claude Code has its own limit.
    expect(setup(mine).stop({ stop_hook_active: true }).status).toBe(2);
  });

  it.each([
    ['1', 'Do the next step'],
    ['2', 'set Session to `none`'],
    ['3', 'send the dispatcher `Ask 3: ready for the next session`'],
  ])('after %s compactions says: %s', (count, text) => {
    const repo = setup(mine);
    repo.mark('compactions-s1', `${count}\n`);
    repo.mark('compactions-other', '9\n');
    const out = repo.stop();
    expect(out.status).toBe(2);
    expect(out.stderr).toContain(text);
  });

  // A chat that waits for another may stop, when its ask or part says until when and what for.
  describe('a `Rests until` line', () => {
    const rests = (line: string, session = 'session_me') =>
      `${held(session)}- **Rests until:** ${line}\r\n`;
    const good = '2026-12-27 19:20 UTC, for #1721 to merge';
    // The hook’s clock stands still: only `date +%s` is faked.
    const chat = (line: string, session?: string, now = '2026-12-27T18:30:00Z') => {
      const repo = setup([issue(3, { labels: ['ask:working'], body: rests(line, session) })]);
      repo.fake(
        'date',
        `[ "$*" != +%s ] || { echo ${Date.parse(now) / 1000}; exit; }\nexec /bin/date "$@"`,
      );
      return repo;
    };
    const asPart = (line: string) => {
      const repo = chat(line, 'session_them');
      repo.mark('role', 'work\n');
      writeFileSync(
        join(repo.dir, 'parts.json'),
        JSON.stringify([
          { ...issue(9, { body: rests(line, 'cse_me') }), labels: [{ name: 'part' }] },
        ]),
      );
      return repo;
    };

    it.each([
      ['its ask', chat],
      ['its part', asPart],
    ])('lets the chat stop for %s', (_, make) => {
      const out = make(good).stop();
      expect(out.stderr).toBe(
        'keep-going: resting until 2026-12-27 19:20 UTC; letting the session stop\n',
      );
      expect(out.status).toBe(0);
    });

    it('reaches 55 minutes ahead, not a second more', () => {
      expect(chat(good, 'session_me', '2026-12-27T18:25:00Z').stop().status).toBe(0);
      expect(chat(good, 'session_me', '2026-12-27T19:19:59Z').stop().status).toBe(0);
      const early = chat(good, 'session_me', '2026-12-27T18:24:59Z').stop();
      expect(early.stderr).toContain('it is more than 55 minutes ahead');
      expect(early.status).toBe(2);
    });

    it.each([
      ['has passed', '2026-12-27 18:30 UTC, for #7'],
      ['has passed', '2026-12-26 19:00 UTC, for #7'],
      ['is more than 55 minutes ahead', '2026-12-28 19:00 UTC, for #7'],
      ['names nothing to wait for', '2026-12-27 19:00 UTC'],
      ['names nothing to wait for', '2026-12-27 19:00 UTC, for'],
      ['names nothing to wait for', '2026-12-27 19:00 UTC, for ...'],
      ['names nothing to wait for', '2026-12-27 19:00 UTC, until #7'],
      ['can’t be read', '2026-13-40 19:00 UTC, for #7'],
      ['can’t be read', '2026-02-30 19:00 UTC, for #7'],
      ['can’t be read', '2026-12-27 24:00 UTC, for #7'],
      ['can’t be read', '2026-12-27 19:00, for #7'],
      ['can’t be read', '2026-12-27 19:00 CET, for #7'],
      ['can’t be read', '2026-12-27 19:00 UTC+2, for #7'],
      ['can’t be read', '2026-12-27T19:00 UTC, for #7'],
      ['can’t be read', 'about 2026-12-27 19:00 UTC, for #7'],
      ['can’t be read', '19:00 UTC, for #7'],
      ['can’t be read', 'tomorrow, for #7'],
      ['can’t be read', '-d now'],
      ['can’t be read', '$(touch ran) UTC, for #7'],
      ['can’t be read', 'a[$(touch ran)] UTC, for #7'],
    ])('holds the chat: the line %s (%s)', (why, line) => {
      for (const repo of [chat(line), asPart(line)]) {
        const out = repo.stop();
        expect(out.stderr).toContain(`line doesn't let you stop: it ${why}`);
        expect(out.stderr).toContain('Do the next step');
        expect(out.status).toBe(2);
        expect(existsSync(join(repo.dir, 'ran'))).toBe(false);
      }
    });

    it('takes a reason that looks like shell as words', () => {
      const repo = chat('2026-12-27 19:00 UTC, for $(touch ran) `touch ran` --help; exit 2');
      expect(repo.stop().status).toBe(0);
      expect(existsSync(join(repo.dir, 'ran'))).toBe(false);
    });

    it('frees only the chat that has the ask or part, and not one compacted twice', () => {
      // The ask is another chat’s: this one, without a role mark, was let go before and still is.
      expect(chat(good, 'session_them').stop()).toMatchObject({ status: 0, stderr: '' });
      // Another chat’s resting ask doesn’t free a chat with its own part.
      const other = asPart(good);
      writeFileSync(
        join(other.dir, 'parts.json'),
        JSON.stringify([{ ...issue(9, { body: held('cse_me') }), labels: [{ name: 'part' }] }]),
      );
      expect(other.stop().stderr).toContain('Part #9 still has work');
      for (const make of [chat, asPart]) {
        const tired = make(good);
        tired.mark('compactions-s1', '2\n');
        const out = tired.stop();
        expect(out.stderr).toContain('ready for the next session');
        expect(out.status).toBe(2);
      }
      for (const role of ['front-desk', 'dispatcher']) {
        const repo = chat(good);
        repo.mark('role', `${role}\n`);
        const list = [issue(3, { body: rests(good) }), chatIssue(20, role, 'cse_me')];
        writeFileSync(join(repo.dir, 'list.json'), JSON.stringify(list));
        expect(repo.stop().stderr).toContain('Ask #3 still has work');
      }
    });
  });

  it('asks the front desk to start a session for an ask with none', () => {
    for (const body of ['- **Next:** x\n', held('none')]) {
      const out = setup([issue(3, { body })]).stop();
      expect(out.status).toBe(2);
      expect(out.stderr).toContain(
        "Ask 3 has no work session: if one is open and hasn't said ready (skill `run-asks`)",
      );
      expect(out.stderr).toContain('only if there is none, open one');
      expect(out.stderr).toContain('The dispatcher does this');
    }
  });

  it('says it once to a chat that isn’t the ask’s, and keeps holding the one that is', () => {
    const again = { stop_hook_active: true };
    expect(setup([issue(3)]).stop(again).status).toBe(0);
    expect(setup(mine).stop(again).status).toBe(2);
  });

  describe('a session with a part', () => {
    const part = {
      ...issue(9, { body: held('cse_me') }),
      labels: [{ name: 'part' }],
    };
    const chat = (asks: object[], parts: object[] = [part]) => {
      const repo = setup(asks);
      repo.mark('role', 'work\n');
      writeFileSync(join(repo.dir, 'parts.json'), JSON.stringify(parts));
      return repo;
    };

    it('is held on it, with or without an ask in front', () => {
      for (const asks of [theirs, [issue(4)], []]) {
        const out = chat(asks).stop();
        expect(out.status).toBe(2);
        expect(out.stderr).toContain('Part #9 still has work: Title 9');
        expect(out.stderr).toContain('Next: go');
        expect(out.stderr).toContain('close the part and tell the dispatcher');
        expect(out.stderr).toContain('set Session to `none` and tell the dispatcher');
        expect(out.stderr).toContain('tell the dispatcher and stop');
      }
      const tired = chat(theirs);
      tired.mark('compactions-s1', '2\n');
      expect(tired.stop().stderr).toContain(
        'send the dispatcher `Part 9: ready for the next session`',
      );
    });

    it('is let go once it is closed, or the parts can’t be read', () => {
      expect(chat(theirs, []).stop().status).toBe(0);
      const out = chat(theirs).stop({}, { FAIL_PARTS: '1' });
      expect(out.status).toBe(0);
      expect(out.stderr).toContain("couldn't read the parts");
      // The holds that were there before stay.
      const next = chat([issue(4)]).stop({}, { FAIL_PARTS: '1' });
      expect(next.status).toBe(2);
      expect(next.stderr).toContain('nobody has it');
    });
  });

  it('lets the front desk stop while another session has the ask', () => {
    expect(setup(theirs).stop().status).toBe(0);
  });

  it('lets a finished work session stop', () => {
    const other = setup(theirs);
    other.mark('role', 'work\n');
    expect(other.stop().status).toBe(0);
    // Still its own ask: the marker doesn't free it.
    const repo = setup(mine);
    repo.mark('role', 'work\n');
    expect(repo.stop().status).toBe(2);
  });

  it('sends a work session on to an ask nobody has, once per ask, until compacted twice', () => {
    const repo = setup([issue(4)]);
    repo.mark('role', 'work\n');
    repo.mark('compactions-s1', '1\n');
    const out = repo.stop();
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('Ask #4 "Title 4" is next and nobody has it');
    expect(out.stderr).toContain('scripts/asks.sh claim 4');
    expect(out.stderr).toContain('If the dispatcher told you to stop');
    expect(repo.stop().status).toBe(0);
    const next = (n: number) =>
      writeFileSync(join(repo.dir, 'list.json'), JSON.stringify([issue(n)]));
    next(5);
    expect(repo.stop({ stop_hook_active: true }).status).toBe(2);
    next(6);
    repo.mark('compactions-s1', '2\n');
    expect(repo.stop().status).toBe(0);
    // A chat without the role mark is still reminded.
    const chat = setup([issue(4)]);
    chat.mark('compactions-s1', '2\n');
    expect(chat.stop().status).toBe(2);
  });

  describe('the front desk and the dispatcher', () => {
    const chat = (role: string, count: number, session = 'cse_me', asks = [issue(4)]) => {
      const repo = setup([...asks, chatIssue(20, role, session)]);
      repo.mark('role', `${role}\n`);
      repo.mark('compactions-s1', `${count}\n`);
      return repo;
    };
    const replace = 'start your replacement';

    it('never tells the front desk to replace itself: its chat clears itself', () => {
      const dispatcher = [chatIssue(21, 'dispatcher', 'session_disp')];
      for (const count of [2, 8, 20])
        expect(chat('front-desk', count, 'cse_me', dispatcher).stop()).toMatchObject({
          status: 0,
          stderr: '',
        });
    });

    it.each([['dispatcher', 2]])(
      'tells a %s to start its replacement from %i compactions',
      (role, limit) => {
        for (const count of [limit, limit + 1]) {
          const out = chat(role, count).stop();
          expect(out.status, out.stderr).toBe(2);
          expect(out.stderr).toContain(`compacted ${count} times: ${replace}`);
          expect(out.stderr).toContain('Replace the front desk or the dispatcher');
        }
        expect(chat(role, limit - 1, 'cse_me', []).stop()).toMatchObject({ status: 0, stderr: '' });
      },
    );

    it.each([['dispatcher', 2]])(
      'lets a %s stop while it waits, after a handover, or unread',
      (role, count) => {
        expect(chat(role, count).stop({ stop_hook_active: true }).status).toBe(0);
        for (const session of ['session_next', 'none'])
          expect(chat(role, count, session).stop()).toMatchObject({ status: 0, stderr: '' });
        const down = chat(role, count);
        down.fake('gh', 'exit 1');
        expect(down.stop().status).toBe(0);
      },
    );

    it('holds the dispatcher, not the front desk, for an ask with no work session', () => {
      for (const session of ['session_disp', 'none']) {
        const issues = [issue(4), chatIssue(20, 'front-desk', 'cse_me')];
        const desk = setup([...issues, chatIssue(21, 'dispatcher', session)]);
        desk.mark('role', 'front-desk\n');
        expect(desk.stop().status).toBe(0);
      }
      const out = chat('dispatcher', 1).stop();
      expect(out.status).toBe(2);
      expect(out.stderr).toContain('Ask 4 has no work session');
    });
  });

  it('holds the front desk for that ask while there is no dispatcher’s issue', () => {
    const repo = setup([issue(4), chatIssue(20, 'front-desk', 'cse_me')]);
    repo.mark('role', 'front-desk\n');
    const out = repo.stop();
    expect(out.status, out.stderr).toBe(2);
    expect(out.stderr).toContain('Ask 4 has no work session');
    expect(out.stderr).toContain('until an issue labeled `dispatcher` exists');
    expect(repo.stop({ stop_hook_active: true }).status).toBe(0);
    // A read that fails is not “no dispatcher”.
    repo.fake(
      'gh',
      `case "$*" in *labels=dispatcher*) exit 1 ;; *) cat "${repo.dir}/list.json" ;; esac`,
    );
    const down = repo.stop();
    expect(down.status).toBe(0);
    expect(down.stderr).toContain("can't read");
  });

  it('lets it stop with nothing in front, for a subagent, or while a task runs', () => {
    expect(setup([]).stop().status).toBe(0);
    expect(setup([issue(1, { labels: ['ask:parked'] })]).stop().status).toBe(0);
    expect(setup(mine).stop({ agent_id: 'a1' }).status).toBe(0);
    const running = { background_tasks: [{ status: 'completed' }, { status: 'running' }] };
    expect(setup(mine).stop(running).status).toBe(0);
    expect(setup(mine).stop({ background_tasks: [{ status: 'completed' }] }).status).toBe(2);
    expect(setup(mine).stop('not json').status).toBe(0);
    expect(setup(mine).stop({}, { CLAUDE_CODE_REMOTE_SESSION_ID: '' }).status).toBe(0);
  });

  it('doesn’t wait for the backup loop, which never ends', () => {
    const task = (command: string) => ({ type: 'shell', status: 'running', command });
    const loop = task('while scripts/backup-work.sh; do sleep 600; done');
    expect(setup(mine).stop({ background_tasks: [loop] }).status).toBe(2);
    for (const other of [{ type: 'subagent', status: 'running' }, task('npx vitest run')])
      expect(setup(mine).stop({ background_tasks: [loop, other] }).status).toBe(0);
  });

  it('doesn’t wait for the watcher either', () => {
    const watcher = { type: 'shell', status: 'running', command: 'scripts/pulse.sh watch' };
    expect(setup(mine).stop({ background_tasks: [watcher] }).status).toBe(2);
  });

  it('lets it stop with a note when the asks can’t be read', () => {
    const out = setup(null).stop();
    expect(out.status).toBe(0);
    expect(out.stderr).toContain('couldn');
  });
});

describe('session-start.sh', () => {
  const mine = '- **Session:** session_me (the front desk)\r\n';
  const labeled = (n: number, label: string, body: string, extra: Extra = {}) => ({
    ...issue(n, { ...extra, body }),
    labels: [{ name: label }],
  });
  const facts = (issues: object[], input: object = { source: 'compact', session_id: 's1' }) => {
    const repo = setup(null);
    writeFileSync(join(repo.dir, 'file.json'), JSON.stringify(issues));
    return repo.start(input, { ASKS_JSON: join(repo.dir, 'file.json') });
  };
  const head = 'Facts from GitHub';
  const notes = [
    labeled(5, 'ask', `ask words\r\n$(echo run) \`id\`\r\n${mine}`),
    labeled(6, 'part', 'part words\n- **Session:** cse_me\n'),
    labeled(7, 'front-desk', `desk words\n${mine}`),
    labeled(8, 'ask', 'other chat\n- **Session:** session_meeting\n'),
    labeled(9, 'ask', `a stranger\n${mine}`, { login: 'stranger' }),
    labeled(10, 'bug', `no such label\n${mine}`),
  ];

  it('prints this chat’s own issues after a compaction and a /clear, as data', () => {
    for (const source of ['compact', 'clear']) {
      const out = facts(notes, { source, session_id: 's1' });
      expect(out.status, source).toBe(0);
      expect(out.stdout, source).toContain(`${head} now`);
      expect(out.stdout, source).toContain('before your summary');
      expect(out.stdout, source).toContain('$(echo run) `id`\n');
      for (const n of [5, 6, 7]) expect(out.stdout).toContain(`----- issue #${n}: Title ${n}`);
      for (const n of [5, 6, 7]) expect(out.stdout).toContain(`----- end of issue #${n} -----`);
      expect(out.stdout).toContain('part words');
      expect(out.stdout).toContain('desk words');
      for (const not of ['other chat', 'a stranger', 'no such label'])
        expect(out.stdout).not.toContain(not);
    }
  }, 30_000);

  it('prints the dispatcher’s issue for the chat that has it', () => {
    const out = facts([labeled(21, 'dispatcher', `the dispatcher’s next\n${mine}`)]).stdout;
    expect(out).toContain('----- issue #21: Title 21');
    expect(out).toContain('the dispatcher’s next');
  });

  it('prints no facts on startup or resume, for a helper, or with no issue of its own', () => {
    for (const input of [
      { source: 'startup' },
      { source: 'resume' },
      { source: 'compact', agent_id: 'a1' },
      { source: 'clear', agent_id: 'a1' },
    ]) {
      const out = facts(notes, { session_id: 's1', ...input });
      expect(out.stdout, JSON.stringify(input)).toContain('Session setup');
      expect(out.stdout, JSON.stringify(input)).not.toContain(head);
    }
    expect(facts(notes.slice(3)).stdout).not.toContain(head);
  }, 60_000);

  it('cuts at 9,000 characters and names the issues to read in full', () => {
    const long = (n: number) => labeled(n, 'ask', `${mine}${'é'.repeat(6000)}`);
    const out = facts([long(5), long(6), long(7)]).stdout;
    const printed = out.slice(out.indexOf(head), out.indexOf('Session setup'));
    expect(printed.length).toBeLessThanOrEqual(9000);
    expect(printed.length).toBeGreaterThan(8900);
    expect(printed).toMatch(/cut at 9000 characters.*#6, #7 in full/);
  });

  it('keeps the end of the front desk’s notes, where the newest is, when it must cut', () => {
    const desk = labeled(3, 'front-desk', `${mine}OLDEST ${'é'.repeat(12_000)} NEWEST`);
    for (const list of [[desk], [desk, labeled(5, 'ask', `${mine}ask words`)]]) {
      const out = facts(list).stdout;
      const printed = out.slice(out.indexOf(head), out.indexOf('Session setup'));
      expect(printed.length).toBeLessThanOrEqual(9000);
      expect(printed.length).toBeGreaterThan(8900);
      expect(printed).toMatch(/cut at 9000 characters.*#3 in full/);
      expect(printed).toContain('NEWEST\n----- end of issue #3 -----');
      expect(printed).not.toContain('OLDEST');
      if (list.length > 1) expect(printed).toContain('ask words');
    }
  }, 30_000);

  it('keeps the whole output under 10,000 characters, with the facts, the rules and the status', () => {
    const repo = setup(null);
    const skill = '.claude/skills/ponytail/SKILL.md';
    mkdirSync(dirname(join(repo.dir, skill)), { recursive: true });
    copyFileSync(join(root, skill), join(repo.dir, skill));
    const long = (n: number) => labeled(n, 'ask', `${mine}${'é'.repeat(6000)}`);
    const list = [long(5), long(6), long(7)];
    writeFileSync(join(repo.dir, 'list.json'), JSON.stringify(list));
    const compact = { source: 'compact', session_id: 's1' };
    repo.start(compact);
    // The second one adds the line about moving on.
    const out = repo.start(compact, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }).stdout;
    expect(out.length).toBeLessThanOrEqual(10_000);
    expect(out).toContain('Compacted 2 times');
    expect(out).toContain(`${head} now`);
    expect(out).toContain('#6, #7 in full');
    expect(out).toContain('PONYTAIL MODE ACTIVE');
    expect(out).toContain('# Ponytail');
    expect(out).toContain('Session setup:');
    expect(out.length).toBeGreaterThan(9000);
  }, 30_000);

  it.each([
    ['the plugin never arrives', '', "on (from the repo; the plugin isn't loaded)", 1],
    [
      'the plugin arrives while the hook runs',
      'mkdir -p "$HOME/.claude/plugins/synced/x/ponytail"',
      'on ·',
      0,
    ],
  ])(
    'prints the ponytail rules at the end, once or not at all: %s',
    (_, arrive, status, times) => {
      const repo = setup([]);
      const skill = '.claude/skills/ponytail/SKILL.md';
      mkdirSync(dirname(join(repo.dir, skill)), { recursive: true });
      copyFileSync(join(root, skill), join(repo.dir, skill));
      // The graph build is the slow step during which a fresh container syncs the plugin.
      repo.fake('graphify', `[ "$1" != extract ] || { ${arrive || ':'}; }\necho 0.9.108`);
      const out = repo.start().stdout;
      expect(out.split('PONYTAIL MODE ACTIVE').length - 1).toBe(times);
      expect(out).toContain(`ponytail ${status}`);
      if (times) expect(out).toMatch(/# Ponytail[\s\S]*\nSession setup:/);
    },
    30_000,
  );

  it('says in one line that GitHub can’t be read, and goes on, on an error or a hang', () => {
    for (const body of ['exit 1', 'exec /bin/sleep 30']) {
      const repo = setup(null);
      repo.fake('gh', body);
      // asks.sh's `timeout -k 1 <limit> gh …`: the everyday limit is noted, then cut to half a second.
      repo.fake(
        'timeout',
        `[ "$1" = -k ] || exec /usr/bin/timeout "$@"
echo "$3" >>"${repo.dir}/limits"
shift 3
exec /usr/bin/timeout -k 1 0.5 "$@"`,
      );
      const began = Date.now();
      const out = repo.start({ source: 'clear', session_id: 's1' });
      expect(Date.now() - began, body).toBeLessThan(20_000);
      expect(out.status, body).toBe(0);
      const lines = out.stdout.split('\n').filter((line) => line.startsWith(head));
      expect(lines, body).toEqual([expect.stringContaining('can’t be read')]);
      expect(out.stdout, body).toContain('Session setup');
      // The facts, then the line.
      expect(readFileSync(join(repo.dir, 'limits'), 'utf8'), body).toBe('4\n8\n');
    }
  }, 60_000);

  it('counts compactions per session and says when to move', () => {
    const repo = setup([]);
    const moved = /Compacted (\d+) times/;
    const compact = { source: 'compact', session_id: 's1' };
    expect(repo.start(compact).stdout).not.toMatch(moved);
    expect(repo.start({ source: 'resume', session_id: 's1' }).stdout).not.toMatch(moved);
    expect(repo.start(compact).stdout).toMatch('Compacted 2 times');
    expect(repo.start(compact).stdout).toMatch('Compacted 3 times');
    expect(repo.start({ ...compact, session_id: 's2' }).stdout).not.toMatch(moved);
    expect(readFileSync(join(repo.state, 'compactions-s1'), 'utf8')).toBe('3\n');
  }, 30_000);

  it.each([
    ['work', 2, 'move to a fresh session'],
    ['dispatcher', 2, 'replace yourself'],
  ])(
    'tells a %s chat at %i compactions, not before: %s',
    (role, limit, words) => {
      const repo = setup([]);
      repo.mark('role', `${role}\n`);
      const at = (count: number) => {
        repo.mark('compactions-s1', `${count - 1}\n`);
        return repo.start({ source: 'compact', session_id: 's1' }).stdout;
      };
      expect(at(limit - 1)).not.toContain('Compacted');
      expect(at(limit)).toContain(
        `Compacted ${limit} times: once the step in hand is done, ${words}`,
      );
    },
    30_000,
  );

  it('tells the front desk neither to replace itself nor, unmarked, that it was cleared', () => {
    const repo = setup([]);
    repo.mark('role', 'front-desk\n');
    repo.mark('compactions-s1', '8\n');
    const out = repo.start({ source: 'compact', session_id: 's1' }).stdout;
    expect(out).not.toContain('Compacted');
    expect(out).not.toContain('cleared on purpose');
  });

  it('counts the chat’s own compactions, not a helper’s, which carry the same id', () => {
    const repo = setup([]);
    const count = () => readFileSync(join(repo.state, 'compactions-s1'), 'utf8');
    const own = { source: 'compact', session_id: 's1' };
    const helper = { ...own, agent_id: 'a1', agent_type: 'builder' };
    repo.start(own);
    expect(repo.start(helper).stdout).not.toMatch('Compacted');
    expect(count()).toBe('1\n');
    expect(repo.start(own).stdout).toMatch('Compacted 2 times');
    // A chat started as an agent has the type and no id: still the chat's own.
    repo.start({ ...own, agent_type: 'builder' });
    expect(count()).toBe('3\n');
  }, 30_000);

  it('keeps the count inside its folder', () => {
    const repo = setup([]);
    repo.start({ source: 'compact', session_id: '../../x' });
    expect(readFileSync(join(repo.state, 'compactions-x'), 'utf8')).toBe('1\n');
  });

  it('shows the asks, "unreadable" when it can’t, and never fails', () => {
    expect(setup([issue(4)]).start().stdout).toContain('asks: 1 in line · in front: #4 Title 4');
    expect(setup([]).start('not json').stdout).toContain('asks: none · nothing in front');
    const out = setup(null).start();
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('asks: unreadable');
  }, 30_000);
});
