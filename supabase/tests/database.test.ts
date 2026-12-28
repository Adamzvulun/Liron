import { mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { preparedDatabase } from './database.ts';

// The from-nothing build of the real migrations is schema.test.ts's.
const temp = mkdtempSync(join(tmpdir(), 'waymark-db-test-'));
const migrations = mkdtempSync(join(temp, 'migrations-'));
const write = (sql: string) => writeFileSync(join(migrations, '1.sql'), sql);
const prepared = () => preparedDatabase(migrations, temp);

beforeAll(() =>
  write(`create sequence public.s; select nextval('public.s');
    create table public.t (at timestamptz);
    create table public.built as select gen_random_uuid() id;`),
);
afterAll(() => rmSync(temp, { recursive: true, force: true }));

// Each build starts a Postgres from nothing: longer than a test's usual limit (see hookTimeout).
describe('the prepared database', { timeout: 30_000 }, () => {
  it('is shared through the run’s folder', () => {
    expect(inject('databaseFolder')).toContain('waymark-db-');
  });

  it('gives each caller its own, as new as one built from nothing', async () => {
    // Two at once: one builds and keeps what it built. `b`, asked afterwards, is a loaded copy.
    const [a] = await Promise.all([prepared(), prepared()]);
    const b = await prepared();
    await a.exec('insert into public.t values (now())');
    await expect(b.query('select * from public.t')).resolves.toMatchObject({ rows: [] });
    // A copy of one build, not a build of its own: the id made while building is the same.
    const built = async (db: typeof a) => (await db.query('select id from public.built')).rows;
    await expect(built(b)).resolves.toEqual(await built(a));
    // Sequences start where they would have.
    await expect(b.query(`select nextval('public.s')::int n`)).resolves.toMatchObject({
      rows: [{ n: 2 }],
    });
    // The roles of the shim are there, and the time is still the test's.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2031-05-05T12:00:00Z') });
    await b.exec('set role authenticated');
    await expect(
      b.query('select current_user u, now() = $1 as then', [new Date()]),
    ).resolves.toMatchObject({ rows: [{ u: 'authenticated', then: true }] });
    vi.useRealTimers();
  });

  it('gives up on a lock nobody releases, and names it', async () => {
    await prepared();
    // As a builder that was killed leaves it: no dump, its lock still there.
    for (const file of readdirSync(temp).filter((f) => /^[0-9a-f]{64}$/.test(f)))
      renameSync(join(temp, file), join(temp, `${file}.lock`));
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValue(26_000);
    await expect(prepared()).rejects.toThrow(/[0-9a-f]{64}\.lock is still held/);
    now.mockRestore();
    for (const file of readdirSync(temp).filter((f) => f.endsWith('.lock')))
      rmSync(join(temp, file));
  });

  it('is built again when a migration changes', async () => {
    write('create table public.later (x int);');
    const db = await prepared();
    await expect(db.query('select * from public.later')).resolves.toMatchObject({ rows: [] });
  });

  it('says which one is broken', async () => {
    write('create table public.broken (x nonsense);');
    const error = '1.sql did not run: type "nonsense" does not exist';
    await expect(prepared()).rejects.toThrow(error);
    // The failed build let go of its lock: asked again, it fails the same way instead of waiting.
    await expect(prepared()).rejects.toThrow(error);
  });
});
