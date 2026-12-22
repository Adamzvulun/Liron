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
    'scripts/red-then-green.ts',
    '.github/workflows/ci.yml',
    'package-lock.json',
    'docs.ts',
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

  it('skips nothing that the app, the specs or the configs import', () => {
    const skipped: string[] = [];
    const sources = globSync([
      'src/**/*.{ts,tsx,css}',
      'tests/e2e/**/*.ts',
      '*.config.ts',
      'welcome/*.*',
    ]).filter((f) => !/\.test\.tsx?$/.test(f));
    expect(sources.length).toBeGreaterThan(100);
    for (const file of sources)
      for (const [, path = ''] of read(file).matchAll(
        /(?:from |import\(|import |url\()['"](\.\.?\/[^'"?]+)/g,
      )) {
        const target = relative('.', resolve(dirname(file), path));
        if (/^(docs|\.claude|supabase)\/|\.md$|\.sh$|\.test(\.tsx?)?$/.test(target))
          skipped.push(`${file} imports ${target}`);
      }
    expect(skipped).toEqual([]);
  });
});

describe('the scope steps of ci.yml', () => {
  const step = (job: string, event: string, base: string, part = '1 of 3') => {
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
    expect(step('browser', 'push', '', 'changed specs')).toBe('specs=\nfull=false\n');
    expect(step('races', 'push', '')).toBe('run=true\n');
  });

  it('fails on a pull request whose merge commit isn’t there', () => {
    expect(step('browser', 'pull_request', 'dev')).toBe('failed');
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
    expect(ci).toContain("github.event_name == 'push') && '1' || ''");
    expect(ci).toContain('TZ: Pacific/Kiritimati');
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
