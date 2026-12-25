// The proof on each pull request (#1092, docs/process/CI.md): one short summary of what CI itself
// saw, for Adam. ci.yml's `proof` job runs it.
//   node scripts/proof-summary.ts counts VITEST_JSON   in `check`: the unit tests, as a job output
//   node scripts/proof-summary.ts                      the summary, from NEEDS (`toJSON(needs)`)
// It judges nothing: `all checks` reads each job itself. A missing output reads "no result".
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { markdown, oneLine } from './untrusted.ts';

type Job = { result?: string; outputs?: Record<string, string | undefined> };
type Report = {
  numPassedTests: number;
  numFailedTests: number;
  numPendingTests: number;
  numTodoTests: number;
  testResults: {
    name: string;
    // `meta` is written by test code: anything can be in it.
    assertionResults: {
      title: string;
      status: string;
      meta?: { cases?: unknown; seed?: unknown };
    }[];
  }[];
};
type Counts = {
  passed: number;
  failed: number;
  skipped: number;
  cases: number;
  seeds: number[];
};
type NewTests = {
  proved: number;
  excused: number;
  failed: number;
  lines: { text: string }[];
};
type Planted = { caught: number; missed: number; low: string[]; canary: boolean };

// The most files listed by name.
const LISTED = 30;
/** How many parts ci.yml splits the browser tests into. */
const PARTS = 8;
// Tests, CI, hooks, scripts, the settings of tests and checks, security headers and npm’s settings.
const GUARD =
  /\.test\.tsx?$|\.fixture\.tsx?$|__snapshots__\/|^(tests|supabase\/(tests|races)|\.github|\.claude|scripts)\/|^((vite|vitest|playwright|stryker|eslint|tsconfig)[^/]*\.(ts|js|mjs|json)|package(-lock)?\.json|\.prettier[^/]*|vercel\.json|\.npmrc)$|(^|\/)tsconfig[^/]*\.json$/;

const num = (n: number) => n.toLocaleString('en-US');
const some = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;

function counts(file: string) {
  // No report: vitest never finished, and the step that ran it is already red.
  if (!existsSync(file)) return console.log('No test report, so no counts.');
  const report = JSON.parse(readFileSync(file, 'utf8')) as Report;
  const random = report.testResults
    .flatMap((f) => f.assertionResults)
    .map((t) => ({ cases: Number(t.meta?.cases) || 0, seed: Number(t.meta?.seed) || 0 }))
    .filter((t) => t.cases);
  const out: Counts = {
    passed: report.numPassedTests,
    failed: report.numFailedTests,
    skipped: report.numPendingTests + report.numTodoTests,
    cases: random.reduce((sum, t) => sum + t.cases, 0),
    seeds: [...new Set(random.map((t) => t.seed))].slice(0, 5),
  };
  appendFileSync(String(process.env.GITHUB_OUTPUT), `counts=${JSON.stringify(out)}\n`);
}

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
/** One of the scripts the browser jobs ask, so the answer here is by the same rule. */
const ask = (script: string, ...args: string[]) =>
  execFileSync('bash', [fileURLToPath(new URL(script, import.meta.url)), ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    // Its warning is the browser job's to write.
    env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
  })
    .split('\n')
    .filter(Boolean);

function summary() {
  const needs = JSON.parse(String(process.env.NEEDS)) as Record<string, Job | undefined>;
  const event = process.env.GITHUB_EVENT_NAME;
  const release = event === 'pull_request' && process.env.GITHUB_BASE_REF === 'main';
  const intoDev = event === 'pull_request' && !release;
  // A draft's run (#1393): of the browser tests, only the changed spec files.
  const draft = process.env.DRAFT === 'true';

  const out = <T>(job: string, name: string): T | undefined => {
    const text = needs[job]?.outputs?.[name];
    return text ? (JSON.parse(text) as T) : undefined;
  };
  /** What to say of a job that didn't end in success or failure. */
  const none = (job: string) =>
    `no result (${needs[job]?.result === 'cancelled' ? 'cancelled' : 'the job did not run'})`;
  const ended = (job: string) =>
    needs[job]?.result === 'success'
      ? 'passed'
      : needs[job]?.result === 'failure'
        ? 'FAILED'
        : none(job);

  const rows: [string, string][] = [
    ['The main check job (audit, lint, types, tests, first load)', ended('check')],
  ];
  const details: string[] = [];
  const section = (title: string, lines: string[]) =>
    details.push(`### ${title}`, '', ...lines.map((l) => `- ${l}`), '');

  const unit = needs['check']?.outputs?.['unit'];
  const tests = out<Counts>('check', 'counts');
  const unitText =
    unit === 'success'
      ? tests
        ? `${num(tests.passed)} passed, ${num(tests.skipped)} skipped`
        : 'passed (no counts)'
      : unit === 'failure'
        ? `FAILED${tests ? `: ${num(tests.failed)} failed, ${num(tests.passed)} passed` : ''}`
        : 'no result';
  rows.push(['Unit and database tests', unitText]);
  if (event === 'push') {
    const zone = needs['check']?.outputs?.['zone'];
    rows.push([
      'The same, 14 hours ahead of UTC',
      zone === 'success' ? 'passed' : zone === 'failure' ? 'FAILED' : 'no result',
    ]);
  }
  rows.push([
    'Random made-up cases',
    unit === 'failure'
      ? 'no pass: the unit tests failed'
      : unit === 'success' && tests?.cases
        ? `${num(tests.cases)} passed (seed ${tests.seeds.join(', ')})`
        : 'no result',
  ]);

  const fresh = out<NewTests>('check', 'newtests');
  let freshText = 'no result';
  if (!intoDev)
    freshText = release
      ? 'not checked on a release; this runs on pull requests into dev'
      : 'not checked after a merge; this runs on pull requests into dev';
  else if (fresh) {
    const said = [
      fresh.failed && `FAILED (${some(fresh.failed, 'problem')})`,
      fresh.proved &&
        `${some(fresh.proved, 'test file')} failed on the old code and passed on the new`,
      fresh.excused &&
        `NOT PROVEN${fresh.proved ? ' for some changes' : ''} (${some(fresh.excused, 'note')})`,
    ].filter(Boolean);
    freshText = said.join('; ') || 'nothing to prove';
    section(
      'New tests on the old code',
      fresh.lines.map((l) => markdown(oneLine(l.text))),
    );
  }
  rows.push(['New tests fail without the change', freshText]);

  const bugs = out<Planted>('planted', 'result');
  let bugText = ended('planted');
  if (bugs && !bugs.canary) bugText = 'FAILED: the check did not work, so there are no counts';
  else if (bugs) {
    const low = bugs.low.map((f) => markdown(oneLine(f))).join(', ');
    bugText =
      `${needs['planted']?.result === 'success' ? '' : `${bugText}: `}` +
      `${num(bugs.caught)} caught, ${num(bugs.missed)} missed` +
      (low ? `. Too many missed in ${low}` : '');
  } else if (bugText === 'passed') bugText = 'passed (no counts)';
  rows.push(['Planted bugs (rules for rewards, XP, dates, saves and ranks)', bugText]);

  const raced = needs['races']?.outputs?.['run'];
  let raceText = ended('races');
  if (raceText === 'passed' && raced !== 'true')
    raceText =
      raced === 'false'
        ? 'not needed: no change to the database or these tests'
        : 'no result (the job did not say whether it ran)';
  rows.push(['Two calls at once (database)', raceText]);

  const changed: [string, string][] = [];
  if (event === 'pull_request') {
    // HEAD is GitHub's merge commit, and its first parent the base it merged.
    git('rev-parse', '-q', '--verify', 'HEAD^2');
    const parts = git('diff', '--name-status', '--no-renames', '-z', 'HEAD^1', 'HEAD').split('\0');
    for (let i = 0; i + 1 < parts.length; i += 2)
      changed.push([String(parts[i]), String(parts[i + 1])]);
  }

  const reaches = !intoDev || ask('browser-scope.sh', 'HEAD^1')[0] !== 'false';
  let browser = ended('browser');
  if (browser === 'passed')
    browser = !reaches
      ? 'not run: nothing in this change reaches the app'
      : intoDev
        ? 'passed: on a computer, and on a phone only those that check the phone. The accessibility ' +
          'checks and most phone runs wait for the test of dev after the merge'
        : 'passed: all on a computer and on a phone';
  const unfinished = 'the full browser tests have NOT run: this is a draft';
  if (draft)
    browser =
      `${unfinished}. Only the changed spec files run` +
      (ended('browser') === 'passed' ? '' : ` (${ended('browser')})`);
  rows.push(['Browser tests', browser]);

  const repeated = intoDev ? ask('changed-specs.sh', 'HEAD^1') : [];
  const specs = changed.filter(([s, f]) => s !== 'D' && /^tests\/e2e\/.*\.spec\.ts$/.test(f));
  const once = specs.length - repeated.length;
  rows.push([
    'Changed browser tests, 5 times each',
    !intoDev
      ? 'not repeated here; this runs on pull requests into dev'
      : !repeated.length
        ? 'none changed'
        : `${ended('browser') === 'passed' ? 'passed' : `${ended('browser')} (browser jobs)`}: ` +
          repeated.map((f) => markdown(oneLine(f))).join(', ') +
          (once > 0
            ? `. ${some(once, 'more file')} ${draft ? 'did not run' : 'ran only once'} (over the limit)`
            : '') +
          // Its tests skip on a pull request into dev (ADR 0051), so five runs of it ran nothing.
          (repeated.includes('tests/e2e/accessibility.spec.ts')
            ? '. The accessibility checks skip themselves here'
            : ''),
  ]);
  // Each part of the browser tests says how many; one that says nothing is never “none”.
  const tries = Array.from(
    { length: PARTS },
    (_, i) => needs['browser']?.outputs?.[`second${i + 1}`] ?? '',
  );
  const silent = tries.flatMap((t, i) => (/^\d+$/.test(t) ? [] : [i + 1]));
  const twice = tries.reduce((sum, t) => sum + (Number(t) || 0), 0);
  const named = `${some(twice, 'test')} passed only on a second try, named in this run’s warnings`;
  rows.push([
    'Second tries for browser tests',
    draft
      ? 'not run: this is a draft'
      : !reaches
        ? 'not run: nothing in this change reaches the app'
        : silent.length
          ? `no result from part ${silent.join(', ')} of ${PARTS}${twice ? `; in the rest ${named}` : ''}`
          : twice
            ? named
            : 'none needed one',
  ]);

  if (event !== 'pull_request')
    rows.push(['Changes to tests, CI or guards', 'not listed here; see each pull request']);
  else {
    const word: Record<string, string> = { A: 'added', D: 'DELETED', M: 'changed' };
    // Deletions first, then CI, hooks and settings, then tests: a long list cuts the least telling.
    const rank = ([status, file]: [string, string]) =>
      status === 'D' ? 0 : /\.(test|spec)\.|^(supabase\/)?tests\//.test(file) ? 2 : 1;
    const guards = changed.filter(([, f]) => GUARD.test(f)).sort((a, b) => rank(a) - rank(b));
    const tally = Object.entries(word)
      .map(([s, w]) => [guards.filter(([status]) => status === s).length, w] as const)
      .filter(([n]) => n)
      .map(([n, w]) => `${num(n)} ${w}`)
      .join(', ');
    rows.push([
      'Changes to tests, CI or guards',
      guards.length ? `${some(guards.length, 'file')}: ${tally}` : 'none',
    ]);
    if (guards.length)
      section('Changes to tests, CI or guards', [
        ...guards
          .slice(0, LISTED)
          .map(([s, f]) => `${word[s] ?? 'changed'}: ${markdown(oneLine(f))}`),
        ...(guards.length > LISTED ? [`and ${num(guards.length - LISTED)} more`] : []),
      ]);
  }

  const md = [
    '## Proof, written by CI',
    '',
    '| What | Result |',
    '|---|---|',
    ...rows.map(([what, result]) => `| ${what} | ${result} |`),
    '',
    ...details,
    '**Not proven here:** how screens look and feel; anything no test asks about; planted bugs ' +
      'outside the rules for rewards, XP, dates, saves and ranks. This summary is made by scripts in the repo, so a ' +
      'change to them is listed as a change to guards.',
    '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  else console.log(md);
}

const [mode, file] = process.argv.slice(2);
if (mode === 'counts') counts(String(file));
else summary();
