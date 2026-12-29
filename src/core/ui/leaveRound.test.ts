import { describe, expect, it, vi } from 'vitest';
import { playsOn, question, staysInRound } from './leaveRound.ts';

const key = (name: string, altKey = false) => ({
  key: name,
  altKey,
  ctrlKey: false,
  metaKey: false,
});

describe('leaving a round (#1416)', () => {
  it('lets the player go when no round asks', () => {
    expect(staysInRound(1000)).toBe(false);
  });

  it('asks once, takes a double tap as one press, and lets the second press leave', () => {
    const shown = vi.fn();
    const q = question(shown);
    expect(staysInRound(1000)).toBe(true);
    expect(shown).toHaveBeenCalledWith(true);
    expect(staysInRound(1200)).toBe(true);
    expect(staysInRound(1600)).toBe(false);
    q.done();
    expect(staysInRound(1700)).toBe(false);
  });

  it('lets go of the round as the way back leaves it, so it can’t ask a second step', () => {
    const drop = vi.fn();
    const q = question(() => {}, drop);
    expect(staysInRound(1000)).toBe(true);
    expect(drop).not.toHaveBeenCalled();
    expect(staysInRound(1600)).toBe(false);
    expect(drop).toHaveBeenCalledOnce();
    q.done();
  });

  it('asks again after the player plays on', () => {
    const shown = vi.fn();
    const q = question(shown);
    q.ask(1000);
    q.playOn();
    expect(shown).toHaveBeenLastCalledWith(false);
    expect(q.ask(2000)).toBe(true);
    q.done();
  });

  it('keeps the question through the keys of the browser’s own Back', () => {
    expect([key('Alt', true), key('ArrowLeft', true), key('Tab')].map(playsOn)).toEqual([
      false,
      false,
      false,
    ]);
    expect([key('k'), key(' '), key('Enter'), key('Backspace')].every(playsOn)).toBe(true);
  });
});
