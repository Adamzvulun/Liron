import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import sources from '../src/assets/guide/sources.json';

// The Guidebook's pictures are cut from finished ones (art/guidebook/crop.py): redraw a place or
// the letterbox, or change a box in the script, and the crops have to be cut again (#976).
const assets = join(import.meta.dirname, '../src/assets');

describe('the Guidebook’s pictures (#976)', () => {
  it('are cut from the pictures and by the script as they are now', () => {
    const behind = Object.entries(sources).filter(
      ([, { source, sha256 }]) =>
        createHash('sha256')
          .update(readFileSync(join(assets, source)))
          .digest('hex') !== sha256,
    );
    expect(Object.keys(sources)).toContain('caravanserai');
    expect(Object.keys(sources)).toContain('crop.py');
    expect(behind.map(([name]) => `${name}: run art/guidebook/crop.py`)).toEqual([]);
  });
});
