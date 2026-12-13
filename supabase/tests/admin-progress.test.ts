import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NEW_PROGRESS as NEW_ARABIC } from '../../src/subjects/arabic/progress.ts';
import { NEW_PROGRESS as NEW_MORSE } from '../../src/subjects/morse/lesson/progress.ts';

// admin_progress() (#847): each player's road state without typed text or ids, admins on aal2 only.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const ADMIN = id(0xa1);
let db: PGlite;

type Row = { subject_id: string; state: Record<string, unknown>; last_day: Date | null };
async function progress(uid: string | null, aal: string, role = 'authenticated') {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query<Row>(`select * from admin_progress()`);
    await db.exec('release savepoint stmt');
    return r;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  for (const n of [1, 2, 3, 0xa1]) {
    await db.exec(`insert into auth.users (id, email) values ('${id(n)}', 'u${n}@x.com')`);
  }
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
  const state = (s: object) => JSON.stringify(s).replace(/'/g, "''");
  const put = (n: number, subject: string, s: object, at: string) =>
    db.exec(
      `insert into subject_progress (user_id, subject_id, state, updated_at) values ('${id(n)}', '${subject}', '${state(s)}', '${at}')`,
    );
  await put(
    1,
    'morse',
    {
      nick: 'x',
      unlocked: 5,
      radio: {
        call: 'W1AW',
        name: 'DANA',
        qth: 'HAIFA',
        contacts: 3,
        cleanFast: false,
        log: [{ op: 'Z', day: 'd', ok: true }],
        notes: { x: ['secret'] },
      },
    },
    '2027-03-01T10:00:00Z',
  );
  await put(
    1,
    'arabic',
    {
      lesson: 3,
      chat: {
        name: 'Dana',
        told: { '2': ['my secret'] },
        chats: 4,
        best: 6,
        met: { '2': 3 },
        tips: [{ id: 't', said: 'oops' }],
      },
    },
    '2027-03-05T10:00:00Z',
  );
  await put(
    2,
    'morse',
    { unlocked: 2, nick: 'x', radio: { call: 'w1aw', name: 'DANA', qth: 'HAIFA', contacts: 1 } },
    '2027-03-09T10:00:00Z',
  );
  await put(3, 'chess', { anything: 'typed' }, '2027-02-01T10:00:00Z');
});
afterEach(() => db.exec('rollback'));

describe('admin_progress', () => {
  it('returns exactly subject_id, state and last_day: no user id', async () => {
    const r = await progress(ADMIN, 'aal2');
    expect(r.fields.map((f) => f.name)).toEqual(['subject_id', 'state', 'last_day']);
    expect(r.rows).toHaveLength(4);
    for (const row of r.rows) expect(Object.keys(row)).toEqual(['subject_id', 'state', 'last_day']);
  });

  it('orders by subject, then the road’s last save, newest first', async () => {
    const r = await progress(ADMIN, 'aal2');
    expect(
      r.rows.map((x) => [
        x.subject_id,
        x.last_day && new Date(x.last_day).toISOString().slice(0, 10),
      ]),
    ).toEqual([
      ['arabic', '2027-03-05'],
      ['chess', '2027-02-01'],
      ['morse', '2027-03-09'],
      ['morse', '2027-03-01'],
    ]);
  });

  it('keeps what the road reads and drops what a player typed', async () => {
    const r = await progress(ADMIN, 'aal2');
    const text = JSON.stringify(r.rows);
    for (const secret of ['Dana', 'DANA', 'W1AW', 'HAIFA', 'secret', 'oops', 'typed']) {
      expect(text).not.toContain(secret);
    }
    const arabic = r.rows.find((x) => x.subject_id === 'arabic')?.state;
    expect(arabic).toMatchObject({ lesson: 3, chat: { chats: 4, best: 6, met: { '2': 3 } } });
    const morse = r.rows.find((x) => x.subject_id === 'morse' && x.state.unlocked === 5)?.state;
    expect(morse).toMatchObject({
      unlocked: 5,
      radio: { set: true, contacts: 3, cleanFast: false },
    });
  });

  it('passes no key the road does not read, and a bad station is not set', async () => {
    const r = await progress(ADMIN, 'aal2');
    for (const row of r.rows) expect(row.state).not.toHaveProperty('nick');
    const lower = r.rows.find((x) => x.subject_id === 'morse' && x.state.unlocked === 2)?.state;
    expect(lower).toMatchObject({ radio: { set: false, contacts: 1 } });
    expect(lower?.radio).not.toHaveProperty('call');
  });

  it('keeps every key of each saved-state schema, so a new key must join the whitelist', async () => {
    for (const [subject, full] of [
      ['morse', NEW_MORSE],
      ['arabic', NEW_ARABIC],
    ] as const) {
      await db.exec(
        `insert into subject_progress (user_id, subject_id, state) values ('${id(3)}', '${subject}', '${JSON.stringify(full).replace(/'/g, "''")}')`,
      );
    }
    const r = await progress(ADMIN, 'aal2');
    for (const [subject, full] of [
      ['morse', NEW_MORSE],
      ['arabic', NEW_ARABIC],
    ] as const) {
      const row = r.rows.find((x) => x.subject_id === subject && Object.keys(x.state).length > 5);
      expect(Object.keys(row?.state ?? {}).sort(), subject).toEqual(Object.keys(full).sort());
    }
  });

  it('refuses a player, an admin on a first-factor session, and anon', async () => {
    await expect(progress(id(1), 'aal2')).rejects.toMatchObject({ code: '42501' });
    await expect(progress(ADMIN, 'aal1')).rejects.toMatchObject({ code: '42501' });
    await expect(progress(null, 'aal2', 'anon')).rejects.toMatchObject({ code: '42501' });
  });
});
