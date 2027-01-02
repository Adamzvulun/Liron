import { describe, expect, it } from 'vitest';
import type { Chest, TodaysContracts } from '../progress/store.ts';
import type { SubjectInfo } from '../subject.ts';
import { chestName, chestOdds, chestReason, chestShelf } from './chests.ts';
import { lootOf } from './loot.ts';

const tower: SubjectInfo = {
  id: 'morse',
  place: 'Signal Tower',
  tagline: 't',
  teaches: 't',
  guildColor: 'red',
  building: 'tower',
};

const chest = (source: Chest['source'], sourceKey: string, kind = 'brass'): Chest => ({
  id: `${source}-${sourceKey}`,
  kind,
  source,
  sourceKey,
});

const board = (paid: boolean[]): TodaysContracts => ({
  day: '2026-11-09',
  gold: 0,
  paidNow: [],
  contracts: paid.map((p, i) => ({
    id: `c${i}`,
    subject: null,
    text: 't',
    target: 1,
    progress: p ? 1 : 0,
    gold: 10,
    paid: p,
  })),
});

describe('reward chests (ADR 0033)', () => {
  it('names each kind from content/core/chests.json', () => {
    expect(chestName('wooden')).toBe('Wooden chest');
    expect(chestName('jeweled')).toBe('Jeweled chest');
    expect(chestName('nope')).toBe('Chest');
  });

  it('says what a chest may hold, from content/core/chests.json', () => {
    expect(chestOdds('wooden')).toMatchObject({
      gold: [15, 40],
      gemChance: 0.05,
      gearChance: 0.1,
      shieldChance: 0.05,
    });
    expect(chestOdds('jeweled')).toMatchObject({ gems: [1, 2], gemChance: 1 });
    expect(chestOdds('nope')).toBeUndefined();
    // An entry of the file that isn’t a chest.
    expect(chestOdds('contracts')).toBeUndefined();
  });

  it('says a Market chest was bought, not that a streak gave it', () => {
    expect(chestReason(chest('market', 'a-key'), [tower])).toBe('Bought at the Market');
  });

  it('says what earned each chest, then shows today’s contract chest while it’s locked', () => {
    const shelf = chestShelf(
      [
        chest('contracts', '2026-11-08', 'wooden'),
        chest('trial', 'morse:1'),
        chest('streak', '2026-11-09:30', 'jeweled'),
      ],
      board([true, false, true]),
      [tower],
    );
    expect(shelf.map((c) => [c.name, c.reason])).toEqual([
      ['Wooden chest', 'For finishing a day’s three contracts'],
      ['Brass chest', 'Signal Tower: chapter 1 trial passed'],
      ['Jeweled chest', 'For a 30-day streak'],
      ['Wooden chest', 'Finish all three of today’s contracts to open it'],
    ]);
    expect(shelf[3]).toMatchObject({ id: null, kind: 'wooden', seals: { done: 2, of: 3 } });
  });

  it('names the hall whose trial was passed, and says when a milestone check gave the chest', () => {
    const inn: SubjectInfo = { ...tower, id: 'inn', place: 'The Inn' };
    const reasons = chestShelf([chest('trial', 'inn:2'), chest('milestone', 'first')], null, [
      tower,
      inn,
    ]).map((c) => c.reason);
    expect(reasons).toEqual(['The Inn: chapter 2 trial passed', 'For your first milestone check']);
  });

  it('still reads well for a trial chest from a hall that isn’t listed', () => {
    const [shown] = chestShelf([chest('trial', 'gone:1')], null, [tower]);
    expect(shown?.reason).toBe('A: chapter 1 trial passed');
  });

  it('shows no locked chest for a board of one, picked before any subject (review, 2026-11-19)', () => {
    expect(chestShelf([], board([false]), [tower])).toEqual([]);
  });

  it('in a world event’s week, today’s locked chest is the event’s (task 4.4)', () => {
    const shelf = chestShelf([], board([false, false, true]), [], 'olive-chest');
    expect(shelf).toEqual([
      expect.objectContaining({ id: null, kind: 'olive-chest', name: 'Olive-wood chest' }),
    ]);
  });

  it('drops the locked chest once all three are done, and shows none without contracts', () => {
    expect(chestShelf([], board([true, true, true]), [])).toEqual([]);
    expect(chestShelf([], null, [])).toEqual([]);
  });

  it('says one gem, not “gems”, and gives each line its picture', () => {
    const one = lootOf({
      kind: 'brass',
      gold: 50,
      gems: 1,
      item: 'cloak',
      itemGold: 0,
      shield: true,
      shieldGold: 0,
    });
    expect(one.map((l) => [l.icon, l.text])).toEqual([
      ['coin', '+50 gold'],
      ['gem', '+1 gem'],
      [undefined, 'Merchant cloak, new to wear'],
      ['shield', 'A streak shield'],
    ]);
  });

  it('lists what came out, with gear already owned and a third shield paid as gold', () => {
    const base = { kind: 'brass', gold: 50, gems: 0, item: null, itemGold: 0 };
    expect(lootOf({ ...base, shield: false, shieldGold: 0 }).map((l) => l.text)).toEqual([
      '+50 gold',
    ]);
    expect(
      lootOf({ ...base, gems: 2, item: 'cloak', shield: true, shieldGold: 0 }).map((l) => l.text),
    ).toEqual(['+50 gold', '+2 gems', 'Merchant cloak, new to wear', 'A streak shield']);
    expect(
      lootOf({ ...base, item: 'home-plant', shield: false, shieldGold: 0 }).map((l) => l.text),
    ).toEqual(['+50 gold', 'Plant, new for your room']);
    // Gear or a shield paid as gold shows a coin.
    expect(
      lootOf({ ...base, item: 'boots', itemGold: 60, shield: true, shieldGold: 120 }).map((l) => [
        l.icon,
        l.text,
      ]),
    ).toEqual([
      ['coin', '+50 gold'],
      ['coin', 'Copper-toe boots, already yours: +60 gold'],
      ['coin', 'Streak shield, you hold 2: +120 gold'],
    ]);
  });
});
