// The keeper's sample store loads only once the samples are on (#1319).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import { STARTER } from '../home/layout.ts';
import { memoryStore } from '../progress/store.ts';
import * as gear from './sampleGear.ts';
import { lazySampleStore, type SamplesOn } from './samples.ts';

const WHO: SamplesOn = { account: 'keeper', since: '2026-12-23T00:00:00.000Z' };

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});
afterEach(() => vi.restoreAllMocks());

function setup(start: SamplesOn | null) {
  let who = start;
  const real = memoryStore();
  const load = vi.fn(async () => gear);
  const make = vi.spyOn(gear, 'sampleStore');
  const store = lazySampleStore(real, async () => who, load);
  return { real, store, load, make, turn: (to: SamplesOn | null) => (who = to) };
}

describe('the sample store, loaded on first use', () => {
  it('with the samples off, never loads and passes the real answers through', async () => {
    const { real, store, load } = setup(null);
    const saveHome = vi.spyOn(real, 'saveHome');
    const setAvatar = vi.spyOn(real, 'setAvatar');
    const setTitle = vi.spyOn(real, 'setTitle').mockResolvedValue();

    // `?.`: on the code before this file's subject there is no store, and that is a failed assertion.
    await expect(Promise.resolve(store?.profile())).resolves.toEqual(await real.profile());
    expect(await store.home('roof')).toBeNull();
    expect(await store.achievements()).toEqual(await real.achievements());
    await store.saveHome(STARTER, 'home');
    await store.setAvatar(DEFAULT_LOOK);
    await store.setTitle('');

    expect(saveHome.mock.calls).toEqual([[STARTER, 'home']]);
    expect(setAvatar.mock.calls).toEqual([[DEFAULT_LOOK]]);
    expect(setTitle.mock.calls).toEqual([['']]);
    expect(load).not.toHaveBeenCalled();
  });

  it('calls at once share one copy, which still holds samples back once they are off', async () => {
    const { real, store, make, turn } = setup(WHO);
    const setAvatar = vi.spyOn(real, 'setAvatar');

    const [profile] = await Promise.all([store.profile(), store.achievements(), store.home()]);
    expect(make).toHaveBeenCalledTimes(1);
    expect(profile.sample?.gear).toContain('operator-coat');

    turn(null);
    await store.setAvatar({ ...DEFAULT_LOOK, gear: { torso: 'operator-coat' } });
    expect(setAvatar).toHaveBeenLastCalledWith(
      expect.objectContaining({ gear: { torso: 'tunic' } }),
    );
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('a load that fails answers from the real store, and the next call tries again', async () => {
    const { real, store, load } = setup(WHO);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    load.mockRejectedValueOnce(new Error('no file'));

    expect(await store.profile()).toEqual(await real.profile());
    expect(warn).toHaveBeenCalledWith('samples: not shown', expect.any(Error));

    expect((await store.profile()).sample).toBeDefined();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
