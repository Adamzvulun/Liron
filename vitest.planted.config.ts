// The tests planted bugs run against: scripts/planted-bugs.sh names them, file by file, in
// PLANTED_TESTS.
// Not Stryker's `testFiles` option: with it, a bug planted in a constant is switched on only after
// the file has loaded and always "survives" (stryker.config.json, 10.1.1).
import { defineConfig } from 'vitest/config';
import base from './vite.config.ts';

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: (process.env.PLANTED_TESTS ?? '').split(' ').filter(Boolean),
  },
});
