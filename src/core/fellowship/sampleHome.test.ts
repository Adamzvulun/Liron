// The keeper's sample furniture and roof (#1249): what sampleGear.ts keeps and what it sends.
import { GEAR } from '../avatar/looks.ts';
import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FURNITURE_PIECES, ROOF_STARTER, STARTER, STYLES, type Layout } from '../home/layout.ts';
import { memoryStore } from '../progress/store.ts';
import { SAVE_LIMIT_MS, sampleStore } from './sampleGear.ts';
import { sampleRoofs } from './samples.ts';
import { triedKey, type SamplesOn } from './samples.ts';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});

const WHO: SamplesOn = { account: 'keeper', since: '2026-12-23T00:00:00.000Z' };
const OWNED = ['home-plant', 'floor-terracotta'];

const plant = { id: 'home-plant', at: [6, 1] as [number, number], facing: 'left' as const };
const bench = { id: 'home-bench', at: [4, 2] as [number, number], facing: 'right' as const };
const withPieces = (base: Layout, ...pieces: Layout['pieces']): Layout => ({
  ...base,
  pieces: [...base.pieces, ...pieces],
});

async function setup({ roof = false } = {}) {
  const real = memoryStore();
  let who: SamplesOn | null = WHO;
  const profile = await real.profile();
  vi.spyOn(real, 'profile').mockResolvedValue({ ...profile, owned: OWNED });
  await real.saveHome(STARTER, 'home');
  if (roof) {
    // The roof the keeper really opened.
    const read = real.home.bind(real);
    let up: unknown = ROOF_STARTER;
    vi.spyOn(real, 'home').mockImplementation(async (where) =>
      where === 'roof' ? up : read(where),
    );
    const save = real.saveHome.bind(real);
    vi.spyOn(real, 'saveHome').mockImplementation(async (l, where) => {
      if (where === 'roof') up = l;
      else await save(l, where);
    });
  }
  const saveHome = vi.spyOn(real, 'saveHome');
  saveHome.mockClear();
  const on = async () => who;
  const store = sampleStore(real, on);
  await store.profile();
  return {
    real,
    store,
    saveHome,
    again: () => sampleStore(real, on),
    turn: (to: boolean) => {
      if (!to) kept.delete(triedKey(WHO.account));
      who = to ? WHO : null;
    },
  };
}

const sentIds = (saveHome: { mock: { calls: unknown[][] } }) =>
  saveHome.mock.calls.flatMap((c) => (c[0] as Layout).pieces.map((p) => p.id));

describe('the keeper’s sample furniture (#1249)', () => {
  it('keeps the bought wallpaper and floor on the server under sample ones', async () => {
    const { real, store, saveHome } = await setup();
    const profile = await real.profile();
    vi.spyOn(real, 'profile').mockResolvedValue({
      ...profile,
      owned: [...OWNED, 'wallpaper-sea-wash'],
    });
    await store.saveHome({ ...STARTER, wallpaper: 'sea-wash', floor: 'terracotta' }, 'home');

    await store.saveHome({ ...STARTER, wallpaper: 'zellige', floor: 'flagstone' }, 'home');

    expect(saveHome).toHaveBeenLastCalledWith(
      expect.objectContaining({ wallpaper: 'sea-wash', floor: 'terracotta' }),
      'home',
    );
  });

  it('offers every unowned piece, wallpaper and floor, and the roof, leaving what is owned alone', async () => {
    const { store } = await setup();

    const { owned, sample } = await store.profile();

    expect(sample?.home).toEqual(
      [...FURNITURE_PIECES, ...STYLES].map((x) => x.id).filter((id) => !OWNED.includes(id)),
    );
    expect(owned).toEqual(OWNED);
    expect(await store.home('roof')).toEqual(ROOF_STARTER);
  });

  it('a sample roof says so in its answer, also while it saves; a real one doesn’t', async () => {
    const { store } = await setup();
    await store.profile();
    const shown = await store.home('roof');
    expect(sampleRoofs.has(shown as object)).toBe(true);
    expect(sampleRoofs.has(ROOF_STARTER)).toBe(false);

    const saved = store.saveHome(withPieces(ROOF_STARTER, bench), 'roof');
    expect(sampleRoofs.has((await store.home('roof')) as object)).toBe(true);
    await saved;

    const real = await setup({ roof: true });
    expect(sampleRoofs.has((await real.store.home('roof')) as object)).toBe(false);
  });

  it('keeps a sample on the far squares of the roof, past today’s floor (#1294)', async () => {
    const { store, again } = await setup({ roof: true });
    const far = { id: 'home-bench', at: [15, 12] as [number, number], facing: 'right' as const };

    await store.saveHome(withPieces(ROOF_STARTER, far), 'roof');

    expect(((await again().home('roof')) as Layout).pieces).toContainEqual(far);
  });

  it('with the samples off, the room, the roof and a save are the store’s own', async () => {
    const { real, store, saveHome, turn } = await setup();
    turn(false);
    const plain = sampleStore(real, async () => null);
    const room = withPieces(STARTER, bench);

    expect((await plain.profile()).sample).toBeUndefined();
    expect(await store.home('roof')).toBeNull();
    vi.mocked(real.profile).mockClear();
    await plain.saveHome(room);

    expect(saveHome.mock.calls).toEqual([[room, 'home']]);
    expect(real.profile).not.toHaveBeenCalled();
  });

  it('sends the keeper’s own changes and no sample; the room reads back whole after a reload', async () => {
    const { store, saveHome, again } = await setup();
    const room = {
      ...withPieces(STARTER, plant, bench),
      wallpaper: 'zellige',
      floor: 'terracotta',
    };

    await store.saveHome(room, 'home');

    expect(saveHome.mock.calls).toEqual([
      [{ ...withPieces(STARTER, plant), floor: 'terracotta' }, 'home'],
    ]);
    expect(await again().home()).toEqual(room);
  });

  it('a sample roof is never sent, and a real piece left there goes back with the samples', async () => {
    const { store, saveHome, again, turn } = await setup();
    const up = withPieces(ROOF_STARTER, plant, bench);

    await store.saveHome(up, 'roof');

    expect(saveHome).not.toHaveBeenCalled();
    expect(await again().home('roof')).toEqual(up);
    turn(false);
    expect(await store.home('roof')).toBeNull();
    expect(await store.home()).toEqual(STARTER);
    turn(true);
    // Unlocked again: no sample placed.
    expect(await store.home('roof')).toEqual(ROOF_STARTER);
  });

  it('on a real roof only the real pieces are saved', async () => {
    const { store, saveHome } = await setup({ roof: true });
    const up = withPieces(ROOF_STARTER, plant, bench);

    await store.saveHome(up, 'roof');

    expect(saveHome.mock.calls).toEqual([[withPieces(ROOF_STARTER, plant), 'roof']]);
    expect(await store.home('roof')).toEqual(up);
  });

  it('a page that showed samples sends none once they are taken away', async () => {
    const { store, saveHome, turn } = await setup();
    turn(false);

    await store.saveHome({ ...withPieces(STARTER, plant, bench), wallpaper: 'zellige' }, 'home');
    await expect(store.saveHome(withPieces(STARTER, bench), 'roof')).rejects.toThrow('taken away');

    expect(saveHome.mock.calls).toEqual([[withPieces(STARTER, plant), 'home']]);
    expect(kept.size).toBe(0);
  });

  it('taken away while a save is on its way, nothing is kept again', async () => {
    const { store, saveHome, turn } = await setup();
    let answer = () => {};
    saveHome.mockImplementationOnce(() => new Promise<void>((go) => (answer = go)));

    const done = store.saveHome(withPieces(STARTER, bench), 'home');
    await vi.waitFor(() => expect(saveHome).toHaveBeenCalled());
    turn(false);
    answer();
    await done;

    expect(kept.size).toBe(0);
  });

  it('two quick saves are sent one after the other, the last one read and kept', async () => {
    const { store, saveHome, again } = await setup();
    let answer = () => {};
    saveHome.mockImplementationOnce(() => new Promise<void>((go) => (answer = go)));
    const first = withPieces(STARTER, bench);
    const last = withPieces(STARTER, { ...bench, at: [2, 4] });

    const one = store.saveHome(first, 'home');
    await vi.waitFor(() => expect(saveHome).toHaveBeenCalledTimes(1));
    expect(await store.home()).toEqual(first);
    const two = store.saveHome(last, 'home');
    expect(await store.home()).toEqual(last);
    await new Promise((go) => setTimeout(go));
    expect(saveHome).toHaveBeenCalledTimes(1);
    answer();
    await Promise.all([one, two]);

    expect(saveHome).toHaveBeenCalledTimes(2);
    expect(await again().home()).toEqual(last);
  });

  it('an ordinary player’s save goes at once, while an earlier one still hangs', async () => {
    const { real, saveHome } = await setup();
    const plain = sampleStore(real, async () => null);
    await plain.profile();
    saveHome.mockImplementationOnce(() => new Promise<void>(() => {}));

    void plain.saveHome(STARTER, 'home');
    void plain.saveHome(withPieces(STARTER, plant), 'home');

    expect(saveHome.mock.calls).toEqual([
      [STARTER, 'home'],
      [withPieces(STARTER, plant), 'home'],
    ]);
  });

  it('a save that never answers fails after a while, and the next one goes', async () => {
    const { store, saveHome, again } = await setup();
    let answer = () => {};
    saveHome.mockImplementationOnce(() => new Promise<void>((go) => (answer = go)));
    vi.useFakeTimers();
    const last = withPieces(STARTER, { ...bench, at: [2, 4] });

    const failed = expect(store.saveHome(withPieces(STARTER, bench), 'home')).rejects.toThrow(
      'too long',
    );
    const next = store.saveHome(last, 'home');
    await vi.advanceTimersByTimeAsync(SAVE_LIMIT_MS);
    await failed;
    await next;
    vi.useRealTimers();
    // The first answers after all: what it held is not kept over the newer room.
    answer();
    await new Promise((go) => setTimeout(go));

    expect(saveHome).toHaveBeenCalledTimes(2);
    expect(await again().home()).toEqual(last);
  });

  it('a failed save keeps nothing, and the next one still goes', async () => {
    const { store, saveHome } = await setup();
    saveHome.mockRejectedValueOnce(new Error('offline'));

    await expect(store.saveHome(withPieces(STARTER, bench), 'home')).rejects.toThrow('offline');

    expect(await store.home()).toEqual(STARTER);
    await store.saveHome(withPieces(STARTER, bench), 'home');
    expect(await store.home()).toEqual(withPieces(STARTER, bench));
    expect(sentIds(saveHome)).not.toContain('home-bench');
  });

  it('a sample that no longer fits a room changed elsewhere stays out', async () => {
    const { real, store } = await setup();
    await store.saveHome(withPieces(STARTER, bench), 'home');
    // Another device moved the real plant onto the sample's place.
    const elsewhere = withPieces(STARTER, { ...plant, at: bench.at });
    await real.saveHome(elsewhere, 'home');

    expect(await store.home()).toEqual(elsewhere);
  });

  it.each([
    '{"rooms":{"home":{}}}',
    '{"rooms":{"home":{"pieces":"x"}}}',
    '{"rooms":{"home":{"pieces":[null],"wallpaper":7}}}',
    '{"rooms":"x","gear":7}',
  ])('a stored %s leaves the room readable', async (stored) => {
    const { store } = await setup();
    kept.set(triedKey(WHO.account), stored);

    await expect(store.home()).resolves.toEqual(STARTER);
  });

  it('with storage full, a look and a title the server saved don’t fail; a sample title does', async () => {
    const { real, store } = await setup();
    await store.achievements();
    const sample = ACHIEVEMENTS.find((a) => a.title)?.title ?? '';
    const hat = GEAR.find((g) => !g.starter && !OWNED.includes(g.id));
    if (!hat) throw new Error('no sample gear');
    const setAvatar = vi.spyOn(real, 'setAvatar').mockResolvedValue();
    const setTitle = vi.spyOn(real, 'setTitle').mockResolvedValue();
    const { avatar } = await real.profile();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const worn = { ...avatar, gear: { ...avatar.gear, [hat.slot]: hat.id } };
    await expect(store.setAvatar(worn)).resolves.toBe(undefined);
    await expect(store.setTitle('')).resolves.toBe(undefined);

    expect([setAvatar.mock.calls.length, setTitle.mock.calls]).toEqual([1, [['']]]);
    expect(warn).toHaveBeenCalledTimes(2);
    await expect(store.setTitle(sample)).rejects.toThrow('Quota');
  });

  it('with storage full, a real room’s save succeeds and a sample roof’s fails', async () => {
    const { store, saveHome } = await setup();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(store.saveHome(withPieces(STARTER, plant, bench), 'home')).resolves.toBe(
      undefined,
    );
    expect(warn).toHaveBeenCalled();
    expect(saveHome.mock.calls).toEqual([[withPieces(STARTER, plant), 'home']]);
    await expect(store.saveHome(withPieces(ROOF_STARTER, bench), 'roof')).rejects.toThrow('Quota');
  });

  it('keeps its rooms under the key that goes with the samples and wakes no tab', async () => {
    const { store } = await setup();
    await store.saveHome(withPieces(STARTER, bench), 'home');
    expect([...kept.keys()]).toEqual([triedKey(WHO.account)]);
    expect(triedKey(WHO.account).endsWith(':tried')).toBe(true);
  });
});
