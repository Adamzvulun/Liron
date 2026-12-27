/**
 * How loud a recording is, in one measure for the files (scripts/level-audio.ts) and for a
 * regular's line (voice.ts): the loudest 0.4 s after BS.1770's K-weighting, in LUFS (maximum
 * momentary loudness, EBU R 128). Words last about a second, too short for the gated whole-file
 * average. The leading _ keeps Vercel from making this a function of its own.
 */

/** What every recording is brought to: the private deck’s median, measured 2026-12-27 (#1661). */
export const TARGET_LUFS = -20;
/** No true peak goes above this, in dBTP. */
export const PEAK_CEILING = -1;

type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number];

/** BS.1770's two filters worked out for this sample rate (as libebur128 does); its table is 48 kHz's. */
function kFilters(rate: number): Biquad[] {
  let K = Math.tan((Math.PI * 1681.974450955533) / rate);
  let Q = 0.7071752369554196;
  const Vh = 10 ** (3.999843853973347 / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = [
    (Vh + (Vb * K) / Q + K * K) / a0,
    (2 * (K * K - Vh)) / a0,
    (Vh - (Vb * K) / Q + K * K) / a0,
    (2 * (K * K - 1)) / a0,
    (1 - K / Q + K * K) / a0,
  ];
  K = Math.tan((Math.PI * 38.13547087602444) / rate);
  Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  return [shelf, [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]];
}

/** Each output sample's power after the filters, added into `into` from `pad` on. */
function addPower(x: Float32Array, filters: Biquad[], pad: number, into: Float64Array): void {
  const y = new Float64Array(into.length);
  y.set(x, pad);
  for (const [b0, b1, b2, a1, a2] of filters) {
    let z1 = 0;
    let z2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = y[i] ?? 0;
      const out = b0 * v + z1;
      z1 = b1 * v - a1 * out + z2;
      z2 = b2 * v - a2 * out;
      y[i] = out;
    }
  }
  for (let i = 0; i < y.length; i++) into[i] = (into[i] ?? 0) + (y[i] ?? 0) * (y[i] ?? 0);
}

// A Hann-windowed sinc for the three points between two samples (4x oversampling, BS.1770 Annex 2).
const HALF = 24;
const PHASES = [0.25, 0.5, 0.75].map((frac) =>
  Array.from({ length: 2 * HALF }, (_, k) => {
    const t = k - HALF + 1 - frac;
    return (Math.sin(Math.PI * t) / (Math.PI * t)) * (0.5 + 0.5 * Math.cos((Math.PI * t) / HALF));
  }),
);

function truePeak(x: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < x.length; i++) {
    peak = Math.max(peak, Math.abs(x[i] ?? 0));
    for (const taps of PHASES) {
      let v = 0;
      for (let k = 0; k < taps.length; k++) v += (taps[k] ?? 0) * (x[i + k - HALF + 1] ?? 0);
      peak = Math.max(peak, Math.abs(v));
    }
  }
  return peak;
}

/**
 * `channels` are samples in -1..1, one array each. Half a second of silence is added at both ends,
 * so a word shorter than the window is measured whole. Silence is -Infinity.
 */
export function measure(channels: Float32Array[], rate: number): { lufs: number; peak: number } {
  const pad = Math.round(rate / 2);
  const size = Math.round(rate * 0.4);
  const power = new Float64Array((channels[0]?.length ?? 0) + 2 * pad);
  const filters = kFilters(rate);
  for (const x of channels) addPower(x, filters, pad, power);
  let sum = 0;
  let most = 0;
  for (let i = 0; i < power.length; i++) {
    sum += (power[i] ?? 0) - (i >= size ? (power[i - size] ?? 0) : 0);
    most = Math.max(most, sum);
  }
  return {
    lufs: -0.691 + 10 * Math.log10(most / size),
    peak: 20 * Math.log10(Math.max(0, ...channels.map(truePeak))),
  };
}
