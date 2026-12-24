import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { DEFAULT_LOOK, GEAR, type Look } from '../avatar/looks.ts';
import { createPlayer } from '../player/player.ts';
import { memoryStore } from '../progress/store.ts';
import { sampleStore } from './sampleGear.ts';
import type { SamplesOn } from './samples.ts';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});

const TITLED = ACHIEVEMENTS.flatMap((a) => (a.title ? [{ id: a.id, title: a.title }] : []));
const [FIRST, SECOND] = TITLED as [(typeof TITLED)[number], (typeof TITLED)[number]];

const WHO: SamplesOn = { account: 'keeper', since: '2026-12-23T00:00:00.000Z' };

function setup() {
  const real = memoryStore();
  let who: SamplesOn | null = WHO;
  const setAvatar = vi.spyOn(real, 'setAvatar');
  const setTitle = vi.spyOn(real, 'setTitle');
  const store = sampleStore(real, async () => who);
  return { real, store, setAvatar, setTitle, turn: (on: boolean) => (who = on ? WHO : null) };
}

const sampleLook: Look = {
  ...DEFAULT_LOOK,
  skin: 'umber',
  dye: 'rose-dye',
  gear: { torso: 'operator-coat', head: 'signal-cap', back: 'satchel', hand: 'staff' },
};

describe('the keeper’s sample gear (#1216)', () => {
  it('a save names no sample; real changes are saved and sample slots keep theirs', async () => {
    const { real, store, setAvatar } = setup();
    await real.setAvatar({ ...DEFAULT_LOOK, gear: { torso: 'tunic', head: 'wrap' } });
    setAvatar.mockClear();
    await store.profile();

    await store.setAvatar(sampleLook);

    expect(setAvatar.mock.calls).toEqual([
      [
        {
          ...DEFAULT_LOOK,
          skin: 'umber',
          dye: undefined,
          gear: { torso: 'tunic', head: 'wrap', back: 'satchel', hand: 'staff' },
        },
      ],
    ]);
    // Worn on this device, after a reload too.
    const shown = (await store.profile()).avatar;
    expect(shown.gear).toEqual(sampleLook.gear);
    expect(shown.dye).toBe('rose-dye');
    expect(shown.skin).toBe('umber');
  });

  it('a page that showed samples sends none after they are taken away', async () => {
    const { store, setAvatar, turn } = setup();
    await store.profile();
    turn(false);

    await store.setAvatar(sampleLook);

    expect(JSON.stringify(setAvatar.mock.calls)).not.toMatch(/operator-coat|signal-cap|rose-dye/);
    expect((await store.profile()).avatar.gear.torso).toBe('tunic');
  });

  it('a failed save keeps nothing', async () => {
    const { store, setAvatar } = setup();
    await store.profile();
    setAvatar.mockRejectedValueOnce(new Error('offline'));

    await expect(store.setAvatar(sampleLook)).rejects.toThrow('offline');

    expect((await store.profile()).avatar.gear.head).toBeUndefined();
  });

  it('shows every achievement earned and never sends a sample title', async () => {
    const { real, store, setTitle, turn } = setup();
    const [mine, sample] = [FIRST, SECOND];
    real.earnAchievement(mine.id);
    const all = await store.achievements();
    expect(all.achievements.every((a) => a.earnedAt)).toBe(true);
    expect(all.achievements.find((a) => a.id === mine.id)?.sample).toBeUndefined();
    expect(all.achievements.find((a) => a.id === sample.id)?.sample).toBe(true);
    expect(all.gems).toBe((await real.achievements()).gems);

    await store.setTitle(mine.title);
    await store.setTitle(sample.title);

    expect(setTitle.mock.calls).toEqual([[mine.title]]);
    expect((await store.profile()).title).toBe(sample.title);
    expect((await real.profile()).title).toBe(mine.title);

    turn(false);
    await expect(store.setTitle(sample.title)).rejects.toThrow();
    expect((await store.profile()).title).toBe(mine.title);
    expect(setTitle.mock.calls).toEqual([[mine.title]]);
  });

  it('a real choice replaces a sample title', async () => {
    const { store } = setup();
    await store.achievements();
    await store.setTitle(FIRST.title);

    await store.setTitle('');

    expect((await store.profile()).title).toBe('');
  });

  it('a real title is sent even if the samples couldn’t be read while the wall loaded', async () => {
    const { real, store, setTitle, turn } = setup();
    real.earnAchievement(FIRST.id);
    turn(false);
    await store.achievements();
    turn(true);

    await store.setTitle(FIRST.title);

    expect(setTitle.mock.calls).toEqual([[FIRST.title]]);
  });

  it('a tried title that is later earned is a sample no longer', async () => {
    const { real, store, setTitle } = setup();
    real.earnAchievement(FIRST.id);
    await store.achievements();
    await store.setTitle(FIRST.title);
    await store.setTitle(SECOND.title);
    real.earnAchievement(SECOND.id);

    expect((await store.achievements()).title).toBe(FIRST.title);

    const shown = await store.profile();
    expect(shown.title).toBe(FIRST.title);
    expect(shown.sample?.titles).not.toContain(SECOND.title);
    await store.setTitle(SECOND.title);
    expect(setTitle.mock.calls).toEqual([[FIRST.title], [SECOND.title]]);
  });

  it('a profile read after the wall still marks every sample title, until they are off', async () => {
    const { store, turn } = setup();
    await store.achievements();

    expect((await store.profile()).sample?.titles).toEqual(TITLED.map((t) => t.title));

    turn(false);
    expect((await store.profile()).sample).toBeUndefined();
  });

  it('a real dye stays saved under a sample dye', async () => {
    const { real, store, setAvatar } = setup();
    const profile = await real.profile();
    vi.spyOn(real, 'profile').mockResolvedValue({
      ...profile,
      owned: ['crimson-dye'],
      avatar: { ...profile.avatar, dye: 'crimson-dye' },
    });

    await store.setAvatar({ ...DEFAULT_LOOK, dye: 'rose-dye' });

    expect(setAvatar.mock.calls[0]?.[0].dye).toBe('crimson-dye');
  });

  it('with the samples off, nothing differs', async () => {
    const { real, store, setAvatar, turn } = setup();
    turn(false);
    const read = vi.spyOn(real, 'profile');

    expect((await store.profile()).sample).toBeUndefined();
    expect((await store.achievements()).achievements.some((a) => a.sample)).toBe(false);
    read.mockClear();
    await store.setAvatar(sampleLook);

    expect(setAvatar.mock.calls).toEqual([[sampleLook]]);
    expect(read).not.toHaveBeenCalled();
  });

  it('the square wears no sample when the samples went away before the save', async () => {
    const { store, turn } = setup();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    turn(false);

    await player.setAvatar(sampleLook);

    // The starters picked are saved; the sample coat and cap are not worn.
    expect(player.getSnapshot().profile?.avatar.gear).toEqual({
      torso: 'tunic',
      back: 'satchel',
      hand: 'staff',
    });
    expect(player.getSnapshot().profile?.sample).toBeUndefined();
  });

  it('a late read-back of an older save doesn’t cover a newer look', async () => {
    const { store } = setup();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const read = store.profile.bind(store);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    // The first read-back is read at once and answers last.
    vi.spyOn(store, 'profile').mockImplementationOnce(async () => {
      const early = await read();
      await held;
      return early;
    });

    const first = player.setAvatar({ ...DEFAULT_LOOK, gear: { back: 'satchel' } });
    await vi.waitFor(() => expect(store.profile).toHaveBeenCalledTimes(1));
    await player.setAvatar({ ...DEFAULT_LOOK, gear: { hand: 'staff' } });
    release();
    await first;

    expect(player.getSnapshot().profile?.avatar.gear).toEqual({ hand: 'staff' });
  });

  it('the player’s name plate knows a sample title once it is worn', async () => {
    const { store } = setup();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadAchievements();
    const { title } = FIRST;

    await player.setTitle(title);

    expect(player.getSnapshot().profile?.sample?.titles).toContain(title);
    expect(player.getSnapshot().profile?.sample?.gear).toContain(GEAR.find((g) => !g.starter)?.id);
  });
});
