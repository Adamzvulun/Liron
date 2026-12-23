import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// A spec's own launchOptions replace the config's, and the switch with them (#1174).
test('every launch of the browser tests turns best-effort tasks off', () => {
  const specs = readdirSync('tests/e2e', { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `tests/e2e/${name}`)
    .filter((path) => /launchOptions|\.launch\(/.test(readFileSync(path, 'utf8')));
  const without = ['playwright.config.ts', ...specs].filter(
    (path) => !readFileSync(path, 'utf8').includes("'--disable-best-effort-tasks'"),
  );
  expect(without).toEqual([]);
});
