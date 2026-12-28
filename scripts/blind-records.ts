// Two days' why-lost reports as records A and B that a `judge` can't put in order (#1720).
//   node scripts/blind-records.ts <before-day> <after-day> --out <folder> --key <file> [--extra <before-file> <after-file>]
// The days are whole, finished UTC days. --extra adds a private file to each day's record, such as
// its usage numbers. Out, key and extras stay outside every git checkout: costs and the key must
// never be committed, and the backup loop publishes whatever git doesn't ignore.
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const MONTHS =
  /\b(?:January|February|April|June|July|August|September|October|November|December|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)s?\b/gi;
const MAY_MARCH = /\b(?:May(?= +\d)|March)\b/g;
const BRANCH = /(?<![.\w])claude\/[\w./-]*/gi;
const HEX = /\b(?=\d*[a-f])[0-9a-f]{7,40}\b/gi;
// A day written as digits only, also with a time after it, as in a migration's name.
const STAMP = /(?<!\d)20[2-3]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:\d{4}|\d{6})?(?!\d)/g;
const SHORT_MONTH = 'Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec';

/** What may not be left in a record. Wider than what gets masked, so an unforeseen form stops it. */
const LEAKS: [string, RegExp][] = [
  ['a date', /\d{4}-\d\d|\b(?:0\d|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/],
  ['a date', new RegExp(STAMP.source)],
  ['a date', new RegExp(`\\b(?:${SHORT_MONTH})\\.? \\d|\\b\\d{1,2} (?:${SHORT_MONTH})\\b`)],
  ['an issue number', /#\s*\d/],
  ['a branch', new RegExp(BRANCH.source, 'i')],
  ['a commit id', new RegExp(HEX.source, 'i')],
  ['a version', /\d+\.\d+\.\d+/],
  ['job minutes', /\d job min\b/],
  ['a run’s time by the clock', /^ +at minute -?\d+: (?:draft|full|kind unknown) .*\b\d+ min\b/],
  ['a time of day', /\b\d{1,2}:\d\d\b|\b(?:before|after) the day\b/],
  ['a test or script name', /\.(?:sh|[cm]?[jt]sx?)\b/],
  ['a link or session', /https?:\/\/|\bsession_\w/],
  ['a month or weekday', new RegExp(`${MONTHS.source}|${MAY_MARCH.source}`)],
];

// What why-lost itself says of a failed job; any other cause is the name of a test, script or step.
const PLAIN =
  /^(?:ran out of time|GitHub failed, no test did|cause unknown(?:, (?:GitHub’s ten errors a step may hide which test failed twice|its tests step failed and named no test(?: that failed twice)?))?|step “the new tests on the old code”)$/;
// After a list of tests, and no part of the last one’s name.
const AFTER =
  /(?: \(and \d+ more\))?(?: \(GitHub keeps ten errors a step: there may be others\))?$/;
// A “; ” of a test’s own title starts no new test.
const NEXT = /; (?=\[[\w -]+\] › |\S+\.[cm]?[jt]sx?(?::\d+)*(?: [>›] |; |$))/;
const FILE = /(?<![\w./-])([\w./-]*\w\.(?:sh|[cm]?[jt]sx?))\b(?::\d+)*/g;

/** Times and names that tell the order become ones that don't; the labels are this record's own. */
function masker(day: string) {
  const start = Date.parse(`${day}T00:00:00Z`);
  const year = Number(day.slice(0, 4));
  const labels = new Map<string, string>();
  const used = new Set<string>();
  const label = (kind: 'N' | 'c' | 'test' | 'file', id: string) => {
    const key = `${kind}:${kind === 'N' || kind === 'c' ? id.toLowerCase() : id}`;
    let value = labels.get(key);
    while (value === undefined) {
      const letters = Array.from({ length: 4 }, () => 'ghjkmnpqrstvwxyz'[randomInt(16)]).join('');
      if (used.has(letters)) continue;
      used.add(letters);
      labels.set(key, (value = `${kind}-${letters}`));
    }
    return value;
  };
  /** Minutes since the day's start; a time is taken as the nearest one. */
  const since = (md: string, hm: string) => {
    const near = [year - 1, year, year + 1]
      .map((n) => (Date.parse(`${n}-${md}T${hm}:00Z`) - start) / 60_000)
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    return near[0] as number;
  };
  const mask = (line: string) =>
    line
      .replace(/\b(?:https?|file):\/\/\S+/g, 'a link')
      .replace(/, session_\w+/g, '')
      .replace(/\bsession_\w+/g, 'a session')
      .replace(BRANCH, 'a branch')
      .replace(/(?:\b\d{4}-)?\b\d\d-\d\d[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|\+00:00)?/g, 'a time')
      .replace(/\b\d{4}-\d\d-\d\d\b/g, (d) => (d === day ? 'the day' : 'another day'))
      .replace(/\b(?:0\d|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g, 'a date')
      // A commit id of digits only is known by where it stands.
      .replace(
        /(?<=\b(?:green|PASS|NEEDED|commit) )[0-9a-f]{8}\b|\b[0-9a-f]{8}(?= run \d)/g,
        (sha) => label('c', sha),
      )
      .replace(/ run \d{8,}\b/g, '')
      .replace(STAMP, 'a date')
      .replace(/\bv?\d+\.\d+\.\d+(?:-[\w.]+)?/g, 'a version')
      // With its line numbers, which grow as a file does.
      .replace(FILE, (_, path: string) => label('file', path))
      .replace(/\b\d{1,2}:\d\d(?::\d\d)?\b/g, 'a time')
      // The number of test machines changes with time.
      .replace(/ \(\d+ of \d+\)/g, '')
      .replace(/\(changed specs \d+ of \d+\)/g, '(changed specs)')
      .replace(/#\s*(\d+)/g, (_, n: string) => label('N', n))
      .replace(
        /\b(issue|pr|pull)([-_ /]?)(\d+)/gi,
        (_, word: string, gap: string, n: string) => `${word}${gap}${label('N', n)}`,
      )
      .replace(HEX, (sha) => label('c', sha))
      .replace(MONTHS, 'a day or month')
      .replace(MAY_MARCH, 'a month');

  const titles: { text: string; cut: boolean }[] = [];
  /** A title as first seen: why-lost cuts long ones, a phone’s and a desktop’s at other places. */
  const same = (text: string, cut: boolean) => {
    const seen = titles.find((t) =>
      t.text.length < text.length
        ? t.cut && text.startsWith(t.text)
        : t.text === text || (cut && t.text.startsWith(text)),
    );
    if (!seen) titles.push({ text, cut });
    return seen?.text ?? text;
  };
  /** One failed test: the browser stays, the file and the title become labels. */
  const test = (name: string) => {
    const [, browser = '', rest = ''] = /^(\[[\w -]+\] › )?(.*)$/.exec(name) ?? [];
    const [, path, gap = '', title = rest] =
      /^(\S+\.(?:sh|[cm]?[jt]sx?))(?::\d+)*(?:( [>›] )(.*)|$)/.exec(rest) ?? [];
    if (path && !gap) return browser + label('file', path);
    // why-lost keeps 200 characters of a name.
    const id = label('test', same(`${path ?? ''} ${title}`, name.length >= 199));
    return browser + (path ? label('file', path) + gap : '') + id;
  };
  /** A line under a failed run: the job and a plain cause stay readable. */
  const cause = (line: string) => {
    const [, job, said = ''] = /^( +[^:]+: )(.*)$/.exec(line) ?? [];
    if (!job || PLAIN.test(said)) return mask(line);
    const after = AFTER.exec(said)?.[0] ?? '';
    const names = said.slice(0, said.length - after.length);
    const step = /^step “(.*)”$/.exec(names)?.[1];
    // A size in kB differs from run to run of the same failure.
    const shown =
      step === undefined
        ? names
            .split(NEXT)
            .map((n) => test(n.replace(/\d+(?:\.\d+)? kB/g, 'some kB')))
            // By the random labels: the report lists tests by their files’ names.
            .sort((a, b) => a.localeCompare(b))
            .join('; ')
        : `step “${label('test', step)}”`;
    return mask(job) + shown + after;
  };
  return { mask, cause, label, since };
}

const TITLES = {
  red: '## Red dev',
  rounds: '## Rounds, piece by piece',
  waits: '## Waits for a place',
  found: '## Found after a merge (issues with a line “Brought by: #N”, and repairs that name one)',
  notes:
    '## Release notes, and the finished pieces that stood still beside them (merged pieces only, so far)',
};
type Section = keyof typeof TITLES;
// why-lost's line on one release's notes, without which release and when; all else is kept.
const NOTES =
  /^#\d+ \([^)]*\), merged \d\d-\d\d \d\d:\d\d: (open \d+ min, \d+ finished piece\(s\) stood still: \d+ min of pieces for players, \d+ min of pieces players don’t see)(; \d+ of them an upper limit)$/;
// why-lost's line under that heading when nobody wrote a fault down: unknown, not zero.
const NONE_WRITTEN = /^(?:none$|only faults somebody wrote down )/;
// Red dev's line on who brought it, and the part of it only a written `Brought by:` makes.
const BROUGHT = /^ {4}(?:brought by|one merge|one of|no merge|merges since) /;
const NAMED = /\(named by the repair |; the repair #\d+ says “Brought by:/;

const LIST = String.raw`#\d+(?:, #\d+)*`;
const many = (list: string) => list.split(', ').length;
/**
 * A line on who brought a fault, with how many in place of which. A red time over midnight names
 * pieces that only one of two neighboring days lists, and that would tell their order.
 */
function counted(line: string) {
  const said = line
    .replace(/ green [0-9a-f]{8}\b/g, ' green')
    .replace(
      /; the repair #\d+ says “Brought by: #\d+”, no merge since that green/g,
      '; a repair’s “Brought by” names no merge since that green',
    )
    .replace(/(one merge since green): (?:#\d+|[0-9a-f]{8}\b)/, '$1')
    .replace(/one of [^(]+\((\d+) merges since green\)/, 'one of $1 merges since green')
    .replace(
      RegExp(`^#\\d+ brought by (${LIST})`),
      (_, l: string) => `a fault brought by ${many(l)} piece(s)`,
    )
    .replace(RegExp(`brought by (${LIST})`), (_, l: string) => `brought by ${many(l)} piece(s)`)
    .replace(
      RegExp(`named by the repair (${LIST})`),
      (_, l: string) => `named by ${many(l)} repair(s)`,
    )
    .replace(RegExp(`; repair (${LIST})`), (_, l: string) => `; repaired by ${many(l)} piece(s)`);
  if (/#\d/.test(said)) throw new Error(`a line this script doesn’t know: ${line}`);
  return said;
}

/** why-lost's report in its parts. Anything it doesn't know stops the run: it may tell the order. */
function parse(report: string) {
  const lines = report.split('\n').filter((l) => l && !l.startsWith('GitHub calls:'));
  if (!lines.shift()?.startsWith('Why time was lost, ')) throw new Error('not a why-lost report');
  const summary = { red: '', runs: '', open: '', reviews: '', waits: '' };
  const sections: Record<Section, string[]> = {
    red: [],
    rounds: [],
    waits: [],
    found: [],
    notes: [],
  };
  let at: Section | undefined;
  for (const line of lines) {
    if (line.startsWith('## ')) {
      at = (Object.keys(TITLES) as Section[]).find((k) => TITLES[k] === line);
      if (!at) throw new Error(`a part this script doesn’t know: ${line}`);
    } else if (at) sections[at].push(line);
    else if (line.startsWith('Red dev:')) summary.red = line;
    else if (line.startsWith('Runs a merged piece:')) summary.runs = line;
    else if (line.startsWith('Open to merge:')) summary.open = line;
    else if (line.startsWith('Reviews and plays:')) summary.reviews = line;
    else if (line.startsWith('Waits for a place:')) summary.waits = line;
    else throw new Error(`a line this script doesn’t know: ${line}`);
  }
  if (Object.values(summary).some((l) => !l)) throw new Error('the report lacks a summary line');
  return { summary, sections };
}

const HEADER =
  /^#(\d+) (?:merged (\d\d-\d\d) (\d\d:\d\d)|not merged in this time): .*; (\d+ file\(s\), \+\d+ -\d+|size unknown)$/;
const RUN =
  /^ {4}(\d\d-\d\d) (\d\d:\d\d) (draft|full|kind unknown) (.+) ([0-9a-f]{8}), (\d+ job min|minutes unknown)$/;
const REVIEW = /^ {4}(\d\d-\d\d) (\d\d:\d\d) ((?:review|play) (?:PASS|CHANGES).*)$/;
const LOOSE = /^(#\d+|piece unknown): \d\d-\d\d \d\d:\d\d /;
// What each record holds only if both do.
const MINUTES = /, \d+ job min$/;
const SIZE = /; \d+ file\(s\), \+\d+ -\d+$/;

type Out = { reviews: boolean; costs: boolean; sizes: boolean };

const median = (sorted: number[]) =>
  ((sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) +
    (sorted[Math.ceil((sorted.length - 1) / 2)] ?? 0)) /
  2;

/**
 * The day’s usual full run in job minutes, 0 if it had no green one: the median of the green full
 * runs the record lists, without those under half their 90th percentile (docs only, which may be
 * most of them). Not half the largest: a run done twice in full would become the usual one. Under
 * ten runs that is the largest, as a lone full run among light ones must still count. A share of
 * the day’s own runs, so a dearer test suite doesn’t show.
 * shortcut: a light run becomes the usual one when ten or more green full runs are all light but a
 * tenth at most, and on a day of 10 to 19, two runs of twice a full one or more throw it off; judge by
 * more than the 90th percentile if a day like that is to be compared.
 */
function usual(lines: string[], m: ReturnType<typeof masker>) {
  const costs = lines
    .flatMap((line) => {
      const [, md = '', hm = '', kind, end, , spent = ''] = RUN.exec(line) ?? [];
      const job = /(\d+) job min$/.exec(spent)?.[1];
      const t = kind === 'full' && end === 'green' && job ? m.since(md, hm) : -1;
      return t >= 0 && t < 1440 ? [Number(job)] : [];
    })
    .sort((a, b) => a - b);
  const high = costs[Math.ceil((costs.length * 9) / 10) - 1] ?? 0;
  return median(costs.filter((c) => c >= high / 2));
}

/** A run’s cost against the usual full run; its time by the clock stays out, as it told the day. */
function cost(spent: string, unit: number) {
  const job = /(\d+) job min$/.exec(spent)?.[1];
  if (job === undefined) return 'cost unknown';
  const share = Number(job) / unit;
  return `${share < 0.05 ? 'under 0.1' : share.toFixed(1)} of a full run`;
}

/** The pieces, cut to the day: a run after it, or an earlier one listed, would give the order away. */
function rounds(lines: string[], m: ReturnType<typeof masker>, out: Out, unit: number) {
  type Run = { t: number; kind: string; end: string; sha: string; spent: string; why: string[] };
  type Piece = {
    number: string;
    merged: number | null;
    size: string;
    runs: Run[];
    reviews: { t: number; said: string }[];
  };
  const pieces: Piece[] = [];
  const loose: string[] = [];
  for (const line of lines) {
    const head = HEADER.exec(line);
    const run = RUN.exec(line);
    const review = REVIEW.exec(line);
    const piece = pieces.at(-1);
    if (head) {
      const [, number = '', md, hm = '', size = ''] = head;
      const merged = md ? m.since(md, hm) : null;
      pieces.push({ number, merged, size, runs: [], reviews: [] });
    } else if (LOOSE.test(line)) {
      if (!out.reviews) loose.push(m.mask(line.replace(LOOSE, '$1: ')));
    } else if (piece && run) {
      const [, md = '', hm = '', kind = '', end = '', sha = '', spent = ''] = run;
      // Only the later day can still have one.
      if (end.endsWith('running'))
        throw new Error(`a run is still running: make the records when it has ended: ${line}`);
      piece.runs.push({ t: m.since(md, hm), kind, end, sha, spent, why: [] });
    } else if (piece && review) {
      const [, md = '', hm = '', said = ''] = review;
      piece.reviews.push({ t: m.since(md, hm), said });
    } else if (piece?.runs.length && line.startsWith('        ')) piece.runs.at(-1)?.why.push(line);
    else if (line !== 'none') throw new Error(`a line this script doesn’t know: ${line}`);
  }
  let reds = 0;
  const shown = pieces.flatMap((p) => {
    // The day's runs only, in the lines and the counts: earlier ones match the other day's record.
    const runs = p.runs.filter((r) => r.t >= 0 && r.t < 1440);
    if (!runs.length && p.merged === null && !p.reviews.length) return [];
    const count = (test: (r: Run) => boolean) => runs.filter(test).length;
    const red = count((r) => r.end.startsWith('red'));
    reds += red;
    // Minutes since the piece’s own first run of the day, never the clock.
    const first = Math.min(...runs.map((r) => r.t));
    const minute = (t: number) => (runs.length ? `at minute ${t - first}` : '');
    const when =
      p.merged === null ? 'not merged in this time' : `merged ${minute(p.merged)}`.trimEnd();
    const name = m.label('N', p.number);
    // No size for an open piece: the other record may show it merged, by the same size.
    return [
      {
        name,
        lines: [
          `${name} ${when}: ${runs.length} run(s), ${count((r) => r.kind === 'draft')} draft, ${count((r) => r.kind === 'full')} full, ${red} red${out.sizes || p.merged === null ? '' : `; ${p.size}`}`,
          ...runs.flatMap((r) => [
            `    ${minute(r.t)}: ${r.kind} ${r.end} ${m.label('c', r.sha)}${out.costs ? '' : `, ${cost(r.spent, unit)}`}`,
            ...r.why.map(m.cause),
          ]),
          ...(out.reviews ? [] : p.reviews).map(
            (v) => `    ${runs.length ? `${minute(v.t)}: ` : ''}${m.mask(v.said)}`,
          ),
        ],
      },
    ];
  });
  // By the random label, so the order says nothing about time.
  shown.sort((a, b) => a.name.localeCompare(b.name));
  return { lines: [...shown.flatMap((p) => p.lines), ...loose.sort()], reds };
}

/** Red dev: how long each red time lasted, not when, in the order of the random labels. */
function spells(lines: string[], m: ReturnType<typeof masker>) {
  const blocks: string[][] = [];
  for (const line of lines) {
    const last = blocks.at(-1);
    if (line.startsWith('    ') && last)
      last.push(BROUGHT.test(line) ? m.mask(counted(line)) : m.cause(line));
    else
      blocks.push([
        m.mask(
          line
            .replace(/\d\d-\d\d \d\d:\d\d to \d\d-\d\d \d\d:\d\d \((\d+ min)\)/g, '$1')
            // By length, not by time.
            .replace(/(?<=, red )\d+ min(?:, \d+ min)+$/, (list) =>
              list
                .split(', ')
                .sort((a, b) => parseInt(a) - parseInt(b))
                .join(', '),
            ),
        ),
      ]);
  }
  return blocks.sort((a, b) => String(a[0]).localeCompare(String(b[0]))).flat();
}

export type Day = { day: string; report: string; extra?: string };

/** The two records, with what either of them lacks left out of both. */
export function blind(days: [Day, Day]) {
  const read = days.map((d) => ({ ...d, ...parse(d.report) }));
  const unknown = (key: 'red' | 'reviews' | 'waits') =>
    read.some((r) => /unknown|couldn’t be read/i.test(r.summary[key]));
  const none = read.map((r) => NONE_WRITTEN.test(r.sections.found.join()));
  const named = read.map((r) => r.sections.red.some((l) => NAMED.test(l)));
  const lacks = (line: RegExp) => {
    const has = read.map((r) => r.sections.rounds.some((l) => line.test(l)));
    return has[0] !== has[1];
  };
  // A day with no notes, or with one not wholly known, can't be compared.
  const notes = read.map((r) => r.sections.notes);
  const whole = notes.every((l) => l.length && l.every((line) => NOTES.test(line)));
  // Old saved reports lack the part: then there is nothing to leave out.
  const noted = notes.some((l) => l.length);
  const units = read.map((r) => usual(r.sections.rounds, masker(r.day)));
  const out = {
    costs: lacks(MINUTES) || units.includes(0),
    sizes: lacks(SIZE),
    red: unknown('red'),
    reviews: unknown('reviews'),
    waits: unknown('waits'),
    found: none[0] !== none[1] || named[0] !== named[1],
    notes: noted && !whole,
  };
  const names = {
    costs: 'what runs cost',
    sizes: 'sizes of pieces',
    red: 'red dev',
    reviews: 'reviews and plays',
    waits: 'waits for a place',
    found: 'faults found after a merge, and which merge brought each red',
    notes: 'finished pieces beside release notes',
  };
  const left = (Object.keys(out) as (keyof typeof out)[])
    .filter((k) => out[k])
    .map((k) => names[k]);
  // The judges must not take what is missing for none. It never says which day lacked it.
  const unjudged = `Left out of both records, so not to be judged: ${left.join('; ')}.`;
  const records = read.map(({ day, extra, summary, sections }, i) => {
    const m = masker(day);
    const work = rounds(sections.rounds, m, out, units[i] ?? 0);
    const text = [
      'One day of the team’s work, with no clock: “at minute” counts from that piece’s first run of the day, and pieces and red times stand in no order of time. A red time or a fault found names no piece, only how many. N- (issues and pull requests), c- (commits), test- (tests and steps) and file- names are labels made for this record. “Of a full run” is what a run cost in machine time against that day’s usual full run (the middle of its green full runs, light ones aside). How long a run takes by the clock, and what a full run costs in itself, are left out of both records, so not to be judged. A merged piece shows its size, the files and lines it changes. A piece’s own counts are the day’s runs; a merged piece’s average counts all its runs.',
      ...(left.length ? [unjudged] : []),
      ...(out.red ? [] : [m.mask(summary.red)]),
      m.mask(summary.runs).replace(/\d+(?= red run\(s\))/, String(work.reds)),
      m.mask(summary.open),
      ...(out.reviews ? [] : [m.mask(summary.reviews)]),
      ...(out.waits ? [] : [m.mask(summary.waits)]),
      ...(out.red
        ? []
        : [
            '',
            TITLES.red,
            ...spells(
              sections.red.filter((l) => !out.found || !BROUGHT.test(l)),
              m,
            ),
          ]),
      '',
      TITLES.rounds,
      ...(work.lines.length ? work.lines : ['none']),
      ...(out.waits
        ? []
        : [
            '',
            TITLES.waits,
            ...sections.waits
              .map((l) =>
                m.mask(
                  l
                    .replace(/ \(asked [^)]*\)$/, '')
                    // Measured to midnight, so it would give the time of day.
                    .replace(/(still waiting) after \d+ min$/, '$1'),
                ),
              )
              .sort(),
          ]),
      ...(out.found
        ? []
        : [
            '',
            m.mask(TITLES.found.replace('#N', 'N')),
            ...sections.found.map((l) => m.mask(counted(l))).sort(),
          ]),
      ...(out.notes || !noted
        ? []
        : [
            '',
            TITLES.notes,
            // Upper limits are where no verdicts were kept, which would date the day.
            ...sections.notes.map((l) => l.replace(NOTES, out.reviews ? '$1' : '$1$2')).sort(),
          ]),
      ...(extra === undefined
        ? []
        : ['', '## Also measured', ...extra.trimEnd().split('\n').map(m.mask)]),
      '',
    ].join('\n');
    text.split('\n').forEach((line, i) => {
      const leak = LEAKS.find(([, pattern]) => pattern.test(line));
      if (leak)
        throw new Error(
          `nothing written: ${leak[0]} is left in ${day}’s record, line ${i + 1}: ${line}`,
        );
    });
    return text;
  });
  return { records: records as [string, string], left };
}

/** The path with the links of what already exists followed. */
function real(path: string): string {
  const full = resolve(path);
  return existsSync(full) ? realpathSync(full) : join(real(dirname(full)), basename(full));
}
function inCheckout(path: string): boolean {
  return existsSync(join(path, '.git')) || (dirname(path) !== path && inCheckout(dirname(path)));
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' }, key: { type: 'string' }, extra: { type: 'string' } },
  });
  const [before = '', after = '', second] = positionals;
  const extras = values.extra === undefined ? [] : [values.extra, second ?? ''];
  if (!values.out || !values.key || positionals.length !== (extras.length ? 3 : 2))
    throw new Error(
      'usage: node scripts/blind-records.ts <before-day> <after-day> --out <folder> --key <file> [--extra <before-file> <after-file>]',
    );
  const today = new Date().toISOString().slice(0, 10);
  for (const day of [before, after]) {
    if (new Date(Date.parse(day) || 0).toISOString().slice(0, 10) !== day || day >= today)
      throw new Error(`not a whole, finished UTC day (YYYY-MM-DD): ${day}`);
    // Before the browser tests' second try why-lost calls their failures "cause unknown".
    if (day < '2026-12-25') throw new Error(`days before 2026-12-25 don’t compare: ${day}`);
  }
  if (before >= after) throw new Error('the before day must be earlier than the after day');
  const out = real(values.out);
  const key = real(values.key);
  if (key === out || key.startsWith(out + sep))
    throw new Error('the key can’t be inside the judges’ folder');
  for (const path of [out, key, ...extras.map(real)])
    if (inCheckout(path)) throw new Error(`inside a git checkout: ${path}`);
  if (existsSync(key)) throw new Error(`the key file is already there: ${key}`);
  if (existsSync(out) && readdirSync(out).length) throw new Error(`the folder isn’t empty: ${out}`);
  const added = extras.map((file) => readFileSync(file, 'utf8'));
  if (added.some((text) => !text.trim())) throw new Error('an extra file is empty');

  const days = [before, after].map((day, i) => {
    let report: string;
    try {
      report = execFileSync(process.execPath, [join(import.meta.dirname, 'why-lost.ts'), day], {
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        timeout: 600_000,
      });
    } catch (error) {
      const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
      const said = `${stdout.split('## Not read')[1] ?? ''}${stderr}`.trim();
      throw new Error(
        `why-lost.ts failed for ${day}, and a record with a gap isn’t comparable\n${said}`,
        { cause: error },
      );
    }
    return { day, report, extra: added[i] };
  });
  const { records, left } = blind(days as [Day, Day]);

  const coin = randomInt(2);
  const [a, b] = [coin, 1 - coin].map((i) => ({ day: days[i]?.day, is: i ? 'after' : 'before' }));
  mkdirSync(dirname(key), { recursive: true });
  writeFileSync(key, `${JSON.stringify({ A: a, B: b })}\n`, { flag: 'wx', mode: 0o600 });
  for (const judge of [1, 2, 3]) {
    const folder = join(out, `judge-${judge}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'A.md'), records[coin] as string);
    writeFileSync(join(folder, 'B.md'), records[1 - coin] as string);
  }
  for (const part of left) console.log(`Left out of both, unknown or absent in one: ${part}.`);
  console.log(`Judges’ folders: ${[1, 2, 3].map((n) => join(out, `judge-${n}`)).join(' ')}`);
  console.log(`Key (open it when all three verdicts are in): ${key}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename)
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
