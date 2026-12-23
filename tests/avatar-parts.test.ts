import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import average from '../src/core/avatar/parts/average.json';
import broad from '../src/core/avatar/parts/broad.json';
import head from '../src/core/avatar/parts/head.json';
import index from '../src/core/avatar/parts/index.json';
import pole from '../src/core/avatar/parts/pole.json';
import slim from '../src/core/avatar/parts/slim.json';
import { BEARDS, BUILDS, FACES, GEAR, HAIRS } from '../src/core/avatar/looks';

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
    expect(body.sit.move).toHaveLength(2);
    expect(pole[id].pole.length).toBeGreaterThan(0);
    expect(pole[id].armL.shapes.length).toBeGreaterThan(0);
  });

  it('has every face, hair and headscarf in both views', () => {
    expect(head.turn.front).toHaveLength(2);
    expect(head.turn.back).toHaveLength(2);
    expect(head.hairs.long.behind.length).toBeGreaterThan(0);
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

// Each piece of gear is a file of its own (#1054): its script, and the shapes it wrote.
describe("the people's pieces", () => {
  const files = (dir: string, end: string) =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(end) && !f.startsWith('_'))
          .map((f) => f.slice(0, -end.length))
          .sort()
      : [];
  const scripts = join(art, 'people/pieces');
  const written = join(import.meta.dirname, '../src/core/avatar/pieces');
  const ids = files(written, '.json');

  it('has the shapes of every script, each named for a piece of gear', () => {
    expect(ids).toEqual(files(scripts, '.py'));
    expect(ids.filter((id) => !GEAR.some((g) => g.id === id))).toEqual([]);
  });

  it('were written by their scripts as they are, in colors that exist', () => {
    for (const id of ids) {
      const piece = JSON.parse(readFileSync(join(written, `${id}.json`), 'utf8')) as {
        hash: string;
        places?: object;
      };
      const stamp = createHash('sha256')
        .update(scriptsHash())
        .update(readFileSync(join(scripts, `${id}.py`)));
      expect(piece.hash, 'run art/people/pieces/_make.py').toBe(stamp.digest('hex'));
      const places = { ...index.places, ...piece.places };
      const shapes = lists({ ...piece, hash: 0, places: 0 }, id).flatMap(([, list]) => list);
      expect(shapes.length, id).toBeGreaterThan(0);
      expect(shapes.filter((s) => !(s.place in places) || !(s.light in index.lights))).toEqual([]);
    }
  });
});
