// Names one temp folder a test run for the prepared database (database.ts) and removes it when the
// run ends. The first database test makes it, so a run without one leaves nothing, however it stops
// (Stryker's never reach a teardown).
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

export default function setup(project: TestProject) {
  const folder = join(tmpdir(), `waymark-db-${randomUUID()}`);
  project.provide('databaseFolder', folder);
  const remove = () => rmSync(folder, { recursive: true, force: true });
  // Watch mode is often stopped without a teardown; the exit still comes.
  process.once('exit', remove);
  return remove;
}
