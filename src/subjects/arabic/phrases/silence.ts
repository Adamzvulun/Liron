/**
 * Whether a recording has anything to hear, asked before it is sent: a check is scarce, and Whisper
 * makes words up for silence (#1792). An energy check with an adaptive noise floor, the simplest
 * kind of voice-activity detection: short frames that rise above the recording's own quiet ones.
 * Speech rises and falls with its syllables; silence and a steady hum stay at their floor. Every
 * doubt counts as something to hear.
 */

const FRAME_SECONDS = 0.02;
/** Shorter is a slip of the finger. */
const SHORTEST_SECONDS = 0.3;
/** The quiet part of a recording: the level this share of its frames stay under. */
const FLOOR_AT = 0.1;
/** A sound is this far above the floor (twice the amplitude); a hum or hiss moves about 1 dB. */
const ABOVE_FLOOR_DB = 6;
/** And at least this loud (full scale is 0): what noise suppression leaves lies below it. */
const QUIETEST_DB = -60;
/** Frames of sound needed, 0.1 s in all: a click or a knock is shorter. */
const SOUND_FRAMES = 5;
const DECODE_MS = 3000;

/** Loudness in dB, with any constant offset of the microphone taken out. */
function level(frame: Float32Array): number {
  let sum = 0;
  let squares = 0;
  for (const x of frame) {
    sum += x;
    squares += x * x;
  }
  const mean = sum / frame.length;
  return 10 * Math.log10(Math.max(0, squares / frame.length - mean * mean));
}

// shortcut: loudness alone can't tell one long note held perfectly evenly from a hum, and counts a
// cough as something; look at the spectrum if players meet either.
export function hasSound(samples: Float32Array, rate: number): boolean {
  if (samples.length < rate * SHORTEST_SECONDS) return false;
  const size = Math.round(rate * FRAME_SECONDS);
  const levels: number[] = [];
  for (let at = 0; at + size <= samples.length; at += size)
    levels.push(level(samples.subarray(at, at + size)));
  const floor = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * FLOOR_AT)] ?? 0;
  const least = Math.max(QUIETEST_DB, floor + ABOVE_FLOOR_DB);
  return levels.filter((l) => l > least).length >= SOUND_FRAMES;
}

/**
 * `hasSound` of a finished recording (webm, mp4 or ogg); true if it can't be read in time. Decoded
 * off line: a live `AudioContext` can change an iPhone's audio session (`core/audio.ts`).
 */
export async function recordingHasSound(recording: Blob): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const decode = async () =>
      new OfflineAudioContext(1, 1, 44100).decodeAudioData(await recording.arrayBuffer());
    const audio = await Promise.race([
      decode(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Decoding took too long')), DECODE_MS);
      }),
    ]);
    return Array.from({ length: audio.numberOfChannels }, (_, c) => c).some((c) =>
      hasSound(audio.getChannelData(c), audio.sampleRate),
    );
  } catch (e) {
    console.warn('Couldn’t look for sound in the recording', e);
    return true;
  } finally {
    clearTimeout(timer);
  }
}
