import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// Supabase loads safeupdate for the role its web API signs in with: it refuses an UPDATE or DELETE
// without its own WHERE, inside functions too (#1820). Our test databases don't load it, so this
// reads every function the migrations leave behind.

/** The UPDATE and DELETE statements in a function's body that have no WHERE at their own level.
 *  Text built for `execute` is a string here, so dynamic SQL is not read. */
function withoutWhere(body: string): string[] {
  // One pass, so a quote in a comment (or `--` in a string) can't open the other.
  const code = body.replace(
    /--[^\n]*|\/\*[\s\S]*?\*\/|\b[eE]'(?:\\[\s\S]|''|[^'\\])*'|'(?:''|[^'])*'|(\$(?:[a-zA-Z_]\w*)?\$)[\s\S]*?\1|"(?:""|[^"])*"/g,
    (m) => (m.startsWith('"') ? 'quoted' : m.startsWith('-') || m.startsWith('/') ? ' ' : "''"),
  );
  // `on conflict … do update set` and `for update` don't match: no table name before `set`.
  const start =
    /\b(?:update\s+(?:only\s+)?(?!set\b)[\w.]+(?:\s*\*)?(?:\s+(?:as\s+)?(?!set\b)\w+)?\s+set|delete\s+from)\b/gi;
  const found: string[] = [];
  for (const { index } of code.matchAll(start)) {
    let depth = 0;
    let where = false;
    let end = code.length;
    // The statement ends at its `;`, at the `)` that closes its CTE, or where a FOR's loop begins.
    for (const t of code.slice(index).matchAll(/[();]|\b(?:where|loop)\b/gi)) {
      const word = t[0].toLowerCase();
      if (word === '(') depth++;
      else if (word === ')' && depth > 0) depth--;
      else if (depth === 0) {
        if (word === 'where') where = true;
        else {
          end = index + t.index;
          break;
        }
      }
    }
    if (!where) found.push(code.slice(index, end).replace(/\s+/g, ' ').trim());
  }
  return found;
}

describe('the detector', () => {
  it.each([
    'update t set a = 1;',
    'UPDATE public.t AS x SET a = 1',
    'delete from public.t;',
    'update t set a = (select b from u where u.id = 1);',
    'update t set a = 1; select 1 from u where true;',
    'update t set a = 1 -- where\n;',
    "update t set a = 'where';",
    'with x as (delete from t returning *) select * from x where true;',
    'if true then update only t set a = 1; end if;',
    'for r in delete from t returning * loop perform 1 from u where true; end loop;',
  ])('refuses %s', (sql) => {
    expect(withoutWhere(sql)).toHaveLength(1);
  });

  it.each([
    'update t set a = 1 where id = 2;',
    'delete from t where id in (select id from u);',
    'update t set a = (select 1) where only_row;',
    'with x as (update t set a = 1 where b returning *) select * from x;',
    'select * from t for update; select * from t for no key update of t;',
    'insert into t values (1) on conflict (a) do update set a = excluded.a;',
    'create trigger g before update or delete on t for each row execute function f();',
    "-- delete from t\n/* update t set a = 1; */ select 'delete from t';",
  ])('lets %s through', (sql) => {
    expect(withoutWhere(sql)).toEqual([]);
  });
});

describe('every function the migrations leave behind', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await preparedDatabase();
  });

  it('gives each UPDATE and DELETE its own WHERE', async () => {
    const { rows } = await db.query<{ name: string; body: string }>(
      `select p.oid::regprocedure::text as name,
              coalesce(pg_get_function_sqlbody(p.oid), p.prosrc) as body
         from pg_proc p join pg_language l on l.oid = p.prolang
        where l.lanname in ('sql', 'plpgsql')
          and p.pronamespace::regnamespace::text not in ('pg_catalog', 'information_schema')
          and not exists (select 1 from pg_depend d
                          where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                            and d.deptype = 'e')
        order by 1`,
    );
    expect(rows.length, 'there are functions to read').toBeGreaterThan(50);
    expect(
      rows.flatMap(({ name, body }) => withoutWhere(body).map((sql) => `${name}: ${sql}`)),
    ).toEqual([]);
  });
});
