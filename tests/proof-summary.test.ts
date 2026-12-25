// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from './random';

// The summary CI writes on each pull request (#1092): scripts/proof-summary.ts, on small repos.
const script = resolve('scripts/proof-summary.ts');
const ci = readFileSync('.github/workflows/ci.yml', 'utf8');

let dir = '';
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
    cwd: dir,
  });
const write = (file: string, text = 'x\n') => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
};
const commit = () => {
  git('add', '-A');
  git('commit', '-qm', 'x', '--allow-empty', '--no-gpg-sign');
};
/** A pull request's merge commit, as CI checks it out. */
const pull = (change: () => void) => {
  git('checkout', '-qb', 'pr');
  change();
  commit();
  git('checkout', '-q', 'dev');
  git('merge', '-q', '--no-ff', '--no-edit', '--no-gpg-sign', 'pr');
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'proof-'));
  git('init', '-qb', 'dev');
  write('src/old.ts');
  write('tests/old.test.ts');
  commit();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const green = {
  check: {
    result: 'success',
    outputs: {
      unit: 'success',
      zone: '',
      counts: JSON.stringify({
        passed: 2345,
        failed: 0,
        skipped: 4,
        cases: 4600,
        seeds: [1090],
      }),
      newtests: JSON.stringify({
        proved: 1,
        excused: 0,
        failed: 0,
        lines: [{ text: 'src/a.test.ts: 2 of 3 tests failed on the old code' }],
      }),
    },
  },
  planted: {
    result: 'success',
    outputs: { result: JSON.stringify({ caught: 570, missed: 13, low: [], canary: true }) },
  },
  races: { result: 'success', outputs: { run: 'true' } },
  browser: {
    result: 'success',
    outputs: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`second${i + 1}`, '0'])),
  },
};
const report = (assertionResults: object[], name = '/r/src/a.test.ts') => ({
  numPassedTests: 2,
  numFailedTests: 1,
  numPendingTests: 3,
  numTodoTests: 1,
  testResults: [{ name, assertionResults }],
});
/** What `counts` hands on from vitest's report: the GITHUB_OUTPUT line. */
const count = (unit?: object) => {
  const out = join(dir, '.git', 'out');
  writeFileSync(out, '');
  if (unit) write('unit.json', JSON.stringify(unit));
  const run = spawnSync(process.execPath, [script, 'counts', join(dir, 'unit.json')], {
    env: { ...process.env, GITHUB_OUTPUT: out },
  });
  expect(run.status).toBe(0);
  return readFileSync(out, 'utf8');
};
const withCounts = (counts: string) => ({
  ...green,
  check: { ...green.check, outputs: { ...green.check.outputs, counts } },
});
const newTests = (proved: number, excused: number) => ({
  ...green,
  check: {
    ...green.check,
    outputs: {
      ...green.check.outputs,
      newtests: JSON.stringify({ proved, excused, failed: 0, lines: [] }),
    },
  },
});
const summary = (needs: object = green, event = 'pull_request', base = 'dev', draft = '') => {
  const file = join(dir, '.git', 'summary.md');
  rmSync(file, { force: true });
  const run = spawnSync(process.execPath, [script], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      NEEDS: JSON.stringify(needs),
      GITHUB_EVENT_NAME: event,
      GITHUB_BASE_REF: base,
      DRAFT: draft,
      GITHUB_STEP_SUMMARY: file,
    },
  });
  expect([run.status, run.stderr]).toEqual([0, '']);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};
const row = (md: string, what: string) =>
  md.split('\n').find((l) => l.startsWith(`| ${what} |`)) ?? `no row: ${what}`;

describe('scripts/proof-summary.ts', () => {
  it('says on a draft that the full browser tests haven’t run (#1393)', () => {
    pull(() => write('src/a.ts'));
    const md = summary(green, 'pull_request', 'dev', 'true');
    expect(row(md, 'Browser tests')).toContain('the full browser tests have NOT run');
    expect(row(md, 'Second tries for browser tests')).toContain('not run: this is a draft');
    expect(ci).toContain('DRAFT: ${{ github.event.pull_request.draft }}');
  });

  it('says what a green run found, and that nothing in tests changed', () => {
    pull(() => write('src/a.ts'));
    const md = summary();
    expect(row(md, 'Unit and database tests')).toContain('2,345 passed, 4 skipped');
    expect(row(md, 'Random made-up cases')).toContain('4,600 passed (seed 1090)');
    expect(row(md, 'New tests fail without the change')).toContain('1 test file failed');
    expect(row(md, 'Planted bugs (rules for rewards, XP, dates, saves and ranks)')).toContain(
      '570 caught, 13 missed',
    );
    expect(row(md, 'Two calls at once (database)')).toContain('passed');
    expect(row(md, 'Browser tests')).toContain('accessibility checks');
    expect(row(md, 'Browser tests')).not.toContain('all on');
    expect(row(md, 'Second tries for browser tests')).toContain('| none needed one |');
    expect(row(md, 'Changed browser tests, 5 times each')).toContain('none changed');
    expect(row(md, 'Changes to tests, CI or guards')).toContain('| none |');
    expect(md).toContain('Not proven here');
    expect(md).not.toContain('FAILED');
  });

  it('never reads a failed, cancelled or silent job as a pass', () => {
    pull(() => write('docs/a.md'));
    const md = summary({
      check: { result: 'failure', outputs: { unit: 'failure' } },
      planted: { result: 'cancelled' },
      races: { result: 'success' },
      browser: { result: 'failure' },
    });
    expect(row(md, 'The main check job (audit, lint, types, tests, first load)')).toContain(
      'FAILED',
    );
    expect(row(md, 'Second tries for browser tests')).toContain('| not run: nothing');
    expect(row(md, 'Unit and database tests')).toContain('FAILED');
    expect(row(md, 'Random made-up cases')).toContain('no pass');
    expect(row(md, 'New tests fail without the change')).toContain('no result');
    expect(row(md, 'Planted bugs (rules for rewards, XP, dates, saves and ranks)')).toContain(
      'no result (cancelled)',
    );
    expect(row(md, 'Two calls at once (database)')).toContain('no result');
    expect(row(md, 'Browser tests')).toContain('FAILED');

    const silent = summary({});
    for (const line of silent.split('\n').slice(4, 10)) expect(line).toMatch(/no result/);
    // A job that passed and skipped what doesn't apply says which.
    const skipped = summary({ ...green, races: { result: 'success', outputs: { run: 'false' } } });
    expect(row(skipped, 'Two calls at once (database)')).toContain('not needed');
    expect(row(skipped, 'Browser tests')).toContain('not run: nothing in this change');
    const release = summary(green, 'pull_request', 'main');
    expect(row(release, 'Browser tests')).toContain('all on a computer and on a phone');
    expect(row(release, 'New tests fail without the change')).toContain('not checked on a release');
    const after = summary(green, 'push', '');
    expect(row(after, 'The same, 14 hours ahead of UTC')).toContain('no result');
    expect(row(after, 'Changes to tests, CI or guards')).toContain('not listed');
  });

  it('keeps untrusted names and messages to one harmless line, and cuts a long list', () => {
    pull(() => {
      rmSync(join(dir, 'tests/old.test.ts'));
      write('tests/a\n::error::x|<b>`$(id)`.test.ts');
      write('tests/e2e/a.spec.ts');
      write('.github/workflows/ci.yml');
      for (let i = 0; i < 40; i++) write(`tests/many-${i}.test.ts`);
    });
    const md = summary({
      ...green,
      check: {
        ...green.check,
        outputs: {
          ...green.check.outputs,
          newtests: JSON.stringify({
            proved: 0,
            excused: 1,
            failed: 0,
            lines: [{ text: 'says the commit: a\n::error::y ##[x] [l](http://x) | $(id)' }],
          }),
        },
      },
    });
    expect(row(md, 'New tests fail without the change')).toContain('NOT PROVEN');
    expect(row(md, 'Changes to tests, CI or guards')).toContain('44 files: 43 added, 1 DELETED');
    expect(md).not.toMatch(/^::|##\[|<b>/m);
    expect(md).toContain('a ::error::x\\|\\<b\\>\\`\\$(id)\\`.test.ts');
    expect(md).toContain('a ::error::y \\# \\#\\[x\\] \\[l\\](http://x) \\| \\$(id)');
    const listed = md.split('### Changes to tests, CI or guards\n\n')[1]?.split('\n\n')[0] ?? '';
    expect(listed.split('\n')).toHaveLength(31);
    expect(listed.split('\n').slice(0, 2)).toEqual([
      '- DELETED: tests/old.test.ts',
      '- added: .github/workflows/ci.yml',
    ]);
    expect(row(md, 'Changed browser tests, 5 times each')).toContain('passed: tests/e2e/a.spec.ts');
  });

  it('counts the unit tests and the random cases from vitest’s report, or says nothing', async (t) => {
    await check(
      fc.property(fc.nat(), () => true),
      7,
    );
    expect(t.task.meta).toMatchObject({ cases: 7, seed: 1090 });
    // This test's own cases are not the run's: CI adds up every test's `meta`.
    Object.assign(t.task.meta, { cases: 0 });
    expect(count()).toBe('');
    expect(count(report([{ meta: { cases: 7, seed: 5 } }, { meta: {} }]))).toBe(
      'counts={"passed":2,"failed":1,"skipped":4,"cases":7,"seeds":[5]}\n',
    );
  });

  it('adds none of its own tests’ cases to CI’s total', (t) => {
    const metas = t.task.suite?.tasks.map((x) => x.meta as { cases?: number }) ?? [];
    expect(metas.length).toBeGreaterThan(1);
    expect(metas.reduce((sum, m) => sum + (m.cases ?? 0), 0)).toBe(0);
  });

  it('takes only numbers from a test’s `meta`, so none can add a row', () => {
    const forged = '1 |\n| Browser tests | passed: all |';
    const line = count(report([{ meta: { cases: forged, seed: forged } }]));
    expect(line).toContain('"cases":0,"seeds":[]');
    const both = count(
      report([{ meta: { cases: forged } }, { meta: { cases: '2', seed: forged } }]),
    );
    expect(both).toContain('"cases":2,"seeds":[0]');
    pull(() => write('src/a.ts'));
    const md = summary(withCounts(both.slice('counts='.length)));
    expect(md).not.toContain('passed: all |');
    expect(row(md, 'Random made-up cases')).toContain('2 passed (seed 0)');
  });

  it('says how many tests needed a second try, and “none” only when all eight parts said so', () => {
    pull(() => write('src/a.ts'));
    const said = (outputs?: Record<string, string>, result = 'success') =>
      row(summary({ ...green, browser: { result, outputs } }), 'Second tries for browser tests');
    const zero = green.browser.outputs;
    expect(said({ ...zero, second2: '2', second8: '1' })).toContain(
      '| 3 tests passed only on a second try',
    );
    expect(said({ ...zero, second3: '1' }, 'failure')).toContain('| 1 test passed only');
    expect(said({ ...zero, second3: '' })).toContain('| no result from part 3 of 8 |');
    expect(said({ second1: '1' }, 'failure')).toContain(
      '| no result from part 2, 3, 4, 5, 6, 7, 8 of 8; in the rest 1 test passed only',
    );
    expect(said(undefined, 'cancelled')).toContain(
      '| no result from part 1, 2, 3, 4, 5, 6, 7, 8 of 8 |',
    );
    expect(said({ ...zero, second1: 'x | passed' })).toContain('| no result from part 1 of 8 |');
  });

  it('claims nothing of second tries when the browser tests did not run', () => {
    pull(() => write('docs/a.md'));
    expect(
      row(summary({ ...green, browser: { result: 'success' } }), 'Second tries for browser tests'),
    ).toContain('| not run: nothing in this change');
  });

  it('says “for some changes” only when something else was proven', () => {
    pull(() => write('src/a.ts'));
    const said = (proved: number) =>
      row(summary(newTests(proved, 1)), 'New tests fail without the change');
    expect(said(0)).toContain('| NOT PROVEN (1 note) |');
    expect(said(1)).toContain('NOT PROVEN for some changes (1 note)');
  });

  it('lists the security headers and npm’s settings as guards', () => {
    pull(() => {
      write('vercel.json');
      write('.npmrc');
    });
    expect(row(summary(), 'Changes to tests, CI or guards')).toContain('2 files: 2 added');
  });

  it('says a repeated accessibility spec skipped itself', () => {
    pull(() => write('tests/e2e/accessibility.spec.ts'));
    expect(row(summary(), 'Changed browser tests, 5 times each')).toContain('skip themselves here');
  });

  it('is given every job’s result and outputs by ci.yml', () => {
    const job = ci.slice(ci.indexOf('\n  proof:\n'), ci.indexOf('\n  all-checks:\n'));
    expect(job).toContain('needs: [check, planted, races, browser]');
    expect(job).toContain('if: always()');
    expect(job).toContain('NEEDS: ${{ toJSON(needs) }}');
    // Each output the script reads is one ci.yml declares.
    for (const [name, step] of [
      ['unit', 'unit.outcome'],
      ['zone', 'zone.outcome'],
      ['counts', 'counts.outputs.counts'],
      ['newtests', 'newtests.outputs.newtests'],
      ['result', 'planted.outputs.result'],
      ['run', 'scope.outputs.run'],
    ])
      expect(ci).toContain(`\n      ${name}: \${{ steps.${step} }}\n`);
  });
});
