import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// The data budget's size report (task 13.2, #516) must keep running as the schema changes.
const root = join(import.meta.dirname, '..');
const report = readFileSync(join(root, 'reports', 'size-report.sql'), 'utf8');

let db: PGlite;

beforeAll(async () => {
  db = await preparedDatabase();
});

describe('size report', () => {
  it('lists every public table and the whole database', async () => {
    const { rows } = await db.query<{ table_name: string; bytes: string }>(report);
    const names = rows.map((r) => r.table_name);
    expect(names).toContain('(whole database)');
    for (const t of ['review_log', 'rating_log', 'subject_events', 'saved_sessions', 'chat_lines'])
      expect(names).toContain(t);
  });

  it('works out rows per player per active day', async () => {
    const A = '00000000-0000-0000-0000-0000000000a1';
    await db.query(`insert into auth.users (id) values ($1)`, [A]);
    await db.query(
      `insert into public.subject_events (user_id, day, subject_id, kind, count)
       values ($1, '2027-01-01', 'arabic', 'a', 1), ($1, '2027-01-01', 'arabic', 'b', 1),
              ($1, '2027-01-02', 'arabic', 'a', 1)`,
      [A],
    );
    const { rows } = await db.query<{
      table_name: string;
      rows: string;
      rows_per_player_day: string;
    }>(report);
    const events = rows.find((r) => r.table_name === 'subject_events');
    expect(events?.rows_per_player_day).toBe('1.5');
    expect(String(events?.rows)).toBe('3');
  });
});
