import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A script with a `#!` line is meant to be run by its path, which git's mode decides. One without
// is only sourced.
it('every shell script with a shebang is executable in git', () => {
  const files = execFileSync('git', ['ls-files', '-s', '--', 'scripts', '.claude'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((line) => line.endsWith('.sh'))
    .map((line) => ({ mode: line.slice(0, 6), path: line.slice(line.indexOf('\t') + 1) }));
  expect(files.length).toBeGreaterThan(0);
  const refused = files.filter(
    (f) => f.mode !== '100755' && readFileSync(f.path, 'utf8').startsWith('#!'),
  );
  expect(refused.map((f) => f.path)).toEqual([]);
});
