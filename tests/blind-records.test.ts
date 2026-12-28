// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { blind } from '../scripts/blind-records';

// scripts/blind-records.ts (#1720): two why-lost reports become records A and B.
vi.setConfig({ testTimeout: 60_000 });

// The headings, and what stands for no fault, as why-lost.ts itself writes them.
const WHY = readFileSync(join(import.meta.dirname, '..', 'scripts', 'why-lost.ts'), 'utf8');
const HEADINGS = [...WHY.matchAll(/\bsection\(\s*'([^']+)'/g)].map((m) => `## ${m[1]}`);
const NOTHING = /'(only faults somebody wrote down[^']*)'/.exec(WHY)?.[1] ?? 'not found';

/** why-lost's report for a day, with everything in it that could tell the day. */
function report(day: string, recorded = false) {
  const md = day.slice(5);
  const next = `${md.slice(0, 3)}${String(Number(md.slice(3)) + 1).padStart(2, '0')}`;
  const before = `${md.slice(0, 3)}${String(Number(md.slice(3)) - 1).padStart(2, '0')}`;
  return [
    `Why time was lost, ${day}T00:00:00Z to ${day}T23:59:59Z (UTC), newest first`,
    'Red dev: 1.0 h of 24.0 h, 1.0 h of it with a known cause; 1 red checkpoint(s).',
    'Runs a merged piece: 3.0 (3 runs, 1 pieces); 3 red run(s) on the pieces listed.',
    'Open to merge: middle 1.5 h, slowest tenth from 5.5 h (1 pieces).',
    recorded
      ? 'Reviews and plays: 1 recorded, 0 sent back.'
      : 'Reviews and plays: unknown, none is recorded yet.',
    'Waits for a place: 1 given (1 within a minute), middle 0 min, longest 0 min, 0 min in all; 0 still waiting, 0 gave up.',
    '',
    HEADINGS[0],
    `9d9c182d run 51968639457, red ${md} 15:52 to ${md} 16:52 (60 min)`,
    '    browser (1 of 8): [phone] › tests/e2e/a.spec.ts:567:5 › again (#1534) › on Monday, May 4, 2026-12-01',
    '    browser (2 of 8): cause unknown, GitHub’s ten errors a step may hide which test failed twice',
    '    check: cause unknown, its tests step failed and named no test that failed twice',
    '    browser (3 of 8): a.spec.ts › x (GitHub keeps ten errors a step: there may be others)',
    '    one merge since green 12345678: #1618; repair #1624',
    '',
    HEADINGS[1],
    `#1618 merged ${md} 17:00: 3 run(s), 2 draft, 1 full, 2 red; 3 file(s), +40 -2`,
    `    ${md} 16:00 full green 40d493b4, 41 job min`,
    `    ${md} 10:00 draft red c2594313, minutes unknown`,
    '        check: claude/1618-x at 1.2.3 https://github.com/a/b/issues/1534 issue-1534',
    `    ${before} 23:00 draft red 1111111a, 2 job min`,
    '        check: an earlier one',
    ...(recorded ? [`    ${md} 16:30 review PASS 40d493b4, 4 min, no kind, session_abc123`] : []),
    `#1700 not merged in this time: 1 run(s), 1 draft, 0 full, 0 red; size unknown`,
    `    ${next} 02:00 draft green 2222222b, 2 job min`,
    '',
    HEADINGS[2],
    `#1618 full waited 0 min (asked ${before} 23:58, given ${md} 00:00)`,
    '',
    HEADINGS[3],
    NOTHING,
    '',
    'GitHub calls: 4 (2 answers kept from before).',
  ].join('\n');
}
const day = (d: string, recorded = false, extra?: string) => ({
  day: d,
  report: report(d, recorded),
  extra,
});
/** A record without what differs by chance: the labels. */
const shape = (text: string) => text.replace(/\b(?:N|c|test|file)-[a-z]{4}\b/g, 'x');

describe('blind', () => {
  it('gives two days records of one shape, in either order', () => {
    const [one, two] = blind([day('2026-12-25'), day('2026-12-26')]).records;
    const [three, four] = blind([day('2026-12-26'), day('2026-12-25')]).records;
    expect(shape(one)).toBe(shape(two));
    expect(shape(three)).toBe(shape(four));
    expect(shape(one)).toBe(shape(three));
  });

  it('keeps the line on how long pieces were open', () => {
    for (const text of blind([day('2026-12-25'), day('2026-12-26')]).records)
      expect(text).toContain('Open to merge: middle 1.5 h, slowest tenth from 5.5 h (1 pieces).');
  });

  it('masks everything that tells the day', () => {
    const extra = [
      'PR #1618: 12345678 tokens at 2026-12-25T12:00:00Z, $3.10',
      'made 20261228000000_world_events and x_202612310000',
    ].join('\n');
    const [text] = blind([day('2026-12-25', true, extra), day('2026-12-26', true, 'x')]).records;
    for (const leak of [
      '12-25',
      '2026',
      '#1',
      '1534',
      '40d493b4',
      '12345678);',
      '51968639457',
      'claude/',
      'https',
      'session_',
      '1.2.3',
      'Monday',
      'May 4',
      '20261228',
      '202612310000',
      ':567',
      '1 of 8',
      'GitHub calls',
      'an earlier one',
      'after the day',
      'before the day, not',
    ])
      expect(text).not.toContain(leak);
    expect(text).toContain(', red 60 min');
    expect(text).toMatch(/N-[a-z]{4} full waited 0 min\n/);
    expect(text).toContain('12345678 tokens at a time, $3.10');
    expect(text).toContain('made a date_world_events and x_a date');
    // One number, one label: in the waits and the extra file.
    const label = /(N-[a-z]{4}) full waited/.exec(text)?.[1];
    expect(text).toContain(`PR ${label}: `);
  });

  it('counts the day’s runs only', () => {
    const [text] = blind([day('2026-12-25'), day('2026-12-26')]).records;
    expect(text).toContain('merged at minute 420: 2 run(s), 1 draft, 1 full, 1 red');
    expect(text).toContain('1 red run(s) on the pieces listed');
    // The piece whose only run came after the day is not there.
    expect(text).not.toContain('not merged');
  });

  /** A record’s report with these pieces and red times in place of the usual ones. */
  const made = (d: string, rounds: string[], red: string[] = ['none']) => {
    const [head = ''] = report(d).split('\n## ');
    const parts = [red, rounds, ['none'], [NOTHING]];
    return {
      day: d,
      report: [head, ...parts.flatMap((lines, i) => [HEADINGS[i], ...lines])].join('\n'),
    };
  };
  const piece = (n: number, runs: string[], size = '1 file(s), +1 -1', merged = '12-25 22:00') => [
    `#${n} ${merged ? `merged ${merged}` : 'not merged in this time'}: ${runs.length} run(s), 1 draft, 0 full, 0 red; ${size}`,
    ...runs,
  ];
  const ran = (hm: string, kind = 'full', md = '12-25', spent = '41 job min') =>
    `    ${md} ${hm} ${kind} green 40d493b4, ${spent}`;

  it('shows no clock, and no order that tells when a habit began', () => {
    const hours = Array.from({ length: 8 }, (_, i) => 20 - 2 * i);
    // Draft runs begin at noon.
    const pieces = hours.flatMap((h) =>
      piece(h + 100, [
        ran(`${String(h).padStart(2, '0')}:45`, h < 12 ? 'full' : 'draft'),
        ran(`${String(h).padStart(2, '0')}:00`),
      ]),
    );
    const spans = hours.map(
      (h) =>
        `${h.toString(16)}`.padStart(8, 'a') +
        ` run 51000000000, red 12-25 0${h % 10}:00 to 12-25 0${h % 10}:30 (30 min), 12-25 23:00 to 12-25 23:05 (5 min)`,
    );
    const [text] = blind([made('2026-12-25', pieces, spans), day('2026-12-26')]).records;
    expect(text).not.toMatch(/\d:\d\d|before the day|after the day/);
    expect(text).toContain('at minute 45: ');
    expect(text).toContain('at minute 0: ');
    expect(text).toContain(', red 5 min, 30 min');
    for (const names of [/^N-[a-z]{4}(?= merged)/gm, /^c-[a-z]{4}(?=, red)/gm]) {
      const listed = text.match(names) ?? [];
      expect(listed).toHaveLength(8);
      expect(listed).toEqual([...listed].sort((a, b) => a.localeCompare(b)));
    }
  });

  it('turns names of tests and scripts into labels, the same for the same', () => {
    const long = `tests/e2e/long.spec.ts:1:1 › ${'a wordy title, '.repeat(20)}`;
    const cut = (browser: string) => `[${browser}] › ${long}`.slice(0, 200);
    const suite = 'tests/dashboard.test.ts > dashboard.sh > reads the branch; and the links';
    const causes = [
      `check: ${suite}; tests/dashboard-refresh.test.ts > dashboard-refresh.sh > puts it (and 1 more)`,
      `check: ${suite}`,
      `browser (1 of 8): ${cut('desktop')}; ${cut('phone')} (GitHub keeps ten errors a step: there may be others)`,
      'check: tests/dashboard.test.ts',
      'planted bugs: step “Run scripts/planted-bugs.sh”',
      'check: a name with no file',
      'proof: ran out of time',
      'check: step “the new tests on the old code”',
    ].map((c) => `        ${c}`);
    const rounds = piece(1, [ran('10:00'), ...causes]);
    const extra = 'slow: scripts/dashboard.sh at 13:05';
    const [text] = blind([{ ...made('2026-12-25', rounds), extra }, day('2026-12-26')]).records;
    for (const name of ['dashboard', 'planted-bugs', 'wordy', 'reads', 'puts it', 'with no file'])
      expect(text).not.toContain(name);
    const lines = text.split('\n');
    const after = (start: string) => lines.filter((l) => l.startsWith(`        ${start}`));
    const [both = '', once = '', browser = '', bare = ''] = after('');
    // Seen twice, read twice the same; the other test of that line is another.
    expect(both).toContain(once.trim().slice('check: '.length));
    expect(both).toMatch(
      /^ +check: file-[a-z]{4} > test-[a-z]{4}; file-[a-z]{4} > test-[a-z]{4} \(and 1 more\)$/,
    );
    expect(once.split(' > ')[0]).toContain(bare.trim().slice('check: '.length));
    expect(browser).toMatch(
      /^ +browser: \[desktop\] › (file-[a-z]{4} › test-[a-z]{4}); \[phone\] › \1 \(GitHub keeps/,
    );
    expect(after('planted bugs: step “test-')).toHaveLength(1);
    expect(after('proof: ran out of time')).toHaveLength(1);
    expect(after('check: step “the new tests on the old code”')).toHaveLength(1);
    expect(text).toMatch(/slow: file-[a-z]{4} at a time/);
  });

  it('gives each run its cost and each piece its size, and says what is unknown', () => {
    const rounds = [
      ...piece(1, [ran('10:00'), ran('11:00', 'draft', '12-25', 'minutes unknown')]),
      ...piece(2, [ran('12:00')], 'size unknown'),
      // Open at the day’s end: the next day’s record would match it by its size.
      ...piece(3, [ran('23:00')], '7 file(s), +70 -7', ''),
    ];
    const whole = day('2026-12-26');
    const [text] = blind([made('2026-12-25', rounds), whole]).records;
    expect(text).toMatch(/full green c-[a-z]{4}, 1\.0 of a full run\n/);
    expect(text).toMatch(/draft green c-[a-z]{4}, cost unknown/);
    expect(text).toContain('0 red; 1 file(s), +1 -1');
    expect(text).toContain('0 red; size unknown');
    expect(text).toMatch(/not merged in this time: 1 run\(s\), 0 draft, 1 full, 0 red\n/);
    expect(text).not.toContain('+70');
    const none = made(
      '2026-12-25',
      piece(1, [ran('10:00', 'full', '12-25', 'minutes unknown')], 'size unknown'),
    );
    const { records, left } = blind([none, whole]);
    expect(left).toEqual(['what runs cost', 'sizes of pieces', 'reviews and plays']);
    for (const record of records)
      expect(record).not.toMatch(/of a full run\n|file\(s\)|cost unknown|size unknown/);
  });

  it('shows a run’s cost against that day’s usual full run, never in job minutes', () => {
    // Full runs, two of docs only, a draft, a red and a cancelled run that are no measure.
    const work = (d: string, dearer: number) => {
      const at = (hm: string, job: number, kind = 'full', end = 'green') =>
        `    ${d.slice(5)} ${hm} ${kind} ${end} 40d493b4, ${job * dearer} job min`;
      return made(
        d,
        piece(
          1,
          [
            at('10:00', 80),
            at('11:00', 80),
            at('12:00', 100),
            at('13:00', 8),
            at('14:00', 10),
            at('15:00', 16, 'draft'),
            at('16:00', 160, 'full', 'red'),
            at('17:00', 4, 'full', 'cancelled'),
            at('18:00', 0, 'full', 'cancelled'),
          ],
          undefined,
          `${d.slice(5)} 22:00`,
        ),
      );
    };
    const [one, two] = blind([work('2026-12-25', 1), work('2026-12-26', 2)]).records;
    const costs = (text: string) => text.match(/[\d.]+ of a full run$/gm);
    // Against 80, the middle of 80, 80 and 100.
    expect(costs(one)?.map(parseFloat)).toEqual([1, 1, 1.3, 0.1, 0.1, 0.2, 2, 0.1, 0.1]);
    // A run of a few seconds is not nothing.
    expect(one).toContain('full cancelled c-');
    expect(one).not.toContain('0.0 of');
    expect(costs(two)).toEqual(costs(one));
    expect(one + two).not.toMatch(/job min/);
    expect(one).toContain('How long a run takes by the clock');
    // The reviews’ and merges’ minutes stay; a run’s don’t.
    expect(one).not.toMatch(/^ +at minute .*\d min\b/m);
  });

  it('names no piece in a red time or a fault, only how many', () => {
    const ran = 'run 51000000000, red 12-25 01:00 to 12-25 02:00 (60 min)';
    const spells = [
      ['one of #11, #12, 1234abcd (3 merges since green 12345678); repair #13, #14'],
      ['one merge since green 12345678: #11; repair #13'],
      ['one merge since green 12345678: 12345679'],
      ['no merge since green 12345678: the same code was green'],
      [
        'brought by #11, #12 (named by the repair #13, of 4 merges since green 12345678); the repair #14 says “Brought by: #15”, no merge since that green',
      ],
    ].flatMap(([by], i) => [`aaaaaaa${i} ${ran}`, '    check: ran out of time', `    ${by}`]);
    const faults = [
      '#13 brought by #11, #12 (the repair of a red checkpoint)',
      '#50 brought by #9',
    ];
    const d = made('2026-12-25', ['none'], spells);
    d.report = d.report.replace(NOTHING, faults.join('\n'));
    const [text] = blind([d, { ...d, day: '2026-12-26' }]).records;
    // No piece, and no commit but the red one’s.
    expect(text).not.toMatch(/N-[a-z]{4}/);
    expect(text.match(/c-[a-z]{4}/g)).toHaveLength(5);
    for (const line of [
      'one of 3 merges since green; repaired by 2 piece(s)',
      'one merge since green; repaired by 1 piece(s)',
      'one merge since green',
      'no merge since green: the same code was green',
      'brought by 2 piece(s) (named by 1 repair(s), of 4 merges since green); a repair’s “Brought by” names no merge since that green',
    ])
      expect(text).toContain(`    ${line}\n`);
    expect(text).toContain('a fault brought by 1 piece(s)\n');
    expect(text).toContain('a fault brought by 2 piece(s) (the repair of a red checkpoint)\n');
  });

  it('stops at a line of who brought it that it doesn’t know', () => {
    const odd = made('2026-12-25', ['none'], ['aaaaaaaa run 1, red', '    one of those: #11']);
    expect(() => blind([odd, day('2026-12-26')])).toThrow('doesn’t know');
  });

  it('lists the tests of a cause in an order of their own', () => {
    // Names of each line’s own, or all would share one order, and by chance the sorted one.
    const causes = Array.from({ length: 8 }, (_, line) => {
      const names = Array.from({ length: 4 }, (_, i) => `tests/t${line}-${i}.test.ts > part > x`);
      return `        check: ${names.join('; ')}`;
    });
    const [text] = blind([
      made('2026-12-25', piece(1, [ran('10:00'), ...causes])),
      day('2026-12-26'),
    ]).records;
    const listed = [...text.matchAll(/^ +check: (.*)$/gm)].map((m) => String(m[1]).split('; '));
    expect(listed).toHaveLength(8);
    for (const list of listed) expect(list).toEqual([...list].sort((a, b) => a.localeCompare(b)));
  });

  it('takes the usual full run from the full ones when light ones are most', () => {
    const runs = [8, 9, 80].map((job, i) => ran(`1${i}:00`, 'full', '12-25', `${job} job min`));
    const [text] = blind([made('2026-12-25', piece(1, runs)), day('2026-12-26')]).records;
    expect(text.match(/[\d.]+(?= of a full run$)/gm)).toEqual(['0.1', '0.1', '1.0']);
  });

  it('takes one very dear full run as no measure of the others', () => {
    // Twelve runs: seven of docs only, four full ones and one that was done twice.
    const jobs = [8, 8, 9, 9, 10, 10, 11, 80, 80, 80, 80, 200];
    const runs = jobs.map((job, i) => ran(`${10 + i}:00`, 'full', '12-25', `${job} job min`));
    const [text] = blind([made('2026-12-25', piece(1, runs)), day('2026-12-26')]).records;
    expect(text.match(/[\d.]+(?= of a full run$)/gm)?.slice(-5)).toEqual([
      '1.0',
      '1.0',
      '1.0',
      '1.0',
      '2.5',
    ]);
  });

  it('tells no day by a verdict of no piece that only one record has', () => {
    const loose =
      'piece unknown: 12-25 16:11 play CHANGES NEEDED 12345678, 31 min, words, session_abc123';
    const one = day('2026-12-25', true);
    one.report = one.report.replace(`\n\n${HEADINGS[2]}`, `\n${loose}$&`);
    const [text, other] = blind([one, day('2026-12-26', true)]).records;
    expect(text).toMatch(/^piece unknown: play CHANGES NEEDED c-[a-z]{4}, 31 min, words$/m);
    expect(other).not.toContain('piece unknown');
  });

  it('says a place is still waited for, not for how long: that was to midnight', () => {
    const d = day('2026-12-25');
    d.report = d.report.replace(
      /#1618 full waited.*/,
      '#1618 full still waiting after 437 min (asked 12-25 16:43)\n#1618 full gave up after 5 min (asked 12-25 01:00)',
    );
    const [text] = blind([d, day('2026-12-26')]).records;
    expect(text).toMatch(/^N-[a-z]{4} full still waiting$/m);
    expect(text).toMatch(/^N-[a-z]{4} full gave up after 5 min$/m);
    expect(text).not.toContain('437');
  });

  it('waits for a day’s runs to finish', () => {
    for (const end of ['running', 'red, still running']) {
      const d = made('2026-12-25', piece(1, [ran('10:00').replace('green', end)]));
      expect(() => blind([d, day('2026-12-26')])).toThrow('still running');
    }
  });

  it('refuses a run’s clock minutes, and lets a red time’s be', () => {
    const extra = '    at minute 1: full green c-ghjk, 9 min';
    expect(() => blind([day('2026-12-25', false, extra), day('2026-12-26')])).toThrow(
      'a run’s time by the clock',
    );
    const [text] = blind([
      day('2026-12-25', false, 'c-ghjk, red 75 min'),
      day('2026-12-26'),
    ]).records;
    expect(text).toContain('c-ghjk, red 75 min');
  });

  it('leaves what runs cost out of both when a day had no green full run', () => {
    const red = made('2026-12-25', piece(1, [ran('10:00').replace('green', 'red')]));
    const { records, left } = blind([red, day('2026-12-26')]);
    expect(left).toContain('what runs cost');
    for (const record of records) {
      expect(record).toMatch(/at minute 0: \S+ \S+ c-[a-z]{4}\n/);
      expect(record).not.toMatch(/job min|of a full run\n/);
    }
  });

  it('leaves out of both what one of them lacks, and says so', () => {
    const { records, left } = blind([day('2026-12-25'), day('2026-12-26', true)]);
    expect(left).toEqual(['reviews and plays']);
    for (const text of records) {
      expect(text).not.toMatch(/Reviews and plays:| review PASS/);
      expect(text.split('\n')[1]).toBe(
        'Left out of both records, so not to be judged: reviews and plays.',
      );
    }
    const both = blind([day('2026-12-25', true), day('2026-12-26', true)]);
    expect(both.left).toEqual([]);
    for (const text of both.records) {
      // Since the piece’s first run of the day, at 10:00.
      expect(text).toContain('at minute 390: review PASS');
      expect(text).not.toContain('Left out');
    }
  });

  it('knows every heading why-lost.ts writes', () => {
    expect(HEADINGS).toHaveLength(5);
    const bare = [
      report('2026-12-25').split('\n## ')[0],
      ...HEADINGS.flatMap((heading) => [heading, 'none']),
    ].join('\n');
    expect(() => blind([{ day: '2026-12-25', report: bare }, day('2026-12-26')])).not.toThrow();
  });

  it('drops who brought a fault from both when only one day has it written down', () => {
    const written = day('2026-12-26');
    written.report = written.report
      .replace(
        'one merge since green 12345678: #1618; repair #1624',
        'brought by #1618 (named by the repair #1624, the one merge since green 12345678)',
      )
      .replace(NOTHING, '#1624 brought by #1618 (the repair of a red checkpoint)');
    const { records, left } = blind([day('2026-12-25'), written]);
    expect(left).toContain('faults found after a merge, and which merge brought each red');
    for (const text of records) {
      // All but the line that names what was left out.
      const rest = text.split('\n').filter((l) => !l.startsWith('Left out'));
      expect(rest.join('\n')).not.toMatch(/brought|merge since|Found after|written down/);
    }
    // Said only in red dev, of a merge that isn’t among them: the same.
    const said = day('2026-12-26');
    said.report = said.report.replace(
      'repair #1624',
      'repair #1624; the repair #1624 says “Brought by: #1500”, no merge since that green',
    );
    for (const text of blind([day('2026-12-25'), said]).records)
      expect(text).not.toContain('Brought by');
    const both = blind([written, { ...written, day: '2026-12-26' }]);
    expect(both.left).not.toContain(left.at(-1));
    for (const text of both.records) {
      expect(text).toContain('a fault brought by 1 piece(s) (the repair of a red checkpoint)\n');
      expect(text).toContain(
        'brought by 1 piece(s) (named by 1 repair(s), the one merge since green)',
      );
    }
  });

  it('keeps what stood still beside release notes, without which release and when', () => {
    const line = (n: number, min: number, limit = 1) =>
      `#${n} (2.${n}.0), merged 12-25 16:52: open ${min} min, 2 finished piece(s) stood still: 9 min of pieces for players, 0 min of pieces players don’t see; ${limit} of them an upper limit`;
    const held = (d: string, lines: string[], recorded = true) => ({
      day: d,
      report: `${report(d, recorded)}\n\n${HEADINGS[4]}\n${lines.join('\n')}`,
    });
    const kept = blind([
      held('2026-12-25', [line(1, 80), line(2, 40)]),
      held('2026-12-26', [line(3, 7)]),
    ]);
    expect(kept.left).toEqual([]);
    // Saved reports from before the part: nothing is added, nothing is said to be left out.
    for (const text of blind([day('2026-12-25'), day('2026-12-26')]).records)
      expect(text).not.toContain('## Release notes');
    expect(kept.records[0]).toContain(
      `${HEADINGS[4]}\nopen 40 min, 2 finished piece(s) stood still: 9 min of pieces for players, 0 min of pieces players don’t see; 1 of them an upper limit\nopen 80 min, `,
    );
    // Upper limits come from days before verdicts were kept.
    const unrecorded = blind([
      held('2026-12-25', [line(1, 80)], false),
      held('2026-12-26', [line(3, 7, 0)]),
    ]);
    for (const text of unrecorded.records) {
      expect(text).toContain('min of pieces players don’t see\n');
      expect(text).not.toContain('upper limit');
    }
    for (const other of [
      day('2026-12-26', true),
      held('2026-12-26', ['no release’s notes were merged in this time']),
      held('2026-12-26', [`${line(3, 7)}; unknown for #5`]),
      held('2026-12-26', ['#3 (2.3.0), merged 12-26 16:52: unknown']),
      held('2026-12-26', ['couldn’t be read']),
    ]) {
      const { records, left } = blind([held('2026-12-25', [line(1, 80)]), other]);
      expect(left).toEqual(['finished pieces beside release notes']);
      for (const text of records) expect(text).not.toMatch(/stood still|## Release notes/);
    }
  });

  it('stops at a part it doesn’t know', () => {
    const odd = { day: '2026-12-25', report: `${report('2026-12-25')}\n## New part\nx` };
    expect(() => blind([odd, day('2026-12-26')])).toThrow('doesn’t know');
  });
});

describe('the command', () => {
  let tmp = '';
  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'blind-'));
    mkdirSync(join(tmp, 'repo', '.git'), { recursive: true });
    mkdirSync(join(tmp, 'scripts'));
    copyFileSync(
      join(import.meta.dirname, '..', 'scripts', 'blind-records.ts'),
      join(tmp, 'scripts', 'blind-records.ts'),
    );
    // A stand-in for why-lost: each day's fixture report, the after day's with a number of its own,
    // or a failure for the day FAIL names.
    const reports = {
      '2026-12-25': report('2026-12-25'),
      '2026-12-26': report('2026-12-26').replace('0 min in all', '9 min in all'),
    };
    writeFileSync(
      join(tmp, 'scripts', 'why-lost.ts'),
      `const day = process.argv[2];
if (day === process.env.FAIL) { console.log('## Not read\\nwaits: no answer'); process.exit(2); }
console.log(${JSON.stringify(reports)}[day]);\n`,
    );
    writeFileSync(join(tmp, 'ok.txt'), 'tokens: 5\n');
    writeFileSync(join(tmp, 'ok2.txt'), 'tokens: 7\n');
    writeFileSync(join(tmp, 'bad.txt'), 'made Dec 20\n');
    mkdirSync(join(tmp, 'repo', 'sub'));
    writeFileSync(join(tmp, 'repo', 'cost.txt'), 'tokens: 5\n');
    symlinkSync(join(tmp, 'repo', 'sub'), join(tmp, 'link'));
  });
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  const run = (...args: string[]) => {
    const r = spawnSync('node', [join(tmp, 'scripts', 'blind-records.ts'), ...args], {
      encoding: 'utf8',
    });
    return { status: r.status, out: r.stdout + r.stderr };
  };
  const days = ['2026-12-25', '2026-12-26'];
  const at = (name: string) => ['--out', join(tmp, name), '--key', join(tmp, `${name}.key`)];
  const nothing = (name: string) => {
    expect(existsSync(join(tmp, name))).toBe(false);
    expect(existsSync(join(tmp, `${name}.key`))).toBe(false);
  };

  it('gives three judges the same A and B, on both sides of the coin, with a key that tells', () => {
    const seen = new Set<string>();
    for (let i = 0; seen.size < 2 && i < 30; i++) {
      const extra = [join(tmp, 'ok.txt'), join(tmp, 'ok2.txt')];
      const got = run(...days, ...at(`out${i}`), '--extra', ...extra);
      expect(got.status, got.out).toBe(0);
      const key = JSON.parse(readFileSync(join(tmp, `out${i}.key`), 'utf8')) as {
        A: { day: string; is: string };
        B: { day: string; is: string };
      };
      expect([key.A, key.B].map((k) => `${k.is} ${k.day}`).sort()).toEqual([
        'after 2026-12-26',
        'before 2026-12-25',
      ]);
      seen.add(key.A.is);
      const read = (judge: number, name: string) =>
        readFileSync(join(tmp, `out${i}`, `judge-${judge}`, name), 'utf8');
      for (const side of ['A', 'B'] as const) {
        const name = `${side}.md`;
        expect(read(2, name)).toBe(read(1, name));
        expect(read(3, name)).toBe(read(1, name));
        // The record holds what its side of the key says: that day's extra file and report.
        const [tokens, waited] = key[side].is === 'before' ? [5, 0] : [7, 9];
        expect(read(1, name)).toContain(`tokens: ${tokens}\n`);
        expect(read(1, name)).toContain(`${waited} min in all`);
      }
      for (const day of days) expect(got.out).not.toContain(day);
    }
    expect([...seen].sort()).toEqual(['after', 'before']);
  });

  it('writes nothing when a leak is left', () => {
    const got = run(...days, ...at('leak'), '--extra', join(tmp, 'ok.txt'), join(tmp, 'bad.txt'));
    expect(got.status).toBe(1);
    expect(got.out).toContain('made Dec 20');
    nothing('leak');
  });

  it('refuses a run of why-lost that failed', () => {
    vi.stubEnv('FAIL', '2026-12-25');
    const got = run(...days, ...at('gap'));
    vi.unstubAllEnvs();
    expect(got.status).toBe(1);
    expect(got.out).toContain('waits: no answer');
    nothing('gap');
  });

  it('refuses days that aren’t two finished ones, in order', () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const pair of [
      ['2026-12-25', today],
      ['2026-12-25', '2026-12-25'],
      ['2026-12-26', '2026-12-25'],
      ['2026-12-25', '24'],
    ]) {
      expect(run(...pair, ...at('days')).status, pair.join(' ')).toBe(1);
      nothing('days');
    }
    const early = run('2026-12-24', '2026-12-26', ...at('days'));
    expect(early.out).toContain('days before 2026-12-25');
    nothing('days');
  });

  it('refuses a key among the folders, anything in a checkout, and what is already there', () => {
    const out = join(tmp, 'o');
    const inside = run(...days, '--out', out, '--key', join(out, 'key'));
    expect(inside.out).toContain('inside the judges’ folder');
    for (const args of [
      ['--out', join(tmp, 'repo', 'o'), '--key', join(tmp, 'k')],
      ['--out', out, '--key', join(tmp, 'repo', 'k')],
      ['--out', join(tmp, 'link', 'o'), '--key', join(tmp, 'k')],
      [...at('costs'), '--extra', join(tmp, 'ok.txt'), join(tmp, 'repo', 'cost.txt')],
    ])
      expect(run(...days, ...args).out).toContain('inside a git checkout');
    writeFileSync(join(tmp, 'used.key'), 'x');
    expect(run(...days, ...at('used')).out).toContain('already there');
    expect(run(...days, '--out', join(tmp, 'scripts'), '--key', join(tmp, 'k')).out).toContain(
      'isn’t empty',
    );
    expect(existsSync(out)).toBe(false);
  });
});
