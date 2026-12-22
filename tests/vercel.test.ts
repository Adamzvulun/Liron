import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import missing from '../api/missing.ts';

const vercel = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'vercel.json'), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
};

// A missing script must be a 404, not the front page: a tab left open across a release tells the
// two apart by it (#990).
it('answers a page’s address with the app, and a missing file or API with a 404', async () => {
  const goesTo = (path: string) =>
    vercel.rewrites.find((r) => new RegExp(`^${r.source}$`).test(path))?.destination;
  for (const path of ['/', '/signal-tower', '/house/a-friend'])
    expect(goesTo(path)).toBe('/index.html');
  expect(goesTo('/api/x')).toBeUndefined();
  expect(goesTo('/assets/x.js')).toBe('/api/missing');
  const miss = missing.fetch();
  expect(miss.status).toBe(404);
  // Kept, the miss would outlive a release that brings the file back.
  expect(miss.headers.get('Cache-Control')).toBe('no-store');
});
