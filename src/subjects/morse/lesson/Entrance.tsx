// The entrance test (#1549): up to three rounds that find where a player who already knows some
// Morse should start. Nothing is saved or sent until they take that start.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { guardTap } from '../../../core/player/useDialogFocus.ts';
import { useBackStep } from '../../../core/ui/backStep.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { charLabel, MORSE_CHARS } from '../code.ts';
import { MorsePlayer } from '../player.ts';
import { CHAPTERS } from '../questline.ts';
import { GROUP_SIZE, type RunPlan } from './build.ts';
import { endOf, ROUND_LETTERS, roundLetters, search } from './entrance.ts';
import { Run } from './Lesson.tsx';
import {
  notBegun,
  parseProgress,
  place,
  skippedTrials,
  START_CHAR_WPM,
  type MorseProgress,
} from './progress.ts';
import { GATE_ACCURACY, type RunScore } from './score.ts';
import './lesson.css';

const KOCH = MORSE_CHARS.map((c) => c.char);
const SPACES = [
  { name: 'Wide', wpm: 6 },
  { name: 'Medium', wpm: 10 },
  { name: 'Close', wpm: 15 },
];

const plan = (letters: string[]): RunPlan => ({
  chars: letters,
  groups: letters.join('').match(new RegExp(`.{1,${GROUP_SIZE}}`, 'g')) ?? [],
});

/** While mounted, the phone’s Back closes this card rather than leaving the test. */
function BackStep({ onBack }: { onBack: () => void }) {
  useBackStep(() => {
    onBack();
    return false;
  });
  return null;
}

export function Entrance({ api, onLeave }: { api: SubjectApi; onLeave: () => void }) {
  const player = useMemo(() => new MorsePlayer(), []);
  useEffect(() => () => player.close(), [player]);
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'before' | 'run' | 'between' | 'end' | 'earlier'>('before');
  const [space, setSpace] = useState(10);
  const [passed, setPassed] = useState<boolean[]>([]);
  const [round, setRound] = useState<{ chapter: number; plan: RunPlan } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const saving = useRef(false);
  // A save that ends after the player left moves nothing.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => live && setProgress(parseProgress(s)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  const underWay = view !== 'before';
  useEffect(() => (underWay ? api.holdRound() : undefined), [api, underWay]);
  const begun = progress !== null && !notBegun(progress);
  // As in the lessons: a card that takes its button with it hands the focus to the new title.
  useEffect(() => {
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [view, begun]);

  if (failed) return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;

  const go = (next: typeof view) => {
    // The second tap of a double tap presses nothing that came under the finger.
    guardTap();
    setView(next);
  };
  const next = search(passed);
  const startRound = () => {
    if (!('chapter' in next)) return;
    void player.unlock();
    setRound({ chapter: next.chapter, plan: plan(roundLetters(next.chapter)) });
    go('run');
  };
  const finish = (score: RunScore) => {
    const all = [...passed, score.accuracy >= GATE_ACCURACY];
    setPassed(all);
    // A tap meant for a letter key mustn’t press what the next card puts there.
    guardTap();
    setView('chapter' in search(all) ? 'between' : 'end');
  };

  const start = async (known: number) => {
    if (saving.current) return;
    saving.current = true;
    guardTap();
    setBusy(true);
    setSaveFailed(false);
    try {
      // Read again: Morse may have been begun since, in another tab or on another device.
      const now = parseProgress(await api.loadState());
      if (!notBegun(now)) {
        setProgress(now);
      } else {
        // At the very beginning they are a new player, at a new player’s space.
        const placed = place(now, known);
        await api.saveState(known ? { ...placed, effWpm: space } : placed, { keep: false });
        if (here.current) onLeave();
      }
    } catch (e) {
      console.error(e);
      setSaveFailed(true);
    }
    saving.current = false;
    setBusy(false);
  };

  const card = () => {
    if (!notBegun(progress)) {
      return (
        <div key="begun" className="lesson__card wood-board lesson__start">
          <h2 className="lesson__title">You’ve already started</h2>
          <p>This test is only for the start. Your place stays as it is.</p>
          <Button onClick={onLeave}>Back to the tower hall</Button>
        </div>
      );
    }
    if (view === 'before') {
      return (
        <div key="before" className="lesson__card wood-board lesson__start">
          <h2 className="lesson__title">Show what you know</h2>
          <p>
            Up to 3 rounds of {ROUND_LETTERS} letters, about 3 minutes. Type or tap each one as you
            hear it.
          </p>
          <p className="lesson__note">
            Nothing is saved until the end, and you can leave at any time.
          </p>
          <fieldset className="lesson__space">
            <legend>Space between letters</legend>
            {SPACES.map((s) => (
              <label key={s.wpm}>
                <input
                  type="radio"
                  name="space"
                  checked={space === s.wpm}
                  onChange={() => setSpace(s.wpm)}
                />
                <span>
                  <strong>{s.name}</strong> · {s.wpm} words a minute
                </span>
              </label>
            ))}
          </fieldset>
          <Button onClick={startRound}>Start the test</Button>
        </div>
      );
    }
    if (view === 'run' && round) {
      return (
        <Run
          key={passed.length}
          unlocked={KOCH.slice(0, endOf(round.chapter))}
          plan={round.plan}
          weights={new Map()}
          speed={{ charWpm: START_CHAR_WPM, effWpm: space }}
          seconds={0}
          player={player}
          onDone={finish}
        />
      );
    }
    if (view === 'between') {
      const number = passed.length + 1;
      return (
        <div key={`between ${number}`} className="lesson__card wood-board lesson__start">
          <h2 className="lesson__title">Round {number} is next</h2>
          <p>Take a breath, and start when you’re ready.</p>
          <Button onClick={startRound}>Start round {number}</Button>
        </div>
      );
    }
    return end('known' in next ? next.known : 0);
  };

  const end = (known: number) => {
    const chapters = CHAPTERS.filter((_, i) => endOf(i + 1) <= known).length;
    const last = CHAPTERS[CHAPTERS.length - 1] as (typeof CHAPTERS)[number];
    const all = known >= KOCH.length;
    const skipped = skippedTrials(place(progress, known)).length;
    const warning = saveFailed && (
      <p className="lesson__warning" role="alert">
        Your start couldn’t be saved. Check your connection and try again.
      </p>
    );
    if (view === 'earlier') {
      // The chapters before the one they start at; chapter 1 is the very beginning.
      const before = CHAPTERS.slice(1, all ? CHAPTERS.length : chapters);
      return (
        <div key="earlier" className="lesson__card wood-board lesson__start">
          <BackStep onBack={() => go('end')} />
          <h2 className="lesson__title">Start earlier</h2>
          <p>Choose where your lessons start.</p>
          <div className="lesson__earlier">
            {before.map((c) => (
              <Button
                key={c.number}
                kind="plain"
                busy={busy}
                onClick={() => void start(endOf(c.number - 1))}
              >
                Chapter {c.number}: {c.title}
              </Button>
            ))}
            <Button kind="plain" busy={busy} onClick={() => void start(0)}>
              The very beginning
            </Button>
            <Button kind="quiet" busy={busy} onClick={() => go('end')}>
              Back to your result
            </Button>
          </div>
          {warning}
        </div>
      );
    }
    const letter = KOCH[known] ?? '';
    return (
      <div key="end" className="lesson__card wood-board lesson__start">
        {known > 0 && !all && (
          <div className="lesson__lamps" aria-hidden="true">
            <span className="lesson__lamp lesson__lamp--small">{letter}</span>
          </div>
        )}
        <h2 className="lesson__title">
          {!known
            ? 'You start with K and M'
            : all
              ? `You start at the last trial, ${last.trial.name}`
              : `You start at lesson ${known}`}
        </h2>{' '}
        {!known ? (
          <p>That’s a good place to begin. Lesson 1 takes K and M one at a time.</p>
        ) : (
          <>
            <p>
              {!all && `It adds ${charLabel(letter)}. `}You copied the letters of{' '}
              {all
                ? `all ${chapters} chapters`
                : chapters === 1
                  ? 'chapter 1'
                  : `chapters 1 ${chapters === 2 ? 'and' : 'to'} ${chapters}`}
              .
            </p>
            <p className="lesson__note">
              {skipped === 1
                ? 'The trial you skipped waits in Your journey. It pays its reward when you pass it.'
                : `The ${skipped} trials you skipped wait in Your journey. Each pays its reward when you pass it.`}
            </p>
          </>
        )}
        {warning}
        <div className="lesson__actions">
          {known > 0 && (
            <Button kind="plain" busy={busy} onClick={() => go('earlier')}>
              Start earlier
            </Button>
          )}
          <Button busy={busy} onClick={() => void start(known)}>
            Start here
          </Button>
        </div>
      </div>
    );
  };

  return (
    <section className="lesson" aria-label="Entrance test">
      {card()}
    </section>
  );
}
