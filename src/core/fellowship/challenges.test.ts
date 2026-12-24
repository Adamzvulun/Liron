import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../auth/db.ts';
import {
  bestLine,
  ChallengeError,
  readChallenge,
  supabaseChallenges,
  takenOn,
  takeOn,
  type Challenge,
} from './challenges.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const S = '00000000-0000-4000-8000-0000000000ff';

const raw = {
  id: C,
  kind: 'rush',
  mine: false,
  from: { id: A, name: 'Basma', score: 534, best: 610 },
  to: { id: B, name: 'Adam', score: null, best: 498 },
  state: 'open',
  sent: '2026-11-17',
};

function storage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

/** A client whose rpc answers by function name; an Error value is returned as the error. */
function client(answers: Record<string, unknown>) {
  const rpc = vi.fn(async (fn: string) => {
    const a = answers[fn];
    return a instanceof Error || (a && typeof a === 'object' && 'hint' in a)
      ? { data: null, error: a }
      : { data: a ?? null, error: null };
  });
  return { rpc, client: { rpc } as unknown as Db };
}

describe('readChallenge', () => {
  it('reads a challenge from the database', () => {
    expect(readChallenge(raw)).toEqual(raw);
  });

  it('refuses a stranger kind, state or side', () => {
    expect(readChallenge({ ...raw, kind: 'darts' })).toBeNull();
    expect(readChallenge({ ...raw, state: 'won' })).toBeNull();
    expect(readChallenge({ ...raw, from: { id: 'nope' } })).toBeNull();
    expect(readChallenge(null)).toBeNull();
  });

  it('keeps names short, and gives a nameless player a name', () => {
    const c = readChallenge({ ...raw, from: { ...raw.from, name: ' ' + 'x'.repeat(80) } });
    expect(c?.from.name).toHaveLength(39);
    expect(readChallenge({ ...raw, to: { ...raw.to, name: '' } })?.to.name).toBe('A traveler');
  });

  it('reads a negative or missing score as none', () => {
    const c = readChallenge({ ...raw, from: { ...raw.from, score: -3, best: 'many' } });
    expect(c?.from).toMatchObject({ score: null, best: null });
  });
});

describe('bestLine', () => {
  it('says so only when your score is your best', () => {
    const done = readChallenge({ ...raw, state: 'answered', to: { ...raw.to, score: 498 } });
    expect(bestLine(done as Challenge)).toBe('That was your best yet.');
    const less = readChallenge({ ...raw, state: 'answered', to: { ...raw.to, score: 400 } });
    expect(bestLine(less as Challenge)).toBeNull();
  });
});

describe('taking a challenge on', () => {
  beforeEach(() => vi.stubGlobal('sessionStorage', storage()));
  afterEach(() => vi.unstubAllGlobals());

  it('remembers one challenge, and forgets it', () => {
    takeOn({ id: C, kind: 'rush', name: 'Basma', theirs: 534 });
    expect(takenOn()).toEqual({ id: C, kind: 'rush', name: 'Basma', theirs: 534 });
    takeOn(null);
    expect(takenOn()).toBeNull();
  });

  it('ignores one taken on by another account, or kept before accounts were', () => {
    const one = { id: C, kind: 'rush', name: 'Basma', theirs: 534 };
    for (const stored of [{ ...one, account: A }, one]) {
      sessionStorage.setItem('waymark:taken-on', JSON.stringify(stored));
      expect(takenOn()).toBeNull();
    }
  });

  it('records a round and answers the challenge taken on with it', async () => {
    takeOn({ id: C, kind: 'rush', name: 'Basma', theirs: 534 });
    const { rpc, client: c } = client({});
    const source = supabaseChallenges(c, async () => []);
    expect(await source.record(S, 'rush', 498)).toEqual({
      answered: { name: 'Basma', theirs: 534 },
    });
    expect(rpc).toHaveBeenCalledWith('record_round_score', {
      p_session: S,
      p_kind: 'rush',
      p_score: 498,
    });
    expect(rpc).toHaveBeenCalledWith('answer_challenge', { p_challenge: C, p_session: S });
    expect(takenOn()).toBeNull();
  });

  it('leaves a challenge of another kind for later', async () => {
    takeOn({ id: C, kind: 'words', name: 'Basma', theirs: 7 });
    const { rpc, client: c } = client({});
    expect(await supabaseChallenges(c, async () => []).record(S, 'rush', 498)).toEqual({
      answered: null,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(takenOn()?.id).toBe(C);
  });

  it('forgets a closed challenge, and keeps one whose answer failed to send', async () => {
    takeOn({ id: C, kind: 'rush', name: 'Basma', theirs: 534 });
    const failed = client({ answer_challenge: { message: 'down', hint: '' } });
    await supabaseChallenges(failed.client, async () => []).record(S, 'rush', 1);
    expect(takenOn()?.id).toBe(C);
    const closed = client({ answer_challenge: { message: 'closed', hint: 'closed' } });
    await supabaseChallenges(closed.client, async () => []).record(S, 'rush', 1);
    expect(takenOn()).toBeNull();
  });

  it('resolves null when the score is refused', async () => {
    const { client: c } = client({ record_round_score: { message: 'no', hint: '' } });
    expect(await supabaseChallenges(c, async () => []).record(S, 'rush', 1)).toBeNull();
  });
});

// #1377: the answer that doesn't get through, and sending it again.
describe('sending a challenge’s answer again', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', storage());
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const taken = { id: C, kind: 'rush', name: 'Basma', theirs: 534 } as const;
  const answered = { answered: { name: 'Basma', theirs: 534 } };
  type Fault = 'never arrived' | 'reply lost';

  /** The database: one score to a round, one answer to a challenge, none without a score. */
  function database() {
    const db = {
      fail: {} as Record<string, Fault[] | undefined>,
      state: 'open',
      scored: false,
      tooOld: false,
      calls: [] as string[],
    };
    const no = (message: string, code: string, hint?: string) => ({
      data: null,
      error: { message, code, hint },
    });
    const lost = () => no('TypeError: Failed to fetch', '');
    const run = (fn: string) => {
      if (fn === 'my_challenges')
        return {
          data: [{ ...raw, state: db.state, to: { ...raw.to, score: 66, best: 66 } }],
          error: null,
        };
      if (fn === 'record_round_score') {
        if (db.scored) return no('that round already has a score', '22023');
        if (db.tooOld) return no('no such round', '22023');
        db.scored = true;
      } else {
        if (db.state !== 'open') return no('that challenge is closed', 'P0001', 'closed');
        if (!db.scored) return no('no such round', 'P0001', 'no-round');
        db.state = 'answered';
      }
      return { data: null, error: null };
    };
    const rpc = vi.fn(async (fn: string) => {
      db.calls.push(fn);
      const fault = db.fail[fn]?.shift();
      if (fault === 'never arrived') return lost();
      const out = run(fn);
      return fault ? lost() : out;
    });
    const source = supabaseChallenges({ rpc } as unknown as Db, async () => []);
    return { db, record: () => source.record(S, 'rush', 66) };
  }

  const SCORE = 'record_round_score';
  const ANSWER = 'answer_challenge';

  for (const fault of ['never arrived', 'reply lost'] as const)
    it(`the score’s call, ${fault}: says so, then answers once`, async () => {
      takeOn(taken);
      const { db, record } = database();
      db.fail[SCORE] = [fault];
      const first = await record();
      expect(db.calls).toEqual([SCORE]);
      expect(first).toMatchObject({
        unsent: { name: 'Basma', why: 'missed' },
        scored: false,
      });
      expect(await first?.unsent?.again()).toEqual(answered);
      expect(db.calls).toEqual([SCORE, SCORE, ANSWER]);
      expect(takenOn()).toBeNull();
    });

  it('the answer’s call never arrives, twice: the score stays offered, the third try answers', async () => {
    takeOn(taken);
    const { db, record } = database();
    db.fail[ANSWER] = ['never arrived', 'never arrived'];
    const first = await record();
    expect(db.calls).toEqual([SCORE, ANSWER]);
    expect(first?.unsent?.why).toBe('missed');
    expect(first?.scored).toBeUndefined();
    const second = await first?.unsent?.again();
    expect(second?.unsent?.why).toBe('missed');
    expect(takenOn()?.id).toBe(C);
    expect(await second?.unsent?.again()).toEqual(answered);
  });

  it('a score stored whose reply was lost counts as stored once it is refused', async () => {
    takeOn(taken);
    const { db, record } = database();
    db.fail[SCORE] = ['reply lost'];
    const first = await record();
    db.fail[ANSWER] = ['never arrived'];
    const second = await first?.unsent?.again();
    expect(second?.unsent?.why).toBe('missed');
    expect(second?.scored).toBeUndefined();
  });

  it('the answer’s reply is lost: the list says it was answered', async () => {
    takeOn(taken);
    const { db, record } = database();
    db.fail[ANSWER] = ['reply lost'];
    const first = await record();
    expect(first?.unsent?.why).toBe('missed');
    expect(await first?.unsent?.again()).toEqual(answered);
    expect(db.calls).toEqual([SCORE, ANSWER, SCORE, ANSWER, 'my_challenges']);
    expect(takenOn()).toBeNull();
  });

  it('closed before the first try: says so and forgets it', async () => {
    takeOn(taken);
    const { db, record } = database();
    db.state = 'expired';
    const first = await record();
    expect(db.calls).toEqual([SCORE, ANSWER]);
    expect(first?.unsent?.why).toBe('closed');
    expect(first?.scored).toBeUndefined();
    expect(takenOn()).toBeNull();
  });

  it('closed before a later try: says so, and one taken on since stays', async () => {
    takeOn(taken);
    const { db, record } = database();
    db.fail[ANSWER] = ['never arrived'];
    const first = await record();
    db.state = 'declined';
    takeOn({ ...taken, id: B });
    expect((await first?.unsent?.again())?.unsent?.why).toBe('closed');
    expect(takenOn()?.id).toBe(B);
  });

  it('closed, but the list can’t be read: still not through, and still taken on', async () => {
    takeOn(taken);
    const { db, record } = database();
    db.fail[ANSWER] = ['reply lost'];
    db.fail.my_challenges = ['never arrived'];
    const second = await (await record())?.unsent?.again();
    expect(second?.unsent?.why).toBe('missed');
    expect(takenOn()?.id).toBe(C);
  });

  it('a refused score is “too old” only once the 15 minutes are over', async () => {
    vi.useFakeTimers();
    takeOn(taken);
    const { db, record } = database();
    db.fail[SCORE] = ['never arrived'];
    const first = await record();
    db.tooOld = true;
    vi.advanceTimersByTime(15 * 60_000 - 1);
    const early = await first?.unsent?.again();
    expect(early?.unsent?.why).toBe('missed');
    vi.advanceTimersByTime(1);
    const late = await early?.unsent?.again();
    expect(late).toMatchObject({ unsent: { why: 'old' }, scored: false });
    expect(takenOn()?.id).toBe(C);
  });

  it('a round for no challenge whose score call fails says nothing, as before', async () => {
    const { db, record } = database();
    db.fail[SCORE] = ['never arrived'];
    expect(await record()).toBeNull();
    expect(db.calls).toEqual([SCORE]);
  });
});

describe('supabaseChallenges', () => {
  it('maps the database’s hints to problems', async () => {
    for (const hint of ['not-friends', 'open', 'daily-limit']) {
      const { client: c } = client({ send_challenge: { message: 'no', hint } });
      await expect(supabaseChallenges(c, async () => []).send(B, S)).rejects.toEqual(
        new ChallengeError(hint as 'open'),
      );
    }
    const { client: c } = client({ send_challenge: { message: 'no', hint: 'no-round' } });
    await expect(supabaseChallenges(c, async () => []).send(B, S)).rejects.toMatchObject({
      problem: 'failed',
    });
  });

  it('lists only the challenges it can read', async () => {
    const { client: c } = client({ my_challenges: [raw, { ...raw, kind: 'darts' }] });
    expect(await supabaseChallenges(c, async () => []).list()).toHaveLength(1);
  });
});
