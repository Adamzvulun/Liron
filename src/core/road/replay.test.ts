// The guard for playing a step again (#1532): after a session through it, what is saved is what
// it was, and the minutes have gone up.
import { describe, expect, it, vi } from 'vitest';
import { NO_ROUNDS } from '../fellowship/challenges.ts';
import { NO_WIRE } from '../fellowship/liveLinks.ts';
import { memoryStore } from '../progress/store.ts';
import { subjectApi } from '../progress/subjectApi.ts';
import { openedApi, replayApi } from './replay.ts';

async function played() {
  const store = memoryStore();
  const awards = vi.fn();
  const api = subjectApi({ id: 'morse', skills: ['receive'] }, store, awards);
  await api.saveSession({
    state: { unlocked: 9 },
    reviews: [{ itemId: 'k', grade: 'good' }],
    results: [{ skill: 'receive', itemId: 'k', score: 1 }],
    xp: 30,
    minutes: 1,
  });
  const writes = [
    vi.spyOn(store, 'saveSession'),
    vi.spyOn(store, 'saveState'),
    vi.spyOn(store, 'saveReview'),
    vi.spyOn(store, 'saveResult'),
  ];
  const record = vi.spyOn(store, 'record');
  const saved = async () => ({
    state: JSON.stringify(await store.loadState('morse')),
    cards: await store.reviewCards('morse', ['k', 'm']),
    reviews: store.reviewLog.length,
    ratings: store.ratingLog.length,
    wallet: await store.wallet(),
  });
  return { store, api, awards, writes, record, saved };
}

describe('playing again (#1532)', () => {
  for (const [how, score] of [
    ['passed', 1],
    ['failed', 0],
  ] as const)
    it(`a ${how} session leaves progress, cards, ratings, XP and gold; minutes go up`, async () => {
      const { store, api, writes, record, saved } = await played();
      const before = await saved();
      const replay = replayApi(api, { unlocked: 3 });
      expect(Object.keys(replay ?? {})).toContain('saveSession');
      expect(await replay.loadState()).toEqual({ unlocked: 3 });
      await replay.saveState({ unlocked: 4 });
      await replay.awardXP(10);
      await replay.saveSession({
        state: { unlocked: 4 },
        reviews: [{ itemId: 'm', grade: score ? 'good' : 'again' }],
        results: [{ skill: 'receive', itemId: 'm', score }],
        events: [{ kind: 'run-90' }],
        xp: 20,
        minutes: 4,
      });
      await expect(replay.recordReview('m', 'good')).rejects.toThrow('playing again');
      await expect(replay.recordResult('receive', 'm', score)).rejects.toThrow('playing again');
      for (const write of writes) expect(write).not.toHaveBeenCalled();
      expect(record.mock.calls).toEqual([['morse', 0, 4]]);
      expect(await saved()).toEqual(before);
      expect((await store.summary('morse')).minutes).toBe(5);
      // What it saved isn't read back: the next round starts where this one did.
      expect(await replay.loadState()).toEqual({ unlocked: 3 });
    });

  it('counts a session’s minutes once, and again only if they didn’t arrive', async () => {
    const { store, api, record } = await played();
    record.mockRejectedValueOnce(new Error('offline'));
    const replay = replayApi(api, {});
    const report = { sessionId: 'one', minutes: 2 };
    await expect(replay.saveSession(report)).rejects.toThrow('offline');
    await replay.saveSession(report);
    await Promise.all([replay.saveSession(report), replay.saveSession(report)]);
    expect(record).toHaveBeenCalledTimes(2);
    expect((await store.summary('morse')).minutes).toBe(3);
  });

  it('a session with no minutes, or left early, sends nothing', async () => {
    const { api, writes, record } = await played();
    await replayApi(api, {}).saveSession({ state: { a: 1 }, xp: 5 });
    expect(record).not.toHaveBeenCalled();
    for (const write of writes) expect(write).not.toHaveBeenCalled();
  });

  it('spends no replies and reaches no friend', async () => {
    const { api } = await played();
    const replay = replayApi(api, {});
    await expect(replay.partner({ kind: 'inn-judge', turns: [] })).rejects.toThrow('Partner');
    await expect(replay.voice(1, 'hi')).rejects.toThrow('Partner');
    expect(await replay.voiceOn()).toBe(false);
    expect(await replay.rounds.record('one', 'words', 5)).toBeNull();
  });
});

describe('the keeper’s Open (#1554)', () => {
  it('lets no write through, the minutes included, and answers each as saved', async () => {
    const { store, api, writes, record, saved } = await played();
    const before = await saved();
    const opened = openedApi(api, { unlocked: 3 });
    // Every member of the api, so one added there is walked here too.
    expect(Object.keys(opened ?? {}).sort()).toEqual(Object.keys(api).sort());
    await opened.saveSession({
      state: { unlocked: 4 },
      reviews: [{ itemId: 'm', grade: 'good' }],
      results: [{ skill: 'receive', itemId: 'm', score: 1 }],
      events: [{ kind: 'run-90' }],
      xp: 20,
      minutes: 4,
    });
    await opened.saveState({ unlocked: 4 });
    await opened.awardXP(10);
    await opened.recordPractice(5);
    await expect(opened.recordReview('m', 'good')).resolves.toMatchObject({ reps: 1 });
    await expect(opened.recordResult('receive', 'm', 1)).resolves.toHaveProperty('learner.rating');
    opened.holdUnsaved()();
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(await saved()).toEqual(before);
    expect((await store.summary('morse')).minutes).toBe(1);
    expect(await opened.loadState()).toEqual({ unlocked: 3 });
    expect([opened.rounds, opened.wire]).toEqual([NO_ROUNDS, NO_WIRE]);
  });

  it('passes the reads, the partner and the voice to the real api', async () => {
    const { api } = await played();
    const spies = {
      partner: vi.spyOn(api, 'partner').mockResolvedValue({} as never),
      voice: vi.spyOn(api, 'voice').mockResolvedValue(new Blob()),
      voiceOn: vi.spyOn(api, 'voiceOn').mockResolvedValue(true),
      dueItems: vi.spyOn(api, 'dueItems'),
      reviewStatus: vi.spyOn(api, 'reviewStatus'),
    };
    const opened = openedApi(api, {});
    await opened.partner({} as never);
    await opened.voice(1, 'x');
    await expect(opened.voiceOn()).resolves.toBe(true);
    await opened.dueItems();
    await opened.reviewStatus(['k']);
    for (const spy of Object.values(spies)) expect(spy).toHaveBeenCalledOnce();
  });
});
