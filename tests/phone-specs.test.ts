// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';

// The browser tests a pull request into `dev` runs (playwright.config.ts): counted from
// Playwright's own listing, with CI's filters.
const root = join(import.meta.dirname, '..');
const dir = join(root, 'tests', 'e2e');

/** Computer and phone together. Only Adam raises it (#1810). */
const LIMIT = 1200;

type Run = { file: string; line: number; title: string; project: string; tags: string[] };
type Suite = {
  suites?: Suite[];
  specs?: {
    file: string;
    line: number;
    title: string;
    tags: string[];
    tests: { projectName: string }[];
  }[];
};

/** Every entry listed counts: `@timing` runs in its own part, and a `test.skip` isn't known here. */
const runsIn = ({ suites = [], specs = [] }: Suite): Run[] => [
  ...suites.flatMap(runsIn),
  ...specs.flatMap(({ file, line, title, tags, tests }) =>
    tests.map((t) => ({ file, line, title, tags, project: t.projectName })),
  ),
];

const tooMany = (count: number) =>
  count <= LIMIT
    ? ''
    : `A pull request would run ${count} browser tests, over the limit of ${LIMIT}. ` +
      'Join the question to a test there is, make it a unit test, or take out one that is in ' +
      'none of the five groups (docs/process/CI.md); when every one is in a group, ask Adam. ' +
      'Only Adam raises the number.';

// A `test.skip`, or an early `return`, for everything but the phone.
const NOT_PHONE = String.raw`(!\s*(isMobile|hasTouch|onPhone\(\)|phone\b)|project\.name\s*(!==\s*'phone'|===\s*'desktop'))`;
const OFF_PHONE = new RegExp(
  String.raw`test\.skip\([^;]*?${NOT_PHONE}|if\s*\([^;{]*?${NOT_PHONE}[^;{]*?\)\s*\{?\s*return\b`,
);

/**
 * The lines of the tests that skip off the phone: in the test, or in a `test.skip` or
 * `beforeEach` around it. It can't see a skip inside a helper, one written `!(isMobile && …)`,
 * one that compares (“each size on its own device”), or a phone branch of a test that runs on
 * both (`if (isMobile) …`, a ternary): the computer runs another branch, or none of it. A
 * `.tap(` without a touch screen fails on the computer by itself.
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

// By title too: the tests of one loop share a line.
const key = (r: Run) => `${r.file}:${r.line} ${r.title}`;

/** `file:line` of each phone-only test that has a computer run and none on the phone. */
function lostOnPhone(runs: Run[], read: (file: string) => string) {
  const phone = new Set(runs.filter((r) => r.project === 'phone').map(key));
  const missing = runs.filter((r) => r.project === 'desktop' && !phone.has(key(r)));
  return [...new Set(missing.map((r) => r.file))].flatMap((file) => {
    const lines = new Set(missing.filter((r) => r.file === file).map((r) => r.line));
    return phoneOnly(read(file), lines).map((l) => `${file}:${l}`);
  });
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

  it('run on the phone the tagged tests, no others', () => {
    const meant = on('desktop').filter((r) => r.tags.includes('phone'));
    expect(on('phone').map(key).sort()).toEqual(meant.map(key).sort());
    expect(meant.length).toBeGreaterThan(0);
  });

  it('leave no test that skips off the phone without a run there', () => {
    const lost = lostOnPhone(runs, (file) => readFileSync(join(dir, file), 'utf8'));
    expect(lost, 'tag each `{ tag: ‘@phone’ }`, or it never runs on a pull request').toEqual([]);
  });

  it(`are ${LIMIT} at most`, () => {
    expect(tooMany(runs.length)).toBe('');
  });
});

describe('the checks themselves', () => {
  const fake = (count: number): Suite => ({
    suites: [
      {
        specs: Array.from({ length: count }, (_, line) => ({
          file: 'a.spec.ts',
          line,
          title: 'a',
          tags: [],
          tests: [{ projectName: 'desktop' }],
        })),
      },
    ],
  });

  it('pass 1,200 runs and fail 1,201, saying what to do', () => {
    expect(tooMany(runsIn(fake(1200)).length)).toBe('');
    expect(tooMany(runsIn(fake(1201)).length)).toMatch(
      /1201 .* limit of 1200\. Join .* none of the five groups .* ask Adam\. Only Adam raises/,
    );
  });

  it('see a phone-only test whose loop sibling is tagged', () => {
    const run = (title: string, project: string) => ({
      file: 'a.spec.ts',
      line: 1,
      title,
      project,
      tags: [],
    });
    const runs = [run('one', 'desktop'), run('two', 'desktop'), run('one', 'phone')];
    const source = "test(name, async () => { test.skip(!isMobile, 'a finger'); });";
    expect(lostOnPhone(runs, () => source)).toEqual(['a.spec.ts:1']);
  });

  it.each([
    "test('a', async () => { test.skip(!hasTouch, 'a finger'); });",
    "test('a', async () => { if (!isMobile) return; });",
    "test('a', async () => { if (!isMobile) { return; } });",
    "test('a', async () => { if (info.project.name !== 'phone') return; });",
    "test('a', async () => { if (info.project.name === 'desktop') return; });",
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
    "test('a', async () => { if (info.project.name === 'phone') return; });",
    "test('a', async () => { test.skip(info.project.name !== 'desktop', 'sets its own size'); });",
    "test('a', async ({ page }) => { await page.setViewportSize({ width: 320, height: 640 }); });",
    "test('b', () => { test.skip(!isMobile); });\ntest('a', f);",
    "test('a', async () => { test.skip(isMobile !== name.includes('phone')); });",
  ])('leave alone: %s', (source) => {
    const line = source.split('\n').findIndex((l) => l.includes("test('a'")) + 1;
    expect(phoneOnly(source, new Set([line]))).toEqual([]);
  });
});
