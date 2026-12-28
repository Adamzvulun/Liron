// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { WHOLE_ON_PHONE } from '../playwright.config.ts';

// The browser tests a pull request into `dev` runs (playwright.config.ts): counted from
// Playwright's own listing, with CI's filters.
const root = join(import.meta.dirname, '..');
const dir = join(root, 'tests', 'e2e');

/** Computer and phone together. Only Adam raises it (#1810). */
const LIMIT = 1200;

type Run = { file: string; line: number; project: string; tags: string[] };
type Suite = {
  suites?: Suite[];
  specs?: { file: string; line: number; tags: string[]; tests: { projectName: string }[] }[];
};

/** Every entry listed counts: `@timing` runs in its own part, and a `test.skip` isn't known here. */
const runsIn = ({ suites = [], specs = [] }: Suite): Run[] => [
  ...suites.flatMap(runsIn),
  ...specs.flatMap(({ file, line, tags, tests }) =>
    tests.map((t) => ({ file, line, tags, project: t.projectName })),
  ),
];

const tooMany = (count: number) =>
  count <= LIMIT
    ? ''
    : `A pull request would run ${count} browser tests, over the limit of ${LIMIT}. ` +
      'Join the question to a test there is, make it a unit test, or take one out. ' +
      'Only Adam raises the number.';

// A `test.skip` of everything but the phone.
const OFF_PHONE =
  /test\.skip\([^;]*?(!\s*(isMobile|onPhone\(\)|phone\b)|project\.name\s*(!==\s*'phone'|===\s*'desktop'))/;

/**
 * The lines of the tests that skip off the phone: in the test, or in a `test.skip` or
 * `beforeEach` around it. It can't see a skip inside a helper, one that compares (“each size
 * on its own device”), or a phone branch of a test that runs on both (the computer runs the
 * other branch). A `.tap(` without a touch screen fails on the computer by itself.
 */
function phoneOnly(source: string, lines: Set<number>) {
  const file = ts.createSourceFile('a.spec.ts', source, ts.ScriptTarget.Latest, true);
  const found = new Set<number>();
  const visit = (node: ts.Node, around: string) => {
    if (ts.isBlock(node) || ts.isSourceFile(node))
      around += node.statements
        .map((s) => s.getText(file))
        .filter((s) => /^test\.(skip|beforeEach)\(/.test(s))
        .join('\n');
    if (ts.isCallExpression(node)) {
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
      if (lines.has(line) && OFF_PHONE.test(around + node.getText(file))) found.add(line);
    }
    ts.forEachChild(node, (child) => visit(child, around));
  };
  visit(file, '');
  return [...found];
}

/** What CI would run: `phoneAll` is '1' for a release and the checkpoint, '' into `dev`. */
function listing(phoneAll: '1' | '') {
  const out = execFileSync(
    process.execPath,
    ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=json'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      env: {
        ...process.env,
        CI: '1',
        PHONE_ALL: phoneAll,
        SAFARI: '',
        PLAYWRIGHT_JSON_OUTPUT_FILE: '',
      },
    },
  );
  return runsIn(JSON.parse(out) as Suite);
}

describe('the browser tests of a pull request', () => {
  let runs: Run[] = [];
  beforeAll(() => {
    runs = listing('');
  }, 60_000);

  const axe = (list: Run[]) => [
    ...new Set(list.filter((r) => r.file === 'accessibility.spec.ts').map((r) => r.project)),
  ];

  it('leave the accessibility checks to a release and the checkpoint, on both devices', () => {
    expect(axe(runs)).toEqual([]);
    expect(axe(listing('1')).sort()).toEqual(['desktop', 'phone']);
  }, 60_000);

  const on = (project: string) => runs.filter((r) => r.project === project);
  const key = (r: Run) => `${r.file}:${r.line}`;

  it('run on the phone the tagged tests and the files not judged yet, no others', () => {
    const whole = new Set<string>(WHOLE_ON_PHONE);
    const meant = on('desktop').filter(
      (r) => r.tags.includes('phone') || whole.has(r.file.replace(/\.spec\.ts$/, '')),
    );
    expect(on('phone').map(key).sort()).toEqual(meant.map(key).sort());
    expect(meant.length).toBeGreaterThan(0);
  });

  it('leave no test that skips off the phone without a run there', () => {
    const phone = new Set(on('phone').map(key));
    const lost = [...new Set(on('desktop').map((r) => r.file))].flatMap((file) => {
      const lines = new Set(
        on('desktop')
          .filter((r) => r.file === file && !phone.has(key(r)))
          .map((r) => r.line),
      );
      return phoneOnly(readFileSync(join(dir, file), 'utf8'), lines).map((l) => `${file}:${l}`);
    });
    expect(lost, 'tag each `{ tag: ‘@phone’ }`, or it never runs on a pull request').toEqual([]);
  });

  it(`are ${LIMIT} at most`, () => {
    expect(tooMany(runs.length)).toBe('');
  });

  it('name only files that exist as not judged', () => {
    const specs = readdirSync(dir);
    expect(WHOLE_ON_PHONE.filter((name) => !specs.includes(`${name}.spec.ts`))).toEqual([]);
  });
});

describe('the checks themselves', () => {
  const fake = (count: number): Suite => ({
    suites: [
      {
        specs: Array.from({ length: count }, (_, line) => ({
          file: 'a.spec.ts',
          line,
          tags: [],
          tests: [{ projectName: 'desktop' }],
        })),
      },
    ],
  });

  it('pass 1,200 runs and fail 1,201, saying what to do', () => {
    expect(tooMany(runsIn(fake(1200)).length)).toBe('');
    expect(tooMany(runsIn(fake(1201)).length)).toMatch(
      /1201 .* limit of 1200\. Join .* unit test, or take one out\. Only Adam raises/,
    );
  });

  it.each([
    "test('a', async () => { test.skip(!isMobile, 'a finger'); });",
    "test('a', async () => { test.skip(!onPhone(), 'a finger'); });",
    "test('a', async () => { test.skip(info.project.name !== 'phone', 'a finger'); });",
    "test('a', async () => { test.skip(info.project.name === 'desktop', 'a finger'); });",
    "test('a', async () => { test.skip(size === 1 && !onPhone(), 'small'); });",
    "test.describe('d', () => { test.skip(({ isMobile }) => !isMobile);\ntest('a', f); });",
    "test.describe('d', () => { test.beforeEach(() => test.skip(!onPhone()));\ntest('a', f); });",
  ])('see a phone-only test: %s', (source) => {
    const line = source.split('\n').findIndex((l) => l.includes("test('a'")) + 1;
    expect(phoneOnly(source, new Set([line]))).toEqual([line]);
  });

  it.each([
    "test('a', async () => { test.skip(isMobile, 'no keyboard on the phone'); });",
    "test('a', async () => { test.skip(onPhone(), 'a mouse'); });",
    "test('a', async () => { test.skip(info.project.name !== 'desktop', 'sets its own size'); });",
    "test('a', async ({ page }) => { await page.setViewportSize({ width: 320, height: 640 }); });",
    "test('b', () => { test.skip(!isMobile); });\ntest('a', f);",
    "test('a', async () => { test.skip(isMobile !== name.includes('phone')); });",
  ])('leave alone: %s', (source) => {
    const line = source.split('\n').findIndex((l) => l.includes("test('a'")) + 1;
    expect(phoneOnly(source, new Set([line]))).toEqual([]);
  });
});
