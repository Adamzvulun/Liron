// Why a day lost time and work (#1724), from what is already kept: the checkpoints and CI runs on
// GitHub, the history of places.json on claude/places (scripts/places.sh), and the review verdicts
// on claude/verdicts (.claude/hooks/record-verdict.sh notes them, scripts/backup-work.sh sends them).
// It only reads. It also lists the faults found after a merge and the piece that brought each, as far
// as somebody wrote it down: a new issue of the owner's with a line `Brought by: #N`, or a red
// checkpoint's repair with the same line. And for each release's notes merged in that time, how long
// finished pieces stood still while they were open (#1750). The summary's "Runs a merged piece" and
// "Open to merge" lines and "Red dev" are read by the dashboard's scorecard (dashboard-refresh/).
//   node scripts/why-lost.ts [YYYY-MM-DD | HOURS]    a day, or the last HOURS; 24 if nothing is said
// Times are UTC. Exit 0, or 2 when something couldn't be read: what wasn't read is said, never 0.
// GitHub calls: two or three per piece, one per CI run, one per failed job and a few lists. A finished
// run doesn't change, so its answers are kept in the git common dir under waymark-why/.
// Text from GitHub and from the shared branches is untrusted: stripped, printed, never run.
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const REPO = 'repos/Adamzvulun/Liron';
const OWNER = 'adamzvulun';
const KINDS = 'correctness data security tests docs words screen accessibility unneeded'.split(' ');
const root = join(import.meta.dirname, '..');

const clean = (s: unknown) =>
  String(s ?? '')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .trim()
    .slice(0, 200);
const why = (e: unknown) => clean(e instanceof Error ? e.message.split('\n')[0] : e);
const git = (...args: string[]) =>
  execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 120_000,
    maxBuffer: 1 << 28,
  });
const common = git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
const unread: string[] = [];
/** A part that can't be read says so and leaves the others. */
async function part<T>(what: string, read: () => T | Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    unread.push(`${what}: ${why(error)}`);
    return null;
  }
}

// --- the window ---

const DAY = 86_400_000;
function span(arg = '24') {
  const now = Date.now();
  if (/^\d{4}-\d\d-\d\d$/.test(arg)) {
    const from = Date.parse(`${arg}T00:00:00Z`);
    if (Number.isFinite(from) && from < now) return { from, to: Math.min(from + DAY, now) };
  } else if (/^\d{1,3}$/.test(arg) && Number(arg) > 0)
    return { from: now - Number(arg) * 3_600_000, to: now };
  console.error('usage: node scripts/why-lost.ts [YYYY-MM-DD | HOURS]');
  process.exit(2);
}
const { from, to } = span(process.argv[2]);
const iso = (t: number) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
const at = (t: number) => iso(t).slice(5, 16).replace('T', ' ');
const within = (t: number) => t >= from && t < to;
const mins = (ms: number) => Math.round(ms / 60_000);
const hours = (ms: number) => (ms / 3_600_000).toFixed(1);

// --- GitHub ---

let calls = 0;
let kept = 0;
let running = 0;
const queue: (() => void)[] = [];
const run = promisify(execFile);
async function api<T>(path: string): Promise<T> {
  // Eight at a time: a day is a few hundred calls.
  while (running >= 8) await new Promise<void>((go) => queue.push(go));
  running++;
  calls++;
  try {
    const { stdout } = await run('gh', ['api', `${REPO}/${path}`], {
      timeout: 30_000,
      maxBuffer: 1 << 26,
    });
    return JSON.parse(stdout) as T;
  } finally {
    running--;
    queue.shift()?.();
  }
}
/** A whole list, page by page, until `done` says the rest isn't needed. */
async function pages<T>(
  path: string,
  list: (answer: unknown) => T[] = (a) => a as T[],
  done: (page: T[]) => boolean = () => false,
) {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const got = list(
      await api(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`),
    );
    out.push(...got);
    if (got.length < 100 || done(got)) return out;
  }
}
/** What can't change any more is asked for once. */
async function once<T>(key: string, final: boolean, read: () => Promise<T>): Promise<T> {
  const file = join(common, 'waymark-why', `${key}.json`);
  if (final)
    try {
      const value = JSON.parse(readFileSync(file, 'utf8')) as T;
      kept++;
      return value;
    } catch {
      // Not kept yet, or cut short: read again.
    }
  const value = await read();
  if (final) {
    mkdirSync(join(common, 'waymark-why'), { recursive: true });
    writeFileSync(file, JSON.stringify(value));
  }
  return value;
}

type Run = {
  id: number;
  path: string;
  head_sha: string;
  head_branch: string;
  conclusion: string | null;
  run_attempt: number;
  created_at: string;
  updated_at: string;
  run_started_at?: string;
  head_repository: { full_name: string } | null;
};
type Job = {
  id: number;
  name: string;
  conclusion: string | null;
  run_attempt: number;
  started_at?: string | null;
  completed_at: string | null;
  steps?: { name: string; conclusion: string | null }[];
};
type Pull = {
  number: number;
  body: string | null;
  created_at: string;
  updated_at: string;
  merged_at: string | null;
  merge_commit_sha: string | null;
  base: { ref: string };
  head: { ref: string; sha: string; repo: { full_name: string } | null };
};
const runsOf = (answer: unknown) => (answer as { workflow_runs: Run[] }).workflow_runs;
const jobsOf = (r: Run) =>
  once(`jobs-${r.id}-${r.run_attempt}`, r.conclusion !== null, () =>
    pages<Job>(`actions/runs/${r.id}/jobs?filter=all`, (a) => (a as { jobs: Job[] }).jobs),
  );

// --- why a job failed ---

const bad = (c: string | null) => c === 'failure' || c === 'timed_out';
const SETUP =
  /^(Set up job|Complete job|Post |Run actions\/|Run npm ci$|Run timeout .*playwright install)/;
const TESTS = /playwright test|npm test|npm run test/;
const RUNNER = /hosted runner|shutdown signal|lost communication|Internal server error/i;
const LATE = /exceeded the maximum execution time/;
// A newer run took its place: nothing failed.
const SUPERSEDED = /higher priority waiting request/;
type Note = { annotation_level: string; path: string; title: string | null; message: string };
type Cause = { text: string; known: boolean; github?: boolean };

const notesOf = (job: Job) =>
  once(`notes-${job.id}`, job.completed_at !== null, () =>
    pages<Note>(`check-runs/${job.id}/annotations`),
  );

async function failedJob(job: Job): Promise<Cause | null> {
  const name = clean(job.name.replace(/^full \/ /, ''));
  const notes = await notesOf(job);
  const errors = notes.filter((n) => n.annotation_level === 'failure' && n.path !== '.github');
  const title = (n: Note) => clean(n.title || n.message.split('\n')[0]);
  // A browser part retries once (ci.yml), and Playwright writes a flaky test's first failure as an
  // error too: only one with a failed retry failed. GitHub keeps 10 errors of a step, the runner's
  // own perhaps among them, so from 9 a retry may be cut off.
  const retries = /^browser \(\d+ of \d+\)$/.test(name);
  const twice = new Set(errors.filter((n) => /\bRetry #1\b/.test(n.message)).map(title));
  const tests = [...new Set(errors.map(title))].filter((t) => !retries || twice.has(t));
  const cut = retries && errors.length >= 9;
  const steps = (job.steps ?? []).filter(
    (s) => s.conclusion !== 'success' && s.conclusion !== 'skipped',
  );
  const said = (pattern: RegExp) => notes.some((n) => pattern.test(n.message));
  if (tests.length) {
    const more = tests.length > 4 ? ` (and ${tests.length - 4} more)` : '';
    const others = cut ? ' (GitHub keeps ten errors a step: there may be others)' : '';
    return { text: `${name}: ${tests.slice(0, 4).join('; ')}${more}${others}`, known: true };
  }
  if (said(LATE)) return { text: `${name}: ran out of time`, known: true };
  if (said(SUPERSEDED)) return null;
  if (
    // The runner’s own notes only: a test’s error may say the same words.
    notes.some((n) => n.path === '.github' && RUNNER.test(n.message)) ||
    !job.steps?.length ||
    (steps.length && steps.every((s) => SETUP.test(s.name)))
  )
    return { text: `${name}: GitHub failed, no test did`, known: true, github: true };
  if (cut)
    return {
      text: `${name}: cause unknown, GitHub’s ten errors a step may hide which test failed twice`,
      known: false,
    };
  const step = steps.find((s) => !SETUP.test(s.name))?.name;
  if (!step) return { text: `${name}: cause unknown`, known: false };
  // A test step that names no test says nothing about what broke; lint and the like do.
  return TESTS.test(step)
    ? {
        text: `${name}: cause unknown, its tests step failed and named no test${errors.length ? ' that failed twice' : ''}`,
        known: false,
      }
    : {
        text: `${name}: step “${step.includes('git rev-parse') ? 'the new tests on the old code' : clean(step)}”`,
        known: true,
      };
}

const AGGREGATE = /(^|\/ )(all checks|draft checks( \(not into dev\))?|checkpoint)$/;
const NO_RESULT: Cause = { text: 'a job was cancelled before a result', known: false };
/** Every job that failed on any try; those only cancelled when the time limit did it. */
async function causes(jobs: Job[]): Promise<Cause[]> {
  // The aggregate jobs only repeat what the others said.
  const real = jobs.filter((j) => bad(j.conclusion) && !AGGREGATE.test(j.name));
  let found = (await Promise.all(real.map(failedJob))).filter((c) => c !== null);
  if (found.length || !jobs.some((j) => bad(j.conclusion))) return found;
  const stopped = jobs.filter(
    (j) => j.conclusion === 'cancelled' && j.steps?.some((s) => s.conclusion === 'cancelled'),
  );
  found = await Promise.all(
    stopped.map(async (j) =>
      (await notesOf(j)).some((n) => LATE.test(n.message)) ? failedJob(j) : null,
    ),
  ).then((all) => all.filter((c) => c !== null));
  return found.length ? found : [NO_RESULT];
}

/** The minutes a run’s jobs worked, over all its tries. */
function spent(run: Run, jobs: Job[]) {
  // A re-run lists the jobs it kept once more, with their first times.
  const ran = new Map(
    jobs
      // One cancelled while it waited for a machine never ran: its times are the wait.
      .filter((j) => j.conclusion !== 'skipped' && j.steps?.length !== 0)
      // The first try’s is the one that stays.
      .sort((a, b) => b.run_attempt - a.run_attempt)
      .map((j) => [`${j.name} ${j.started_at} ${j.completed_at}`, j]),
  );
  const times = [...ran.values()].map((j) => ({
    // Steps that aren’t said leave it unknown whether the job ran.
    start: Date.parse((j.steps && j.started_at) || ''),
    end: Date.parse(j.completed_at ?? ''),
  }));
  // No job listed says nothing. Jobs that all never got a machine cost nothing.
  if (run.conclusion === null || !jobs.length || times.some((t) => Number.isNaN(t.end - t.start)))
    return 'minutes unknown';
  return `${mins(times.reduce((n, t) => n + Math.max(0, t.end - t.start), 0))} job min`;
}

const median = (sorted: number[]) =>
  ((sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) +
    (sorted[Math.ceil((sorted.length - 1) / 2)] ?? 0)) /
  2;

// --- the pieces ---

const since = from - 3 * DAY;
const pulls =
  (await part('pull requests', () =>
    pages<Pull>(
      'pulls?state=all&sort=updated&direction=desc',
      undefined,
      (p) => Date.parse(p.at(-1)?.updated_at ?? '') < since,
    ),
  )) ?? null;
const ourPulls = (pulls ?? []).filter(
  (p) => p.head.repo?.full_name.toLowerCase() === `${OWNER}/liron`,
);
const byMerge = new Map(ourPulls.filter((p) => p.merged_at).map((p) => [p.merge_commit_sha, p]));

// --- red dev ---

type Result = { run: Run; t: number; red: boolean };
type Red = { from: number; to: number; run: Run };
// What counts as red is scripts/merge-when-green.sh's checkpoint_red: change the two together.
async function checkpoints() {
  const runs = (
    await pages<Run>(
      'actions/workflows/checkpoint.yml/runs?branch=dev&event=push',
      runsOf,
      // Back to a green run well before the window: a red time can start before it.
      (p) => p.some((r) => r.conclusion === 'success' && Date.parse(r.created_at) < from - DAY),
    )
  ).filter((r) => Date.parse(r.created_at) < to);
  const results: Result[] = [];
  const jobs = new Map<number, Job[]>();
  await Promise.all(
    runs.map(async (r) => {
      if (r.run_attempt === 1 && r.conclusion === null) return;
      if (r.run_attempt === 1 && r.conclusion === 'success') {
        results.push({ run: r, t: Date.parse(r.updated_at), red: false });
        return;
      }
      const all = await jobsOf(r);
      jobs.set(r.id, all);
      for (let attempt = 1; attempt <= r.run_attempt; attempt++) {
        // A re-run counts as red until it finishes.
        if (attempt === r.run_attempt && r.conclusion === null) {
          const started = Date.parse(r.run_started_at ?? r.updated_at);
          results.push({ run: r, t: started, red: true });
          continue;
        }
        const mine = all.filter((j) => j.run_attempt === attempt);
        const check = mine.find((j) => j.name === 'checkpoint');
        const failed = all.some((j) => j.run_attempt <= attempt && bad(j.conclusion));
        const green = check?.conclusion === 'success';
        // Cancelled or skipped with nothing failed is no result. How an earlier try ended isn't
        // said: with nothing failed it is none.
        const none =
          attempt < r.run_attempt || r.conclusion === 'cancelled' || r.conclusion === 'skipped';
        if (!green && check?.conclusion !== 'failure' && !failed && none) continue;
        const done =
          check?.completed_at ??
          mine
            .map((j) => j.completed_at ?? '')
            .sort()
            .at(-1);
        results.push({ run: r, t: Date.parse(done || r.updated_at), red: !green });
      }
    }),
  );
  results.sort((a, b) => a.t - b.t || a.run.id - b.run.id);
  // The newest run that has a result decides, as at the merge.
  const latest = new Map<number, Result>();
  const reds: Red[] = [];
  const upTo = results.filter((r) => r.t < to);
  upTo.forEach((result, i) => {
    latest.set(result.run.id, result);
    const now = latest.get(Math.max(...latest.keys())) ?? result;
    const a = Math.max(result.t, from);
    const b = Math.min(upTo[i + 1]?.t ?? to, to);
    if (!now.red || b <= a) return;
    const last = reds.at(-1);
    if (last && last.run.id === now.run.id && last.to === a) last.to = b;
    else reds.push({ from: a, to: b, run: now.run });
  });
  const redRuns = [...new Set(results.filter((r) => r.red).map((r) => r.run))]
    .filter(
      (r) =>
        reds.some((x) => x.run.id === r.id) ||
        results.some((x) => x.run === r && within(x.t) && x.red),
    )
    .sort((a, b) => b.id - a.id);
  return { results, reds, redRuns, jobs };
}

/** The pieces a text says brought a fault: its lines `Brought by: #N`. */
const broughtBy = (body: string | null) =>
  [...(body ?? '').matchAll(/^Brought by: #(\d+)/gm)].map((m) => Number(m[1]));

/** The merges between the last green checkpoint and this red one, and which of them it was. */
function brought(red: Run, results: Result[]): { line: string; faults?: string[] } {
  const green = results
    .filter((r) => !r.red && r.run.id < red.id)
    .sort((a, b) => b.run.id - a.run.id)[0];
  if (!green) return { line: 'merges since the last green checkpoint: unknown, none was found' };
  const merges = git(
    'log',
    '--first-parent',
    '--format=%H %s',
    `${green.run.head_sha}..${red.head_sha}`,
  )
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const sha = line.slice(0, 40);
      const pull = byMerge.get(sha);
      const number = pull?.number ?? Number(/\(#(\d+)\)\s*$/.exec(line)?.[1] ?? 0);
      return {
        number,
        name: number ? `#${number}` : sha.slice(0, 8),
      };
    });
  const since = `since green ${green.run.head_sha.slice(0, 8)}`;
  const redAt = results.find((r) => r.run.id === red.id && r.red)?.t ?? 0;
  const next = results.find((r) => !r.red && r.t > redAt)?.t ?? Infinity;
  const repairs = ourPulls.filter((p) => {
    const merged = Date.parse(p.merged_at ?? '');
    return (
      merged > Date.parse(red.created_at) && merged < next && /^Fixes dev:/m.test(p.body ?? '')
    );
  });
  const repaired = repairs.length
    ? `; repair ${repairs.map((p) => `#${p.number}`).join(', ')}`
    : '';
  // Only a repair’s own line says which merge it was; that there was one merge is not proof.
  const said = repairs.flatMap((p) => broughtBy(p.body).map((n) => ({ repair: p.number, n })));
  const isMerge = (n: number) => merges.some((m) => m.number === n);
  const hits = said.filter((x) => isMerge(x.n));
  const outside = said
    .filter((x) => !isMerge(x.n))
    .map((x) => `; the repair #${x.repair} says “Brought by: #${x.n}”, no merge since that green`)
    .join('');
  if (hits.length) {
    const names = [...new Set(hits.map((x) => `#${x.n}`))].join(', ');
    const by = [...new Set(hits.map((x) => `#${x.repair}`))].join(', ');
    const of = merges.length === 1 ? 'the one merge' : `of ${merges.length} merges`;
    return {
      line: `brought by ${names} (named by the repair ${by}, ${of} ${since})${outside}`,
      faults: hits.map((x) => `#${x.repair} brought by #${x.n} (the repair of a red checkpoint)`),
    };
  }
  const which = !merges.length
    ? `no merge ${since}: the same code was green`
    : merges.length === 1
      ? `one merge ${since}: ${merges[0]?.name}`
      : `one of ${merges.map((m) => m.name).join(', ')} (${merges.length} merges ${since})`;
  return { line: `${which}${repaired}${outside}` };
}

async function redDev() {
  const { results, reds, redRuns, jobs } = await checkpoints();
  const known = new Map<number, boolean>();
  const lines: string[] = [];
  const faults = new Set<string>();
  for (const r of redRuns) {
    const found = await causes(jobs.get(r.id) ?? []);
    known.set(r.id, found.length > 0 && found.every((c) => c.known));
    const own = reds.filter((x) => x.run.id === r.id);
    const when = own.length
      ? own.map((x) => `${at(x.from)} to ${at(x.to)} (${mins(x.to - x.from)} min)`).join(', ')
      : 'no red time of its own: a newer run had a result';
    lines.push(
      `${r.head_sha.slice(0, 8)} run ${r.id}, red ${when}`,
      ...(found.length ? found.map((c) => `    ${c.text}`) : ['    cause unknown']),
    );
    // GitHub’s own failure is no merge’s.
    if (found.length && found.every((c) => c.github)) continue;
    const by = brought(r, results);
    lines.push(`    ${by.line}`);
    for (const fault of by.faults ?? []) faults.add(fault);
  }
  const total = reds.reduce((n, x) => n + x.to - x.from, 0);
  const explained = reds.reduce((n, x) => n + (known.get(x.run.id) ? x.to - x.from : 0), 0);
  const summary = results.length
    ? `Red dev: ${hours(total)} h of ${hours(to - from)} h, ${hours(explained)} h of it with a known cause; ${redRuns.length} red checkpoint(s).`
    : 'Red dev: unknown, no checkpoint with a result was found.';
  return { summary, lines, faults: [...faults] };
}

// --- reviews and plays ---

type Verdict = {
  sha: string;
  agent: string;
  pass: boolean;
  start: number;
  end: number;
  kinds: string[] | null;
  sid: string;
};
/** Only the shape the hook writes: the branch is public, so a line is anybody's text. */
function verdictLine(line: string): Verdict | null {
  try {
    const v = JSON.parse(line) as Record<string, unknown>;
    const { sha, agent, pass, kinds, sid } = v;
    const end = Date.parse(String(v.end));
    if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha)) return null;
    if (agent !== 'reviewer' && agent !== 'tester') return null;
    if (typeof pass !== 'boolean' || !Number.isFinite(end)) return null;
    return {
      sha,
      agent,
      pass,
      end,
      start: v.start === null ? NaN : Date.parse(String(v.start)),
      kinds: Array.isArray(kinds) ? KINDS.filter((k) => kinds.includes(k)) : null,
      sid: typeof sid === 'string' && /^session_[A-Za-z0-9_]{1,80}$/.test(sid) ? sid : '',
    };
  } catch {
    return null;
  }
}
/** The tip of a branch on origin, fetched; empty when there is none yet. */
function tipOf(branch: string) {
  const tip = git('ls-remote', 'origin', `refs/heads/${branch}`).split('\t')[0] ?? '';
  if (tip) git('fetch', '-q', '--no-write-fetch-head', 'origin', `refs/heads/${branch}`);
  return tip;
}
function verdicts() {
  const tip = tipOf('claude/verdicts');
  const texts = tip
    ? git('ls-tree', '--name-only', tip)
        .split('\n')
        .filter((f) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f))
        .map((f) => git('show', `${tip}:${f}`))
    : [];
  try {
    // This machine's own, which may not have gone up yet.
    texts.push(readFileSync(join(common, 'waymark-verdicts', 'log'), 'utf8'));
  } catch {
    // none here
  }
  const lines = [...new Set(texts.join('\n').split('\n').filter(Boolean))];
  const all = lines.map(verdictLine).filter((v) => v !== null);
  return { all, first: Math.min(...all.map((v) => v.end)) };
}

// --- rounds ---

type Piece = { pull: Pull; lines: string[]; t: number };
const kindOf = (jobs: Job[]) =>
  jobs.some((j) => /(all checks$|browser \(\d+ of \d+\))/.test(j.name))
    ? 'full'
    : jobs.some((j) => /draft checks|changed specs \d of 3/.test(j.name))
      ? 'draft'
      : 'kind unknown';
const mergedAt = (p: Pull) => Date.parse(p.merged_at ?? '');
/** The CI runs of a pull request’s branch, where all of them up to its merge have been read. */
const allRuns = new Map<number, Run[]>();
const branchRuns = (p: Pull) =>
  pages<Run>(
    `actions/workflows/ci.yml/runs?event=pull_request&branch=${encodeURIComponent(p.head.ref)}`,
    runsOf,
  );
async function rounds(seen: ReturnType<typeof verdicts> | null) {
  if (!pulls) throw new Error('the pull requests weren’t read');
  const window = await pages<Run>(
    `actions/workflows/ci.yml/runs?event=pull_request&created=${iso(from)}..${iso(to)}`,
    runsOf,
  );
  if (window.length >= 1000) throw new Error('over 1,000 runs: GitHub lists no more; ask for less');
  const intoDev = ourPulls.filter((p) => p.base.ref === 'dev');
  const its = (p: Pull, r: Run) =>
    r.head_branch === p.head.ref &&
    r.head_repository?.full_name.toLowerCase() === `${OWNER}/liron` &&
    Date.parse(r.created_at) >= Date.parse(p.created_at) - 300_000 &&
    // Nothing after the time asked for, also of a piece merged later.
    Date.parse(r.created_at) <= Math.min(p.merged_at ? mergedAt(p) : to, to);
  const scope = intoDev.filter((p) => within(mergedAt(p)) || window.some((r) => its(p, r)));
  const heads = new Map<string, number>();
  const pieces: Piece[] = [];
  let mergedRuns = 0;
  let merged = 0;
  let reds = 0;
  const open: number[] = [];
  await Promise.all(
    scope.map(async (p) => {
      // A piece opened before the window has runs the window's list doesn't.
      const old = Date.parse(p.created_at) - 300_000 < from;
      const list = old ? await branchRuns(p) : window;
      if (old || mergedAt(p) < to) allRuns.set(p.number, list);
      const runs = list.filter((r) => its(p, r)).sort((a, b) => b.id - a.id);
      for (const r of runs) heads.set(r.head_sha, p.number);
      heads.set(p.head.sha, p.number);
      const read = await Promise.all(
        runs.map(async (r) => {
          const jobs = await jobsOf(r);
          const kind = kindOf(jobs);
          let found = jobs.some((j) => bad(j.conclusion)) ? await causes(jobs) : [];
          // A run that was cancelled and only its sum says red: superseded, not a failure.
          if (r.conclusion === 'cancelled' && found[0] === NO_RESULT) found = [];
          const failed = found.length > 0;
          const end =
            r.conclusion === null
              ? failed
                ? 'red, still running'
                : 'running'
              : failed
                ? r.conclusion === 'success'
                  ? 'red, green on a re-run'
                  : 'red'
                : r.conclusion === 'success'
                  ? 'green'
                  : clean(r.conclusion);
          return { r, kind, end, why: found, failed, spent: spent(r, jobs) };
        }),
      );
      const isMerged = within(mergedAt(p));
      if (isMerged) {
        merged++;
        mergedRuns += runs.length;
        open.push(mergedAt(p) - Date.parse(p.created_at));
      }
      reds += read.filter((x) => x.failed).length;
      const count = (k: string) => read.filter((x) => x.kind === k).length;
      // The list of pull requests doesn’t say how large one is.
      const size = await part(`the size of #${p.number}`, () =>
        once(`size-${p.number}`, p.merged_at !== null, async () => {
          const one = await api<Record<string, unknown>>(`pulls/${p.number}`);
          const [files, added, removed] = [one.changed_files, one.additions, one.deletions];
          if (![files, added, removed].every(Number.isSafeInteger))
            throw new Error('GitHub gave no size');
          return `${files} file(s), +${added} -${removed}`;
        }),
      );
      pieces.push({
        pull: p,
        t: isMerged ? mergedAt(p) : Math.max(...runs.map((r) => Date.parse(r.created_at))),
        lines: [
          `#${p.number} ${isMerged ? `merged ${at(mergedAt(p))}` : 'not merged in this time'}: ${runs.length} run(s), ${count('draft')} draft, ${count('full')} full, ${read.filter((x) => x.failed).length} red; ${size ?? 'size unknown'}`,
          ...read.map((x) =>
            [
              `    ${at(Date.parse(x.r.created_at))} ${x.kind} ${x.end} ${x.r.head_sha.slice(0, 8)}, ${x.spent}`,
              ...x.why.map((c) => `        ${c.text}`),
            ].join('\n'),
          ),
        ],
      });
    }),
  );
  pieces.sort((a, b) => b.t - a.t);

  // Reviews and plays, each under its piece.
  const reviews = (seen?.all ?? []).filter((v) => within(v.end)).sort((a, b) => b.end - a.end);
  const loose: string[] = [];
  for (const v of reviews) {
    let n = heads.get(v.sha);
    if (n === undefined)
      n = (
        await part(`the piece of commit ${v.sha.slice(0, 8)}`, async () => {
          try {
            return await api<{ number: number }[]>(`commits/${v.sha}/pulls`);
          } catch (error) {
            // A commit GitHub never got has no piece: that is an answer, not a gap.
            const gone = `gh: No commit found for SHA: ${v.sha} (HTTP 422)`;
            if ((error as { stderr?: string }).stderr?.includes(gone)) return [];
            throw error;
          }
        })
      )
        ?.map((x) => x.number)
        .sort((a, b) => a - b)[0];
    const took = Number.isFinite(v.start) ? `${mins(v.end - v.start)} min` : 'start unknown';
    const found = v.kinds === null ? 'kinds not said' : v.kinds.join(', ') || 'no kind';
    const line = `${at(v.end)} ${v.agent === 'tester' ? 'play' : 'review'} ${v.pass ? 'PASS' : 'CHANGES NEEDED'} ${v.sha.slice(0, 8)}, ${took}, ${found}${v.sid ? `, ${v.sid}` : ''}`;
    const piece = pieces.find((x) => x.pull.number === n);
    if (piece) piece.lines.push(`    ${line}`);
    else loose.push(`${n ? `#${n}` : 'piece unknown'}: ${line}`);
  }
  const kinds = KINDS.map((k) => ({
    k,
    n: reviews.filter((v) => !v.pass && v.kinds?.includes(k)).length,
  }))
    .filter((x) => x.n)
    .map((x) => `${x.k} ${x.n}`);
  const back = reviews.filter((v) => !v.pass).length;
  const recorded =
    !seen || !seen.all.length
      ? 'Reviews and plays: unknown, none is recorded yet.'
      : `Reviews and plays: ${reviews.length} recorded, ${back} sent back${kinds.length ? ` (${kinds.join(', ')})` : ''}${seen.first > from ? `; unknown before ${at(seen.first)}, when the record starts` : ''}.`;
  open.sort((a, b) => a - b);
  // The slowest tenth: the last tenth of the list, one piece at least.
  const slow = open[open.length - Math.ceil(open.length / 10)] ?? 0;
  return {
    summary: [
      `Runs a merged piece: ${merged ? `${(mergedRuns / merged).toFixed(1)} (${mergedRuns} runs, ${merged} pieces)` : 'no piece was merged'}; ${reds} red run(s) on the pieces listed.`,
      merged
        ? `Open to merge: middle ${hours(median(open))} h, slowest tenth from ${hours(slow)} h (${merged} pieces).`
        : 'Open to merge: no piece was merged.',
      recorded,
    ],
    lines: [...pieces.flatMap((p) => p.lines), ...loose],
  };
}

// --- waits for a place ---

type Entry = { pr: number; kind: string; at?: number; joined: number; beat: number; left: boolean };
type Wait = {
  pr: number;
  kind: string;
  asked: number;
  end: number;
  how: 'given' | 'waiting' | 'gave up';
};
function waits() {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true')
    git('fetch', '-q', '--unshallow', 'origin');
  const tip = tipOf('claude/places');
  if (!tip) throw new Error('claude/places has no history');
  const commits = git('log', '--reverse', '--format=%H %ct', tip).trim().split('\n');
  const files = execFileSync('git', ['-C', root, 'cat-file', '--batch'], {
    input: commits.map((c) => `${c.slice(0, 40)}:places.json\n`).join(''),
    maxBuffer: 1 << 28,
    timeout: 120_000,
  });
  const n = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0;
  const entry = (e: Entry) => n(e?.pr) && ['draft', 'full', 'merge'].includes(e.kind);
  const found: Wait[] = [];
  const given = new Set<string>();
  // Who stands in line, by pull request.
  const line = new Map<number, Entry>();
  let offset = 0;
  let first = 0;
  const close = (e: Entry) =>
    found.push({
      pr: e.pr,
      kind: e.kind,
      asked: e.joined * 1000,
      end: e.beat * 1000,
      how: 'gave up',
    });
  for (const commit of commits) {
    const head = files.indexOf('\n', offset);
    const size = Number(files.subarray(offset, head).toString().split(' ')[2]);
    if (!Number.isFinite(size)) throw new Error('a commit of claude/places holds no places.json');
    const text = files.subarray(head + 1, head + 1 + size).toString();
    offset = head + size + 2;
    const t = Number(commit.slice(41)) * 1000;
    if (t >= to) break;
    let state: { line: Entry[]; held: Entry[] };
    try {
      state = JSON.parse(text) as typeof state;
      if (!Array.isArray(state.line) || !Array.isArray(state.held)) continue;
    } catch {
      continue;
    }
    first ||= t;
    for (const held of state.held.filter((e) => entry(e) && n(e.at))) {
      const key = `${held.pr} ${held.kind} ${held.at}`;
      if (given.has(key)) continue;
      given.add(key);
      // In no line before: given at once. An entry over an hour without a beat is forgotten.
      const was = line.get(held.pr);
      const taken = held.at ?? 0;
      const asked = was && taken - was.beat < 3600 ? was.joined : taken;
      found.push({
        pr: held.pr,
        kind: held.kind,
        asked: asked * 1000,
        end: taken * 1000,
        how: 'given',
      });
      line.delete(held.pr);
    }
    for (const e of state.line.filter((e) => entry(e) && n(e.joined) && n(e.beat))) {
      const was = line.get(e.pr);
      // A new wait: the one before was given up.
      if (was && was.joined !== e.joined) close(was);
      line.set(e.pr, e);
    }
  }
  // In line at the end: still waiting, unless it left or its beats stopped 15 minutes before.
  for (const e of line.values())
    if (!e.left && to - e.beat * 1000 < 900_000)
      found.push({ pr: e.pr, kind: e.kind, asked: e.joined * 1000, end: to, how: 'waiting' });
    else close(e);

  const mine = found
    .filter((w) => (w.how === 'waiting' ? w.asked < to : within(w.end)))
    .sort((a, b) => b.end - a.end);
  const times = mine.filter((w) => w.how === 'given').map((w) => w.end - w.asked);
  times.sort((a, b) => a - b);
  const mid = median(times);
  const lost = mine.filter((w) => w.how !== 'given');
  const since = first > from ? ` Unknown before ${at(first)}, when the line’s history starts.` : '';
  const summary = times.length
    ? `Waits for a place: ${times.length} given (${times.filter((x) => x < 60_000).length} within a minute), middle ${mins(mid)} min, longest ${mins(times.at(-1) ?? 0)} min, ${mins(times.reduce((a, b) => a + b, 0))} min in all; ${lost.filter((w) => w.how === 'waiting').length} still waiting, ${lost.filter((w) => w.how === 'gave up').length} gave up.${since}`
    : `Waits for a place: ${lost.length ? `none given, ${lost.length} unfinished` : first && first < to ? 'none was asked for' : 'unknown, the line’s history has nothing for this time'}.${first ? since : ''}`;
  const lines = mine.map((w) => {
    const took = `${mins(w.end - w.asked)} min`;
    const rest =
      w.how === 'given'
        ? `waited ${took} (asked ${at(w.asked)}, given ${at(w.end)})`
        : w.how === 'waiting'
          ? `still waiting after ${took} (asked ${at(w.asked)})`
          : `gave up after ${took} (asked ${at(w.asked)})`;
    return `#${w.pr} ${w.kind} ${rest}`;
  });
  return { summary, lines };
}

// --- faults found after a merge ---

async function faults() {
  type Issue = {
    number: number;
    body: string | null;
    created_at: string;
    user: { login: string };
    pull_request?: object;
  };
  const list = await pages<Issue>(`issues?state=all&since=${iso(from)}`);
  return list
    .filter((i) => !i.pull_request && i.user.login.toLowerCase() === OWNER)
    .filter((i) => within(Date.parse(i.created_at)))
    .flatMap((i) => {
      const by = broughtBy(i.body).map((n) => `#${n}`);
      return by.length ? [`#${i.number} brought by ${by.join(', ')}`] : [];
    });
}

// --- release notes ---

/** A rule as another script has it, so that there is one. */
function ruleIn(script: string, pattern: RegExp) {
  const found = pattern.exec(readFileSync(join(root, 'scripts', script), 'utf8'))?.[1];
  if (!found) throw new Error(`the rule in scripts/${script} isn’t where it was`);
  return found;
}
/** What a merge into dev brought. */
const files = (p: Pull, ...paths: string[]) =>
  git(
    'diff',
    '--name-only',
    '--no-renames',
    `${p.merge_commit_sha}^1`,
    `${p.merge_commit_sha}`,
    '--',
    ...paths,
  )
    .split('\n')
    .filter(Boolean);
const version = (commit: string) =>
  clean((JSON.parse(git('show', `${commit}:package.json`)) as { version?: unknown }).version);
/** The pull request’s own commits, which a squash leaves off dev. */
function fetchHead(p: Pull) {
  try {
    git('cat-file', '-e', `${p.head.sha}^{commit}`);
  } catch {
    git('fetch', '-q', '--no-write-fetch-head', 'origin', `refs/pull/${p.number}/head`);
  }
}
/** A merge of dev that git can redo by itself, to the very same files: nobody’s own commit. */
function cleanMerge([commit = '', first = '', second = '', third]: string[]) {
  if (!second || third) return false;
  try {
    git('merge-base', '--is-ancestor', second, 'refs/remotes/origin/dev');
    const tree = git('merge-tree', '--write-tree', first, second).trim();
    return tree === git('rev-parse', `${commit}^{tree}`).trim();
  } catch (error) {
    // Status 1 is git’s “no”: not on dev, or a conflict.
    if ((error as { status?: number }).status === 1) return false;
    throw error;
  }
}
/** The head, and under it down to the last own commit. */
function sinceOwn(head: string) {
  const chain = [head];
  for (let at = head; ;) {
    const commit = git('rev-list', '--parents', '-n', '1', at).trim().split(' ');
    if (!cleanMerge(commit)) return chain;
    chain.push((at = commit[1] as string));
  }
}
/** When a piece was finished: its first green run, draft or full, and the verdicts its merge needed. */
async function finished(p: Pull, verdicts: Verdict[]) {
  fetchHead(p);
  const chain = sinceOwn(p.head.sha);
  let runs = allRuns.get(p.number);
  if (!runs) allRuns.set(p.number, (runs = await branchRuns(p)));
  const green = runs
    .filter(
      (r) =>
        r.conclusion === 'success' &&
        chain.includes(r.head_sha) &&
        r.head_repository?.full_name.toLowerCase() === `${OWNER}/liron`,
    )
    .sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at));
  let run: Run | undefined;
  for (const r of green)
    if (kindOf(await jobsOf(r)) !== 'kind unknown') {
      run = r;
      break;
    }
  if (!run) return null;
  // scripts/verdict-ok.sh’s list of what players see, which the tester must pass too.
  const seenBy = ruleIn(
    'verdict-ok.sh',
    /git diff --quiet --no-renames "\$base\.\.\.\$sha" -- (.*?) \|\|/s,
  );
  const paths = [...seenBy.matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
  const needed = files(p, ...paths).length ? ['reviewer', 'tester'] : ['reviewer'];
  const passed = needed.map((agent) => {
    let since: number | undefined;
    for (const v of verdicts
      .filter((v) => v.agent === agent && chain.includes(v.sha))
      .sort((a, b) => a.end - b.end))
      since = v.pass ? (since ?? v.end) : undefined;
    return since;
  });
  const all = passed.every((t) => t !== undefined);
  return { t: Math.max(Date.parse(run.updated_at), ...(all ? (passed as number[]) : [])), all };
}
async function releaseNotes(verdicts: Verdict[]) {
  if (!pulls) throw new Error('the pull requests weren’t read');
  const merged = ourPulls.filter((p) => p.base.ref === 'dev' && p.merged_at);
  // Notes: a merge that changes package.json’s version, as merge-when-green.sh’s release_notes has it.
  const notes: { pull: Pull; named: string }[] = [];
  for (const p of merged.filter((p) => within(mergedAt(p))))
    await part(`whether #${p.number} is a release’s notes`, () => {
      if (!files(p, 'package.json').length) return;
      const now = version(`${p.merge_commit_sha}`);
      if (now !== version(`${p.merge_commit_sha}^1`)) notes.push({ pull: p, named: now });
    });
  notes.sort((a, b) => mergedAt(b.pull) - mergedAt(a.pull));
  const lines: string[] = [];
  for (const { pull, named } of notes) {
    const end = mergedAt(pull);
    const head = `#${pull.number} (${named}), merged ${at(end)}:`;
    const line = await part(`the release notes #${pull.number}`, async () => {
      fetchHead(pull);
      // Open from the pull request’s start, or from the commit that brought the version to it later.
      const brought = git(
        'log',
        '--first-parent',
        '--reverse',
        '--format=%H %ct',
        `${pull.merge_commit_sha}^1..${pull.head.sha}`,
      )
        .split('\n')
        .filter(Boolean)
        .find((c) => version(c.slice(0, 40)) === named);
      if (!brought) throw new Error('no commit of it brings the version');
      const start = Math.max(Date.parse(pull.created_at), Number(brought.slice(41)) * 1000);
      // What players don’t get, by the rule that lets a piece through beside the notes.
      const unseen = new RegExp(ruleIn('merge-when-green.sh', /grep -qvE '([^']+)'/));
      // shortcut: merged pieces only, so a piece still waiting is added by a later run; count the
      // open ones too when a day’s numbers must not change after the report.
      const beside = merged.filter(
        (p) => p !== pull && mergedAt(p) > start && Date.parse(p.created_at) < end,
      );
      const read = await Promise.all(
        beside.map(async (p) => ({
          p,
          done: await part(`when #${p.number} was finished`, () => finished(p, verdicts)),
        })),
      );
      let still = 0;
      let limit = 0;
      const lost = { players: 0, unseen: 0 };
      const unknown: number[] = [];
      for (const { p, done } of read) {
        if (!done) {
          unknown.push(p.number);
          continue;
        }
        const ms = Math.min(mergedAt(p), end) - Math.max(done.t, start);
        if (mins(ms) < 1) continue;
        still++;
        if (!done.all) limit++;
        lost[files(p).every((f) => unseen.test(f)) ? 'unseen' : 'players'] += ms;
      }
      const not = unknown
        .sort((a, b) => a - b)
        .map((n) => `#${n}`)
        .join(', ');
      return `open ${mins(end - start)} min, ${still} finished piece(s) stood still: ${mins(lost.players)} min of pieces for players, ${mins(lost.unseen)} min of pieces players don’t see; ${limit} of them an upper limit${not ? `; unknown for ${not}` : ''}`;
    });
    lines.push(`${head} ${line ?? 'unknown'}`);
  }
  return lines;
}

// --- the report ---

await part('dev’s history', () => {
  const shallow = git('rev-parse', '--is-shallow-repository').trim() === 'true';
  git(
    'fetch',
    '-q',
    ...(shallow ? ['--unshallow'] : []),
    'origin',
    '+refs/heads/dev:refs/remotes/origin/dev',
  );
});
const seen = await part('review verdicts', verdicts);
const red = await part('red dev', redDev);
const work = await part('rounds', () => rounds(seen));
const wait = await part('waits', waits);
const after = await part('faults found after a merge', faults);
const held = await part('release notes', () => releaseNotes(seen?.all ?? []));
const section = (title: string, lines: string[] | undefined, empty = 'none') => [
  '',
  `## ${title}`,
  ...(lines === undefined ? ['couldn’t be read'] : lines.length ? lines : [empty]),
];
// Nothing written is not nothing wrong.
const found = after && [...(red?.faults ?? []), ...after];
if (found && !red) found.push('red checkpoints couldn’t be read, so their repairs aren’t counted');
console.log(
  [
    `Why time was lost, ${iso(from)} to ${iso(to)} (UTC), newest first`,
    red?.summary ?? 'Red dev: couldn’t be read.',
    ...(work?.summary ?? ['Runs and reviews: couldn’t be read.']),
    wait?.summary ?? 'Waits for a place: couldn’t be read.',
    ...section('Red dev', red?.lines),
    ...section('Rounds, piece by piece', work?.lines),
    ...section('Waits for a place', wait?.lines),
    ...section(
      'Found after a merge (issues with a line “Brought by: #N”, and repairs that name one)',
      found ?? undefined,
      'only faults somebody wrote down are known, and none is written down for this time',
    ),
    ...section(
      'Release notes, and the finished pieces that stood still beside them (merged pieces only, so far)',
      held ?? undefined,
      'no release’s notes were merged in this time',
    ),
    ...(unread.length ? ['', '## Not read', ...unread] : []),
    '',
    `GitHub calls: ${calls} (${kept} answers kept from before).`,
  ].join('\n'),
);
process.exitCode = unread.length ? 2 : 0;
