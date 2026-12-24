// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

describe('record', () => {
  const flaky = (title = 'opens') =>
    JSON.stringify({ project: 'phone', at: 'tests/e2e/a.spec.ts:7', title, error: 'Error: late' });
  /** A `gh` that answers from a file, and writes down what it was asked to post. */
  const github = (world: { notes?: string[]; issues?: object[]; comments?: object[] } | 'down') => {
    writeFileSync(at('world.json'), JSON.stringify(world));
    writeFileSync(at('posts'), '');
    writeFileSync(
      at('gh'),
      `#!/usr/bin/env node
const fs = require('fs');
const world = JSON.parse(fs.readFileSync(${JSON.stringify(at('world.json'))}));
if (world === 'down') process.exit(1);
const args = process.argv.slice(3);
const path = args.find((a) => a.startsWith('repos/'));
const out = (x) => process.stdout.write(JSON.stringify(x));
const lines = (x) => x.forEach((i) => console.log(JSON.stringify(i)));
if (args.includes('POST')) {
  fs.appendFileSync(${JSON.stringify(at('posts'))}, JSON.stringify(args.slice(2)) + '\\n');
  out({ number: 9 });
} else if (path.includes('/workflows/checkpoint.yml/')) out({ workflow_runs: [{ head_sha: 'dddd' }] });
else if (path.includes('/check-runs?'))
  out({ check_runs: path.includes('/dddd/') ? [{ id: 5, name: 'full / browser (2 of 4)',
    html_url: 'https://github.com/x/runs/5', output: { annotations_count: 1 } }] : [] });
else if (path.includes('/annotations'))
  out((world.notes || []).map((message) => ({ title: ${JSON.stringify(TITLE)},
    annotation_level: 'warning', message })));
else if (path.includes('/comments')) lines(world.comments || []);
else lines(world.issues || []);
`,
    );
    chmodSync(at('gh'), 0o755);
  };
  const posts = () =>
    readFileSync(at('posts'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as string[]);
  const own = { author_association: 'OWNER', user: { type: 'User' } };
  const issue = { number: 4, title: ISSUE, body: '', ...own };

  it('opens the issue if there is none, and comments the test, commit and run', () => {
    github({ notes: [flaky()] });
    expect(run(['record', 'aaaa']).status).toBe(0);
    const [made, comment] = posts();
    expect(made).toContain(`title=${ISSUE}`);
    expect(comment?.[0]).toMatch(/issues\/9\/comments$/);
    const body = comment?.at(-1) ?? '';
    expect(body).toContain('`phone` `tests/e2e/a.spec.ts:7` `opens`');
    expect(body).toContain('Commit dddd, [run](https://github.com/x/runs/5)');
    expect(body).toMatch(/\n---\n\n?_Generated by \[Claude Code\]\(https:\/\/claude\.ai\/code\)_$/);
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
