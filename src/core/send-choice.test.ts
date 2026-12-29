import { PostgrestClient } from '@supabase/postgrest-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabaseSendChoice } from './speech.ts';
import { subjectApi } from './progress/subjectApi.ts';
import { memoryStore } from './progress/store.ts';

// The choice about recordings (#1791): whatever can't be known rejects, so nothing is sent.
const own = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  wait: undefined as Promise<void> | undefined,
}));
vi.mock('./auth/pageAccount.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ownSession: async () => (await own.wait, own.session),
}));

function fake(result: { data?: unknown; error: { message: string } | null }) {
  const calls: unknown[][] = [];
  const query: unknown = new Proxy(
    {},
    {
      get: (_, name: string) =>
        name === 'then'
          ? (done: (r: typeof result) => unknown) => Promise.resolve(result).then(done)
          : (...args: unknown[]) => (calls.push([name, ...args]), query),
    },
  );
  const client = { from: (...a: unknown[]) => (calls.push(['from', ...a]), query) };
  return { calls, choice: supabaseSendChoice(client as never) };
}

afterEach(() => {
  own.session = null;
});

describe('supabaseSendChoice', () => {
  it('reads and saves the page’s own profile', async () => {
    own.session = { user: { id: 'me' } };
    // One answer for every call: the columns a read asks for, and a changed row for a write.
    const row = Object.assign([{ id: 'me' }], { send_recordings: null, send_recordings_turn: 4 });
    const { calls, choice } = fake({ data: row, error: null });
    expect(await choice.read()).toBeNull();
    await choice.save(true);
    expect(calls).toContainEqual(['update', { send_recordings: true, send_recordings_turn: 5 }]);
    expect(calls.filter((c) => c[0] === 'eq')).toEqual([
      ['eq', 'id', 'me'],
      ['eq', 'id', 'me'],
      ['eq', 'send_recordings_turn', 4],
    ]);
  });

  it('asks nothing when another account is signed in', async () => {
    const { calls, choice } = fake({ data: { send_recordings: true }, error: null });
    await expect(choice.read()).rejects.toThrow();
    await expect(choice.save(true)).rejects.toThrow();
    expect(calls.map((c) => c[0])).not.toContain('update');
  });

  it('rejects what the database refused', async () => {
    own.session = { user: { id: 'me' } };
    const { choice } = fake({ error: { message: 'no' } });
    await expect(choice.read()).rejects.toThrow('no');
    await expect(choice.save(false)).rejects.toThrow('no');
  });

  it('takes back a save it gives up on, so it isn’t sent late', async () => {
    own.session = { user: { id: 'me' } };
    const giveUp = new AbortController();
    const after = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(giveUp.signal);
    let sent: AbortSignal | undefined;
    const db = new PostgrestClient('http://db.test', {
      fetch: (_, init) =>
        new Promise((answer, reject) => {
          if (init?.method !== 'PATCH') return answer(Response.json({ send_recordings_turn: 0 }));
          sent = init?.signal ?? undefined;
          sent?.addEventListener('abort', () => reject(new DOMException('gone', 'AbortError')));
        }),
    });
    const save = supabaseSendChoice(db as never).save(true);
    const failed = expect(save).rejects.toThrow('Couldn’t save');
    await vi.waitFor(() => expect(sent).toBeDefined());
    expect(after).toHaveBeenCalledWith(10_000);
    giveUp.abort();
    await failed;
    expect(sent?.aborted).toBe(true);
    after.mockRestore();
  });

  it('begins no write once the time is up, however late the read answers', async () => {
    own.session = { user: { id: 'me' } };
    const giveUp = new AbortController();
    const after = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(giveUp.signal);
    const sent: string[] = [];
    const db = new PostgrestClient('http://db.test', {
      fetch: async (_, init) => {
        sent.push(init?.method ?? 'GET');
        giveUp.abort(); // the time ran out as the answer came
        return Response.json({ send_recordings_turn: 0 });
      },
    });
    await expect(supabaseSendChoice(db as never).save(true)).rejects.toThrow('Couldn’t save');
    expect(sent).toEqual(['GET']);
    after.mockRestore();
  });

  it('says at once that there is no connection, after one request', async () => {
    own.session = { user: { id: 'me' } };
    let asked = 0;
    const db = new PostgrestClient('http://db.test', {
      fetch: async () => {
        asked++;
        throw new TypeError('Failed to fetch');
      },
    });
    await expect(supabaseSendChoice(db as never).save(true)).rejects.toThrow('Failed to fetch');
    expect(asked).toBe(1);
  }, 15_000);

  /** A database whose count is `held.turn`; it notes the count each write names. */
  function counted() {
    const held = { turn: 1, named: [] as (string | null)[] };
    const db = new PostgrestClient('http://db.test', {
      fetch: async (url, init) => {
        if (init?.method !== 'PATCH')
          return Response.json({ send_recordings: null, send_recordings_turn: held.turn });
        held.named.push(new URL(String(url)).searchParams.get('send_recordings_turn'));
        return Response.json([{ id: 'me' }]);
      },
    });
    return { held, choice: supabaseSendChoice(db as never) };
  }

  it('names the count seen at the press, not one read while the save gets going', async () => {
    own.session = { user: { id: 'me' } };
    const { held, choice } = counted();
    await choice.read();
    let go = () => {};
    own.wait = new Promise<void>((done) => (go = done));
    const save = choice.save(true);
    own.wait = undefined;
    held.turn = 2;
    await choice.read();
    go();
    await save;
    expect(held.named).toEqual(['eq.1']);
  });

  it('never lowers the count for an answer that comes late', async () => {
    own.session = { user: { id: 'me' } };
    const { held, choice } = counted();
    held.turn = 5;
    await choice.read();
    held.turn = 3;
    await choice.read();
    await choice.save(true);
    expect(held.named).toEqual(['eq.5']);
  });

  it('reaches a subject through its api, and rejects with no database', async () => {
    const choice = { read: vi.fn(async () => false), save: vi.fn(async () => {}) };
    const args = [undefined, null, null, null, undefined, undefined] as const;
    const api = subjectApi({ id: 'arabic' }, memoryStore(), ...args, choice);
    // Written so that a tree without it fails on the value, not on a missing function.
    await expect((async () => api.recordingsChoice?.())()).resolves.toBe(false);
    await api.setRecordingsChoice(true);
    expect(choice.save).toHaveBeenCalledWith(true);
    await expect(subjectApi({ id: 'arabic' }, memoryStore()).recordingsChoice()).rejects.toThrow();
  });
});
