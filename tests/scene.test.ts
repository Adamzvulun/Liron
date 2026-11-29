import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'welcome', 'scene');
const files = readdirSync(dir).filter((f) => f.endsWith('.svg'));

describe('the landing page scene art', () => {
  it('has the layers the CSS names', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'sky-dusk.svg',
        'sky-night.svg',
        'skyline.svg',
        'street.svg',
        'stars.svg',
      ]),
    );
  });
  it('weighs 60 kB or less in all', () => {
    const total = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
    expect(total).toBeLessThanOrEqual(60 * 1024);
  });
  it('has no <style> and no style="" (the CSP allows neither)', () => {
    for (const f of files)
      expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/<style|style=/);
  });
  it('wraps every transition and animation in no-preference', () => {
    const css = readFileSync(join(dir, '..', 'scene.css'), 'utf8');
    const outside = css.replace(
      /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*\n\}\n?$/,
      '',
    );
    expect(outside).not.toMatch(/transition|animation/);
  });
});
