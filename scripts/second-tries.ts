// Browser tests that passed only on a second try (#1370, docs/process/CI.md): none goes unnamed.
//   node scripts/second-tries.ts report JSON   in ci.yml, after a part of the browser tests: the
//                                              warnings, the job's summary and the count
//   node scripts/second-tries.ts record SHA... from scripts/merge-when-green.sh: into one open issue
//   node scripts/second-tries.ts red BRANCH SINCE  from scripts/ready.sh: the spec files that went
//                                              red on the pull request's runs, one to a line
//   node scripts/second-tries.ts time RUN_ID    by hand: the test seconds of each spec file and
//                                              device, added up over a full run's parts (#1805)
// Test titles and error lines are untrusted.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { markdown, oneLine } from './untrusted.ts';

const TITLE = 'Passed only on a second try';
const ISSUE = 'Browser tests that passed only on a second try';
const REPO = 'repos/Adamzvulun/Liron';
type Flaky = { project: string; at: string; title: string; error: string };

const bounded = (s: unknown) => oneLine(String(s ?? '')).slice(0, 200);
const why = (error: unknown) => bounded(error instanceof Error ? error.message : error);

// --- report: Playwright's JSON report to the warnings ---

type Suite = {
  title: string;
  suites?: Suite[];
  specs?: {
    title: string;
    file: string;
    line: number;
    tests: {
      projectName: string;
      status: string;
      results: { error?: { message?: string }; status?: string; duration?: number }[];
    }[];
  }[];
};

function flakyIn(suite: Suite, names: string[]): Flaky[] {
  const own = (suite.specs ?? []).flatMap((spec) =>
    spec.tests
      .filter((t) => t.status === 'flaky')
      .map((t) => {
        const error = t.results.find((r) => r.error)?.error?.message ?? '';
        return {
          project: bounded(t.projectName),
          at: bounded(`tests/e2e/${spec.file}:${spec.line}`),
          title: bounded([...names, spec.title].join(' › ')),
          error: bounded(stripVTControlCharacters(error).split('\n')[0]),
        };
      }),
  );
  return [...own, ...(suite.suites ?? []).flatMap((s) => flakyIn(s, [...names, s.title]))];
}

const specsIn = (suite: Suite): NonNullable<Suite['specs']> => [
  ...(suite.specs ?? []),
  ...(suite.suites ?? []).flatMap(specsIn),
];

// Into the job's log, for `time`: a line for each spec file and device, then one that says the list
// is whole. JSON after a fixed word, so no file name can start a line or a command of its own.
function printTimes(suites: Suite[], broke: boolean) {
  const rows = new Map<string, { tests: number; ms: number }>();
  for (const spec of suites.flatMap(specsIn))
    for (const test of spec.tests) {
      if (test.status === 'skipped') continue;
      const key = JSON.stringify([bounded(spec.file), bounded(test.projectName)]);
      const row = rows.get(key) ?? { tests: 0, ms: 0 };
      row.tests++;
      for (const result of test.results) row.ms += result.duration ?? 0;
      rows.set(key, row);
    }
  for (const [key, { tests, ms }] of rows)
    console.log(`spec-time ${JSON.stringify([...JSON.parse(key), tests, Math.round(ms) / 1000])}`);
  console.log(`spec-time-end ${broke ? 'broke' : rows.size}`);
}

function report(file: string) {
  const json = JSON.parse(readFileSync(file, 'utf8')) as {
    suites: Suite[];
    errors: unknown[];
    stats: { flaky: number };
  };
  // The outer suite of each file is named after the file: `at` says that already.
  const found = json.suites.flatMap((s) => flakyIn(s, []));
  if (found.length !== json.stats.flaky)
    throw new Error(`the report counts ${json.stats.flaky} flaky tests and names ${found.length}`);
  // A run that broke down (errors outside any test) gives no count: it can't say “none”.
  if (!json.errors.length && process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `count=${found.length}\n`);
  printTimes(json.suites, json.errors.length > 0);
  if (!found.length)
    return console.log(
      json.errors.length ? 'The run broke down: no count.' : 'No test passed only on a second try.',
    );

  // GitHub cuts an annotation at 4,096 characters and keeps 10 warnings of a step.
  const notes: string[] = [];
  let left = found.length;
  for (const flaky of found) {
    const line = JSON.stringify(flaky);
    const last = notes.at(-1);
    if (last !== undefined && last.length + line.length < 3900)
      notes[notes.length - 1] = `${last}\n${line}`;
    else if (notes.length < 10) notes.push(line);
    else break;
    left--;
  }
  if (left) notes[notes.length - 1] += `\n${left} more not named here: see the job’s log`;
  for (const note of notes)
    console.log(`::warning title=${TITLE}::${note.replaceAll('%', '%25').replaceAll('\n', '%0A')}`);

  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `### ${TITLE}`,
        '',
        ...found.map(
          (f) =>
            `- ${[f.project, f.at, f.title].map(markdown).join(', ')}. First error: ${markdown(f.error)}`,
        ),
        '',
      ].join('\n'),
    );
}

// --- record: the warnings to the issue ---

// The whole of `record` has this long, so a slow GitHub can't hold the merge script's exit for good;
// `red` reads whole logs, and longer: cut off, it would only refuse.
const LIMIT =
  Number(process.env.SECOND_TRIES_LIMIT_MS) || (process.argv[2] === 'red' ? 600_000 : 120_000);
const end = Date.now() + LIMIT;
const api = (...args: string[]) => {
  const left = end - Date.now();
  const late = `not finished within ${LIMIT / 1000} seconds`;
  if (left <= 0) throw new Error(late);
  try {
    return execFileSync('gh', ['api', ...args], {
      encoding: 'utf8',
      timeout: Math.min(left, 30_000),
      maxBuffer: 1 << 26,
    });
  } catch (error) {
    if (Date.now() >= end) throw new Error(late, { cause: error });
    throw error;
  }
};
const read = <T>(path: string) => JSON.parse(api(`${REPO}/${path}`)) as T;
/** A whole list, page by page: `gh api --paginate` can stop early (STATUS.md). */
function pages<T>(path: string, list = (answer: unknown) => answer as T[]) {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const part = list(read(`${path}&per_page=100&page=${page}`));
    out.push(...part);
    if (part.length < 100) return out;
  }
}

type Written = {
  id: number;
  number: number;
  state: string;
  title: string;
  body: string | null;
  author_association: string;
  user: { type: string };
  pull_request?: object;
};
// Anyone may write on a public repo: a stranger's issue or comment must not stand in for ours.
const ours = (w: Written) =>
  ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(w.author_association) || w.user.type === 'Bot';
// In a code span nothing is a mention, a link or markdown; without backticks nothing leaves it.
const code = (s: unknown) => `\`${bounded(s).replaceAll('`', "'") || ' '}\``;
const SIGNED = '---\n_Generated by [Claude Code](https://claude.ai/code)_';

// Closed ones too: what was recorded and fixed is not written again. By the label it is made with
// (the repo's whole list of issues is long), and through the whole list only when no open one has it,
// so a changed label makes no second issue.
// shortcut: a closed one that lost its label goes unread once a new one is open.
function recordIssues() {
  const titled = (query: string) =>
    pages<Written>(`issues?state=all${query}`).filter(
      (i) => i.title === ISSUE && !i.pull_request && ours(i),
    );
  const labeled = titled('&labels=type:chore');
  return labeled.some((i) => i.state === 'open') ? labeled : titled('');
}
const commentsOn = (issues: number[]) =>
  issues.flatMap((n) => pages<Written>(`issues/${n}/comments?`).filter(ours));
const lines = (c: Written) => (c.body ?? '').split(/\r?\n/);

// Two merges at once can both post a test: the later comment (the higher id) is taken back.
// shortcut: it trusts GitHub to list a comment as soon as it is made; and two merges that both find
// no issue at all each make one, of which the spare stays.
function takeBackDoubles(issue: number, posted: { id: number; key: string }[]) {
  try {
    const now = commentsOn([...new Set([issue, ...recordIssues().map((i) => i.number)])]);
    for (const { id, key } of posted)
      if (now.some((c) => c.id < id && lines(c).includes(key)))
        api('-X', 'DELETE', `${REPO}/issues/comments/${id}`);
  } catch (error) {
    console.log(`Second tries: a double may be left: ${why(error)}`);
  }
}

function record(shas: string[]) {
  // The pull request's commits, and the last finished checkpoints on dev: 20, since several merges
  // can pass between two sessions that record, and cancelled ones are among them.
  // (premerge.yml runs no browser tests.)
  const { workflow_runs: checkpoints } = read<{ workflow_runs: { head_sha: string }[] }>(
    'actions/workflows/checkpoint.yml/runs?branch=dev&event=push&status=completed&per_page=20',
  );
  type Run = {
    id: number;
    name: string;
    html_url: string;
    output: { annotations_count: number };
  };
  const found = new Map<string, string>();
  for (const commit of new Set([...shas, ...checkpoints.map((r) => r.head_sha)])) {
    // filter=all: a re-run of the failed jobs must not hide what the first run said.
    const jobs = pages<Run>(
      `commits/${commit}/check-runs?filter=all`,
      (answer) => (answer as { check_runs: Run[] }).check_runs,
    );
    for (const job of jobs) {
      // Any number of parts: a commit may be from before the number changed.
      // A part with a flaky test has Playwright's own notes beside ours, so one alone is not it.
      if (!/browser \(\d+ of \d+\)$/.test(job.name) || job.output.annotations_count < 2) continue;
      const notes = pages<{ title: string | null; annotation_level: string; message: string }>(
        `check-runs/${job.id}/annotations?`,
      );
      for (const note of notes) {
        if (note.title !== TITLE || note.annotation_level !== 'warning') continue;
        for (const line of note.message.split('\n')) {
          let f: Partial<Flaky>;
          try {
            f = JSON.parse(line) as Partial<Flaky>;
          } catch {
            console.log(`Not recorded, not a test: ${bounded(line)} (${job.html_url})`);
            continue;
          }
          const hash = createHash('sha256')
            .update(JSON.stringify([f.project, f.at, f.title]))
            .digest('hex')
            .slice(0, 16);
          const key = `<!-- second-try:${job.id}:${hash} -->`;
          found.set(
            key,
            [
              `${code(f.project)} ${code(f.at)} ${code(f.title)}`,
              `First error: ${code(f.error)}`,
              `Commit ${commit}, [run](${job.html_url})`,
              key,
              SIGNED,
            ].join('\n\n'),
          );
        }
      }
    }
  }
  if (!found.size) return;

  const issues = recordIssues();
  const said = new Set(commentsOn(issues.map((i) => i.number)).flatMap(lines));
  const fresh = [...found].filter(([key]) => !said.has(key));
  if (!fresh.length) return;
  let issue = issues.find((i) => i.state === 'open')?.number;
  issue ??= (
    JSON.parse(
      api(
        '-X',
        'POST',
        `${REPO}/issues`,
        '-f',
        `title=${ISSUE}`,
        '-f',
        `body=Each comment is one browser test that failed, then passed on the same code (#1370, docs/process/CI.md). Find the cause and fix it.\n\n${SIGNED}`,
        '-f',
        'labels[]=type:chore',
      ),
    ) as { number: number }
  ).number;
  // shortcut: 20 at a time, the rest at the next merge; that many at once is its own problem.
  const posted: { id: number; key: string }[] = [];
  try {
    for (const [key, body] of fresh.slice(0, 20)) {
      const made = api('-X', 'POST', `${REPO}/issues/${issue}/comments`, '-f', `body=${body}`);
      posted.push({ key, id: (JSON.parse(made) as { id: number }).id });
    }
    console.log(`Second tries: recorded ${posted.length} of ${fresh.length} in #${issue}`);
  } finally {
    // What did get posted is looked at even when a later one fails.
    if (posted.length) takeBackDoubles(issue, posted);
  }
}

// --- red: the spec files that failed on a pull request's earlier runs, from the jobs' logs ---
// The log, not the annotations: GitHub keeps only 10 errors of a step and cuts each.

type Job = {
  id: number;
  name: string;
  conclusion: string | null;
  steps?: { name: string; conclusion: string | null }[];
};

// shortcut: a run of an older commit that is still going is read only as far as it has got.
function red(branch: string, since: string) {
  const runs = pages<{
    id: number;
    created_at: string;
    head_repository: { full_name: string } | null;
  }>(
    `actions/workflows/ci.yml/runs?event=pull_request&branch=${encodeURIComponent(branch)}`,
    (answer) => (answer as { workflow_runs: [] }).workflow_runs,
  ).filter(
    (r) =>
      r.created_at >= since &&
      `repos/${r.head_repository?.full_name}`.toLowerCase() === REPO.toLowerCase(),
  );
  const specs = new Set<string>();
  for (const run of runs) {
    // filter=all: a re-run must not hide what the first try said.
    const jobs = pages<Job>(
      `actions/runs/${run.id}/jobs?filter=all`,
      (answer) => (answer as { jobs: Job[] }).jobs,
    );
    for (const job of jobs) {
      const { conclusion, steps = [] } = job;
      if (!job.name.startsWith('browser (')) continue;
      if (!['failure', 'timed_out', 'cancelled'].includes(conclusion ?? '')) continue;
      const bad = steps.filter((s) => !['success', 'skipped', null].includes(s.conclusion));
      // Red in another step (set-up, install): no test failed.
      if (bad.length && !bad.some((s) => s.name.startsWith('Run npx playwright test'))) continue;
      if (conclusion === 'cancelled' && !bad.length) continue;
      const where = `“${job.name}” of run ${run.id} (job ${job.id})`;
      // No steps: GitHub never gave it a runner, so there is no log to ask for, now or later.
      if (!steps.length) {
        console.error(`${where} ended without a full list of its failed specs: it never started.`);
        continue;
      }
      const log = api(`${REPO}/actions/jobs/${job.id}/logs`);
      // The runner's own last step: without its line the log is empty or cut short.
      if (!/^\S+ Cleaning up orphan processes\r?$/m.test(log))
        throw new Error(`can’t read which specs were red in ${where}: its log isn’t whole`);
      const found = [...log.matchAll(/› (tests\/e2e\/[\w./-]+\.spec\.ts):\d+:\d+/g)];
      for (const match of found) specs.add(String(match[1]));
      // Playwright's closing count says the list is whole. A job that hung, broke before a test or
      // was cancelled has none: the full run after "ready" runs everything anyway.
      if (!(found.length && /\s\d+ failed\r?$/m.test(log)))
        console.error(`${where} ended without a full list of its failed specs.`);
    }
  }
  for (const spec of [...specs].sort()) console.log(spec);
}

// --- time: the parts' `spec-time` lines, added up ---

// A total with a part missing would pass for a saving, so any gap gives no numbers at all.
function time(run: string) {
  // The latest try of each job.
  const parts = pages<Job>(
    `actions/runs/${run}/jobs?filter=latest`,
    (answer) => (answer as { jobs: Job[] }).jobs,
  ).flatMap((job) => {
    const part = /browser \((\d+) of (\d+)\)$/.exec(job.name);
    return part ? [{ id: job.id, n: Number(part[1]), of: Number(part[2]) }] : [];
  });
  const of = parts[0]?.of;
  if (!of) throw new Error(`no sum: run ${run} has no full browser parts`);
  const rows = new Map<string, { file: string; device: string; tests: number; s: number }>();
  const gaps: string[] = [];
  for (let n = 1; n <= of; n++) {
    const gap = (what: string) => gaps.push(`part ${n} of ${of} ${what}`);
    const job = parts.find((p) => p.n === n);
    if (!job) {
      gap('is not in the run');
      continue;
    }
    let log: string;
    try {
      log = api(`${REPO}/actions/jobs/${job.id}/logs`);
    } catch (error) {
      gap(`has no log (${why(error)})`);
      continue;
    }
    // GitHub puts the time in front of each line.
    const lines = [...log.matchAll(/^\S+Z spec-time (\[.*\])\r?$/gm)];
    const end = /^\S+Z spec-time-end (\w+)\r?$/m.exec(log)?.[1];
    if (end === 'broke') gap('broke down outside a test');
    else if (!lines.length || end !== String(lines.length)) gap('has no whole list of times');
    for (const line of lines) {
      const [file, device, tests, s] = JSON.parse(String(line[1])) as [
        string,
        string,
        number,
        number,
      ];
      const key = JSON.stringify([file, device]);
      const row = rows.get(key) ?? { file, device, tests: 0, s: 0 };
      row.tests += tests;
      row.s += s;
      rows.set(key, row);
    }
  }
  // Not thrown: an error line is cut at 200 characters, and every part that is missing is named.
  if (gaps.length) {
    console.log(`no sum for run ${run}: ${gaps.join('; ')}`);
    process.exitCode = 1;
    return;
  }

  const name = (device: string) => (device === 'desktop' ? 'computer' : device);
  const line = (s: number, tests: number, device: string, what: string) =>
    console.log([s.toFixed(1), tests, name(device), what].join('\t'));
  console.log(
    `Test seconds of run ${run}, all tries, ${of} parts (not machine time: tests run side by side; no @timing)`,
  );
  console.log('seconds\ttests\tdevice\tfile');
  const all = [...rows.values()].sort((a, b) => b.s - a.s);
  for (const row of all) line(row.s, row.tests, row.device, row.file);
  for (const device of new Set(all.map((r) => r.device).sort())) {
    const own = all.filter((r) => r.device === device);
    line(
      own.reduce((sum, r) => sum + r.s, 0),
      own.reduce((sum, r) => sum + r.tests, 0),
      device,
      `TOTAL of ${own.length} files`,
    );
  }
}

const [mode, ...args] = process.argv.slice(2);
try {
  if (mode === 'report') report(String(args[0]));
  else if (mode === 'record') record(args);
  else if (mode === 'red') red(String(args[0]), String(args[1]));
  else if (mode === 'time') time(String(args[0]));
  else
    throw new Error(
      'usage: second-tries.ts report JSON | record SHA... | red BRANCH SINCE | time RUN_ID',
    );
} catch (error) {
  console.log(
    mode === 'report'
      ? `::error title=Second tries not reported::${why(error).replaceAll('%', '%25')}`
      : mode === 'red' || mode === 'time'
        ? why(error)
        : `SECOND TRIES NOT RECORDED: ${why(error)}`,
  );
  process.exitCode = 1;
}
