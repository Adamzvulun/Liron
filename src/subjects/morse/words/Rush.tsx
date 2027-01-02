import { useRound } from '../../../core/ui/leaveRound.ts';
import { Xp } from '../../../core/player/Xp.tsx';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { unlockedChars, type MorseProgress } from '../lesson/progress.ts';
import { MorsePlayer } from '../player.ts';
import {
  makeCallsign,
  nextWpm,
  RUSH_CALLS,
  RUSH_START_WPM,
  rushRight,
  summarizeRush,
  xpForRush,
  type RushCall,
} from './rush.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { Status } from './Status.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { takenOn } from '../../../core/fellowship/challenges.ts';

// The callsign rush (#156): a made-up callsign plays at the rush's speed, with standard spacing.
// Type it and press Enter: right makes the next one 2 wpm faster, a miss 2 wpm slower.

const ENDS = [' · listening…', ' · type the call'] as const;

/** `?run=short` makes a rush 3 calls (for tests). */
const rushSize = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('run') === 'short'
    ? 3
    : RUSH_CALLS;

export function Rush({
  progress,
  onDone,
}: {
  progress: MorseProgress;
  onDone: (calls: RushCall[], seconds: number) => void;
}) {
  const unlocked = unlockedChars(progress);
  const keys = unlocked.filter((c) => /^[A-Z0-9]$/.test(c));
  const [size] = useState(rushSize);
  const [calls, setCalls] = useState<RushCall[]>([]);
  const [current, setCurrent] = useState(() => ({
    call: makeCallsign(unlocked),
    wpm: RUSH_START_WPM,
  }));
  const [listening, setListening] = useState(true);
  const [typed, setTyped] = useState('');
  useRound(typed !== '' || calls.length > 0);
  const [flash, setFlash] = useState<RushCall | null>(null);
  const player = useRef<MorsePlayer | null>(null);
  // A reloaded page has had no press, and the browser holds all sound until one (#1394).
  const [asleep, setAsleep] = useState(
    () => globalThis.navigator?.userActivation?.hasBeenActive === false,
  );
  const started = useRef(0);
  // The score this rush is up against, when it was taken on in the Arena (#1414).
  const [against] = useState(takenOn);
  const toBeat = !flash && against?.kind === 'rush' ? against : null;

  useEffect(() => {
    started.current = lessonNow();
    return () => player.current?.close();
  }, []);

  useEffect(() => {
    let live = true;
    const p = (player.current ??= new MorsePlayer());
    void p
      .play(current.call, { charWpm: current.wpm })
      .then((pb) => {
        if (live) setAsleep(false);
        return pb.done;
      })
      // No sound (the browser refused it) mustn't leave the call unanswerable.
      .catch(() => {})
      .then(() => live && setListening(false));
    return () => {
      live = false;
    };
  }, [current]);

  const submit = useCallback(() => {
    if (listening || !typed) return;
    const done: RushCall = { ...current, typed };
    const all = [...calls, done];
    setCalls(all);
    setFlash(done);
    setTyped('');
    if (all.length >= size) {
      onDone(all, (lessonNow() - started.current) / 1000);
      return;
    }
    setListening(true);
    setCurrent({ call: makeCallsign(unlocked), wpm: nextWpm(current.wpm, rushRight(done)) });
  }, [listening, typed, current, calls, size, onDone, unlocked]);

  const press = useCallback(
    (k: string) => {
      if (k === 'Enter') submit();
      else if (listening) return;
      else if (k === '⌫') setTyped((t) => t.slice(0, -1));
      else if (keys.includes(k)) setTyped((t) => (t.length < 8 ? t + k : t));
    },
    [submit, listening, keys],
  );

  // Layout effect: a key can arrive as soon as typing is on screen, before a plain effect runs.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Enter on a focused button presses it, except a letter key: after tapping letters, Enter
      // answers rather than typing the last one again (review, 2026-11-15).
      if (
        e.target instanceof HTMLButtonElement &&
        e.key === 'Enter' &&
        !e.target.closest('.lesson__pad')
      ) {
        return;
      }
      const k = e.key === 'Backspace' ? '⌫' : e.key === 'Enter' ? 'Enter' : e.key.toUpperCase();
      if (k !== '⌫' && k !== 'Enter' && !keys.includes(k)) return;
      e.preventDefault();
      press(k);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, keys]);

  const score = summarizeRush(calls).score;

  return (
    <div className="lesson__run">
      <div className="lesson__card wood-board lesson__copy">
        <Status
          start={`Call ${calls.length + 1} of ${size} · ${current.wpm} wpm · score ${score}`}
          ends={ENDS}
          now={ENDS[listening ? 0 : 1]}
        />
        <div className="lesson__copied words__typed" aria-live="off" data-testid="copied">
          {typed ? (
            <span>{typed}</span>
          ) : asleep && listening ? (
            // The press wakes the sound (core/audio.ts); asking again is for one that only clicks.
            <span className="words__play">
              <Button
                onClick={() =>
                  void (player.current ??= new MorsePlayer())
                    .unlock()
                    .catch((e: unknown) => console.warn('Couldn’t start the sound', e))
                }
              >
                Play the call
              </Button>
            </span>
          ) : (
            <span className="lesson__hint">
              {listening ? 'Listen to the whole call…' : 'Your copy appears here'}
            </span>
          )}
        </div>
        {/* The keys under this row don’t move when a result or the mark comes (words.css). */}
        <div className="words__last">
          <div className={toBeat ? 'words__row words__row--held' : 'words__row'}>
            {toBeat && (
              <p className="words__flash">
                To beat: {toBeat.theirs}, set by <span>{toBeat.name}</span>
              </p>
            )}
            {flash && (
              <p className={`words__flash ${rushRight(flash) ? 'is-right' : 'is-wrong'}`}>
                {rushRight(flash)
                  ? `${flash.call} ✓ faster`
                  : `${flash.call}: you copied ${flash.typed} · slower`}
              </p>
            )}
            {/* Only the mark is read out: the line would talk over the next call. */}
            <div aria-live="polite">
              {flash && rushRight(flash) && (
                <ComboMark before={calls.slice(0, -1).map(rushRight)} />
              )}
            </div>
          </div>
        </div>
        <p className="lesson__keys">On a keyboard: type it · Enter to answer</p>
      </div>
      <div className="lesson__pad" role="group" aria-label="Letter keys">
        {keys.map((c) => (
          <button
            key={c}
            type="button"
            className="lesson__key"
            onClick={() => press(c)}
            disabled={listening}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="lesson__aux">
        <button
          type="button"
          className="lesson__key lesson__key--aux"
          onClick={() => press('⌫')}
          disabled={listening}
          aria-label="Delete"
        >
          ⌫
        </button>
        <button
          type="button"
          className="lesson__key lesson__key--aux words__send"
          onClick={submit}
          disabled={listening || !typed}
        >
          Answer
        </button>
      </div>
    </div>
  );
}

export function RushSummaryCard({
  calls,
  best,
  isBest,
  charWpm,
  onAgain,
  children,
}: {
  calls: RushCall[];
  best: number;
  charWpm: number;
  isBest: boolean;
  onAgain: () => void;
  /** What sits under the calls: the challenge offer (task 3.4). */
  children?: ReactNode;
}) {
  const s = summarizeRush(calls);
  return (
    <div className="lesson__card wood-board words__result">
      <p className="lesson__kicker">Rush finished</p>
      <p className="lesson__score">
        Score {s.score} · {s.right} of {calls.length} calls
        <Xp>{xpForRush(s)}</Xp>
      </p>
      {(isBest || best > 0 || s.topWpm > 0) && (
        <p className="lesson__note words__best">
          {[
            isBest ? 'A new best!' : best > 0 ? `Your best: ${best}` : '',
            s.topWpm > 0
              ? `fastest call copied: ${s.topWpm} wpm${s.topWpm > charWpm ? ' (above your lesson speed)' : ''}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ')
            .replace(/^f/, 'F')}
        </p>
      )}
      <ul className="words__list">
        {calls.map((c, i) => (
          <li key={i} className={rushRight(c) ? 'is-right' : 'is-wrong'}>
            <strong>{c.call}</strong> <span>{c.wpm} wpm</span>
            {!rushRight(c) && <span> · you copied {c.typed}</span>}
          </li>
        ))}
      </ul>
      {children}
      <div className="lesson__actions">
        <NextStep onHere={onAgain} />
        <Button onClick={onAgain}>Rush again</Button>
      </div>
    </div>
  );
}
