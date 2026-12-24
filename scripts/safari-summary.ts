// What the run on Safari's engine found (safari.yml, docs/process/CI.md), from Playwright's JSON
// report: `node scripts/safari-summary.ts REPORT`. Failed tests don't turn the job red; a run that
// found nothing out does (no report, or no test passed: the browser never worked).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { markdown, oneLine } from './untrusted.ts';

type Test = {
  status: 'expected' | 'unexpected' | 'flaky' | 'skipped';
  expectedStatus: string;
  results: { error?: { message?: string } }[];
};
type Suite = {
  title: string;
  specs?: { title: string; file: string; line: number; tests: Test[] }[];
  suites?: Suite[];
};
type Report = { suites: Suite[]; errors: { message?: string }[] };

const first = (message = '') => oneLine(stripVTControlCharacters(message).split('\n')[0] ?? '');

const file = String(process.argv[2]);
if (!existsSync(file)) {
  console.log('::error::No test report: the run on Safari’s engine did not finish.');
  process.exit(1);
}
const report = JSON.parse(readFileSync(file, 'utf8')) as Report;

let passed = 0;
let skipped = 0;
let notRun = 0;
const failed: string[] = [];
const walk = (suite: Suite, path: string[]) => {
  for (const spec of suite.specs ?? [])
    for (const test of spec.tests) {
      if (test.status === 'skipped') {
        // Not meant to be skipped: the run was stopped before it (--global-timeout).
        if (test.expectedStatus === 'skipped') skipped++;
        else notRun++;
      } else if (test.status === 'expected') passed++;
      else {
        const error = test.results.find((r) => r.error)?.error?.message;
        const name = [`${spec.file}:${spec.line}`, ...path, spec.title].join(' › ');
        failed.push(oneLine(name) + (error ? ` (${first(error)})` : ''));
      }
    }
  for (const inner of suite.suites ?? []) walk(inner, [...path, inner.title]);
};
// The top suites are the files, already in the name.
for (const suite of report.suites) walk(suite, []);

const counts = `${passed} passed, ${failed.length} failed, ${skipped} skipped, ${notRun} did not run`;
const errors = report.errors.map((e) => first(e.message));
console.log(`Safari's engine: ${counts}`);
for (const line of failed) console.log(`FAILED ${line}`);
for (const line of errors) console.log(`ERROR ${line}`);
if (notRun) console.log(`::warning::The run was cut short: ${notRun} tests did not run.`);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `## Safari’s engine: ${counts}`,
      '',
      ...failed.map((l) => `- FAILED ${markdown(l)}`),
      ...errors.map((l) => `- ERROR ${markdown(l)}`),
      '',
    ].join('\n'),
  );
if (!passed) {
  console.log('::error::No test passed, so this run says nothing about the app.');
  process.exit(1);
}
