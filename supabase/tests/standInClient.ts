import type { SupabaseClient } from '@supabase/supabase-js';

// Just enough of supabase-js for supabaseStore: rpc() calls the function with named
// arguments (as PostgREST does), from().select().eq().maybeSingle() reads one row.
export function standInClient(rows: (sql: string, params?: unknown[]) => Promise<unknown[]>) {
  return {
    async rpc(fn: string, args: Record<string, unknown>) {
      const names = Object.keys(args);
      const call = names.map((n, i) => `${n} => $${i + 1}`).join(', ');
      try {
        const [r] = await rows(`select public.${fn}(${call}) as result`, Object.values(args));
        return { data: (r as { result: unknown }).result, error: null };
      } catch (e) {
        return { error: { message: (e as Error).message } };
      }
    },
    // A small PostgREST stand-in: select with eq / in / lte / order / limit, then
    // maybeSingle() or await for all rows.
    from: (table: string) => {
      const where: string[] = [];
      const params: unknown[] = [];
      let cols = '*';
      let tail = '';
      const run = async () =>
        rows(
          `select ${cols} from public.${table} ${where.length ? `where ${where.join(' and ')}` : ''} ${tail}`,
          params,
        );
      const q = {
        select(c: string) {
          cols = c;
          return q;
        },
        eq(col: string, v: unknown) {
          params.push(v);
          where.push(`${col} = $${params.length}`);
          return q;
        },
        in(col: string, vs: unknown[]) {
          params.push(vs);
          where.push(`${col} = any($${params.length})`);
          return q;
        },
        lte(col: string, v: unknown) {
          params.push(v);
          where.push(`${col} <= $${params.length}`);
          return q;
        },
        // PostgREST's logic syntax, as far as the store uses it: `a.op.v,and(b.op.v,…)` with eq
        // and lte, values bare or in double quotes.
        or(expr: string) {
          const parse = (text: string, join: 'or' | 'and'): string => {
            const terms: string[] = [];
            let depth = 0;
            let quoted = false;
            let start = 0;
            for (let i = 0; i <= text.length; i++) {
              const c = text[i];
              if (c === '"') quoted = !quoted;
              else if (!quoted && c === '(') depth++;
              else if (!quoted && c === ')') depth--;
              if (i === text.length || (c === ',' && depth === 0 && !quoted)) {
                terms.push(text.slice(start, i));
                start = i + 1;
              }
            }
            const sql = terms.map((t) => {
              const group = /^(and|or)\((.*)\)$/.exec(t);
              if (group) return parse(group[2] ?? '', group[1] as 'or' | 'and');
              const m = /^(\w+)\.(eq|lte)\.(.*)$/.exec(t);
              if (!m) throw new Error(`fake or(): can't read "${t}"`);
              params.push((m[3] ?? '').replace(/^"(.*)"$/, '$1'));
              return `${m[1]} ${m[2] === 'eq' ? '=' : '<='} $${params.length}`;
            });
            return `(${sql.join(` ${join} `)})`;
          };
          where.push(parse(expr, 'or'));
          return q;
        },
        order(col: string) {
          // A second order() adds a tiebreaker, as PostgREST's does.
          tail += tail.includes(' order by ') ? `, ${col}` : ` order by ${col}`;
          return q;
        },
        limit(n: number) {
          tail += ` limit ${n}`;
          return q;
        },
        range(from: number, to: number) {
          tail += ` offset ${from} limit ${to - from + 1}`;
          return q;
        },
        async maybeSingle() {
          return { data: (await run())[0] ?? null, error: null };
        },
        then<T>(
          resolve: (r: { data: unknown[]; error: null }) => T,
          reject: (e: unknown) => unknown,
        ) {
          return run().then((data) => resolve({ data, error: null }), reject);
        },
      };
      return q;
    },
  } as unknown as SupabaseClient;
}
