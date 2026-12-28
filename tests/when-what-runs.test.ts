// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { existsSync, globSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// What CI leaves out, and when (#1109): the browser tests of a pull request that can't reach the
// app, and nothing at the checkpoint after a merge into dev.

const script = resolve('scripts/browser-scope.sh');
const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
const ci = read('.github/workflows/ci.yml');
/** A step's shell script in ci.yml, found by its job and `id: scope`. */
const scopeStep = (job: string) => {
  const body = ci.slice(ci.indexOf(`\n  ${job}:\n`));
  const run = body.slice(body.indexOf('run: |\n', body.indexOf('id: scope')) + 'run: |\n'.length);
  return run.slice(0, run.search(/\n {6}- /));
};

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'scope-'));
  git('init', '-qb', 'dev');
  for (const name of ['browser-scope.sh', 'changed-specs.sh']) {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    if (existsSync(`scripts/${name}`)) copyFileSync(`scripts/${name}`, join(dir, 'scripts', name));
  }
  write('src/old.ts');
  commit();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
    cwd: dir,
    encoding: 'utf8',
  }).trim();
const write = (file: string, text = file) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), `${text}\n`);
};
const commit = () => {
  git('add', '-A');
  git('commit', '-qm', 'x', '--allow-empty', '--no-gpg-sign');
};
/** A pull request's merge commit, as CI checks it out: the change is HEAD^1 to HEAD. */
const pull = (change: () => void) => {
  git('checkout', '-qb', 'pr');
  change();
  commit();
  git('checkout', '-q', 'dev');
  git('merge', '-q', '--no-ff', '--no-edit', '--no-gpg-sign', 'pr');
};
const scope = (base = 'HEAD^1') =>
  spawnSync('bash', [script, base], { cwd: dir, encoding: 'utf8' });

/** What a file imports or, a page, loads that the list would skip. */
const skippedLoads = (file: string, text: string) => {
  const found = file.endsWith('.html')
    ? // A page's own paths, from the root or from where it is; not another site's.
      text.matchAll(/(?:src|href)="(?![a-z]+:|\/\/|%|#)([^"?#]+)/g)
    : text.matchAll(/(?:from |import\(|import |url\()['"](\.\.?\/[^'"?]+)/g);
  return [...found].flatMap(([, path = '']) => {
    const from = path.startsWith('/') ? `.${path}` : join(dirname(file), path);
    const target = relative('.', resolve(from));
    return /^(docs|\.claude|supabase)\/|\.md$|\.sh$|\.test(\.tsx?)?$/.test(target) ||
      /^(scripts\/(why-lost|blind-records|dashboard-refresh)|\.github\/workflows\/delete-)/.test(
        target,
      )
      ? [`${file} loads ${target}`]
      : [];
  });
};

describe('which changes can reach the app', () => {
  const full = (...files: string[]) => {
    pull(() => files.forEach((file) => write(file)));
    return scope().stdout;
  };

  it.each([
    'docs/process/CI.md',
    'docs/design/mockup/app/run.sh',
    'README.md',
    '.claude/hooks/lead-guard.sh',
    'supabase/migrations/1.sql',
    'supabase/tests/a.test.ts',
    'src/core/a.test.ts',
    'src/core/A.test.tsx',
    'tests/merge-gate.test.ts',
    'scripts/merge-when-green.sh',
    'scripts/why-lost.ts',
    'scripts/blind-records.ts',
    'scripts/dashboard-refresh/main.py',
    '.github/workflows/delete-branches.yml',
  ])('skips the browser for %s', (file) => {
    expect(full(file)).toBe('false\n');
  });

  it.each([
    'something-new.txt',
    'src/core/a.ts',
    'src/core/a.fixture.ts',
    'src/core/note.md',
    'content/core/guide.json',
    'public/audio/words/README.md',
    'welcome/a.md',
    'tests/e2e/a.spec.ts',
    'tests/e2e/a.test.ts',
    'tests/support/helper.ts',
    'scripts/changed-specs.sh',
    'scripts/browser-scope.sh',
    'scripts/draft-was-green.sh',
    'scripts/red-then-green.ts',
    '.github/workflows/ci.yml',
    'scripts/first-load.ts',
    'scripts/a-new-tool.ts',
    'scripts/why-lost.tsx',
    '.github/workflows/checkpoint.yml',
    'package-lock.json',
    'docs.ts',
    'docs/design/landing/copy.md',
    'docs/a b"é.md',
  ])('runs everything for %s', (file) => {
    pull(() => write(file, 'new'));
    expect(scope().stdout).toBe('true\n');
  });

  it('runs everything when one of the files reaches it', () => {
    expect(full('docs/a.md', 'src/b.ts')).toBe('true\n');
  });

  it('counts a deleted file, and a file moved into docs/', () => {
    pull(() => {
      mkdirSync(join(dir, 'docs'), { recursive: true });
      git('mv', 'src/old.ts', 'docs/old.ts');
    });
    expect(scope().stdout).toBe('true\n');
  });

  it('runs everything when nothing is listed, and fails when the list can’t be read', () => {
    expect(scope('HEAD').stdout).toBe('true\n');
    const failed = scope('0000000000000000000000000000000000000000');
    expect([failed.status === 0, failed.stdout]).toEqual([false, '']);
  });

  it('skips nothing that the app, the specs, the configs or the pages load', () => {
    const sources = globSync([
      'src/**/*.{ts,tsx,css}',
      'tests/e2e/**/*.{ts,html}',
      '*.config.ts',
      'index.html',
      'welcome/*.*',
    ]).filter((f) => !/\.test\.tsx?$/.test(f));
    expect(sources.length).toBeGreaterThan(100);
    expect(sources).toContain('index.html');
    expect(sources.flatMap((f) => skippedLoads(f, read(f)))).toEqual([]);
  });

  it('runs everything for each doc that a spec or a config names', () => {
    const named = globSync(['tests/e2e/**/*.ts', '*.config.ts']).flatMap((f) =>
      [...read(f).matchAll(/['"`]((?:docs\/|\.claude\/)[^'"`\n]*|[\w./-]+\.md)['"`]/g)].map(
        ([, path = '']) => path,
      ),
    );
    expect(named).toContain('docs/design/landing/copy.md');
    for (const path of named) {
      git('checkout', '-qB', 'named', 'dev');
      write(path, 'new');
      commit();
      expect([path, scope().stdout]).toEqual([path, 'true\n']);
    }
  });

  it('sees what a page loads by src and href', () => {
    const html = '<a href="/docs/a.md">a</a><script src="../scripts/x.sh"></script>';
    expect(skippedLoads('welcome/index.html', html)).toEqual([
      'welcome/index.html loads docs/a.md',
      'welcome/index.html loads scripts/x.sh',
    ]);
    const fine = '<script src="/src/main.tsx"></script><a href="https://x.test/a.md">x</a>';
    expect(skippedLoads('index.html', fine)).toEqual([]);
  });
});

describe('the scope steps of ci.yml', () => {
  const step = (job: string, event: string, base: string, part = '1 of 4') => {
    const out = join(dir, '.git', 'out');
    writeFileSync(out, '');
    const r = spawnSync('bash', ['-e', '-c', scopeStep(job)], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: event,
        GITHUB_BASE_REF: base,
        GITHUB_OUTPUT: out,
        GITHUB_STEP_SUMMARY: '',
        PART: part,
      },
    });
    return r.status === 0 ? read(out) : 'failed';
  };

  it('skips the browser only on a pull request into dev', () => {
    pull(() => write('docs/a.md'));
    expect(step('browser', 'pull_request', 'dev')).toBe('full=false\n');
    expect(step('browser', 'pull_request', 'main')).toBe('full=true\n');
    expect(step('browser', 'push', '')).toBe('full=true\n');
  });

  it('repeats no spec at a release or a checkpoint', () => {
    write('src/b.ts');
    commit();
    expect(step('browser', 'push', '', 'changed specs 1 of 2')).toBe('specs=\nfull=false\n');
    expect(step('races', 'push', '')).toBe('run=true\n');
  });

  it('repeats the specs a pull request into dev changed, and none into main', () => {
    pull(() => write('tests/e2e/a.spec.ts'));
    const specs = (base: string) => step('browser', 'pull_request', base, 'changed specs 3 of 3');
    expect(specs('dev')).toBe('specs=tests/e2e/a.spec.ts\nfull=true\n');
    expect(specs('main')).toBe('specs=\nfull=false\n');
  });

  it.each([
    ['supabase/x.sql', 'dev', 'run=true\n'],
    ['docs/a.md', 'dev', 'run=false\n'],
    // A release's full run is the run of everything (#1824).
    ['docs/a.md', 'main', 'run=true\n'],
  ])('runs the races of a pull request that changes %s into %s: %j', (file, base, out) => {
    pull(() => write(file));
    expect(step('races', 'pull_request', base)).toBe(out);
  });

  it('fails on a pull request whose merge commit isn’t there', () => {
    expect(step('browser', 'pull_request', 'dev')).toBe('failed');
  });
});

describe('the first page’s script limit (#1380)', () => {
  it('is measured by `check`, on every run that got to the tests, on the build the browser tests make', () => {
    const job = ci.slice(ci.indexOf('\n  check:\n'), ci.indexOf('\n  planted:\n'));
    expect(job).toContain(
      "- if: ${{ !cancelled() && steps.unit.outcome != 'skipped' }}\n" +
        '        run: npx vite build && node scripts/first-load.ts\n',
    );
    // The rest of `npm run build`, the browser tests’ command, writes no file.
    expect(read('package.json')).toContain('"build": "tsc -b && vite build"');
    const env = [...read('playwright.config.ts').matchAll(/(VITE_\w+): '([^']+)'/g)];
    expect(env).toHaveLength(2);
    for (const [, name, value] of env) expect(job).toContain(`\n          ${name}: ${value}\n`);
  });
});

describe('the checkpoint', () => {
  const yml = read('.github/workflows/checkpoint.yml');

  it('runs ci.yml after a merge into dev, and is never cancelled halfway', () => {
    expect(yml).toMatch(/^on:\n {2}push:\n {4}branches: \[dev\]$/m);
    expect(yml).toContain('cancel-in-progress: false');
    expect(yml).toContain('uses: ./.github/workflows/ci.yml');
    expect(ci).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
    // Every spec on the phone too, the accessibility checks among them.
    expect(ci).toContain("github.event_name != 'pull_request') && '1' || ''");
    expect(ci).toContain('TZ: Pacific/Kiritimati');
  });

  it('asks on a push and on a clock, and skips only on a “false” in so many words (#1824)', () => {
    expect(yml).toMatch(/^ {2}schedule:\n {4}- cron: '(?!0 |30 )\d+ \*\/3 \* \* \*'$/m);
    // Neither step of `due` can fail its job, so nothing of ci.yml is skipped over a failed one.
    const due = yml.slice(yml.indexOf('\n  due:\n'), yml.indexOf('\n  full:\n'));
    expect(due.match(/^ {8}continue-on-error: true\n {8}timeout-minutes: 2$/gm)).toHaveLength(2);
    // A script that fails after it printed “false” skips nothing: no line is written.
    const run = /run: (due=.*)$/m.exec(due)?.[1] ?? '';
    const written = (script: string) => {
      const work = mkdtempSync(join(tmpdir(), 'due-step-'));
      mkdirSync(join(work, 'scripts'));
      writeFileSync(join(work, 'scripts', 'checkpoint-due.sh'), script);
      const out = join(work, 'out');
      writeFileSync(out, '');
      spawnSync('bash', ['-e', '-c', run], {
        cwd: work,
        env: { ...process.env, GITHUB_OUTPUT: out },
      });
      const text = readFileSync(out, 'utf8');
      rmSync(work, { recursive: true, force: true });
      return text;
    };
    expect(written('echo false')).toBe('due=false\n');
    expect(written('echo false; exit 1')).toBe('');
    expect(yml).toContain('actions: read');
    const skip = "if: ${{ !cancelled() && needs.due.outputs.due != 'false' }}\n";
    expect(yml.split(skip)).toHaveLength(3);
    expect(yml).toContain('needs: [due, full]');
  });

  it.each([
    ['success', 0],
    ['failure', 1],
    ['cancelled', 1],
    ['skipped', 1],
  ])('gathers “%s” as exit %i', (RESULT, status) => {
    const run = yml.split('run: |\n')[1] ?? '';
    expect(run).toContain('RESULT');
    expect(spawnSync('bash', ['-e', '-c', run], { env: { RESULT } }).status).toBe(status);
  });
});

describe('the test of a merge, before it happens (#1236)', () => {
  const yml = read('.github/workflows/premerge.yml');

  it('runs ci.yml on a pushed merge only, and reads nothing but the code', () => {
    expect(yml).toMatch(/^on:\n {2}push:\n {4}branches: \['claude\/premerge-\*'\]$/m);
    expect(yml).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(yml).toContain('uses: ./.github/workflows/ci.yml\n    with:\n      unit-only: true');
    expect(yml).not.toContain('secrets');
  });

  it('leaves out every job but the unit, database and race tests', () => {
    const jobs = ci
      .slice(ci.indexOf('\njobs:\n'))
      .split(/^ {2}(?=[\w-]+:$)/m)
      .slice(1);
    const kept = jobs.filter((job) => !/^ {4}if: .*!inputs\.unit-only/m.test(job));
    expect(kept.map((job) => job.split(':')[0])).toEqual(['check', 'races']);
    // Nor the second run in a far time zone: the checkpoint's and a release's.
    expect(ci).toContain(
      "if: (github.event_name != 'pull_request' || github.base_ref == 'main') && !inputs.unit-only\n",
    );
  });
});
