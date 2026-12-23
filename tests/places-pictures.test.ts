import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';

// The answer to a picture that falls behind its script (ADR 0071): art/draw.py writes each place's
// hash of the scripts, and it must still be theirs.
const art = join(import.meta.dirname, '../art');
const pictures = join(import.meta.dirname, '../src/assets/places');

/** As `scripts_hash` in art/draw.py. */
function scriptsHash() {
  const hash = createHash('sha256');
  for (const name of readdirSync(art)
    .filter((f) => f.endsWith('.py'))
    .sort())
    hash
      .update(`${name}\0`)
      .update(readFileSync(join(art, name)))
      .update('\0');
  return hash.digest('hex');
}

describe("the places' pictures (#1036)", () => {
  it('lists some', () => {
    expect(Object.keys(places)).toContain('court');
  });

  it('has both cut-outs of the courtyard at both sizes', () => {
    expect(
      places.court.pictures.map((p) => Object.keys('cutouts' in p ? p.cutouts : {}).sort()),
    ).toEqual([
      ['milestone', 'open'],
      ['milestone', 'open'],
    ]);
  });

  it.each(Object.entries(places))('%s has its files', (_, place) => {
    expect(place.pictures.length).toBeGreaterThan(0);
    const files = place.pictures.flatMap((p) => [
      p,
      ...Object.values('cutouts' in p ? p.cutouts : {}),
    ]);
    for (const { file } of files) expect(existsSync(join(pictures, file)), file).toBe(true);
  });

  it.each(Object.entries(places))('%s was drawn from the scripts as they are', (id, place) => {
    expect(place.hash, `redraw it: art/draw.py ${id} (art/README.md)`).toBe(scriptsHash());
  });
});
