import { describe, expect, it } from 'vitest';
import { COMBO_CAP, COMBO_XP, comboBonus, combosOf } from './combo.ts';

const rights = (n: number) => Array.from({ length: n }, () => true);

describe('combo bonus (#787)', () => {
  it('counts a combo at 5 right in a row, not 4', () => {
    expect(combosOf(rights(4))).toBe(0);
    expect(combosOf(rights(5))).toBe(1);
    expect(combosOf(rights(9))).toBe(1);
    expect(combosOf(rights(10))).toBe(2);
    expect(combosOf([])).toBe(0);
  });

  it('starts the run over after a miss', () => {
    expect(combosOf([...rights(4), false, ...rights(4)])).toBe(0);
    expect(combosOf([...rights(5), false, ...rights(5)])).toBe(2);
  });

  it('pays a little XP, capped for the session', () => {
    expect(comboBonus(rights(5))).toBe(COMBO_XP);
    expect(comboBonus(rights(5 * COMBO_CAP))).toBe(COMBO_CAP * COMBO_XP);
    expect(comboBonus(rights(5 * COMBO_CAP + 10))).toBe(COMBO_CAP * COMBO_XP);
  });
});
