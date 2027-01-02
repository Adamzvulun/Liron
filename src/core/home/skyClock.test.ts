import { afterEach, expect, it, vi } from 'vitest';
import { skyAngles, TURNS } from './skyClock.ts';

afterEach(() => vi.unstubAllEnvs());

const after = (at: Date, minutes: number) => new Date(at.getTime() + minutes * 60_000);

it('turns each planet in its own time, slower the farther out', () => {
  expect([...TURNS].sort((a, b) => a - b)).toEqual([...TURNS]);
  const at = new Date('2027-01-02T10:17:00Z');
  const now = skyAngles(at);
  TURNS.forEach((turn, i) => {
    expect(skyAngles(after(at, turn))[i]).toBeCloseTo(Number(now[i]));
    expect((Number(skyAngles(after(at, turn / 4))[i]) - Number(now[i]) + 360) % 360).toBeCloseTo(
      90,
    );
  });
});

it('stands the day’s planet at the top at noon, by the device’s clock', () => {
  for (const tz of ['America/New_York', 'Asia/Kolkata', 'Pacific/Kiritimati']) {
    vi.stubEnv('TZ', tz);
    expect(skyAngles(new Date(2027, 0, 2, 12, 0))[1]).toBe(0);
    expect(skyAngles(new Date(2027, 0, 2, 18, 0))[1]).toBe(90);
    expect(skyAngles(new Date(2027, 0, 2, 0, 0))[1]).toBe(180);
    expect(skyAngles(new Date(2027, 2, 14, 12, 0))[1]).toBe(0);
  }
});

it('shows the others the same everywhere, and holds them for the whole minute', () => {
  const at = new Date('2027-01-02T10:17:00Z');
  const others = (d: Date) => skyAngles(d).filter((_, i) => i !== 1);
  vi.stubEnv('TZ', 'Asia/Kolkata');
  const there = others(at);
  vi.stubEnv('TZ', 'Pacific/Pago_Pago');
  expect(others(at)).toEqual(there);
  expect(others(new Date('2027-01-02T10:17:59.999Z'))).toEqual(there);
});
