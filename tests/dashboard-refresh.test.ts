import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// scripts/dashboard-refresh.sh on a made-up page, chat transcript and GitHub (a fake `gh`). The
// page’s template, build and check are tiny stand-ins. All names and numbers are made up.
const script = join(import.meta.dirname, '..', 'scripts', 'dashboard-refresh.sh');
let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'refresh-'));
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const HOUR = 3600;
const start = Math.floor(Date.now() / 1000);
const then = start - HOUR; // the page was last built
const iso = (t: number) => new Date(t * 1000).toISOString();
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

const run = {
  id: 1,
  name: 'Checkpoint',
  status: 'completed',
  conclusion: 'success',
  updated_at: iso(then - HOUR),
  run_attempt: 1,
  path: '.github/workflows/checkpoint.yml',
};
const plan = {
  number: 99,
  updated_at: iso(then),
  html_url: 'https://github.com/Made/Up/issues/99',
  body: '| **9.0.1**, small | a thing (#5) | Fri 1 Jan, 20:00 |\n| **9.1.0** | later; a thing with no issue | No date yet |\n',
};
const made = {
  number: 7,
  title: 'A made issue',
  labels: [],
  user: { login: 'made' },
  created_at: iso(then),
  html_url: 'https://github.com/Made/Up/issues/7',
  body: '',
};
type Answers = Record<string, unknown>;
const world = (more: Answers = {}): Answers => ({
  'labels=ask&': [],
  'labels=part&': [],
  'pulls?state=open': [],
  'issues?state=open': [made],
  'issues?state=closed': [],
  'issues/99': plan,
  'issues/5': { state: 'closed' },
  'matching-refs': [],
  'activity?ref=': [],
  'actions/runs?branch': { workflow_runs: [run] },
  'actions/runs/1/jobs': {
    jobs: [{ name: 'checkpoint', conclusion: 'success', run_attempt: 1 }],
  },
  'workflows/checkpoint.yml/runs': { workflow_runs: [run] },
  'pulls?state=closed': [],
  'releases?per_page': [],
  ...more,
});

// What why-lost.ts says of a day, made up.
const WHY = [
  'Red dev: 1.5 h of 24.0 h, 1.5 h of it with a known cause; 1 red checkpoint(s).',
  'Runs a merged piece: 3.0 (12 runs, 4 pieces); 0 red run(s) on the pieces listed.',
  'Open to merge: middle 1.1 h, slowest tenth from 4.0 h (4 pieces).',
].join('\n');
// A `node` that answers for why-lost.ts from why.txt and notes the day asked; all else is node’s.
function fakeNode(home: string) {
  writeFileSync(join(home, 'why.txt'), WHY);
  writeFileSync(
    join(home, 'node'),
    `#!/bin/sh\ncase "$1" in\n*why-lost.ts) echo "$2" >>"${home}/why-asked"; cat "${home}/why.txt"; exit 0 ;;\nesac\nexec "${process.execPath}" "$@"\n`,
  );
  chmodSync(join(home, 'node'), 0o755);
}

class GhError {
  constructor(readonly said: string) {}
}

// The project’s checkout, and the fake gh beside it, outside it.
function project(answers: Answers) {
  const home = mkdtempSync(join(tmp, 'home-'));
  const dir = join(home, 'repo');
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/Made/Up.git']);
  const cases = Object.entries(answers).flatMap(([path, answer], i) => {
    if (answer === undefined) return [];
    if (answer instanceof GhError) return [`*'${path}'*) echo '${answer.said}' >&2; exit 1 ;;`];
    writeFileSync(join(home, `${i}.json`), JSON.stringify(answer));
    return [`*'${path}'*) cat "${home}/${i}.json" ;;`];
  });
  writeFileSync(
    join(home, 'gh'),
    `#!/bin/sh\n[ $# = 2 ] && [ "$1" = api ] || { echo "$*" >>"${home}/not-a-get"; exit 1; }\ncase "$2" in\n${cases.join('\n')}\n*) echo "gh: down" >&2; exit 1 ;;\nesac\n`,
  );
  chmodSync(join(home, 'gh'), 0o755);
  fakeNode(home);
  return { home, dir };
}

const chat = (id: string, more: object = {}) => ({
  id: `session_${id}`,
  title: `Made · at work ${id} (nothing to do here)`,
  session_status: 'SESSION_STATUS_RUNNING',
  created_at: iso(then - HOUR),
  updated_at: iso(start),
  tags: ['ask-5', 'part-6'],
  ...more,
});
const usage = {
  input_tokens: 111,
  output_tokens: 222,
  cache_read_tokens: 333,
  cache_write_tokens: 444,
  cost_usd: 77.25,
};
const full = (id: string, more: object = {}, used: unknown = usage, repo = 'Made/Up') =>
  chat(id, {
    external_metadata: { usage: used, context_usage: { used_tokens: 5, max_tokens: 10 } },
    session_context: { sources: [{ git_repository: { url: `https://github.com/${repo}` } }] },
    ...more,
  });
const archived = { session_status: 'SESSION_STATUS_ARCHIVED' };

let uses = 0;
function call(tool: string, result: unknown, input: object = {}, at = start) {
  const id = `toolu_${++uses}`;
  const line = (type: string, content: object) =>
    JSON.stringify({ type, timestamp: iso(at), message: { content: [content] } });
  return [
    line('assistant', { type: 'tool_use', id, name: tool, input }),
    line('user', { type: 'tool_result', tool_use_id: id, content: result }),
  ].join('\n');
}
const got = (c: object, at?: number) =>
  call(
    'mcp__claude-code-remote__get_session',
    [{ type: 'text', text: JSON.stringify({ ccr: c }) }],
    {},
    at,
  );
// A call made after a page that was built just now.
const later = () => Math.floor(Date.now() / 1000) + 60;
const listed = (rows: object[], input: object = {}, at?: number, has_more = false) =>
  call(
    'mcp__claude-code-remote__list_sessions',
    `<other-session untrusted="true">\n    ${JSON.stringify({ ccr: { data: rows, has_more } })}\n</other-session>`,
    input,
    at,
  );

function page(dir: string, over: { data?: object; rows?: object[] } = {}) {
  mkdirSync(join(dir, 'source'), { recursive: true });
  const put = (name: string, value: unknown) =>
    writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  const summary = { writtenAt: then, by: 'a tester', items: [{ k: 'done', text: 'Before' }] };
  put('index.html', '<style>url(data:font/woff2;base64,QUJD)</style>old');
  put('source/data.json', {
    at: then,
    zone: 'UTC',
    project: { repository: 'Made/Up', devBranch: 'dev' },
    waiting: [],
    line: [],
    working: [],
    chats: [],
    runs: [],
    done: [],
    doneByDay: [],
    devStates: [[then - HOUR, then, 'green']],
    redMinutesByDay: {},
    dev: { state: 'green' },
    live: null,
    ahead: null,
    limits: { why: 'made' },
    costByHour: [],
    names: {},
    summary,
    releases: { items: ['the old releases'] },
    history: { projects: [{ name: 'Made Thing' }] },
    ...over.data,
  });
  put('source/extra.json', {
    names: { 6: 'The made part' },
    summary,
    releasePlan: 99,
    never: [],
  });
  put('source/rows.json', over.rows ?? []);
  put('source/template.txt', '<style>url(data:font/woff2;base64,/*FONT*/)</style>/*DATA*/');
  put(
    'source/build.txt',
    `const fs=require('fs');const [src,out]=process.argv.slice(2);
fs.writeFileSync(out,fs.readFileSync(__dirname+'/template.html','utf8')
.replace('/*FONT*/',fs.readFileSync(__dirname+'/font.woff2').toString('base64'))
.replace('/*DATA*/',()=>fs.readFileSync(src,'utf8')));`,
  );
  // The stand-in check: a chat named “break” fails it, and like the real one it can’t read a page
  // with a banner.
  put(
    'source/check.txt',
    `require('./fake.js');const d=require(require('path').resolve(process.argv[2]));
if(d.failed||d.names.break){console.log('ok   one');console.log('FAIL the made check');process.exit(1)}
if(d.names.crash){console.log('ok   one');throw new Error("no option in '#pick'\\nCall log:\\n\\x1b[2m  - waiting\\x07\\x1b[22m")}
if(d.names.text)throw 'a plain '+'x'.repeat(400);`,
  );
  put('source/fake.txt', 'module.exports = 1;');
  put('source/sample.json', {});
  put('source/gather.txt', 'dead');
  return dir;
}

function setup(answers: Answers = world(), over: Parameters<typeof page>[1] = {}) {
  const p = project(answers);
  const at = page(join(p.home, 'page'), over);
  const transcript = join(p.home, 'chat.jsonl');
  const talk = (...calls: string[]) => writeFileSync(transcript, calls.join('\n') + '\n');
  const refresh = (command: string, args: string[] = [], target = at) =>
    spawnSync(script, [command, target, '--transcript', transcript, ...args], {
      cwd: p.dir,
      env: { PATH: `${p.home}:${process.env.PATH}`, HOME: p.home },
      encoding: 'utf8',
      timeout: 60_000,
    });
  const words = (value: object) => {
    const path = join(p.home, 'words.json');
    writeFileSync(path, JSON.stringify(value));
    return ['--words', path];
  };
  return { ...p, page: at, talk, refresh, words };
}

// Every file under the page with its bytes.
const snapshot = (dir: string) =>
  [dir, join(dir, 'source')].flatMap((d) =>
    readdirSync(d, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => [join(d, e.name), readFileSync(join(d, e.name), 'base64')]),
  );

const data = (dir: string) => json(join(dir, 'source', 'data.json'));
const ids = (out: string) => out.split('\n').filter((l) => l.startsWith('session_'));

describe('dashboard-refresh.sh which', () => {
  const row = (id: string, updated: number, more: object = {}) => ({
    id: `session_${id}`,
    created: iso(then),
    updated: iso(updated),
    read: true,
    ...more,
  });
  const rows = [row('done', then, { ended: true }), row('old', start), row('moved', then)];

  it('names the open chats and the changed ones, never an ended one already read', () => {
    const t = setup(world(), { rows });
    t.talk(
      listed([chat('done', archived), chat('old', archived), chat('moved', archived)]),
      listed([chat('open')], { after_id: 'session_moved' }),
    );
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_moved', 'session_open']);
    expect(out.stdout).toMatch(/^summary: 60 min old\n/);
  });

  // A short list leaves out a chat that began long ago, such as the front desk’s own.
  const kept = (id: string, more: object) => ({
    id: `session_${id}`,
    start: then - HOUR,
    end: then,
    stream: 'front desk',
    name: id,
    usd: null,
    tokens: null,
    running: false,
    open: false,
    ...more,
  });

  it('names a chat the page has as open or running that the list left out', () => {
    const chats = [kept('desk', { running: true, open: true }), kept('idle', { open: true })];
    const t = setup(world(), { data: { chats: [...chats, kept('closed', {})] } });
    t.talk(listed([chat('a')]));
    const which = t.refresh('which');
    expect(which.status, which.stderr).toBe(0);
    expect(ids(which.stdout)).toEqual(['session_a', 'session_desk', 'session_idle']);
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toContain('not read, chats: 3 chats not read');
  });

  it.each([
    ['is silent about rows left out when it reaches back past the page', then - HOUR, false],
    ['says so when every listed chat is newer than the page', then + 5, true],
  ])('%s', (_, created, said) => {
    const t = setup();
    t.talk(listed([chat('a', { created_at: iso(created) })], {}, undefined, true));
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout.includes('note:')).toBe(said);
  });

  it('reads the saved file when the answer shows only its cut start', () => {
    const t = setup();
    const saved = join(t.home, 'chat', 'tool-results', 'list.txt');
    mkdirSync(join(saved, '..'), { recursive: true });
    const whole = JSON.stringify({ ccr: { data: [chat('far')] } });
    writeFileSync(saved, whole);
    t.talk(
      call(
        'mcp__claude-code-remote__list_sessions',
        `<persisted-output>\nFull output saved to: ${saved}\n\nPreview:\n${whole.slice(0, 30)}`,
      ),
    );
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_far']);
  });

  const DAY = 24 * HOUR;
  // Open when last read, and begun before the oldest chat the list reaches.
  const elsewhere = (more: object = {}) =>
    row('elsewhere', then, {
      created: iso(then - 3 * DAY),
      ended: false,
      running: false,
      readAt: then - 2 * DAY,
      ...more,
    });
  it.each([
    ['not seen for a day', {}, true],
    ['seen today', { seenAt: then }, false],
    ['not seen for over a week: gone', { readAt: then - 8 * DAY }, false],
    ['ended', { ended: true }, false],
    ['never read as open', { ended: undefined, readAt: undefined }, false],
    ['begun after the oldest listed one', { created: iso(then) }, false],
  ])('names an open chat left off the list, without a longer one, %s', (_, more, named) => {
    const t = setup(world(), { rows: [elsewhere(more)] });
    t.talk(listed([chat('a')], {}, undefined, true));
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_a', ...(named ? ['session_elsewhere'] : [])]);
    expect(out.stdout).not.toContain('note:');
  });

  // Unseen for `ago`, and by then still for `still` seconds.
  it.each([
    ['still for ten days, two days later', 10 * DAY, 2 * DAY, false],
    ['still for ten days, eleven days later', 10 * DAY, 11 * DAY, true],
    ['still for ten days, seventeen days later: gone', 10 * DAY, 17 * DAY, false],
    ['moved just before, a day later', 60, DAY + HOUR, true],
    ['with no time of its last move, two days later', null, 2 * DAY, true],
  ])('waits as long as a chat had stood still: %s', (_, still, ago, named) => {
    const seen = then - ago;
    const updated = still === null ? undefined : iso(seen - still);
    const more = { created: iso(then - 60 * DAY), readAt: seen, updated };
    const t = setup(world(), { rows: [elsewhere(more)] });
    t.talk(listed([chat('a')]));
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout).includes('session_elsewhere')).toBe(named);
  });

  it('names it, and still asks for a longer list when this one doesn’t reach back', () => {
    const t = setup(world(), { rows: [elsewhere()] });
    t.talk(listed([chat('a', { created_at: iso(then + 5) })], {}, undefined, true));
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_a', 'session_elsewhere']);
    expect(out.stdout).toContain('note:');
  });

  it.each([
    ['still open', {}, false],
    ['ended', archived, true],
  ])('takes the answer about it as seen, %s', (_, more, ended) => {
    const t = setup(world(), { rows: [elsewhere()] });
    // Another project’s, so that it stays off the page: the page’s own open ones are always named.
    const other = got(full('elsewhere', more, usage, 'Made/other'));
    const calls = [listed([chat('a')]), got(full('a')), other];
    t.talk(...calls);
    expect(ids(t.refresh('which').stdout)).not.toContain('session_elsewhere');
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).not.toContain('not read, chats');
    const rows = json(join(t.page, 'source', 'rows.json'));
    const kept = rows.find((r: { id: string }) => r.id === 'session_elsewhere');
    expect(kept).toMatchObject({ readAt: start, ended });
    t.talk(listed([chat('a')], {}, later()));
    expect(ids(t.refresh('which').stdout)).not.toContain('session_elsewhere');
  });

  const unanswered = 'no answer for chats off the list and the page, asked again next time: 1';

  it('marks nothing on the page when nobody answers for it, says so, and names it again', () => {
    const t = setup(world(), { rows: [elsewhere()] });
    t.talk(listed([chat('a')]), got(full('a')));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout.split('\n')).toContain(unanswered);
    expect(out.stdout).not.toContain('not read');
    expect(data(t.page).failed).toBeUndefined();
    t.talk(listed([chat('a')], {}, later()));
    expect(ids(t.refresh('which').stdout)).toContain('session_elsewhere');
  });

  it('counts as not read only the unanswered chats that are in the list or on the page', () => {
    const t = setup(world(), {
      rows: [elsewhere()],
      data: { chats: [kept('desk', { running: true, open: true })] },
    });
    t.talk(listed([chat('a')]));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout.split('\n')).toEqual(
      expect.arrayContaining(['not read, chats: 2 chats not read', unanswered]),
    );
    expect(data(t.page).failed).toEqual([{ source: 'chats', last: then }]);
  });

  it('skips an idle chat that hasn’t moved since it was read idle, never a running one', () => {
    const idle = { session_status: 'SESSION_STATUS_IDLE' };
    const read = (id: string, running: boolean) => row(id, start, { ended: false, running });
    const t = setup(world(), {
      rows: [
        read('still', false),
        read('busy', false),
        read('turn', true),
        row('moved', then, { ended: false, running: false }),
      ],
      data: { chats: [kept('still', { open: true })] },
    });
    const all = [chat('still', idle), chat('busy'), chat('turn', idle), chat('moved', idle)];
    t.talk(listed(all));
    const which = t.refresh('which');
    expect(which.status, which.stderr).toBe(0);
    expect(ids(which.stdout)).toEqual(['session_busy', 'session_turn', 'session_moved']);
    const out = t.refresh('run', t.words({ doing: { session_still: 'Rests' } }));
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toContain('3 chats not read');
    expect(data(t.page).chats[0].doing).toBe('Rests');
  });

  it('finds the chat’s own transcript without --transcript', () => {
    const t = setup();
    const own = join(t.home, '.claude', 'projects', t.dir.replace(/[^A-Za-z0-9]/g, '-'));
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, 'c.jsonl'), listed([chat('a')]));
    const out = spawnSync(script, ['which', t.page], {
      cwd: t.dir,
      env: { PATH: `${t.home}:${process.env.PATH}`, HOME: t.home },
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_a']);
  });

  it('reads only what the two session tools answered', () => {
    const t = setup();
    const fake = JSON.stringify({ ccr: { data: [chat('spoofed')] } });
    t.talk(
      listed([chat('real')]),
      call('Bash', fake),
      call('mcp__other__list_sessions', fake),
      JSON.stringify({ type: 'user', timestamp: iso(start), message: { content: fake } }),
    );
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_real']);
  });

  it('follows a long answer saved beside the transcript, and only there', () => {
    const t = setup();
    const saved = join(t.home, 'chat', 'tool-results', 'list.txt');
    mkdirSync(join(saved, '..'), { recursive: true });
    writeFileSync(saved, JSON.stringify({ ccr: { data: [chat('far')], has_more: true } }));
    const elsewhere = join(t.home, 'elsewhere.txt');
    writeFileSync(elsewhere, JSON.stringify({ ccr: { data: [chat('spoofed')] } }));
    t.talk(
      call('mcp__claude-code-remote__list_sessions', `Output too large. Saved to: ${saved}`),
      call('mcp__claude-code-remote__list_sessions', `Saved to: ${elsewhere}`),
    );
    const out = t.refresh('which');
    expect(out.status, out.stderr).toBe(0);
    expect(ids(out.stdout)).toEqual(['session_far']);
  });

  it.each([
    ['there is none', [], 'call list_sessions first'],
    ['it is older than the page', [listed([chat('a')], {}, then - 5)], 'call list_sessions again'],
  ])('asks for a list when %s', (_, calls, why) => {
    const t = setup();
    t.talk(...calls);
    const out = t.refresh('which');
    expect(out.status, out.stdout).toBe(1);
    expect(out.stderr).toContain(why);
  });

  it('takes no number from an answer older than the page', () => {
    const t = setup();
    t.talk(listed([chat('a')]), got(full('a'), then - 5));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(data(t.page).chats).toEqual([]);
  });
});

// refresh.py alone, so that every time is the test’s own: from 10:00 UTC on a made day.
describe('the cost of each hour', () => {
  const T = Date.UTC(2026, 0, 5, 10) / 1000;
  const at = (hours: number) => T + hours * HOUR;
  type Data = { costByHour: [number, number][] };
  const old = (chats: object[] = []) => ({
    at: T,
    zone: 'UTC',
    chats,
    runs: [],
    done: [],
    doneByDay: [],
    devStates: [[at(-1), T, 'green']],
    redMinutesByDay: {},
    dev: { state: 'green' },
  });
  // One refresh at `now`, having read these totals.
  function refresh(data: object, now: number, totals: Record<string, number | null>): Data {
    const dir = mkdtempSync(join(tmp, 'cost-'));
    writeFileSync(join(dir, 'gh'), '#!/bin/sh\nexit 1\n');
    chmodSync(join(dir, 'gh'), 0o755);
    const facts = {
      at: iso(now),
      project: { repository: 'Made/Up', devBranch: 'dev' },
      waiting: [],
      line: [],
      working: [],
      done: [],
      live: null,
      ahead: null,
      dev: { state: 'green' },
    };
    const sessions = Object.fromEntries(
      Object.entries(totals).map(([id, usd]) => [
        id,
        // As main.py: no number never replaces one.
        {
          running: true,
          open: true,
          updated: iso(now),
          start: T,
          stream: id,
          ...(usd === null ? {} : { usd }),
        },
      ]),
    );
    const extra = { names: {}, waitingWords: {}, waitingExtra: [] };
    const files = [data, facts, sessions, extra].map((value, i) => {
      writeFileSync(join(dir, `${i}.json`), JSON.stringify(value));
      return join(dir, `${i}.json`);
    });
    const out = join(dir, 'out.json');
    const run = spawnSync(
      'python3',
      ['-I', join(script, '..', 'dashboard-refresh', 'refresh.py'), ...files, out],
      { env: { PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' },
    );
    expect(run.status, run.stderr).toBe(0);
    return JSON.parse(readFileSync(out, 'utf8')) as Data;
  }

  it('puts each rise in the hours between its two readings, for both chats', () => {
    let d = refresh(old(), at(2), { desk: 4, dispatcher: 2 });
    // The first reading is spread from the chat’s start.
    expect(d.costByHour).toEqual([
      [at(0), 3],
      [at(1), 3],
    ]);
    d = refresh(d, at(3), { desk: 14, dispatcher: 2 });
    d = refresh(d, at(4), { desk: 14, dispatcher: 7 });
    expect(d.costByHour).toEqual([
      [at(0), 3],
      [at(1), 3],
      [at(2), 10],
      [at(3), 5],
    ]);
  });

  it('starts from the total of data that has no readings yet', () => {
    const chat = { id: 'desk', start: T, end: at(2), usd: 4, stream: 'front desk' };
    expect(refresh(old([chat]), at(3), {}).costByHour).toEqual([
      [at(0), 2],
      [at(1), 2],
    ]);
    expect(refresh(old([chat]), at(3), { desk: 9 }).costByHour).toEqual([
      [at(0), 2],
      [at(1), 2],
      [at(2), 5],
    ]);
  });

  it('never goes negative for a total that fell or is missing, and keeps the sum', () => {
    let d = refresh(old(), at(1), { desk: 10 });
    d = refresh(d, at(2), { desk: null });
    expect(d.costByHour).toEqual([[at(0), 10]]);
    d = refresh(d, at(3), { desk: 6 });
    expect(d.costByHour).toEqual([[at(0), 6]]);
    d = refresh(d, at(4), { desk: 12 });
    expect(d.costByHour.every(([, usd]) => usd > 0)).toBe(true);
    expect(d.costByHour.reduce((sum, [, usd]) => sum + usd, 0)).toBeCloseTo(12, 1);
  });
});

describe('dashboard-refresh.sh run', () => {
  const stranger = full('else', {}, { ...usage, cost_usd: 913.5 }, 'Made/secret-thing');
  const answers = () => [
    listed([chat('a'), chat('desk'), stranger]),
    got(full('a')),
    got(full('desk', { title: 'Made · front desk (talk here)', tags: [] }, null)),
    got(stranger),
  ];

  it('puts the new page in place and lists what to publish', () => {
    const t = setup();
    t.talk(...answers());
    const words = t.words({ summary: { now: 'Making things' }, names: { 7: 'x' } });
    const out = t.refresh('run', words);
    expect(out.status, out.stderr).toBe(0);
    const d = data(t.page);
    expect(d.at).toBeGreaterThanOrEqual(start);
    expect(d.failed).toBeUndefined();
    expect(d.summary).toMatchObject({
      writtenAt: d.at,
      items: [{ k: 'now', text: 'Making things' }],
    });
    expect(d.chats).toMatchObject([
      {
        id: 'session_a',
        running: true,
        usd: 77.25,
        tokens: { input_tokens: 111 },
        context: [5, 10],
        stream: 6,
        ask: 5,
        name: 'at work a',
        doing: 'Works on The made part',
      },
      { id: 'session_desk', stream: 'front desk', name: 'Front desk', usd: null, tokens: null },
    ]);
    expect(d.releases.items).toMatchObject([
      { version: '9.0.1', holds: [{ done: true }] },
      {
        version: '9.1.0',
        deadline: null,
        condition: 'No date yet',
        holds: [{ done: false }, { text: 'A thing with no issue', done: false }],
      },
    ]);
    expect(d.issues.items).toMatchObject([{ n: 7 }]);
    expect(d.history.projects.map((p: { name: string }) => p.name)).toContain('secret-thing');
    expect(readFileSync(join(t.page, 'index.html'), 'utf8')).toContain('QUJD)</style>{');
    expect(out.stdout).toContain(
      `publish ${t.page}:\nindex.html\nsource/data.json\nsource/extra.json\nsource/rows.json\nremove:\nsource/gather.txt\n`,
    );
    expect(readdirSync(join(t.page, 'source')).filter((f) => f.startsWith('.'))).toEqual([]);
    // Nothing private is printed, lands in the project’s checkout, or is written to GitHub.
    expect(out.stdout).not.toMatch(/secret-thing|\b913\b|77\.25/);
    expect(
      execFileSync('git', ['-C', t.dir, 'status', '--porcelain', '--ignored']).toString(),
    ).toBe('');
    expect(readdirSync(t.home)).not.toContain('not-a-get');
  });

  it('gives the dispatcher its own stream, and both chats’ hours their cost', () => {
    const t = setup();
    const desk = full('desk', { title: 'Made · front desk (talk here)', tags: [] });
    const run = full('run', { title: 'Made · dispatcher (nothing to do here)', tags: [] });
    const tagged = full('tagged', { title: 'Made · no name', tags: ['waymark', 'dispatcher'] });
    t.talk(listed([chat('desk'), chat('run'), chat('tagged')]), got(desk), got(run), got(tagged));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    const d = data(t.page);
    expect(
      Object.fromEntries(
        d.chats.map((c: { id: string; stream: string; name: string }) => [c.id, c.stream]),
      ),
    ).toEqual({
      session_desk: 'front desk',
      session_run: 'dispatcher',
      session_tagged: 'dispatcher',
    });
    const spread = d.costByHour.reduce((sum: number, [, usd]: number[]) => sum + usd, 0);
    expect(spread).toBeCloseTo(3 * usage.cost_usd, 1);
  });

  it('never takes a finished front desk or dispatcher for the live one', () => {
    const t = setup();
    const title = 'Waymark · finished (nothing to do here)';
    const old = full('old', { title, tags: ['waymark', 'front-desk'] });
    t.talk(listed([chat('old', { title })]), got(old));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(data(t.page).chats).toMatchObject([
      { stream: 'front desk', running: false, open: false, doing: 'Finished' },
    ]);
  });

  it('names the dispatcher’s stream for the page, and keeps a name already there', () => {
    const t = setup();
    t.talk(listed([chat('a')]), got(full('a')));
    expect(t.refresh('run').status).toBe(0);
    expect(data(t.page).names.dispatcher).toBe('Dispatcher');
    t.talk(listed([chat('a')], {}, later()), got(full('a'), later()));
    expect(t.refresh('run', t.words({ names: { dispatcher: 'Runs the work' } })).status).toBe(0);
    t.talk(listed([chat('a')], {}, later()), got(full('a'), later()));
    expect(t.refresh('run').status).toBe(0);
    expect(data(t.page).names.dispatcher).toBe('Runs the work');
  });

  it('keeps the summary’s time without words, and every known number', () => {
    const t = setup();
    t.talk(...answers());
    expect(t.refresh('run').status).toBe(0);
    // A later answer with no usage: the number stays. An ended chat is then not asked for again.
    const gone = { ...archived, updated_at: iso(start + 5) };
    t.talk(listed([chat('a', gone)], {}, later()), got(full('a', gone, null), later()));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    const d = data(t.page);
    const rows = json(join(t.page, 'source', 'rows.json'));
    expect(rows.find((r: { id: string }) => r.id === 'session_a').usage).toEqual(usage);
    expect(d.summary.writtenAt).toBe(then);
    expect(d.chats[0]).toMatchObject({ usd: 77.25, open: false, doing: 'Finished' });
    t.talk(listed([chat('a', gone)], {}, later()));
    const which = t.refresh('which');
    expect(which.status, which.stderr).toBe(0);
    expect(ids(which.stdout)).toEqual(['session_desk']); // still running, left off this list
  });

  it('keeps the old section when a source fails, and says so', () => {
    const red = { ...run, conclusion: 'failure', updated_at: iso(then - 2 * HOUR) };
    const t = setup(
      world({
        'issues/99': undefined,
        'workflows/checkpoint.yml/runs': { workflow_runs: [run, red] },
      }),
      { data: { devStates: [[then - HOUR, then, 'red']] } },
    );
    t.talk(listed([chat('unread')]));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    const d = data(t.page);
    expect(d.releases).toEqual({ items: ['the old releases'] });
    expect(d.dev).toEqual({ state: 'green' });
    expect(d.failed).toEqual(
      expect.arrayContaining(['work', 'checks', 'chats'].map((source) => ({ source, last: then }))),
    );
    expect(out.stdout).toContain('not read, work: the release plan');
    expect(out.stdout).toContain('not read, chats: 1 chats not read');
  });

  it('takes a run that wasn’t due as no result, so it turns no red dev green (#1824)', () => {
    const red = { ...run, id: 2, conclusion: 'failure', updated_at: iso(then + 600) };
    const notDue = { ...run, id: 3, updated_at: iso(then + 1200) };
    const jobs = (conclusion: string) => ({
      jobs: [{ name: 'checkpoint', conclusion, run_attempt: 1 }],
    });
    const t = setup(
      world({
        'workflows/checkpoint.yml/runs': { workflow_runs: [notDue, red] },
        'actions/runs/2/jobs': jobs('failure'),
        'actions/runs/3/jobs': jobs('skipped'),
      }),
    );
    t.talk(listed([chat('a')]));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    const d = data(t.page);
    expect(d.dev).toMatchObject({ state: 'red' });
    expect((d.devStates as unknown[][]).at(-1)?.[2]).toBe('red');
  });

  it.each([
    ['the page’s check fails', world(), 'the made check', { names: { break: 'x' } }, null],
    ['no fact can be read', {}, 'the facts', {}, null],
    ['a cost is text', world(), 'cost of session_a', {}, { ...usage, cost_usd: '3' }],
    [
      'a token count is missing',
      world(),
      'tokens of session_a',
      {},
      { cost_usd: 1, input_tokens: 2 },
    ],
    ['the words have a key nobody reads', world(), 'words', { sumary: {} }, null],
    [
      'a link in the words is a script',
      world(),
      'waitingExtra',
      { waitingExtra: [{ title: 't', question: 'q', url: 'javascript:alert(1)' }] },
      null,
    ],
  ])('leaves the page byte for byte when %s', (_, facts, why, words, bad) => {
    const t = setup(facts);
    t.talk(listed([chat('a')]), ...(bad ? [got(full('a', {}, bad))] : []));
    const before = snapshot(t.page);
    const out = t.refresh('run', t.words(words));
    expect(out.status, out.stdout).toBe(1);
    expect(out.stderr).toContain(why);
    expect(out.stderr.trim().split('\n')).toHaveLength(1);
    expect(snapshot(t.page)).toEqual(before);
  });

  // Node ends a crash with its own version, which says nothing.
  it.each([
    ['an error', 'crash', "Error: no option in '#pick' Call log: - waiting"],
    ['something that is no error, cut short', 'text', `a plain ${'x'.repeat(292)}`],
    // Node marks the token with one `^` for each of its letters.
    ['a syntax error', 'syntax', "SyntaxError: Unexpected token 'const'"],
  ])('says what the page’s check threw: %s', (_, how, said) => {
    const t = setup();
    if (how === 'syntax')
      writeFileSync(join(t.page, 'source', 'check.txt'), 'const a = 1 const b = 2;');
    t.talk(listed([chat('a')]), got(full('a')));
    const before = snapshot(t.page);
    const out = t.refresh('run', t.words({ names: { [how]: 'x' } }));
    expect(out.stderr).toBe(`dashboard-refresh: the page’s check failed: ${said}\n`);
    expect(out.status).toBe(1);
    expect(snapshot(t.page)).toEqual(before);
  });

  it('refuses a page whose history file is missing, rather than start it over', () => {
    const t = setup();
    t.talk(...answers());
    rmSync(join(t.page, 'source', 'rows.json'));
    const before = snapshot(t.page);
    const out = t.refresh('run');
    expect(out.status, out.stdout).toBe(1);
    expect(out.stderr).toContain('rows.json');
    expect(snapshot(t.page)).toEqual(before);
  });

  it('passes over a malformed answer from before the page was built', () => {
    const t = setup();
    const bad = full('old', {}, { ...usage, cost_usd: '3' });
    t.talk(
      got(bad, then - 5),
      listed([{ id: '../x' }], {}, then - 5),
      listed([chat('a')]),
      got(full('a')),
    );
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(data(t.page).chats).toMatchObject([{ id: 'session_a' }]);
  });

  const titled = (title: string) => ({
    number: 3,
    title,
    merged_at: iso(start - 60).replace('.000', ''), // as GitHub writes it
    updated_at: iso(start - 60).replace('.000', ''),
  });
  it.each([
    ['is not there', 'gh: Not Found (HTTP 404)', 0],
    ['was deleted', 'gh: This issue was deleted (HTTP 410)', 0],
    ['can’t be read', 'gh: Bad Gateway (HTTP 502)', 1],
  ])('when an issue a merged title names %s', (_, said, status) => {
    const t = setup(
      world({
        'pulls?state=closed': [titled('A change (#404404)')],
        'issues/404404': new GhError(said),
      }),
    );
    t.talk(...answers());
    const before = snapshot(t.page);
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(status);
    if (status) expect(snapshot(t.page)).toEqual(before);
    else expect(data(t.page).done).toMatchObject([{ number: 3, kind: 'none' }]);
  });

  it('refuses a page in a checkout that doesn’t ignore it', () => {
    const t = setup();
    const inside = page(join(t.dir, 'page'));
    t.talk(...answers());
    const before = snapshot(inside);
    const out = t.refresh('run', [], inside);
    expect(out.status, out.stdout).toBe(1);
    expect(out.stderr).toContain('not ignored');
    expect(snapshot(inside)).toEqual(before);
  });

  it('refuses when a later file of the page links into the checkout', () => {
    const t = setup();
    const file = join(t.page, 'source', 'data.json');
    const moved = join(t.dir, 'data.json');
    renameSync(file, moved);
    symlinkSync(moved, file);
    t.talk(...answers());
    const before = [snapshot(t.page), readFileSync(moved, 'utf8')];
    const out = t.refresh('run');
    expect(out.status, out.stdout).toBe(1);
    expect(out.stderr).toContain('not ignored');
    expect([snapshot(t.page), readFileSync(moved, 'utf8')]).toEqual(before);
  });
});

// scorecard.py alone, so that every day is the test’s own: January 1, 2027, after the first days.
describe('the scorecard', () => {
  const t = (day: string, hour = 0) => Date.parse(`${day}T00:00:00Z`) / 1000 + hour * HOUR;
  const row = (id: string, from: number, to: number, cost: number, more: object = {}) => ({
    id,
    created: iso(from),
    updated: iso(to),
    repo: ['Made/Up'],
    title: 'Made · at work',
    tags: [],
    usage: { cost_usd: cost },
    ...more,
  });
  const desk = { title: 'Made · front desk (talk here)' };
  const rows = [
    // The first days: 500 of work and 100 of coordination over December 23 to 27, ten pieces.
    row('a', t('2026-12-23'), t('2026-12-28'), 500),
    row('b', t('2026-12-23'), t('2026-12-28'), 100, desk),
    // January 1: 90 of work, 30 of coordination, and half of a chat that ran over midnight.
    row('c', t('2027-01-01', 1), t('2027-01-01', 2), 60),
    row('d', t('2027-01-01', 3), t('2027-01-01', 4), 30, { tags: ['dispatcher'] }),
    row('e', t('2027-01-01', 23), t('2027-01-02', 1), 60),
    row('f', t('2027-01-01'), t('2027-01-01', 1), 999, { repo: ['Made/other'] }),
  ];
  const piece = (day: string, hour: number) => ({ at: t(day, hour) });
  const done = [
    ...Array.from({ length: 10 }, (_, i) => piece('2026-12-25', i)),
    ...Array.from({ length: 4 }, (_, i) => piece('2027-01-01', i)),
    // The day that isn’t over.
    piece('2027-01-02', 1),
  ];

  type Card = {
    day: string;
    now: Record<string, number | null>;
    first: Record<string, number>;
    judges: unknown;
  };
  function made(over: { done?: object[]; rows?: object[]; chats?: object[]; extra?: object } = {}) {
    const home = mkdtempSync(join(tmp, 'score-'));
    fakeNode(home);
    const data = {
      at: t('2027-01-02', 10),
      project: { repository: 'Made/Up' },
      chats: over.chats ?? [],
      done: over.done ?? done,
    };
    const files = [data, over.extra ?? {}, over.rows ?? rows].map((value, i) => {
      writeFileSync(join(home, `${i}.json`), JSON.stringify(value));
      return join(home, `${i}.json`);
    });
    const why = (text: string) => writeFileSync(join(home, 'why.txt'), text);
    const asked = () => {
      try {
        return readFileSync(join(home, 'why-asked'), 'utf8').trim().split('\n');
      } catch {
        return [];
      }
    };
    const score = (...lacking: string[]) => {
      const out = spawnSync(
        'python3',
        ['-I', join(script, '..', 'dashboard-refresh', 'scorecard.py'), ...files, ...lacking],
        { env: { PATH: `${home}:${process.env.PATH}` }, encoding: 'utf8', timeout: 60_000 },
      );
      expect(out.status, out.stderr).toBe(0);
      return { out: out.stdout, card: json(files[0] as string).scorecard as Card };
    };
    return { score, why, asked };
  }

  it('gives each number of the last whole day beside the first days', () => {
    const { score, asked } = made();
    const { out, card } = score();
    expect(out).toBe('');
    expect(asked()).toEqual(['2027-01-01']);
    expect(card.day).toBe('2027-01-01');
    // 60 a piece at first; on the day (60 + 30 + 30 of the chat over midnight) / 4 = 30.
    expect(card.now).toEqual({ index: 50, share: 25, runs: 3, mid: 1.1, slow: 4, red: 1.5 });
    expect(card.first).toMatchObject({ index: 100, share: 17, runs: 3.9 });
  });

  it('shares a chat’s total over time by the page’s readings, its role and higher total', () => {
    // A dispatcher that nothing on its row says is one, and whose row is behind the page: 10 up to
    // 23:00, 60 more up to 02:00 (two thirds of it on the day), 30 more up to 04:00.
    const g = row('g', t('2026-12-31', 20), t('2027-01-01', 8), 40);
    const chat = {
      id: 'g',
      stream: 'dispatcher',
      start: t('2026-12-31', 20),
      end: t('2027-01-01', 4),
      usd: 100,
      readings: [
        [t('2026-12-31', 23), 10],
        [t('2027-01-01', 2), 70],
      ],
    };
    const { card } = made({ rows: [...rows, g], chats: [chat] }).score();
    // 120 without it, 30 of that coordination; 70 more of its own, over 4 pieces at 60 at first.
    expect(card.now).toMatchObject({ index: 79, share: 53 });
  });

  it('says nothing about waiting when the day’s usage is kept already', () => {
    const { score } = made();
    score();
    const { out, card } = score('chats');
    expect(out).toBe('');
    expect(card.now).toMatchObject({ index: 50, share: 25 });
  });

  it('reads a finished day once', () => {
    const { score, why, asked } = made();
    const first = score().card.now;
    why('');
    expect(score().card.now).toEqual(first);
    expect(asked()).toHaveLength(1);
  });

  it('leaves out a number it couldn’t read, never 0, and tries it again', () => {
    const { score, why, asked } = made();
    why(WHY.replace(/^Runs a merged.*\nOpen to merge.*$/m, 'Runs and reviews: couldn’t be read.'));
    const { out, card } = score();
    expect(out).toContain('SOFT scorecard ');
    expect(card.now).toEqual({ index: 50, share: 25, red: 1.5 });
    why(WHY);
    expect(score().card.now).toMatchObject({ runs: 3, mid: 1.1, slow: 4 });
    expect(asked()).toHaveLength(2);
  });

  it.each(['chats', 'done'])('waits with the usage while %s weren’t all read', (lacking) => {
    const { score } = made();
    const { out, card } = score(lacking);
    expect(out).toContain('SOFT scorecard ');
    expect(Object.keys(card.now).sort()).toEqual(['mid', 'red', 'runs', 'slow']);
    expect(card.first).not.toHaveProperty('share');
    expect(score().card.now).toMatchObject({ index: 50, share: 25 });
  });

  it('says there is none when no piece was merged', () => {
    const { score, why, asked } = made({ done: done.slice(0, 10) });
    why(
      WHY.replace(
        /^Runs a merged.*$/m,
        'Runs a merged piece: no piece was merged; 0 red run(s).',
      ).replace(/^Open to merge.*$/m, 'Open to merge: no piece was merged.'),
    );
    expect(score().card.now).toMatchObject({ index: null, runs: null, mid: null, slow: null });
    score();
    expect(asked()).toHaveLength(1);
  });

  it('keeps the first days’ base once it is worked out', () => {
    const { score } = made({ extra: { scorecard: { base: { per: 30, share: 9 } } } });
    const { card } = score();
    expect(card.now.index).toBe(100);
    expect(card.first.share).toBe(9);
  });
});

describe('dashboard-refresh.sh run, the scorecard', () => {
  it('waits with the usage when a chat got no answer', () => {
    const midnight = start - (start % (24 * HOUR));
    const yesterday = {
      id: 'session_gone',
      created: iso(midnight - 12 * HOUR),
      updated: iso(midnight - 11 * HOUR),
      repo: ['Made/Up'],
      ended: true,
      read: true,
      usage,
    };
    const t = setup(world(), { rows: [yesterday] });
    t.talk(listed([chat('a')]));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toContain('not read, scorecard: usage waits');
    const { now } = data(t.page).scorecard;
    expect(now).not.toHaveProperty('index');
    expect(now).not.toHaveProperty('share');
  });

  it('keeps the judges’ last verdict until a newer one is given', () => {
    const t = setup();
    const again = () => t.talk(listed([chat('a')], {}, later()), got(full('a'), later()));
    again();
    expect(t.refresh('run', t.words({ judges: 'The new way\nis better.' })).status).toBe(0);
    again();
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(data(t.page).scorecard.judges).toMatchObject({ text: 'The new way is better.' });
  });

  it('puts the page in place when why-lost.ts fails, and says what wasn’t read', () => {
    const t = setup();
    writeFileSync(join(t.home, 'why.txt'), 'broken');
    t.talk(listed([chat('a')]), got(full('a')));
    const out = t.refresh('run');
    expect(out.status, out.stderr).toBe(0);
    expect(out.stdout).toContain('not read, scorecard: why-lost.ts');
    const d = data(t.page);
    expect(d.scorecard.now).not.toHaveProperty('runs');
    expect(d.failed).toBeUndefined();
  });

  it('refuses a verdict that isn’t text', () => {
    const t = setup();
    t.talk(listed([chat('a')]));
    const before = snapshot(t.page);
    const out = t.refresh('run', t.words({ judges: ['better'] }));
    expect(out.status, out.stdout).toBe(1);
    expect(out.stderr).toContain('judges is one line of text');
    expect(snapshot(t.page)).toEqual(before);
  });
});

// The rule that keeps private numbers out of the public repo, asked about several paths at once.
describe('dashboard.sh --check', () => {
  const dashboard = join(import.meta.dirname, '..', 'scripts', 'dashboard.sh');

  it('refuses the lot for one tracked path, wherever it stands among them, and names it', () => {
    const t = setup();
    const bad = join(t.dir, 'bad.json');
    const [a, b] = [join(t.home, 'a.json'), join(t.home, 'b.json')];
    const check = (paths: string[]) =>
      spawnSync(
        dashboard,
        paths.flatMap((p) => ['--check', p]),
        { cwd: t.dir, encoding: 'utf8', timeout: 60_000 },
      );
    expect(check([a, b]).status).toBe(0);
    // Asked about nothing, it refuses rather than pass.
    for (const nothing of [['--check'], ['--check', '']]) {
      expect(spawnSync(dashboard, nothing, { cwd: t.dir, encoding: 'utf8' }).status).toBe(2);
    }
    for (const paths of [
      [bad, a, b],
      [a, bad, b],
      [a, b, bad],
    ]) {
      const out = check(paths);
      expect(out.status, out.stderr).toBe(2);
      expect(out.stderr).toContain(`${bad} is in a git worktree and not ignored`);
    }
  });
});
