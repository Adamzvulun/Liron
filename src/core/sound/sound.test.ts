import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The volumes and the first-tap rule (task 4.6, docs/design/sound.md).

const stored = new Map<string, string>();
const storage = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
};

/** A document that records its listeners, so a test can tap it. */
function fakeDocument() {
  const on = new Map<string, ((e: Event) => void)[]>();
  return {
    doc: {
      addEventListener: (type: string, f: (e: Event) => void) =>
        on.set(type, [...(on.get(type) ?? []), f]),
      removeEventListener: (type: string, f: (e: Event) => void) =>
        on.set(
          type,
          (on.get(type) ?? []).filter((g) => g !== f),
        ),
    } as unknown as Document,
    fire: (type: string, target: unknown = null) => {
      for (const f of on.get(type) ?? []) f({ target } as unknown as Event);
    },
    count: () => [...on.values()].flat().length,
  };
}

/** An element whose `closest` answers from a list of what it is inside. */
const element = (inside: string[], extra: object = {}): EventTarget =>
  ({
    closest: (sel: string) =>
      inside.some((i) => sel.includes(i)) ? element(inside.slice(1), extra) : null,
    ...extra,
  }) as unknown as EventTarget;

const synth = { start: vi.fn(), apply: vi.fn(), cue: vi.fn(), sample: vi.fn() };
vi.mock('./citySound.ts', () => synth);

async function load() {
  vi.resetModules();
  return import('./sound.ts');
}

beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', storage);
  synth.start.mockClear();
  synth.apply.mockClear();
  synth.cue.mockClear();
  synth.sample.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('the volumes', () => {
  const FIRST = { voices: 100, tones: 100, clicks: 100, places: 0 };

  it('start as the city sounded, and stay as set across reloads', async () => {
    let s = await load();
    expect(s.volumes()).toEqual(FIRST);
    expect(s.chosenLoudness('voices')).toBeNull();
    s.setVolume('tones', 40);
    s = await load();
    expect(s.volumes()).toEqual({ ...FIRST, tones: 40 });
    expect(s.loudness('tones')).toBeCloseTo(0.16);
    // Moving another slider doesn't count as a choice about the voices.
    expect(s.chosenLoudness('voices')).toBeNull();
    s.setVolume('voices', 100);
    expect((await load()).chosenLoudness('voices')).toBe(1);
  });

  it.each([
    ['{"effects":false,"ambient":true}', { clicks: 0, places: 100 }],
    ['{"effects":true,"ambient":false}', {}],
    ['{"effects":"no","ambient":true}', { places: 100 }],
    ['{"tones":55,"clicks":-10,"places":"5","voices":30}', { voices: 30 }],
    ['null', {}],
    ['{oops', {}],
  ])('reads %s', async (saved, over) => {
    stored.set('waymark:sound', saved);
    expect((await load()).volumes()).toEqual({ ...FIRST, ...over });
  });

  it('hold until the page closes when storage is refused', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('private');
      },
      setItem: () => {
        throw new Error('private');
      },
    });
    const s = await load();
    expect(s.volumes()).toEqual(FIRST);
    s.setVolume('clicks', 0);
    expect(s.volumes().clicks).toBe(0);
  });

  it('set a recording’s volume, and put a gain before the speakers only below full', async () => {
    vi.stubGlobal(
      'Audio',
      class {
        volume = 1;
      },
    );
    const s = await load();
    const node = { connect: vi.fn() };
    const gain = { gain: { value: 1 }, connect: vi.fn() };
    const ctx = { destination: {}, createGain: () => gain } as unknown as BaseAudioContext;
    expect(s.toSpeakers(node as unknown as AudioNode, ctx, 'tones')).toBe(node);
    expect(node.connect).toHaveBeenLastCalledWith(ctx.destination);
    s.setVolume('tones', 50);
    expect(s.toSpeakers(node as unknown as AudioNode, ctx, 'tones')).toBe(gain);
    expect(node.connect).toHaveBeenLastCalledWith(gain);
    expect(gain.gain.value).toBe(0.25);
    s.setVolume('voices', 40);
    expect(s.recording('x').volume).toBeCloseTo(0.16);
  });

  it('take a phone that doesn’t know the question as one that lets the page set it', async () => {
    const s = await load();
    vi.stubGlobal('document', { createElement: () => ({ matches: () => true }) });
    expect(s.volumeLocked()).toBe(true);
    vi.stubGlobal('document', {
      createElement: () => ({
        matches: () => {
          throw new Error('unknown selector');
        },
      }),
    });
    expect(s.volumeLocked()).toBe(false);
  });

  it('sample a kind after a tap, never the voices and never at Off', async () => {
    const s = await load();
    s.sample('tones');
    await settle();
    expect(synth.sample).not.toHaveBeenCalled();
    const d = fakeDocument();
    s.armSound(d.doc);
    d.fire('pointerdown');
    s.sample('voices');
    s.sample('places');
    s.sample('clicks');
    await settle();
    expect(synth.sample.mock.calls).toEqual([['clicks']]);
  });
});

describe('the first tap', () => {
  it('nothing plays and nothing loads before it', async () => {
    const s = await load();
    s.cue('reward');
    s.setAmbient('square');
    await settle();
    expect(s.awake()).toBe(false);
    expect(synth.start).not.toHaveBeenCalled();
    expect(synth.cue).not.toHaveBeenCalled();
  });

  it('wakes the synthesizer, which then plays cues and the place', async () => {
    const s = await load();
    s.setVolume('places', 100);
    s.setAmbient('square');
    const d = fakeDocument();
    s.armSound(d.doc);
    d.fire('pointerdown');
    await settle();
    expect(synth.start).toHaveBeenCalledOnce();
    expect(synth.apply).toHaveBeenLastCalledWith('square');
    d.fire('click', element(['button']));
    s.cue('levelUp');
    await settle();
    expect(synth.cue.mock.calls).toEqual([['tap'], ['levelUp']]);
  });

  it('with both city sliders at Off, a tap wakes nothing', async () => {
    const s = await load();
    s.setVolume('clicks', 0);
    const d = fakeDocument();
    s.armSound(d.doc);
    d.fire('pointerdown');
    d.fire('click', element(['button']));
    await settle();
    expect(s.awake()).toBe(false);
  });

  it('off is respected after waking', async () => {
    const s = await load();
    const d = fakeDocument();
    s.armSound(d.doc);
    d.fire('keydown');
    s.setVolume('clicks', 0);
    d.fire('click', element(['button']));
    s.cue('reward');
    await settle();
    expect(synth.cue).not.toHaveBeenCalled();
  });

  it('stops listening when disarmed', async () => {
    const s = await load();
    const d = fakeDocument();
    const stop = s.armSound(d.doc);
    expect(d.count()).toBe(3);
    stop();
    expect(d.count()).toBe(0);
  });
});

describe('which presses click', () => {
  it('buttons, links and switches; not in a hall, not disabled, not plain text', async () => {
    const { pressSound } = await load();
    expect(pressSound(element(['button']))).toBe('tap');
    expect(pressSound(element(['a[href]']))).toBe('tap');
    expect(pressSound(element(['input[type="checkbox"]']))).toBe('tap');
    expect(pressSound(element(['button', 'data-sound="quiet"']))).toBeNull();
    expect(pressSound(element(['button'], { disabled: true }))).toBeNull();
    expect(pressSound(element([]))).toBeNull();
    expect(pressSound(null)).toBeNull();
  });
});

describe('a tap that wants no sound', () => {
  it('makes no synthesizer: a press in a hall, with the places quiet', async () => {
    const s = await load();
    const d = fakeDocument();
    s.armSound(d.doc);
    d.fire('pointerdown');
    d.fire('click', element(['button', 'data-sound="quiet"']));
    await settle();
    expect(s.awake()).toBe(false);
    s.cue('reward');
    await settle();
    expect(synth.cue).toHaveBeenCalledWith('reward');
  });
});
