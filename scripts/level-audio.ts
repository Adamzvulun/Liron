// Brings every recording in public/audio to one loudness (#1661, docs/design/sound.md) without
// encoding it again: each MP3 frame carries its own volume, global_gain, in steps of 1.5 dB. Writes
// content/audio-levels.json, which a test holds the files to. Safe to run again.
//
//   node scripts/level-audio.ts [folder [list]]
//
// Needs ffmpeg on the path, to decode for measuring.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measure, PEAK_CEILING, TARGET_LUFS } from '../api/_loudness.ts';

const AUDIO = fileURLToPath(new URL('../public/audio/', import.meta.url));
const LIST = fileURLToPath(new URL('../content/audio-levels.json', import.meta.url));
/** One step of global_gain: a quarter of a power of two, 1.505 dB. */
export const STEP = 20 * Math.log10(2 ** 0.25);

const KBPS1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [44100, 48000, 32000];

/** An MPEG Layer III frame's header at `at`, or null when there is none. */
function frameAt(b: Uint8Array, at: number) {
  if (b[at] !== 0xff || ((b[at + 1] ?? 0) & 0xe0) !== 0xe0) return null;
  const version = ((b[at + 1] ?? 0) >> 3) & 3; // 3 is MPEG-1, 2 is MPEG-2, 0 is MPEG-2.5
  const layer = ((b[at + 1] ?? 0) >> 1) & 3; // 1 is Layer III
  const mpeg1 = version === 3;
  const kbps = (mpeg1 ? KBPS1 : KBPS2)[(b[at + 2] ?? 0) >> 4];
  const base = RATES[((b[at + 2] ?? 0) >> 2) & 3];
  if (version === 1 || layer !== 1 || !kbps || !base) return null;
  const rate = mpeg1 ? base : version === 2 ? base / 2 : base / 4;
  const length =
    Math.floor(((mpeg1 ? 144 : 72) * kbps * 1000) / rate) + (((b[at + 2] ?? 0) >> 1) & 1);
  const channels = (b[at + 3] ?? 0) >> 6 === 3 ? 1 : 2;
  const crc = ((b[at + 1] ?? 0) & 1) === 0;
  const side = mpeg1 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17;
  return { mpeg1, rate, channels, crc, side, length, start: at + (crc ? 6 : 4) };
}

/** The offset of each frame, past an ID3v2 tag. Anything that isn't a whole file of frames throws. */
export function frames(b: Uint8Array) {
  let at = 0;
  if (String.fromCharCode(...b.subarray(0, 3)) === 'ID3') {
    const size = ((b[6] ?? 0) << 21) | ((b[7] ?? 0) << 14) | ((b[8] ?? 0) << 7) | (b[9] ?? 0);
    at = 10 + size + ((b[5] ?? 0) & 0x10 ? 10 : 0);
  }
  const out: (NonNullable<ReturnType<typeof frameAt>> & { at: number })[] = [];
  while (at < b.length) {
    // An ID3v1 tag may close the file.
    if (b.length - at === 128 && String.fromCharCode(...b.subarray(at, at + 3)) === 'TAG') break;
    const f = frameAt(b, at);
    if (!f || at + f.length > b.length) throw new Error(`not an MP3 frame at byte ${at}`);
    out.push({ ...f, at });
    at += f.length;
  }
  if (!out.length) throw new Error('no MP3 frames');
  return out;
}

const bits = (b: Uint8Array, from: number, n: number) => {
  let v = 0;
  for (let i = from; i < from + n; i++) v = (v << 1) | (((b[i >> 3] ?? 0) >> (7 - (i & 7))) & 1);
  return v;
};

/** CRC-16 over the header's last two bytes and the side info (ISO 11172-3). */
export function frameCrc(b: Uint8Array, at: number, side: number): number {
  let crc = 0xffff;
  const bytes = [b[at + 2] ?? 0, b[at + 3] ?? 0, ...b.subarray(at + 6, at + 6 + side)];
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x8005) & 0xffff : crc << 1;
  }
  return crc & 0xffff;
}

/** The CRC of LAME's tag, which covers the tag itself and, apart, all the audio after it. */
function lameCrc(b: Uint8Array): number {
  let crc = 0;
  for (const byte of b) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc;
}

const read16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const write16 = (b: Uint8Array, at: number, v: number) => b.set([v >> 8, v & 0xff], at);

/**
 * A copy of the MP3, `steps` × 1.5 dB louder (quieter below zero). Only global_gain changes, and the
 * checksums that cover it. A value that would leave 0..255 throws.
 */
export function shiftGain(mp3: Uint8Array, steps: number): Uint8Array {
  const out = Uint8Array.from(mp3);
  const all = frames(out);
  const first = all[0];
  if (!first) return out;
  const tag = first.start + first.side;
  // The Xing/Info frame holds no sound: it is left as it is, apart from its checksums.
  const info = ['Xing', 'Info'].includes(String.fromCharCode(...out.subarray(tag, tag + 4)));
  for (const f of info ? all.slice(1) : all) {
    const granules = f.mpeg1 ? 2 : 1;
    // What precedes the granules: main_data_begin, private bits and, in MPEG-1, scfsi.
    const head = f.mpeg1 ? 9 + (f.channels === 1 ? 5 : 3) + 4 * f.channels : 8 + f.channels;
    const each = f.mpeg1 ? 59 : 63;
    for (let i = 0; i < granules * f.channels; i++) {
      // global_gain follows part2_3_length (12 bits) and big_values (9).
      const at = f.start * 8 + head + i * each + 12 + 9;
      const gain = bits(out, at, 8);
      // 0 is the encoder's mark for silence (at least 210 dB down): it stays, as mp3gain leaves it.
      if (gain === 0) continue;
      const next = gain + steps;
      if (next < 0 || next > 255) {
        throw new Error(`global_gain ${gain} moved by ${steps} leaves 0..255, at byte ${f.at}`);
      }
      for (let k = 0; k < 8; k++) {
        const bit = at + k;
        const mask = 0x80 >> (bit & 7);
        out[bit >> 3] =
          (next >> (7 - k)) & 1 ? (out[bit >> 3] ?? 0) | mask : (out[bit >> 3] ?? 0) & ~mask;
      }
    }
    if (f.crc) write16(out, f.at + 4, frameCrc(out, f.at, f.side));
  }
  if (info) {
    // LAME's extension follows the Xing fields its flags name; it ends in the two checksums.
    const flags = out[tag + 7] ?? 0;
    const lame =
      tag +
      8 +
      (flags & 1 ? 4 : 0) +
      (flags & 2 ? 4 : 0) +
      (flags & 4 ? 100 : 0) +
      (flags & 8 ? 4 : 0);
    const music = lame + 32;
    const own = lame + 34;
    if (own + 2 <= first.at + first.length) {
      const audio = (b: Uint8Array) => lameCrc(b.subarray(first.at + first.length));
      // The tag's checksum: LAME takes the bytes before it; ffmpeg, which made ours, takes 190 with
      // itself zeroed, zero past the frame's end. Only a checksum that held is kept true.
      const tagCrc = [
        (b: Uint8Array) => lameCrc(b.subarray(first.at, own)),
        (b: Uint8Array) => {
          const head = new Uint8Array(190);
          head.set(b.subarray(first.at, first.at + Math.min(190, first.length)));
          head.fill(0, own - first.at, own - first.at + 2);
          return lameCrc(head);
        },
      ].find((crc) => crc(mp3) === read16(mp3, own));
      // The tag's covers the audio's, so the audio's goes first.
      if (audio(mp3) === read16(mp3, music)) write16(out, music, audio(out));
      if (tagCrc) write16(out, own, tagCrc(out));
    }
  }
  return out;
}

function measureMp3(mp3: Uint8Array) {
  const { rate, channels } = frames(mp3)[0] ?? { rate: 0, channels: 0 };
  const pcm = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-f', 'mp3', '-i', 'pipe:0', '-f', 'f32le', 'pipe:1'],
    { input: mp3, maxBuffer: 2 ** 27 },
  );
  const all = new Float32Array(Uint8Array.from(pcm).buffer);
  const split = Array.from({ length: channels }, (_, c) =>
    all.filter((_, i) => i % channels === c),
  );
  return measure(split, rate);
}

/** How many steps to move: to the target, but never past the peak ceiling. */
export function stepsFor(lufs: number, peak: number): number {
  return Math.min(
    Math.round((TARGET_LUFS - lufs) / STEP),
    Math.floor((PEAK_CEILING - peak) / STEP),
  );
}

function main(dir: string, list: string): void {
  const names = readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((n) => n.endsWith('.mp3'))
    .sort();
  // Everything is worked out before anything is written, so a failure leaves the files as they were.
  const done = names.map((name) => {
    const path = join(dir, name);
    const file = name.replaceAll('\\', '/');
    try {
      const old = readFileSync(path);
      let now = measureMp3(old);
      if (!Number.isFinite(now.lufs)) throw new Error('it is silent');
      const steps = stepsFor(now.lufs, now.peak);
      const mp3 = steps ? shiftGain(old, steps) : old;
      if (steps) now = measureMp3(mp3);
      const sha256 = createHash('sha256').update(mp3).digest('hex');
      const lufs = Number(now.lufs.toFixed(2));
      const peak = Number(now.peak.toFixed(2));
      return { path, mp3, steps, entry: { file, sha256, lufs, peak } };
    } catch (e) {
      throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
    }
  });
  for (const { path, mp3, steps } of done) {
    if (!steps) continue;
    writeFileSync(`${path}.part`, mp3);
    renameSync(`${path}.part`, path);
  }
  writeFileSync(
    list,
    `${JSON.stringify(
      done.map((d) => d.entry),
      null,
      2,
    )}\n`,
  );
  const off = done.filter((d) => Math.abs(d.entry.lufs - TARGET_LUFS) > 1);
  console.log(
    `${done.length} files, ${done.filter((d) => d.steps).length} changed, target ${TARGET_LUFS} LUFS`,
  );
  for (const d of off)
    console.log(`off the target: ${d.entry.file} ${d.entry.lufs} LUFS, peak ${d.entry.peak}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir = AUDIO, list = dir === AUDIO ? LIST : join(dir, 'levels.json')] =
    process.argv.slice(2);
  main(dir, list);
}
