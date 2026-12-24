// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dist = '';
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'dist-'));
  mkdirSync(join(dist, 'assets'));
});
afterEach(() => rmSync(dist, { recursive: true, force: true }));

/** A built page: an entry and its preloads, each of so many kB that don’t compress. */
const build = (entry: number, ...preloads: number[]) => {
  const file = (name: string, kb: number) => {
    writeFileSync(join(dist, 'assets', name), randomBytes(kb * 1000));
    return `/assets/${name}`;
  };
  writeFileSync(
    join(dist, 'index.html'),
    `<script type="module" crossorigin src="${file('index.js', entry)}"></script>` +
      preloads
        .map((kb, i) => `<link rel="modulepreload" crossorigin href="${file(`${i}.js`, kb)}">`)
        .join(''),
  );
};
const measure = () => {
  const run = spawnSync(process.execPath, ['scripts/first-load.ts', dist], { encoding: 'utf8' });
  return [run.status, run.stdout + run.stderr] as const;
};

describe('the first page’s script limit', () => {
  it('passes a build under it, counting the entry and the preloads', () => {
    build(100, 50, 30);
    const [status, said] = measure();
    expect(said).toContain('first load 180.1 kB gzipped in 3 scripts');
    expect(status).toBe(0);
  });

  it('fails a build over it, and says by how much', () => {
    build(100, 90);
    const [status, said] = measure();
    expect(said).toMatch(/190\.1 kB gzipped in 2 scripts: 6\.\d\d kB over the limit of 184 kB/);
    expect(status).toBe(1);
  });

  it('fails when no preloads are found, however small the entry', () => {
    build(10);
    const [status, said] = measure();
    expect(said).toContain('its preloads were not found');
    expect(status).toBe(1);
  });

  it('fails when there is no entry script, whatever is preloaded', () => {
    build(10, 5, 5);
    const page = join(dist, 'index.html');
    writeFileSync(page, readFileSync(page, 'utf8').replace(/<script.*?<\/script>/, ''));
    const [status, said] = measure();
    expect(said).toContain('were not found (first load 10.0 kB gzipped in 2 scripts)');
    expect(status).toBe(1);
  });

  it('fails when there is no build', () => {
    expect(measure()[0]).toBe(1);
  });
});
