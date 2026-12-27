import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { measure, PEAK_CEILING, TARGET_LUFS } from '../api/_loudness.ts';
import { frameCrc, frames, shiftGain, STEP, stepsFor } from '../scripts/level-audio.ts';

const AUDIO = join(import.meta.dirname, '..', 'public', 'audio');
const LIST = join(import.meta.dirname, '..', 'scripts', 'audio-levels.json');

describe('every recording is at one loudness (#1661)', () => {
  const list = (existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : []) as {
    file: string;
    sha256: string;
    lufs: number;
    peak: number;
  }[];
  const files = readdirSync(AUDIO, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.mp3'))
    .map((f) => f.replaceAll('\\', '/'))
    .sort();
  const fix = 'run node scripts/level-audio.ts';

  it('each file is on the list as it is now, and each entry has its file', () => {
    expect(list.map((e) => e.file).sort(), fix).toEqual(files);
    const changed = list.filter(
      (e) =>
        createHash('sha256')
          .update(readFileSync(join(AUDIO, e.file)))
          .digest('hex') !== e.sha256,
    );
    expect(changed, fix).toEqual([]);
  });

  it('each is within 1 dB of the target and under the peak ceiling', () => {
    expect(list.length, fix).toBeGreaterThan(0);
    const off = list.filter(
      (e) => !(Math.abs(e.lufs - TARGET_LUFS) <= 1 && e.peak <= PEAK_CEILING),
    );
    expect(off, fix).toEqual([]);
  });
});

/** Whole frames made by hand, each granule's global_gain at `gain` and some data in it. */
function made(mpeg1: boolean, stereo: boolean, crc: boolean, gain: number) {
  const channels = stereo ? 2 : 1;
  const side = mpeg1 ? (stereo ? 32 : 17) : stereo ? 17 : 9;
  // 64 kb/s at 44100 Hz (MPEG-1) or 22050 Hz (MPEG-2): 208 bytes either way.
  const length = 208;
  const frame = new Uint8Array(length);
  frame.set([0xff, (mpeg1 ? 0xfa : 0xf2) | (crc ? 0 : 1), mpeg1 ? 0x50 : 0x80, stereo ? 0 : 0xc0]);
  const start = (crc ? 6 : 4) * 8;
  const put = (at: number, n: number, v: number) => {
    for (let k = 0; k < n; k++)
      if ((v >> (n - 1 - k)) & 1)
        frame[(at + k) >> 3] = (frame[(at + k) >> 3] ?? 0) | (0x80 >> ((at + k) & 7));
  };
  const head = mpeg1 ? 9 + (stereo ? 3 : 5) + 4 * channels : 8 + channels;
  const gains: number[] = [];
  for (let i = 0; i < (mpeg1 ? 2 : 1) * channels; i++) {
    const from = start + head + i * (mpeg1 ? 59 : 63);
    put(from, 12, 100);
    put(from + 21, 8, gain);
    gains.push(from + 21);
  }
  if (crc) {
    const c = frameCrc(frame, 0, side);
    frame.set([c >> 8, c & 0xff], 4);
  }
  return { bytes: new Uint8Array([...frame, ...frame]), gains, side, length };
}

const changedBits = (a: Uint8Array, b: Uint8Array) =>
  [...a.keys()].flatMap((i) =>
    [0, 1, 2, 3, 4, 5, 6, 7]
      .filter((k) => (((a[i] ?? 0) ^ (b[i] ?? 0)) << k) & 0x80)
      .map((k) => i * 8 + k),
  );
const byte = (b: Uint8Array, bit: number) =>
  [...Array(8).keys()].reduce(
    (v, k) => (v << 1) | (((b[(bit + k) >> 3] ?? 0) >> (7 - ((bit + k) & 7))) & 1),
    0,
  );

describe('the volume in an MP3 frame', () => {
  for (const [name, mpeg1, stereo, crc] of [
    ['MPEG-2 mono', false, false, false],
    ['MPEG-2 stereo, CRC', false, true, true],
    ['MPEG-1 mono, CRC', true, false, true],
    ['MPEG-1 stereo', true, true, false],
  ] as const) {
    it(`${name}: only global_gain and the CRC change`, () => {
      const { bytes, gains, side, length } = made(mpeg1, stereo, crc, 150);
      const out = shiftGain(bytes, -3);
      expect(out.length).toBe(bytes.length);
      expect(frames(out).length).toBe(2);
      const all = [...gains, ...gains.map((g) => g + length * 8)];
      for (const g of all) expect(byte(out, g)).toBe(147);
      const allowed = (bit: number) =>
        all.some((g) => bit >= g && bit < g + 8) ||
        (crc && bit % (length * 8) >= 32 && bit % (length * 8) < 48);
      expect(changedBits(bytes, out).filter((b) => !allowed(b))).toEqual([]);
      if (crc) expect(((out[4] ?? 0) << 8) | (out[5] ?? 0)).toBe(frameCrc(out, 0, side));
      expect(shiftGain(out, 3)).toEqual(bytes);
    });
  }

  it('one of the app’s own files: the same frames, its checksums kept true, and back exactly', () => {
    const mp3 = new Uint8Array(readFileSync(join(AUDIO, 'phrases', 'asfe.mp3')));
    const out = shiftGain(mp3, -2);
    expect(out.length).toBe(mp3.length);
    expect(frames(out)).toEqual(frames(mp3));
    // The first frame is the Info tag: only its two checksums, four bytes, move.
    const [info = { at: 0, length: 0 }] = frames(mp3);
    const inTag = changedBits(mp3, out)
      .map((bit) => bit >> 3)
      .filter((at) => at < info.at + info.length);
    const moved = [...new Set(inTag)];
    expect(moved.length).toBeGreaterThan(0);
    expect(Math.max(...moved) - Math.min(...moved)).toBeLessThan(4);
    expect(shiftGain(out, 2)).toEqual(mp3);
  });

  it('refuses a gain outside 0..255, and what isn’t an MP3', () => {
    expect(() => shiftGain(made(false, false, false, 1).bytes, -2)).toThrow(/0\.\.255/);
    expect(() => shiftGain(made(false, false, false, 254).bytes, 2)).toThrow(/0\.\.255/);
    expect(() => shiftGain(new TextEncoder().encode('not sound'), 1)).toThrow(/MP3/);
  });

  it('leaves a granule marked silent (global_gain 0) as it is', () => {
    const { bytes } = made(false, false, false, 0);
    expect(shiftGain(bytes, -3)).toEqual(bytes);
    expect(shiftGain(bytes, 3)).toEqual(bytes);
  });

  it('moves toward the target in whole steps, never past the peak ceiling, and then stays', () => {
    expect(stepsFor(TARGET_LUFS + 6, -1.5)).toBe(-4);
    expect(stepsFor(TARGET_LUFS - 6, -20)).toBe(4);
    expect(stepsFor(TARGET_LUFS - 6, -4)).toBe(1);
    for (let off = -9; off <= 9; off += 0.1) {
      const steps = stepsFor(TARGET_LUFS + off, -20);
      expect(Math.abs(off + steps * STEP)).toBeLessThanOrEqual(STEP / 2 + 1e-9);
      expect(stepsFor(TARGET_LUFS + off + steps * STEP, -20 + steps * STEP) + 0).toBe(0);
    }
  });
});

const tone = (hz: number, rate: number, amplitude: number, seconds: number, phase = 0) =>
  Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate + phase),
  );

describe('the loudness measure (#1661)', () => {
  // BS.1770: a full-scale 997 Hz sine in one channel reads -3.01 LUFS.
  for (const rate of [22050, 48000]) {
    it(`reads the standard’s tone right at ${rate} Hz`, () => {
      expect(measure([tone(997, rate, 0.1, 2)], rate).lufs).toBeCloseTo(-23.01, 1);
    });
  }

  it('weights low and high tones the same at both rates', () => {
    for (const hz of [60, 2000, 6000]) {
      const at = (rate: number) => measure([tone(hz, rate, 0.1, 2)], rate).lufs;
      expect(Math.abs(at(22050) - at(48000))).toBeLessThan(0.2);
    }
  });

  it('takes the loudest 0.4 s: silence around changes nothing, a shorter burst counts as less', () => {
    const rate = 24000;
    const full = tone(997, rate, 0.1, 0.4);
    const long = new Float32Array(rate * 3);
    long.set(full, rate);
    expect(measure([long], rate).lufs).toBeCloseTo(measure([full], rate).lufs, 2);
    expect(measure([tone(997, rate, 0.1, 0.1)], rate).lufs).toBeCloseTo(-29.03, 0);
    expect(measure([new Float32Array(rate)], rate).lufs).toBe(-Infinity);
  });

  it('finds the peak between two samples', () => {
    // A quarter of the rate, sampled 45 degrees off its crests: every sample is 3 dB below them.
    const { peak } = measure([tone(12000, 48000, 0.5, 0.5, Math.PI / 4)], 48000);
    expect(peak).toBeCloseTo(-6.02, 0);
  });
});
