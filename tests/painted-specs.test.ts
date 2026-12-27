import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAINTED_SPECS } from './e2e/painted.ts';

// The other specs don't paint the opening drawing (e2e/fixtures.ts), so one that is about it, or
// that takes timings, must not be among them.
const dir = join(import.meta.dirname, 'e2e');
const specs = readdirSync(dir)
  .filter((f) => f.endsWith('.spec.ts'))
  .map((f) => ({ name: f.replace(/\.spec\.ts$/, ''), text: readFileSync(join(dir, f), 'utf8') }));
const ABOUT =
  /\.opening(?![\w-])|opening__|waymark:opened|(data-|dataset\.)(opening|leaving|fading)|@timing/;
const unpainted = (list: typeof specs) =>
  list.filter((s) => ABOUT.test(s.text) && !PAINTED_SPECS.includes(s.name)).map((s) => s.name);

describe('the specs that paint the opening drawing', () => {
  it('are these, and each exists', () => {
    expect(PAINTED_SPECS).toEqual([
      'city-speed',
      'far-station',
      'first-page',
      'first-page-short',
      'forty-winters',
      'invite',
      'journey',
      'lamp-signal',
      'load-budget',
      'login',
      'opening',
      'opening-links',
      'opening-square',
      'opening-troubles',
      'smoke',
      'welcome',
    ]);
    expect(PAINTED_SPECS.filter((name) => !specs.some((s) => s.name === name))).toEqual([]);
  });

  it('include every spec about the drawing or with a timing', () => {
    expect(unpainted(specs)).toEqual([]);
  });

  it('would miss a new one', () => {
    for (const text of [
      "page.locator('.opening')",
      "page.locator('.opening__board')",
      "localStorage.getItem('waymark:opened')",
      "locator('html[data-opening]')",
      "toHaveAttribute('data-leaving', '')",
      'el.dataset.fading',
      "{ tag: '@timing' }",
    ])
      expect(unpainted([{ name: 'made-up', text }]), text).toEqual(['made-up']);
    expect(unpainted([{ name: 'made-up', text: "locator('.room-panel--opening')" }])).toEqual([]);
  });

  // opening.spec.ts alone sets it by hand, to test that very thing.
  it('are not switched off from inside', () => {
    const set = specs.filter((s) => /paintOpening/.test(s.text)).map((s) => s.name);
    expect(set).toEqual(['opening']);
  });
});
