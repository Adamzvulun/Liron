// The tests planted bugs run against (scripts/planted-bugs.sh): the rule files' tests. Any test in the list may
// catch a bug in any listed file.
// Not Stryker's `testFiles` option: with it, a bug planted in a constant is switched on only after
// the file has loaded and always "survives" (stryker.config.json, 10.1.1).
import { defineConfig } from 'vitest/config';
import base from './vite.config.ts';

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/core/progress/{economy,combo}.test.ts',
      'src/core/srs/*.test.ts',
      'src/core/player/{chests,quests,market,ledger}.test.ts',
    ],
  },
});
