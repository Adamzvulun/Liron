import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The roof's picture (#1027) has not fallen behind its script (as tests/corner-pictures.test.ts
// holds the room's).
const art = join(import.meta.dirname, '../art');
const pictures = join(import.meta.dirname, '../src/assets/corner');

describe("the roof's picture (#1027)", () => {
  it('is there, drawn from the scripts as they are', () => {
    const file = join(pictures, 'roof.json');
    expect(existsSync(file), file).toBe(true);
    const listing = JSON.parse(readFileSync(file, 'utf8')) as { picture?: string; hash?: string };
    expect(existsSync(join(pictures, listing.picture ?? 'none'))).toBe(true);
    const hash = createHash('sha256');
    for (const name of ['ink.py', 'toon.py', 'corner/roof.py'])
      hash
        .update(`${name}\0`)
        .update(readFileSync(join(art, name)))
        .update('\0');
    expect(listing.hash, 'redraw it: art/corner/roof.py (art/README.md)').toBe(hash.digest('hex'));
  });
});
