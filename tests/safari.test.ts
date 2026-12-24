// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The run on Safari's engine (#981, safari.yml).

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const config = async (SAFARI: string) => {
  vi.stubEnv('SAFARI', SAFARI);
  return (await import('../playwright.config.ts')).default;
};

describe('the projects', () => {
  it('are desktop and phone on Chromium without SAFARI', async () => {
    const { projects, use } = await config('');
    expect(projects?.map((p) => [p.name, p.use?.defaultBrowserType])).toEqual([
      ['desktop', 'chromium'],
      ['phone', 'chromium'],
    ]);
    expect(projects?.map((p) => ({ ...use, ...p.use }).launchOptions?.args)).toEqual([
      ['--disable-best-effort-tasks'],
      ['--disable-best-effort-tasks'],
    ]);
  });

  it('are one iPhone on WebKit, without Chromium’s switch, with SAFARI=1', async () => {
    const { projects, use } = await config('1');
    expect(projects?.map((p) => [p.name, p.use?.defaultBrowserType])).toEqual([
      ['phone', 'webkit'],
    ]);
    const merged = { ...use, ...projects?.[0]?.use };
    expect(merged.userAgent).toContain('iPhone');
    expect(merged.launchOptions).toEqual({});
    expect(projects?.[0]?.testMatch).toBeUndefined();
  });
});

describe('the workflow', () => {
  const file = '.github/workflows/safari.yml';
  const yml = existsSync(file) ? readFileSync(file, 'utf8') : '';

  it('starts by itself only on a branch named for it', () => {
    expect(yml).toMatch(/^ {2}push:\n {4}branches: \['claude\/safari-\*'\]\n {4}paths: /m);
    expect(yml).not.toContain('branches-ignore');
  });

  it('runs the tests CI keeps for a release, the accessibility checks among them', () => {
    expect(yml).toMatch(/^ {10}PHONE_ALL: '1'$/m);
    expect(yml).not.toContain('--retries');
  });
});

describe('the summary of a run', () => {
  let dir = '';
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'safari-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const test = (status: string, expectedStatus = 'passed', message?: string) => ({
    status,
    expectedStatus,
    results: message ? [{ error: { message } }] : [],
  });
  const spec = (title: string, ...tests: object[]) => ({
    title,
    file: 'a.spec.ts',
    line: 3,
    tests,
  });
  const run = (specs: object[] | undefined, errors: object[] = []) => {
    const file = join(dir, 'report.json');
    const suites = [{ title: 'a.spec.ts', suites: [{ title: 'a group', specs }] }];
    if (specs) writeFileSync(file, JSON.stringify({ suites, errors }));
    const summary = join(dir, 'summary.md');
    const r = spawnSync('node', ['scripts/safari-summary.ts', file], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
    });
    return {
      status: r.status,
      log: r.stdout,
      summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
    };
  };

  it('counts and names the failures, and stays green', () => {
    const out = run([
      spec('works', test('expected')),
      spec('breaks', test('unexpected', 'passed', '\u001b[31mError: no\u001b[39m\n  at x')),
      spec('is skipped', test('skipped', 'skipped')),
      spec('was cut off', test('skipped')),
    ]);
    expect(out.status).toBe(0);
    const counts = '1 passed, 1 failed, 1 skipped, 1 did not run';
    const name = 'a.spec.ts:3 › a group › breaks (Error: no)';
    const warning = '::warning::The run was cut short: 1 tests did not run.';
    expect(out.log).toBe(`Safari's engine: ${counts}\nFAILED ${name}\n${warning}\n`);
    expect(out.summary).toContain(counts);
    expect(out.summary).toContain('a group › breaks');
  });

  it.each([
    ['there is no report', undefined, 'No test report'],
    ['no test ran', [], 'No test passed'],
    ['no test passed', [spec('breaks', test('unexpected'))], 'No test passed'],
  ])('is red when %s', (_, specs, said) => {
    const out = run(specs);
    expect(out.log).toContain(said);
    expect(out.status).toBe(1);
  });

  it('keeps untrusted names and messages harmless', () => {
    const bad = 'a\n::error::x ##[y] <b>';
    const message = 'boom ##[y] <b>';
    const out = run(
      [spec('works', test('expected')), spec(bad, test('unexpected', 'passed', message))],
      [{ message }],
    );
    expect(out.log).toContain('FAILED a.spec.ts:3');
    expect(out.log).not.toMatch(/^::error::x|##\[/m);
    expect(out.summary).toContain('- ERROR boom');
    expect(out.summary).not.toMatch(/##\[|<b>/);
  });

  it('shows what went wrong outside the tests', () => {
    const out = run([spec('works', test('expected'))], [{ message: 'Timed out\nmore' }]);
    expect(out.log).toContain('ERROR Timed out\n');
    expect(out.status).toBe(0);
  });
});
