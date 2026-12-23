// The seed and size of the random-case tests (*.random.test.ts; docs/process/CI.md). A fixed seed,
// so a pull request runs the same cases every time; the weekly run passes another.
import fc from 'fast-check';
import { assert, TestRunner } from 'vitest';

const { env } = (globalThis as unknown as { process: { env: Record<string, string | undefined> } })
  .process;

// fast-check otherwise keeps every array near its shortest (2 * minLength + 10), whatever its
// maxLength says: a streak would never pass 10 days.
fc.configureGlobal({ defaultSizeToMaxWhenMaxSpecified: true });

/** One failing case run again, by the path it printed: nothing else is expected to be reached. */
export const replaying = Boolean(env.RANDOM_PATH);

/** fast-check's settings for a property that runs `numRuns` cases on a pull request. */
function cases(numRuns: number) {
  return {
    seed: Number(env.RANDOM_SEED || 1090),
    // RANDOM_RUNS multiplies every property's own number.
    numRuns: numRuns * Number(env.RANDOM_RUNS || 1),
    // Printed with a failure: goes straight to the failing case.
    path: env.RANDOM_PATH,
  };
}

/** A test's time limit: longer when the runs are multiplied. */
export const caseTimeout = 120_000 * Number(env.RANDOM_RUNS || 1);

/**
 * fc.assert, but a failed `expect` stays a failed assertion: fc.assert hides it in a plain Error,
 * which the red-then-green check doesn't count (docs/process/CI.md). Any other error stays one.
 */
export async function check<T>(property: fc.IRawProperty<T>, numRuns: number) {
  const run = await fc.check(property, cases(numRuns));
  // What ran, in the test's `meta`: CI's summary adds it up (scripts/proof-summary.ts).
  const meta = TestRunner.getCurrentTest()?.meta as { cases?: number; seed?: number } | undefined;
  if (meta) Object.assign(meta, { cases: (meta.cases ?? 0) + run.numRuns, seed: run.seed });
  if (!run.failed) return;
  const cause = run.errorInstance as Error | null;
  const report = `${fc.defaultReportMessage(run)}`;
  if (cause?.name !== 'AssertionError') throw new Error(report, { cause });
  try {
    assert.fail(report);
  } catch (failure) {
    throw Object.assign(failure as Error, { cause });
  }
}
