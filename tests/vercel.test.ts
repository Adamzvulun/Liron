import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const vercel = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'vercel.json'), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
};

// A missing script must be a 404, not the front page: a tab left open across a release tells the
// two apart by it (#990).
it('answers a page’s address with the app, and a missing file or API with a 404', () => {
  const toApp = (path: string) =>
    vercel.rewrites.some((r) => new RegExp(`^${r.source}$`).test(path));
  for (const path of ['/', '/signal-tower', '/house/a-friend']) expect(toApp(path)).toBe(true);
  for (const path of ['/assets/x.js', '/api/x']) expect(toApp(path)).toBe(false);
});
