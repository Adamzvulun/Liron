// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// GitHub's branch rule requires one check, `all checks` (#1085), so it must cover every CI job.
const ADD = 'Add the new job’s id to `needs` of `all-checks` in .github/workflows/ci.yml.';

const yml = readFileSync('.github/workflows/ci.yml', 'utf8');
// Each job's id and its lines: the two-space keys under `jobs:`.
const parts = yml.slice(yml.indexOf('\njobs:\n')).split(/^ {2}([\w-]+):[ \t]*(?:#.*)?$/m);
const jobs = new Map<string, string>();
for (let i = 1; i < parts.length; i += 2) jobs.set(parts[i] ?? '', parts[i + 1] ?? '');
const gate = jobs.get('all-checks') ?? '';

type Part = { part: string; args?: string; shard?: string };
const written = (jobs.get('browser') ?? '').split('${{ fromJSON(')[1]?.split(') }}\n')[0] ?? "'[]'";
/** The browser matrix as GitHub works it out: its `&&`, `||` and `==` read as JavaScript's. */
const matrix = (draft: boolean | null, base_ref: string) => {
  const read = new Function('github', `return ${written.replace(/\n/g, ' ')};`) as (
    g: object,
  ) => string;
  return JSON.parse(read({ base_ref, event: { pull_request: { draft } } })) as Part[];
};
const names = (list: Part[]) => list.map((p) => p.part);
const draftParts = names(matrix(true, 'dev'));
const devParts = names(matrix(false, 'dev'));
const fullParts = names(matrix(false, 'main'));
const numbered = (list: string[]) => list.filter((p) => /^\d+ of \d+$/.test(p));

const GATE_NAME =
  "${{ !github.event.pull_request.draft && 'all checks' || github.base_ref == 'dev' && 'draft checks' || 'draft checks (not into dev)' }}";

/** The check names a job makes on a pull request that isn't a draft. */
const checkNames = ([id, body]: [string, string], full = fullParts) => {
  const name = (/^ {4}name: (.+)$/m.exec(body)?.[1] ?? id).replace(GATE_NAME, 'all checks');
  return id === 'browser' ? full.map((p) => name.replace('${{ matrix.part }}', p)) : [name];
};

/** A list of check names that merge-when-green.sh takes for a full set. */
const script = readFileSync('scripts/merge-when-green.sh', 'utf8');
const scriptList = (name: string) =>
  (JSON.parse(new RegExp(`^${name}='(.*)'$`, 'm').exec(script)?.[1] ?? '[]') as string[]).sort();
const unsplit = (list: string[]) => list.filter((n) => !/changed specs| of \d+\)$/.test(n));

const specs = (n: number) => Array.from({ length: n }, (_, i) => `changed specs ${i + 1} of ${n}`);

describe('the `all checks` job', () => {
  it('needs every other job', () => {
    const needs = /^ {4}needs: \[(.*)\]$/m.exec(gate)?.[1]?.split(', ') ?? [];
    const others = [...jobs.keys()].filter((id) => id !== 'all-checks');
    expect(others).toContain('check');
    expect(needs.sort(), ADD).toEqual(others.sort());
  });

  it('runs even after a failed or cancelled job', () => {
    // `inputs` is empty on a pull request, so the second half is true there.
    expect(gate).toMatch(/^ {4}if: always\(\) && !inputs\.unit-only$/m);
  });

  it('is given every needed job’s result, and no job hides a failure from it', () => {
    expect(gate).toContain("RESULTS: ${{ join(needs.*.result, ' ') }}");
    // Such a job reports success to `needs` while its own check is red.
    expect(yml).not.toContain('continue-on-error');
  });

  it.each([
    ['success success', 0],
    ['success failure', 1],
    ['cancelled success', 1],
    ['success skipped', 1],
    ['', 1],
  ])('given “%s” exits %i', (RESULTS, status) => {
    const script = gate.split('run: |\n')[1] ?? '';
    expect(script).toContain('RESULTS');
    expect(spawnSync('bash', ['-e', '-c', script], { env: { RESULTS } }).status).toBe(status);
  });

  it('is all the branch rule asks for, and every check it names is one ci.yml makes', () => {
    const rules = JSON.parse(readFileSync('.github/rulesets/checked-work-only.json', 'utf8')) as {
      rules: { parameters?: { required_status_checks?: { context: string }[] } }[];
    };
    const required = rules.rules.flatMap(
      (r) => r.parameters?.required_status_checks?.map((c) => c.context) ?? [],
    );
    const made = [...jobs].flatMap((job) => checkNames(job));
    expect(made).toContain('browser (timing)');
    for (const name of required) expect(made, `the rule asks for “${name}”`).toContain(name);
    expect(required).toEqual(['all checks']);
  });
});

describe('a draft pull request (#1393)', () => {
  it('starts the full run when it is marked ready', () => {
    expect(yml).toContain('types: [opened, synchronize, reopened, ready_for_review]');
  });

  // GitHub's rule asks for `all checks`, so a commit with only a draft's run can't merge. And only
  // a draft into dev is `draft checks`, which spares the full run some checks (#1816).
  it.each([
    [true, 'dev', 'draft checks'],
    [true, 'main', 'draft checks (not into dev)'],
    [true, 'claude/a-stacked-branch', 'draft checks (not into dev)'],
    [false, 'dev', 'all checks'],
    [false, 'main', 'all checks'],
  ])('with draft=%s into %s ends in `%s`', (draft, base_ref, name) => {
    const written = /^ {4}name: \$\{\{ (.+) \}\}$/m.exec(gate)?.[1] ?? "'none'";
    // GitHub's `&&`, `||`, `!` and `==` on these values read as JavaScript's.
    const read = new Function('github', `return ${written};`) as (github: object) => string;
    expect(read({ base_ref, event: { pull_request: { draft } } })).toBe(name);
    expect(GATE_NAME).toContain(written);
  });

  // GitHub counts a skipped check as passed, so the full parts must not exist at all.
  it('makes no browser job but the changed specs', () => {
    expect(jobs.get('browser')).toContain('fromJSON(github.event.pull_request.draft &&');
    expect(draftParts).toEqual(specs(3));
    expect(names(matrix(true, 'main'))).toEqual(specs(3));
  });

  // The checkpoint calls ci.yml with no base and no pull request (checkpoint.yml).
  it.each<[string, boolean | null, string, number]>([
    ['a ready pull request into dev', false, 'dev', 4],
    ['one into main', false, 'main', 8],
    ['one into another branch', false, 'claude/a-stacked-branch', 8],
    ['the checkpoint', null, '', 8],
  ])('plays the browser tests of %s in the right number of parts', (_, draft, base, n) => {
    expect(names(matrix(draft, base))).toEqual([
      ...Array.from({ length: n }, (_, i) => `${i + 1} of ${n}`),
      'timing',
      ...specs(2),
    ]);
  });

  // Marking ready must not cancel the draft's run on the same commit: cancelled reads as red.
  it('has its own concurrency group', () => {
    expect(yml).toContain(
      'group: ci-${{ github.ref }}-${{ github.event.pull_request.draft }}\n' +
        "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}\n",
    );
  });

  it('is judged by the merge script on every check a full run makes', () => {
    const others = [...jobs].filter(([id]) => id !== 'all-checks');
    const made = others.flatMap((job) => checkNames(job));
    expect(
      [scriptList('full'), scriptList('whole')],
      'Keep `full` or `whole` in merge-when-green.sh like ci.yml.',
    ).toContainEqual(made.sort());
    // Into dev, the parts of four stand in for those of eight, and nothing else differs.
    const intoDev = others.flatMap((job) => checkNames(job, devParts)).sort();
    const eight = scriptList('full').filter((n) => !n.endsWith(' of 8)'));
    expect([...eight, ...scriptList('four')].sort()).toEqual(intoDev);
    // The two differ in the browser parts alone.
    expect(unsplit(scriptList('whole'))).toEqual(unsplit(scriptList('full')));
  });
});

describe('the browser tests’ parts', () => {
  const full = [matrix(false, 'dev'), matrix(false, 'main')];

  it('are shards 1/M to M/M, each once, with a second try and no @timing', () => {
    for (const list of full) {
      const parts = list.filter((p) => /^\d+ of \d+$/.test(p.part));
      expect(parts.map((p) => p.args)).toEqual(
        parts.map((_, i) => `--grep-invert @timing --shard ${i + 1}/${parts.length} --retries 1`),
      );
    }
  });

  // `timing` and the changed specs, args and all: the numbered parts alone may differ by base.
  it('leave every other part alike into dev and into main', () => {
    const rest = (list: Part[]) => list.filter((p) => !/^\d+ of \d+$/.test(p.part));
    const [dev = [], main = []] = full.map(rest);
    expect(dev).toEqual(main);
  });

  // Their names are written in more than ci.yml's matrix: a change must not miss one.
  it('are as many in the merge script, and each is named for a second try', () => {
    expect(
      [...scriptList('full'), ...scriptList('four')].filter(
        (n) => / of \d\)$/.test(n) && !n.includes('specs'),
      ),
    ).toEqual([...numbered(fullParts), ...numbered(devParts)].map((p) => `browser (${p})`));
    for (const list of full)
      expect(list.filter((p) => p.args?.includes('--retries')).map((p) => p.part)).toEqual(
        numbered(names(list)),
      );
    expect(yml).toContain(
      "steps.scope.outputs.full == 'true' && contains(matrix.args, '--retries')",
    );
    const script = readFileSync('scripts/merge-when-green.sh', 'utf8');
    for (const list of full) expect(script).toContain(`$(of ${numbered(names(list)).length})`);
  });
});

// Each part gets a share of the tests by its weight, so the parts take about as long (#1573).
describe('the browser parts’ weights', () => {
  it('are one a part into dev and elsewhere, and reach the parts’ step alone', () => {
    const lines = yml.match(/^(?![ \t]*#).*PWTEST_SHARD_WEIGHTS.*$/gm) ?? [];
    expect(lines).toHaveLength(1);
    const chosen =
      /^ {10}PWTEST_SHARD_WEIGHTS: \$\{\{ (.+) \}\}$/.exec(lines[0] ?? '')?.[1] ?? "''";
    const weights = new Function('github', `return ${chosen};`) as (github: object) => string;
    for (const base_ref of ['dev', 'main', '']) {
      const given = weights({ base_ref });
      expect(given).toMatch(/^[1-9]\d*(:[1-9]\d*)*$/);
      expect(given.split(':')).toHaveLength(numbered(names(matrix(false, base_ref))).length);
    }
    // In the step of those parts: the changed specs have two or three shards, and would fail.
    const steps = (jobs.get('browser') ?? '').split(/^ {6}- /m);
    const step = steps.filter((s) => s.includes('PWTEST_SHARD_WEIGHTS'));
    expect(step).toHaveLength(1);
    expect(step[0]).toContain("if: steps.scope.outputs.full == 'true' && !matrix.shard\n");
  });

  // It isn't in Playwright's help text, so an update could drop it without a word.
  it('are still heeded by the installed Playwright', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shards-'));
    try {
      const playwright = resolve('node_modules/@playwright/test');
      writeFileSync(
        join(dir, 'playwright.config.mjs'),
        'export default { fullyParallel: true };\n',
      );
      writeFileSync(
        join(dir, 'a.spec.mjs'),
        `import { test } from '${playwright}/index.mjs';\n` +
          'for (const n of [1, 2, 3, 4]) test(`t${n}`, () => {});\n',
      );
      const first = spawnSync(
        process.execPath,
        [join(playwright, 'cli.js'), 'test', '--list', '--reporter=list', '--shard=1/2'],
        { cwd: dir, encoding: 'utf8', env: { ...process.env, PWTEST_SHARD_WEIGHTS: '3:1' } },
      );
      // An even split would list two.
      expect(first.stdout).toContain('Total: 3 tests in 1 file');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

// Three machines on a draft, two on a full run (#1567): each plays its share, none plays it all.
describe('the changed specs’ parts', () => {
  const browser = jobs.get('browser') ?? '';

  it('are each given their own shard, 1/N to N/N', () => {
    for (const [draft, shards] of [
      [true, ['1/3', '2/3', '3/3']],
      [false, ['1/2', '2/2']],
    ] as const)
      for (const base of ['dev', 'main']) {
        const given = matrix(draft, base).filter((p) => p.part.startsWith('changed specs'));
        expect(given.map((p) => p.part)).toEqual(
          shards.map((n) => `changed specs ${n.replace('/', ' of ')}`),
        );
        expect(given.map((p) => p.shard)).toEqual(shards);
      }
  });

  it('hand it to both runs, the ordinary one and the @timing one', () => {
    const runs = browser.split('\n').filter((line) => line.includes('playwright test $SPECS'));
    expect(runs).toHaveLength(2);
    for (const run of runs) {
      expect(run).toContain(' --repeat-each 5 --retries 0 --pass-with-no-tests');
      expect(run).toMatch(/ --shard \$\{\{ matrix\.shard \}\}$/);
    }
  });
});

// The full parts’ limit is Adam’s to change (#1573, docs/process/CI.md, Cost).
describe('a browser part’s time limit', () => {
  it('is 60 minutes for changed specs, 20 for `timing` and 25 for each of the four or eight parts', () => {
    expect(jobs.get('browser')).toContain(
      "timeout-minutes: ${{ startsWith(matrix.part, 'changed specs') && 60 || matrix.part == 'timing' && 20 || 25 }}",
    );
    // The last is for every part that is neither: `timing` and the numbered ones.
    for (const list of [devParts, fullParts])
      expect(list.filter((p) => !p.startsWith('changed specs'))).toEqual([
        ...numbered(list),
        'timing',
      ]);
  });
});

describe('a stalled or crawling fetch (#1573)', () => {
  it('is given up by git in every job, and no job or step sets another limit', () => {
    // Every line that sets either one, wherever it is: the workflow’s own two and no other.
    const lines = yml.match(/^(?![ \t]*#).*GIT_HTTP_LOW_SPEED.*$/gm);
    expect(lines?.map((line) => line.replace(/ *#.*/, ''))).toEqual([
      '  GIT_HTTP_LOW_SPEED_LIMIT: 1000000',
      '  GIT_HTTP_LOW_SPEED_TIME: 30',
    ]);
    // And those two are in the top-level `env`.
    expect(/^env:\n((?: {2}.*\n)+)/m.exec(yml)?.[1]).toContain('GIT_HTTP_LOW_SPEED_TIME: 30');
  });
});

describe('the backup before a release (#1817)', () => {
  it('starts on a change of backup.yml on dev or a release’s branch, and on nothing else', () => {
    const backup = readFileSync('.github/workflows/backup.yml', 'utf8');
    expect(/^ {2}push:\n((?: {4}.*\n)+)/m.exec(backup)?.[1]?.split('\n')).toEqual([
      "    branches: [dev, 'claude/release-*']",
      '    paths:',
      "      - '.github/workflows/backup.yml'",
      '',
    ]);
  });
});
