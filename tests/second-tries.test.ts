// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Browser tests that passed only on a second try (#1370): scripts/second-tries.ts.
const script = resolve('scripts/second-tries.ts');
const TITLE = 'Passed only on a second try';
const ISSUE = 'Browser tests that passed only on a second try';

let dir = '';
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'tries-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const at = (name: string) => join(dir, name);
const run = (args: string[], env: Record<string, string> = {}) => {
  writeFileSync(at('out'), '');
  writeFileSync(at('summary'), '');
  const done = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_OUTPUT: at('out'),
      GITHUB_STEP_SUMMARY: at('summary'),
      ...env,
    },
  });
  return {
    status: done.status,
    stdout: done.stdout,
    out: readFileSync(at('out'), 'utf8'),
    summary: readFileSync(at('summary'), 'utf8'),
  };
};

// Each test starts node and its fake GitHub: on a busy machine that passes 5 seconds (#1480).
vi.setConfig({ testTimeout: 30_000 });

describe('report', () => {
  const spec = (title: string, status: string, message = 'Error: boom') => ({
    title,
    file: 'a.spec.ts',
    line: 7,
    tests: [{ projectName: 'phone', status, results: [{ error: { message } }, {}] }],
  });
  const report = (specs: object[], flaky: number, errors: object[] = []) => {
    writeFileSync(
      at('r.json'),
      JSON.stringify({
        suites: [{ title: 'a.spec.ts', suites: [{ title: 'the hall', specs }] }],
        errors,
        stats: { flaky },
      }),
    );
    return run(['report', at('r.json')]);
  };
  const warnings = (stdout: string) => stdout.split('\n').filter((l) => l.startsWith('::warning'));

  it('names a flaky test in a warning and the summary, and counts it', () => {
    const done = report(
      [spec('opens', 'flaky', '\u001b[31mError: late\u001b[0m\nat x'), spec('ok', 'expected')],
      1,
    );
    expect(done.status).toBe(0);
    expect(warnings(done.stdout)).toEqual([
      `::warning title=${TITLE}::{"project":"phone","at":"tests/e2e/a.spec.ts:7","title":"the hall › opens","error":"Error: late"}`,
    ]);
    expect(done.summary).toContain('phone, tests/e2e/a.spec.ts:7, the hall › opens');
    expect(done.out).toBe('count=1\n');
  });

  it('says none when none, and does not count a test that failed twice', () => {
    const done = report([spec('bad', 'unexpected')], 0);
    expect([done.status, done.out]).toEqual([0, 'count=0\n']);
    expect(warnings(done.stdout)).toEqual([]);
  });

  it('gives no count when the run broke down outside a test', () => {
    const done = report([], 0, [{ message: 'no server' }]);
    expect([done.status, done.out]).toEqual([0, '']);
  });

  it('is red, with no count, on a report that is missing, broken or disagrees', () => {
    const bad = [run(['report', at('none.json')])];
    writeFileSync(at('r.json'), '{"suites":');
    bad.push(run(['report', at('r.json')]));
    bad.push(report([], 2));
    for (const done of bad) {
      expect([done.status, done.out]).toEqual([1, '']);
      expect(done.stdout).toContain('::error title=Second tries not reported::');
    }
  });

  it('lets no title or error start a command, and stays inside GitHub’s limits', () => {
    const hostile = `x\n::error::y %0A <b> ${'z'.repeat(900)}`;
    const one = report([spec(hostile, 'flaky', hostile)], 1);
    expect(one.stdout.split('\n').filter((l) => l.startsWith('::'))).toHaveLength(1);
    expect(one.stdout).toContain('%250A');
    expect(one.summary).not.toContain('<b>');
    const many = report(
      Array.from({ length: 200 }, () => spec(hostile, 'flaky', hostile)),
      200,
    );
    expect(warnings(many.stdout)).toHaveLength(10);
    for (const w of warnings(many.stdout)) expect(w.length).toBeLessThan(4096);
    expect(many.stdout).toMatch(/\d+ more not named here/);
    expect(many.out).toBe('count=200\n');
  });
});

describe('test seconds of each spec file', () => {
  const spec = (file: string, ...tests: [string, string, ...number[]][]) => ({
    title: 'x\n::error::title',
    file,
    line: 1,
    tests: tests.map(([projectName, status, ...ms]) => ({
      projectName,
      status,
      results: ms.map((duration) => ({ duration })),
    })),
  });
  const report = (specs: object[], errors: object[] = [], flaky = 0) => {
    writeFileSync(
      at('r.json'),
      JSON.stringify({
        suites: [{ title: 'f', suites: [{ title: 'd', specs }] }],
        errors,
        stats: { flaky },
      }),
    );
    return run(['report', at('r.json')]);
  };
  const timed = (stdout: string) => stdout.split('\n').filter((l) => l.startsWith('spec-time'));

  it('prints each file and device with its tests and seconds, every try counted', () => {
    const done = report(
      [
        spec('a.spec.ts', ['desktop', 'expected', 1000], ['phone', 'flaky', 2000, 500]),
        spec('a.spec.ts', ['desktop', 'unexpected', 250], ['phone', 'skipped', 0]),
        spec('b.spec.ts', ['desktop', 'expected', 3000], ['phone', 'expected', 4000]),
      ],
      [],
      1,
    );
    expect(timed(done.stdout)).toEqual([
      'spec-time ["a.spec.ts","desktop",2,1.25]',
      'spec-time ["a.spec.ts","phone",1,2.5]',
      'spec-time ["b.spec.ts","desktop",1,3]',
      'spec-time ["b.spec.ts","phone",1,4]',
      'spec-time-end 4',
    ]);
    expect(done.status).toBe(0);
  });

  it('lets no file name or title start a line or a command', () => {
    const done = report([spec('a\n::error::y ##[error]z', ['phone', 'expected', 1])]);
    expect(timed(done.stdout)).toEqual([
      'spec-time ["a ::error::y # #[error]z","phone",1,0.001]',
      'spec-time-end 1',
    ]);
    expect(done.stdout).not.toMatch(/^::|##\[|title/m);
  });

  /** A `gh` that gives a run's jobs, and each job's log from what `report` printed. */
  const sum = (logs: (string | null)[], of = logs.length) => {
    const names = logs.map((_, i) => `full / browser (${i + 1} of ${of})`);
    const jobs = [...names, 'full / browser (timing)', 'browser (changed specs 1 of 2)'].map(
      (name, id) => ({ id, name }),
    );
    writeFileSync(at('world.json'), JSON.stringify({ jobs, logs }));
    writeFileSync(
      at('gh'),
      `#!/usr/bin/env node
const { jobs, logs } = require(${JSON.stringify(at('world.json'))});
const path = process.argv[3];
const id = /jobs\\/(\\d+)\\/logs/.exec(path);
if (path.includes('/actions/runs/77/jobs?')) process.stdout.write(JSON.stringify({ jobs }));
else if (id && typeof logs[id[1]] === 'string') process.stdout.write(logs[id[1]]);
else process.exit(1);
`,
    );
    chmodSync(at('gh'), 0o755);
    return run(['time', '77']);
  };
  const log = (specs: object[], errors: object[] = []) =>
    report(specs, errors)
      .stdout.split('\n')
      .map((l) => `2026-12-28T13:00:00.1234567Z ${l}`)
      .join('\r\n');

  it('adds up the parts, the largest first, with the totals of computer and phone', () => {
    const one = log([
      spec('a.spec.ts', ['desktop', 'expected', 1000], ['phone', 'expected', 9000]),
      spec('b.spec.ts', ['desktop', 'expected', 5000]),
    ]);
    const two = log([spec('a.spec.ts', ['desktop', 'expected', 6000])]);
    const done = sum([one, two]);
    expect(done.stdout.trim().split('\n').slice(2)).toEqual([
      '9.0\t1\tphone\ta.spec.ts',
      '7.0\t2\tcomputer\ta.spec.ts',
      '5.0\t1\tcomputer\tb.spec.ts',
      '12.0\t3\tcomputer\tTOTAL of 2 files',
      '9.0\t1\tphone\tTOTAL of 1 files',
    ]);
    expect(done.status).toBe(0);
  });

  it('gives no numbers when a part has no log, no lines, a cut list or broke down', () => {
    const whole = log([spec('a.spec.ts', ['phone', 'expected', 1000])]);
    const bad = [
      null,
      'nothing here',
      whole.replace(/\S+ spec-time-end.*/, ''),
      whole.replace('spec-time-end 1', 'spec-time-end 2'),
      log([spec('a.spec.ts', ['phone', 'expected', 1000])], [{ message: 'no server' }]),
    ];
    for (const part of bad) {
      const done = sum([whole, part]);
      expect(done.stdout).toContain('no sum for run 77: part 2 of 2 ');
      expect(done.stdout).not.toContain('TOTAL');
      expect(done.status).toBe(1);
    }
    expect(sum([]).stdout).toContain('has no full browser parts');
    const short = sum([whole], 2);
    expect(short.stdout).toContain('part 2 of 2 is not in the run');
    expect(short.stdout).not.toContain('TOTAL');
    expect(short.status).toBe(1);
  });
});

describe('record', () => {
  const flaky = (title = 'opens') =>
    JSON.stringify({ project: 'phone', at: 'tests/e2e/a.spec.ts:7', title, error: 'Error: late' });
  type World = {
    notes?: string[];
    prNotes?: string[];
    issues?: object[];
    comments?: object[];
    slow?: boolean;
    part?: string;
    theirs?: object[];
    noDelete?: boolean;
    lateIssues?: object[];
    failAfter?: number;
  };
  /** A `gh` that answers from a file, and writes down what it was asked to post. */
  const github = (world: World | 'down') => {
    writeFileSync(at('world.json'), JSON.stringify(world));
    writeFileSync(at('posts'), '');
    writeFileSync(at('deletes'), '');
    writeFileSync(
      at('gh'),
      `#!/usr/bin/env node
const fs = require('fs');
const world = JSON.parse(fs.readFileSync(${JSON.stringify(at('world.json'))}));
if (world === 'down') process.exit(1);
if (world.slow) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000);
const args = process.argv.slice(3);
const path = args.find((a) => a.startsWith('repos/'));
const out = (x) => process.stdout.write(JSON.stringify(x));
// As GitHub: a page at a time.
const page = (x) => {
  const n = Number((/[?&]page=(\\d+)/.exec(path) || [0, 1])[1]);
  return (x || []).slice((n - 1) * 100, n * 100);
};
// As a real job: Playwright's own note of the failed try comes first, ours after it.
const annotations = (notes) => [{ title: 'a.spec.ts:7', annotation_level: 'failure', message: 'x' },
  ...(notes || []).map((message) => (
    { title: ${JSON.stringify(TITLE)}, annotation_level: 'warning', message }))];
const job = (id, notes) => ({ id, name: 'full / browser (' + (world.part || '2 of 8') + ')',
  html_url: 'https://github.com/x/runs/' + id,
  output: { annotations_count: annotations(notes).length } });
const posted = () => fs.readFileSync(${JSON.stringify(at('posts'))}, 'utf8').split('\\n')
  .filter((l) => l.includes('/comments')).map((l, n) => ({ id: 100 + n,
    body: JSON.parse(l).at(-1).slice(5), author_association: 'OWNER', user: { type: 'User' } }));
if (args.includes('DELETE')) {
  if (world.noDelete) process.exit(1);
  fs.appendFileSync(${JSON.stringify(at('deletes'))}, path + '\\n');
} else if (args.includes('POST')) {
  if (path.endsWith('/comments') && posted().length >= world.failAfter) process.exit(1);
  fs.appendFileSync(${JSON.stringify(at('posts'))}, JSON.stringify(args) + '\\n');
  out(path.endsWith('/comments') ? posted().at(-1) : { number: 9 });
// Timed checkpoints too (#1824): a list cut to pushes is not served.
} else if (path.includes('/workflows/checkpoint.yml/') && !path.includes('event=')) out({ workflow_runs: [{ head_sha: 'dddd' }] });
else if (path.includes('/check-runs?')) {
  const jobs = path.includes('/dddd/') ? [job(5, world.notes)]
    : path.includes('/eeee/') && path.includes('filter=all') ? [job(6, world.prNotes)] : [];
  out({ check_runs: page(jobs) });
} else if (path.includes('/annotations'))
  out(page(annotations(path.includes('/6/') ? world.prNotes : world.notes)));
// What another merge wrote shows up only once this one has posted.
else if (path.includes('/comments')) out(page(path.includes('/issues/4/')
  ? [...(world.comments || []), ...(posted().length ? [...(world.theirs || []), ...posted()] : [])]
  : []));
else out(page([...(world.issues || []), ...(posted().length ? world.lateIssues || [] : [])].filter((i) => !(i.relabeled && path.includes('labels=')))));
`,
    );
    chmodSync(at('gh'), 0o755);
  };
  const posts = () =>
    readFileSync(at('posts'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as string[]);
  const deletes = () => readFileSync(at('deletes'), 'utf8').split('\n').filter(Boolean);
  const own = { author_association: 'OWNER', user: { type: 'User' } };
  const issue = { number: 4, state: 'open', title: ISSUE, body: '', ...own };

  it('opens the issue if there is none, and comments the test, commit and run', () => {
    github({ notes: [flaky()] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    const [made, comment] = posts();
    expect(made).toContain(`title=${ISSUE}`);
    expect(comment?.join(' ')).toContain('/issues/9/comments ');
    const body = comment?.at(-1) ?? '';
    expect(body).toContain('`phone` `tests/e2e/a.spec.ts:7` `opens`');
    expect(body).toContain('Commit dddd, [run](https://github.com/x/runs/5)');
    expect(body).toMatch(/\n---\n\n?_Generated by \[Claude Code\]\(https:\/\/claude\.ai\/code\)_$/);
  });

  // A run from before the number of parts changed is read too.
  it.each(['2 of 4', '8 of 8'])('reads the job of part %s', (part) => {
    github({ part, notes: [flaky()], issues: [issue] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    expect(posts()).toHaveLength(1);
  });

  it('never records the same test and run twice, and takes no stranger’s word for it', () => {
    github({ notes: [flaky()], issues: [issue] });
    run(['record', 'aaaa']);
    expect(posts()).toHaveLength(1);
    const said = posts()[0]?.at(-1)?.slice('body='.length) ?? '';
    github({ notes: [flaky()], issues: [issue], comments: [{ body: said, ...own }] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    expect(posts()).toEqual([]);
    const stranger = { author_association: 'NONE', user: { type: 'User' } };
    github({
      notes: [flaky()],
      issues: [{ ...issue, ...stranger }],
      comments: [{ body: said, ...stranger }],
    });
    run(['record', 'aaaa']);
    expect(posts()).toHaveLength(2);
  });

  it.each(['open', 'closed'])('finds its %s issue after the label was changed', (state) => {
    github({ notes: [flaky()], issues: [{ ...issue, state, relabeled: true }] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    const titles = posts().filter((p) => p.includes(`title=${ISSUE}`));
    // A closed one is still followed by a new one, as when its label is left alone.
    expect(titles).toHaveLength(state === 'open' ? 0 : 1);
    if (state === 'open') expect(posts()[0]?.join(' ')).toContain('/issues/4/comments ');
    const comments = [{ body: recorded(), ...own }];
    github({ notes: [flaky()], issues: [{ ...issue, state, relabeled: true }], comments });
    run(['record', 'aaaa']);
    expect(posts()).toEqual([]);
  });

  it('takes back its comment when another merge wrote the same one first, not after', () => {
    github({ notes: [flaky()], issues: [issue] });
    run(['record', 'aaaa']);
    const body = recorded();
    github({ notes: [flaky()], issues: [issue], theirs: [{ id: 50, body, ...own }] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    expect(deletes()).toEqual(['repos/Adamzvulun/Liron/issues/comments/100']);
    const stranger = { author_association: 'NONE', user: { type: 'User' } };
    for (const theirs of [
      { id: 500, body, ...own },
      { id: 50, body, ...stranger },
    ]) {
      github({ notes: [flaky()], issues: [issue], theirs: [theirs] });
      run(['record', 'aaaa']);
      expect([posts().length, deletes()]).toEqual([1, []]);
    }
  });

  it('looks on an issue that another merge made while it was posting', () => {
    github({ notes: [flaky()], issues: [issue] });
    run(['record', 'aaaa']);
    const theirs = [{ id: 50, body: recorded(), ...own }];
    github({ notes: [flaky()], lateIssues: [issue], theirs });
    run(['record', 'aaaa']);
    expect(posts().at(-1)?.join(' ')).toContain('/issues/9/comments ');
    expect(deletes()).toEqual(['repos/Adamzvulun/Liron/issues/comments/100']);
  });

  it('takes back its double even when a later comment can’t be posted', () => {
    const notes = [flaky(), flaky('closes')];
    github({ notes, issues: [issue] });
    run(['record', 'aaaa']);
    const theirs = [{ id: 50, body: posts()[0]?.at(-1)?.slice('body='.length), ...own }];
    github({ notes, issues: [issue], theirs, failAfter: 1 });
    const done = run(['record', 'aaaa']);
    expect(deletes()).toEqual(['repos/Adamzvulun/Liron/issues/comments/100']);
    expect([done.status, done.stdout]).toEqual([1, expect.stringContaining('NOT RECORDED')]);
  });

  it('does not take a pull request with the same title for its issue', () => {
    github({ notes: [flaky()], issues: [{ ...issue, pull_request: {} }] });
    run(['record', 'aaaa']);
    expect(posts().map((p) => p.join(' '))).toEqual([
      expect.stringContaining(`title=${ISSUE}`),
      expect.stringContaining('/issues/9/comments '),
    ]);
  });

  it('says a double may be left, not that nothing was recorded, when it can’t take it back', () => {
    github({ notes: [flaky()], issues: [issue] });
    run(['record', 'aaaa']);
    const theirs = [{ id: 50, body: recorded(), ...own }];
    github({ notes: [flaky()], issues: [issue], theirs, noDelete: true });
    const done = run(['record', 'aaaa']);
    expect(done.status).toBe(0);
    expect(done.stdout).toContain('Second tries: a double may be left');
    expect(done.stdout).not.toContain('NOT RECORDED');
  });

  it('keeps a hostile title and error inside a code span', () => {
    github({
      notes: [flaky(`\` @adam\n# x <!-- ${'y'.repeat(900)}`), 'not json'],
      issues: [issue],
    });
    expect(run(['record', 'aaaa']).status).toBe(0);
    const body = posts()[0]?.at(-1) ?? '';
    const line = body.split('\n')[0] ?? '';
    expect(line).toMatch(/^body=`phone` `tests\/e2e\/a\.spec\.ts:7` `' @adam # x [^`]*`$/);
    expect(line.length).toBeLessThan(300);
  });

  const recorded = () => posts().at(-1)?.at(-1)?.slice('body='.length) ?? '';

  it('reads the commits of the pull request it is given, and the checkpoints', () => {
    github({ notes: [flaky()], prNotes: [flaky('closes')], issues: [issue] });
    expect(run(['record', 'aaaa', 'eeee']).status).toBe(0);
    const said = posts().map((p) => p.at(-1));
    expect(said).toHaveLength(2);
    expect(said[0]).toContain('Commit eeee, [run](https://github.com/x/runs/6)');
    expect(said[1]).toContain('Commit dddd');
  });

  it('reads past a full first page', () => {
    const others = Array.from({ length: 100 }, () => ({ ...issue, title: 'another' }));
    github({ notes: [flaky()], issues: [...others, issue] });
    run(['record', 'aaaa']);
    expect(posts().map((p) => p.join(' '))).toEqual([
      expect.stringContaining('/issues/4/comments '),
    ]);
    const chat = Array.from({ length: 100 }, () => ({ body: 'hm', ...own }));
    github({ notes: [flaky()], issues: [issue] });
    run(['record', 'aaaa']);
    const said = recorded();
    github({ notes: [flaky()], issues: [issue], comments: [...chat, { body: said, ...own }] });
    run(['record', 'aaaa']);
    expect(posts()).toEqual([]);
  });

  it('writes nothing again after its issue is closed, and opens a new one for something new', () => {
    const closed = { ...issue, state: 'closed' };
    github({ notes: [flaky()], issues: [issue] });
    run(['record', 'aaaa']);
    const comments = [{ body: recorded(), ...own }];
    github({ notes: [flaky()], issues: [closed], comments });
    expect(run(['record', 'aaaa']).status).toBe(0);
    expect(posts()).toEqual([]);
    github({ notes: [flaky(), flaky('closes')], issues: [closed], comments });
    run(['record', 'aaaa']);
    expect(posts()).toHaveLength(2);
    expect(posts()[0]).toContain(`title=${ISSUE}`);
    expect(recorded()).toContain('`closes`');
  });

  // The fake waits past the test’s limit: a script that doesn’t cut it off fails here (#1480).
  it('gives up as a whole, loudly, when GitHub is too slow', () => {
    github({ slow: true });
    const done = run(['record', 'aaaa'], { SECOND_TRIES_LIMIT_MS: '500' });
    expect([done.status, done.stdout.trim()]).toEqual([
      1,
      'SECOND TRIES NOT RECORDED: not finished within 0.5 seconds',
    ]);
  });

  it('asks for nothing to be posted when no test needed a second try', () => {
    github({ notes: [] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    expect(posts()).toEqual([]);
  });

  it('says loudly that GitHub could not be reached', () => {
    github('down');
    const done = run(['record', 'aaaa']);
    expect(done.status).toBe(1);
    expect(done.stdout).toContain('SECOND TRIES NOT RECORDED');
  });
});
