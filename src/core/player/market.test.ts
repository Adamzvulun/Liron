import { describe, expect, it } from 'vitest';
import type { Ware } from '../progress/store.ts';
import { isFurniture, READING_HOME, UNREAD_HOME, wareName, wareNote, whereIs } from './market.ts';

const ware = (over: Partial<Ware>): Ware =>
  ({
    id: 'tarboosh',
    kind: 'gear',
    slot: 'head',
    rarity: 'common',
    price: 60,
    owned: false,
    affordable: true,
    ...over,
  }) as Ware;

describe('the Market’s labels', () => {
  it('names gear, dyes and the shield', () => {
    expect(wareName({ id: 'tarboosh' })).toBe('Red tarboosh');
    expect(wareName({ id: 'rose-dye' })).toBe('Rose dye');
    expect(wareName({ id: 'streak-shield' })).toBe('Streak shield');
  });

  it('says what the streak shield does and how many can be held', () => {
    expect(wareNote(ware({ id: 'streak-shield', kind: 'functional', slot: null }))).toBe(
      'Saves your streak on a missed day. Hold up to 2.',
    );
  });

  it('says what a piece of gear is, and calls a pet a companion', () => {
    expect(wareNote(ware({}))).toBe('Common · head');
    expect(wareNote(ware({ id: 'fennec', slot: 'pet', rarity: 'rare' }))).toBe('Rare · companion');
  });

  it('says what a dye does', () => {
    expect(wareNote(ware({ id: 'rose-dye', kind: 'color', slot: null }))).toBe(
      'Dyes your traveler’s tunic.',
    );
  });

  it('names furniture, and says whether it stands in the room or hangs on the wall (#443)', () => {
    expect(wareName({ id: 'home-chair' })).toBe('Chair');
    expect(wareName({ id: 'home-desert' })).toBe('Desert picture');
    expect(wareName({ id: 'wallpaper-zellige' })).toBe('Zellige tiles');
    expect(
      wareNote(ware({ id: 'floor-dark-oak', kind: 'style', slot: null, rarity: 'rare' })),
    ).toBe('Rare · for your room');
    expect(wareNote(ware({ id: 'home-chair', kind: 'furniture', slot: null }))).toBe(
      'Common · for your room',
    );
    expect(
      wareNote(ware({ id: 'home-clock', kind: 'furniture', slot: null, rarity: 'rare' })),
    ).toBe('Rare · for your wall');
  });

  it('takes only furniture and room styles as for the room', () => {
    expect(isFurniture('home-chair')).toBe(true);
    expect(isFurniture('wallpaper-zellige')).toBe(true);
    // The content lists more than what is sold: the rooms, their old pieces, the notes.
    expect(isFurniture('home:bed')).toBe(false);
  });

  it('says that your room is being read, or couldn’t be (#1365)', () => {
    expect(READING_HOME).toBe('Reading your room…');
    expect(UNREAD_HOME).toBe(
      'Your room couldn’t be read, so these are the starting walls and floor. Check your connection.',
    );
  });
});

describe('where a bought ware is found (#1418)', () => {
  const of = (id: string, kind: Ware['kind'], slot: string | null = null) =>
    whereIs({ id, kind, slot, rarity: 'common', price: 1, owned: true, affordable: true });

  it('names the heading each screen shows', () => {
    expect(of('tarboosh', 'gear', 'head')).toBe('In the Wardrobe, look under Gear, then Head.');
    expect(of('sand-cat', 'gear', 'pet')).toBe('In the Wardrobe, look under Gear, then Companion.');
    expect(of('indigo', 'color')).toBe('In the Wardrobe, look under Gear, then Tunic dye.');
    expect(of('chair', 'furniture')).toBe(
      'At your house, press Decorate. It’s under “In the tray”.',
    );
    expect(of('floor-terracotta', 'style')).toBe(
      'At your house, press Decorate, then choose it under Floor.',
    );
    expect(of('wallpaper-zellige', 'style')).toBe(
      'At your house, press Decorate, then choose it under Wallpaper.',
    );
  });
});
