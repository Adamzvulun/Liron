// Which words were heard (#1793): the tries, the count, offline, and what a card shows.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { functionSpeech, SpeechError, type SpeechProblem } from '../../../core/speech.ts';
import { SingNote } from '../song/SongReview.tsx';
import { CheckView, Compare } from './Compare.tsx';
import {
  countLine,
  notePhrase,
  noteTake,
  sendTake,
  stepAfterRead,
  threeTries,
  type Checked,
  type CheckedPhrases,
  type Takes,
} from './takes.ts';
import { judge } from './understood.ts';
import type { RecorderState } from './useRecorder.ts';

/** The recorder as a test sets it; else the real one. */
const recorder = vi.hoisted(() => ({ state: null as string | null }));
vi.mock('./useRecorder.ts', async (original) => {
  const real = await original<typeof import('./useRecorder.ts')>();
  return {
    ...real,
    useRecorder: () => {
      const rec = real.useRecorder();
      return recorder.state ? { ...rec, state: recorder.state as RecorderState } : rec;
    },
  };
});

afterEach(() => {
  recorder.state = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const heard = (text: string, target = 'صباح الخير'): Checked => ({
  kind: 'heard',
  heard: text,
  verdict: judge(text, target),
  left: 9,
});
const refused = (problem: SpeechProblem): Checked => ({ kind: 'problem', problem });

/** U understood, M missed, R refused, O offline. A silent take gets no check, so no answer. */
const OUTCOMES: Record<string, Checked | null> = {
  U: heard('صباح الخير'),
  M: heard('شكرا'),
  R: refused('others-first'),
  O: refused('offline'),
  S: null,
};
const takesOf = (outcomes: string) =>
  [...outcomes].reduce<Takes>((takes, o, i) => {
    const result = OUTCOMES[o];
    return result ? noteTake(takes, `take ${i}`, result) : takes;
  }, new Map());

describe('three tries on one phrase', () => {
  it.each([
    ['', false],
    ['M', false],
    ['MM', false],
    ['MMM', true],
    ['MMMM', true],
    ['MMU', false],
    ['MMUM', false],
    ['MMUMM', false],
    ['MMMU', false],
    ['MMUMMM', true],
    ['SSS', false],
    ['RRR', false],
    ['OOO', false],
    ['MMSRO', false],
    ['MMSROM', true],
  ])('%j suggests going on: %s', (outcomes, shown) => {
    expect(threeTries(takesOf(outcomes))).toBe(shown);
  });

  it('counts a take once, by its last answer', () => {
    let takes = takesOf('MM');
    takes = noteTake(takes, 'take 1', heard('شكرا'));
    expect(threeTries(takes)).toBe(false);
  });
});

describe('the count at the end of a set', () => {
  const count = (...phrases: string[]) =>
    countLine(
      phrases.reduce<CheckedPhrases>(
        (all, outcomes, p) =>
          [...takesOf(outcomes).values()].reduce(
            (a, understood) => notePhrase(a, `p${p}`, understood),
            all,
          ),
        new Map(),
      ),
    );

  it.each([
    [['U'], 'Groq understood the phrase it checked.'],
    [['M'], 'Groq didn’t understand the phrase it checked.'],
    [['MM'], 'Groq didn’t understand the phrase it checked.'],
    [['M', 'M'], 'Groq didn’t understand either phrase it checked.'],
    [['M', 'M', 'M'], 'Groq didn’t understand any of the 3 phrases it checked.'],
    [['U', 'M'], 'Groq understood 1 of the 2 phrases it checked.'],
    [['U', 'U'], 'Groq understood both phrases it checked.'],
    [['U', 'U', 'U'], 'Groq understood all 3 phrases it checked.'],
    [['MU'], 'Groq understood the phrase it checked.'],
    [['UM'], 'Groq understood the phrase it checked.'],
    [['U', 'S', 'R', 'O', '', ''], 'Groq understood the phrase it checked.'],
  ])('%j reads %s', (phrases, line) => {
    expect(count(...phrases)).toBe(line);
  });

  it('has no line with none checked', () => {
    expect(count()).toBeNull();
    expect(count('', 'S', 'R')).toBeNull();
  });

  it('counts the checked phrases of a whole set', () => {
    const set = ['U', 'MU', 'UM', '', 'R', 'S', 'MM', 'U', 'U', 'U', 'U', 'U', 'U', 'M', ''];
    expect(count(...set)).toBe('Groq understood 9 of the 11 phrases it checked.');
  });
});

describe('a take’s answer', () => {
  const answered = async (here: boolean, check: () => Promise<{ text: string; left: number }>) => {
    const done = vi.fn();
    await sendTake(check, new Blob(), 'مرحبا', () => here, done);
    return done;
  };

  it('is dropped when its card is gone: recorded again, or moved on', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ok = async () => ({ text: 'مرحبا', left: 1 });
    expect((await answered(true, ok)).mock.calls[0]?.[0]).toMatchObject({ kind: 'heard' });
    expect(await answered(false, ok)).toHaveBeenCalledTimes(0);
    const no = () => Promise.reject(new SpeechError('busy'));
    expect((await answered(true, no)).mock.calls[0]?.[0]).toEqual(refused('busy'));
    expect(await answered(false, no)).toHaveBeenCalledTimes(0);
  });
});

describe('offline', () => {
  const problem = (online: boolean) => {
    vi.stubGlobal('navigator', { onLine: online });
    const dead = () => Promise.reject(new TypeError('Failed to fetch'));
    return functionSpeech(async () => 't', dead)
      .transcribe(new Blob())
      .then(
        () => 'no error',
        (e: unknown) => (e as SpeechError).problem,
      );
  };

  it('is its own problem when a send can’t leave', async () => {
    expect(await problem(false)).toBe('offline');
    expect(await problem(true)).toBe('failed');
  });

  it('is what the card says when the choice can’t be read offline', () => {
    expect(stepAfterRead('unread', false, false)).toBe('offline');
    expect(stepAfterRead('unread', false, true)).toBe('unread');
  });

  it('sends only after a yes, and never for a take being replaced', () => {
    expect(stepAfterRead(true, false, true)).toBe('send');
    expect(stepAfterRead(true, true, true)).toBe('press');
    expect(stepAfterRead(false, false, true)).toBe('press');
    expect(stepAfterRead(null, false, true)).toBe('ask');
  });
});

const view = (state: Checked, more: { held?: boolean; tries?: boolean; word?: boolean } = {}) =>
  renderToStaticMarkup(<CheckView state={state} onRun={() => {}} {...more} />);

describe('what a check shows', () => {
  it('marks each word of the phrase in its order, then what was written and what to do', () => {
    const html = view(heard('صباح'));
    expect(html).toContain('Not quite yet');
    expect(html).toContain('aria-label="Your phrase, word by word"');
    expect([...html.matchAll(/> (heard|not caught)</g)].map((m) => m[1])).toEqual([
      'heard',
      'not caught',
    ]);
    expect(html.indexOf('صباح')).toBeLessThan(html.indexOf('الخير'));
    expect(html).toContain('Groq wrote:');
    expect(html).toContain('Hear the speaker and record again, or go on.');
    expect(html).not.toContain('<button');
  });

  it('suggests going on after three tries, and only under a miss', () => {
    const line = 'That’s three tries. Go on, and come back to it later.';
    expect(view(heard('شكرا'), { tries: true })).toContain(line);
    expect(view(heard('شكرا'))).not.toContain(line);
    const understood = view(heard('صباح الخير'), { tries: true });
    expect(understood).toContain('Understood ✓');
    expect(understood).not.toContain(line);
  });

  it.each([
    ['offline', 'You’re offline, so nothing was checked. Compare by ear.'],
    ['site-limit', 'used up for now'],
    ['others-first', 'the last checks go to them first'],
  ] as const)('%s has its own words, with no verdict and no list', (problem, words) => {
    const html = view(refused(problem));
    expect(html).toContain(words);
    expect(html).toContain('Check again</button>');
    expect(html).not.toMatch(/<ul|Understood|Not quite/);
  });

  it('keeps the words’ room while it checks again, so the button stays put', () => {
    const html = view({ kind: 'checking', was: 'busy' });
    expect(html).toContain('arabic__note--was">Groq is busy');
    expect(html).not.toContain('Sends this recording');
  });

  it('answers a second press offline with words, and claims no listening', () => {
    const pressed = view({ kind: 'checking', was: 'offline', still: true });
    expect(pressed).toContain('Check again</button>');
    expect(pressed).toContain('arabic__note--was');
    expect(view({ kind: 'problem', problem: 'offline', still: true })).toContain(
      'Still offline, so nothing was checked. Compare by ear.',
    );
  });

  it('sends nothing while a new take is being made', () => {
    expect(view(refused('busy'), { held: true })).toContain('aria-disabled="true"');
    expect(view({ kind: 'ready' }, { held: true })).toContain('aria-disabled="true"');
    expect(view({ kind: 'ready' })).not.toContain('aria-disabled');
  });

  it('the song doesn’t tell a signed-in player to sign in', () => {
    expect(renderToStaticMarkup(<SingNote note="not-allowed" />)).toContain(
      '>Singing checks aren’t open to your account. You can go on without them.<',
    );
  });
});

it('marks the words where the browser has no Array.with (Firefox 114)', () => {
  const proto = Array.prototype as { with?: unknown };
  const real = proto.with;
  delete proto.with;
  try {
    expect(() => judge('مرحبا', 'مرحبا')).not.toThrow();
  } finally {
    proto.with = real;
  }
});

describe('a word said in a lesson (#1794)', () => {
  const miss = 'Not caught this time. Groq can miss a single word, even one said well.';
  const phrase = 'Hear the speaker and record again';

  it.each([
    ['one word', 'شكرا', 'نعم'],
    ['two words', 'شكرا', 'صباح الخير'],
    ['nothing written', '', 'نعم'],
  ])('says a miss of %s may be Groq’s, and not that it was wrong', (_, text, target) => {
    const html = view(heard(text, target), { word: true });
    expect(html).toContain(miss);
    expect(html).toContain('not caught');
    expect(html).not.toContain(phrase);
    expect(html).not.toContain('Not quite yet');
  });

  it('never says “not caught” under a word marked heard', () => {
    const html = view(heard('نعم بطيخ شمام', 'نعم'), { word: true });
    expect(html).toContain('> heard<');
    expect(html).not.toContain(miss);
    expect(html).not.toContain(phrase);
    expect(html).not.toContain('Not quite yet');
    expect(html).toContain(
      'Your word was heard, with something else around it. Say it once, by itself, or go on.',
    );
  });

  it('names the marks for one word, and a phrase’s as before', () => {
    expect(view(heard('نعم', 'نعم'), { word: true })).toContain('aria-label="Your word"');
    expect(view(heard('نعم', 'نعم'))).toContain('aria-label="Your phrase, word by word"');
  });

  it('says none of it once understood', () => {
    const html = view(heard('نعم', 'نعم'), { word: true, tries: true });
    expect(html).toContain('Understood ✓');
    expect(html).not.toContain(miss);
    expect(html).not.toContain('three tries');
  });

  it('gives way to the three-tries line', () => {
    const html = view(heard('شكرا', 'نعم'), { word: true, tries: true });
    expect(html).toContain('That’s three tries.');
    expect(html).not.toContain(miss);
  });

  it('adds no live region inside the lesson’s own', () => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => {} } });
    vi.stubGlobal('MediaRecorder', vi.fn());
    const card = (word: boolean) =>
      renderToStaticMarkup(
        <Compare
          audio="a"
          target="نعم"
          play={() => {}}
          check={{} as never}
          savingRef={{ current: null as never }}
          word={word}
        />,
      );
    expect(card(false)).toContain('aria-live');
    expect(card(true)).toContain('arabic__say-check');
    expect(card(true)).not.toContain('aria-live');
  });
});

describe('a second take moves nothing (#1902)', () => {
  const card = (state: RecorderState) => {
    recorder.state = state;
    return renderToStaticMarkup(
      <Compare
        audio="a"
        target="نعم"
        play={() => {}}
        check={{} as never}
        savingRef={{ current: null as never }}
      />,
    );
  };

  it('hides the last answer only while recording', () => {
    expect(card('recording')).toContain('arabic__say-check is-old');
  });

  // No microphone, so the last take stays the last: its answer is there to see and to hear.
  it.each(['idle', 'starting', 'denied', 'missing', 'failed'] as const)(
    'leaves it when the recorder is %s',
    (state) => {
      expect(card(state)).toContain('arabic__say-check');
      expect(card(state)).not.toContain('is-old');
    },
  );

  // Under the kept room, the note about the microphone would be off a phone’s screen.
  it.each(['denied', 'missing', 'failed'] as const)(
    'says the recorder is %s above the room of the last answer',
    (state) => {
      const html = card(state);
      expect(html.indexOf('role="alert"')).toBeGreaterThan(-1);
      expect(html.indexOf('role="alert"')).toBeLessThan(html.indexOf('arabic__say-check'));
    },
  );

  it('gives Stop the room of the button it stands in for, under its own name', () => {
    expect(card('recording')).toContain('data-room="● Record yourself"');
    expect(card('recording')).toContain('<span>■ Stop</span></button>');
  });

  // “Still offline…” can take a line less than the first words.
  it('keeps room for both things offline says', () => {
    const first = view(refused('offline'));
    const again = view({ kind: 'problem', problem: 'offline', still: true });
    expect(first).toContain('data-room="Still offline');
    expect(again).toContain('data-room="You’re offline');
    expect(view(refused('busy'))).not.toContain('data-room');
  });
});
