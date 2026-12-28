// What a visit to the landing page costs a phone: 400 kB at most, pictures and fonts included,
// text gzipped. Summed from the disk: what the page and its two stylesheets name. Source files are
// bigger than built ones, so this errs high. A file that only a script asks for is not counted.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
/** A path as the page writes it: from the site's root, where `public/` is served too. */
const served = (path: string) =>
  existsSync(resolve(root, `public${path}`)) ? `public${path}` : path.slice(1);

const files = () => {
  const found = new Set(['welcome/index.html']);
  // Scripts and pictures. `/_vercel/` is the host's own, and the tab icons are `href`.
  for (const [, path = ''] of read('welcome/index.html').matchAll(/\ssrc="(\/(?!_vercel)[^"]+)"/g))
    found.add(served(path));
  for (const sheet of ['welcome/welcome.css', 'src/core/theme.css']) {
    found.add(sheet);
    // `latin-ext` is fetched only for letters the page has none of (its `unicode-range`).
    for (const [, url = ''] of read(sheet).matchAll(/url\('([^']+)'\)/g))
      if (!url.includes('latin-ext'))
        found.add(url.startsWith('.') ? resolve(root, dirname(sheet), url) : `node_modules/${url}`);
    for (const [, font, weight] of read(sheet).matchAll(
      /@import '@fontsource\/([\w-]+)\/(\d+)\.css'/g,
    ))
      found.add(`node_modules/@fontsource/${font}/files/${font}-latin-${weight}-normal.woff2`);
  }
  return [...found].map((file) => resolve(root, file));
};

describe('the landing page’s weight', () => {
  it('is 400 kB at most, pictures and fonts included', () => {
    const sizes = files().map((file) => {
      const body = readFileSync(file);
      return /\.(html|css|js|svg)$/.test(file) ? gzipSync(body).length : body.length;
    });
    const kb = Math.round(sizes.reduce((sum, size) => sum + size, 0) / 100) / 10;
    // The four pictures and four fonts alone are over this: less means a pattern missed them.
    expect(kb).toBeGreaterThan(300);
    expect(
      kb,
      files()
        .map(
          (file, i) => `${file.slice(root.length + 1)} ${Math.round((sizes[i] ?? 0) / 100) / 10}`,
        )
        .join(', '),
    ).toBeLessThanOrEqual(400);
  });
});
