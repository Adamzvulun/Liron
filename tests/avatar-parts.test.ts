import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import average from '../src/core/avatar/parts/average.json';
import broad from '../src/core/avatar/parts/broad.json';
import head from '../src/core/avatar/parts/head.json';
import index from '../src/core/avatar/parts/index.json';
import pole from '../src/core/avatar/parts/pole.json';
import slim from '../src/core/avatar/parts/slim.json';
import { BEARDS, BUILDS, FACES, HAIRS } from '../src/core/avatar/looks';

// The people as parts (#1019): art/people/parts.py writes them, and nothing may fall behind it.
const art = join(import.meta.dirname, '../art');
const bodies = { slim, average, broad };

/** As `scripts_hash` in art/people/parts.py. */
function scriptsHash() {
  const hash = createHash('sha256');
  const scripts = readdirSync(join(art, 'people'))
    .filter((f) => f.endsWith('.py'))
    .sort()
    .map((f) => join('people', f));
  for (const file of [...scripts, 'toon.py'])
    hash
      .update(`${file.replace(/^people./, '')}\0`)
      .update(readFileSync(join(art, file)))
      .update('\0');
  return hash.digest('hex');
}

interface Shape {
  place: string;
  light: number;
  d: string;
}
/** Every list of shapes in a file, with where it sits. A shape is what has an outline. */
function lists(data: unknown, path: string): [string, Shape[]][] {
  if (Array.isArray(data))
    return data.length && typeof data[0] === 'object' ? [[path, data as Shape[]]] : [];
  if (typeof data !== 'object' || !data) return [];
  return Object.entries(data).flatMap(([k, v]) => lists(v, `${path}.${k}`));
}

/** Both views of an option are there and draw something. */
function bothViews(option: { front: unknown; back: unknown } | undefined, name: string) {
  for (const view of ['front', 'back'] as const) {
    const found = lists(option?.[view], name);
    expect(found.length, `${name} ${view}`).toBeGreaterThan(0);
  }
}

describe("the people's parts (#1019)", () => {
  it('were written by the scripts as they are', () => {
    expect(index.hash, 'run art/people/parts.py (art/README.md)').toBe(scriptsHash());
  });

  it.each(BUILDS.map((b) => b.id))('%s has every limb in both views, sits and holds', (id) => {
    const body = bodies[id];
    bothViews(body.body, 'body');
    for (const part of ['legL', 'legR', 'armL', 'armR'] as const) {
      bothViews({ front: body[part].front.shapes, back: body[part].back.shapes }, part);
      expect(body[part].front.turn).toHaveLength(2);
      expect(body[part].back.turn).toHaveLength(2);
    }
    expect(body.sit.legL.length).toBeGreaterThan(0);
    expect(body.sit.legR.length).toBeGreaterThan(0);
    expect(pole[id].pole.length).toBeGreaterThan(0);
    expect(pole[id].armL.shapes.length).toBeGreaterThan(0);
  });

  it('has every face, hair and headscarf in both views', () => {
    bothViews(head.skull, 'skull');
    bothViews(head.scarf, 'scarf');
    expect(Object.keys(head.faces)).toEqual(FACES.map((f) => f.id));
    // A face is not seen from behind.
    for (const { id } of FACES) expect(head.faces[id].front.length, id).toBeGreaterThan(0);
    expect(Object.keys(head.hairs)).toEqual(HAIRS.map((h) => h.id));
    for (const { id } of HAIRS) bothViews(head.hairs[id], id);
  });

  it('has every beard, seen from the front', () => {
    const worn = BEARDS.map((b) => b.id).filter((id) => id !== 'none');
    expect(Object.keys(head.beards)).toEqual(worn);
    for (const id of worn) expect(head.beards[id].front.length, id).toBeGreaterThan(0);
  });

  const all = Object.entries({ ...bodies, head, pole }).flatMap(([name, data]) =>
    lists(data, name),
  );

  it('names a color place and a strength of light that exist, on every shape', () => {
    const wrong = all.flatMap(([path, shapes]) =>
      shapes
        .filter((s) => !(s.place in index.places) || !(s.light in index.lights) || !s.d)
        .map((s) => `${path}: ${s.place} ${s.light}`),
    );
    expect(all.flatMap(([, shapes]) => shapes).length).toBeGreaterThan(500);
    expect(wrong).toEqual([]);
  });
});
