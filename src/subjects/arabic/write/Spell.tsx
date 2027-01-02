import { useRound } from '../../../core/ui/leaveRound.ts';
import { guardPage, guardTap, meantForDialog } from '../../../core/player/useDialogFocus.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { ArabicKeys } from '../chat/LineInput.tsx';
import { useShowNewest } from '../chat/useShowNewest.ts';
import { seeded } from '../lesson/questions.ts';
import { focusStation } from '../../../core/ui/screenFocus.ts';
import { useAudio } from '../lesson/useAudio.ts';
import { SoundNotice } from '../lesson/Sound.tsx';
import { useSound } from '../lesson/useSound.ts';
import { NoDeck } from '../NoDeck.tsx';
import { enoughAnswered, metIds, parseProgress, type ArabicProgress } from '../progress.ts';
import { DECK, wordsFrom, type Word } from '../words.ts';
import {
  isSpelledRight,
  markLetters,
  pickSpellRound,
  spellGrade,
  spellItemId,
  spellEvents,
  spellScore,
  spellAnswered,
  SPELL_PASS,
  spelled,
  spellXp,
  type Cluster,
} from './spell.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';

/** A try, 1 or 2, that was right; null if neither was. */
type Tries = 1 | 2 | null;
/** What you see after a try: `wrong` is the right spelling, letter by letter. */
type Shown = { kind: 'wrong' } | { kind: 'done'; tries: Tries };

/** Letters apart, the wrong ones struck through as well as colored (not by color alone). */
function Letters({ of, label }: { of: Cluster[]; label: string }) {
  return (
    <p className="arabic__spell-letters" lang="ar" dir="rtl" role="group" aria-label={label}>
      {of.map((c, i) => (
        <span key={i} className={c.ok ? undefined : 'arabic__spell-wrong'}>
          {c.text}
          {!c.ok && <span className="arabic__sr-only"> (wrong)</span>}
        </span>
      ))}
    </p>
  );
}

/**
 * Spell it (#519): hear a word and read its meaning, then type it on the Arabic keyboard or your
 * own. Only its letters are checked. One wrong try shows the right spelling letter by letter,
 * a second shows it in full.
 */
export function Spell({ api }: { api: SubjectApi }) {
  const [round, setRound] = useState<Word[] | null>(null);
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState('');
  const box = useShowNewest(typed);
  const [shown, setShown] = useState<Shown | null>(null);
  const [tried, setTried] = useState<(Tries | 'skip')[]>([]);
  const [started] = useState(() => lessonNow());
  const [saved, setSaved] = useState<'no' | 'yes' | 'failed'>('no');
  const [empty, setEmpty] = useState(false);
  useRound(!!round && index < round.length && (index > 0 || typed !== ''));
  /** What was in the box at the last check. */
  const checked = useRef('');

  // “Next” goes with its word: the keyboard goes on from the new title, or the end card. Not from
  // the box, whose keyboard would pop up on a phone (#1412).
  useEffect(() => (index ? focusStation() : undefined), [index]);

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.privateContent(DECK), api.dueItems({ limit: 500 })]).then(
      async ([state, pack, due]) => {
        const p = parseProgress(state);
        const met = new Set(metIds(p));
        const words = wordsFrom(pack.items);
        // Which words are new: of the rest, those with no card yet.
        const dueIds = new Set(due.map((d) => d.itemId));
        const ids = words.map(spellItemId).filter((id) => !dueIds.has(id));
        const seen = await api.reviewStatus(ids);
        if (!live) return;
        const picked = pickSpellRound(
          words,
          met,
          dueIds,
          (id) => !seen.has(id),
          seeded(Date.now()),
        );
        setProgress(p);
        setEmpty(picked.length === 0);
        setRound(picked);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  const upcoming = useMemo(() => round?.map((w) => w.audio) ?? [], [round]);
  const sound = useSound(useAudio(api, upcoming), String(index));
  const { play } = sound;

  if (failed) return <FailedCard>The slate couldn’t be loaded.</FailedCard>;
  if (!round) return <p className="arabic__loading">Lighting the lamps…</p>;
  if (empty) return <NoDeck what="words" />;

  const word = round[index];
  const done = index >= round.length;
  const answered = spellAnswered(round, tried);
  const right = answered.filter(spelled).length;

  const finish = (all: (Tries | 'skip')[]) => {
    const graded = spellAnswered(round, all);
    // Every word skipped: nothing is saved.
    if (!graded.length) return;
    const correct = graded.filter(spelled).length;
    const share = correct / graded.length;
    const counts = enoughAnswered(graded.length, round.length);
    // Three passed rounds open the inn on the Arabic keyboard (EARS 6). The count goes with the
    // round, so it is kept on the device with it, and left out only if newer progress is there.
    const state =
      progress && share >= SPELL_PASS && counts
        ? { ...progress, spelled: progress.spelled + 1 }
        : undefined;
    api
      .saveSession({
        ...(state && { state }),
        reviews: graded.map((a) => ({
          itemId: spellItemId(a.word),
          grade: spellGrade(a.tries),
        })),
        results: graded.map((a) => ({
          skill: 'write',
          itemId: spellItemId(a.word),
          score: spellScore(a.tries),
        })),
        xp: spellXp(graded),
        minutes: (lessonNow() - started) / 60000,
        events: spellEvents(share, counts),
        at: new Date(),
      })
      .then(
        () => setSaved('yes'),
        () => setSaved('failed'),
      );
  };

  const check = () => {
    if (!word || shown?.kind === 'done' || (shown === null && sound.deaf([word.audio]))) return;
    // The second of a double tap or press on “Check” spends no try, and presses no “Next”.
    guardTap();
    guardPage();
    checked.current = typed;
    const wrong = shown?.kind === 'wrong';
    if (isSpelledRight(word.arabic, typed)) setShown({ kind: 'done', tries: wrong ? 2 : 1 });
    else setShown(wrong ? { kind: 'done', tries: null } : { kind: 'wrong' });
  };

  const next = () => {
    if (shown?.kind === 'done') advance(shown.tries);
  };

  const advance = (tries: Tries | 'skip') => {
    const all = [...tried, tries];
    setTried(all);
    setShown(null);
    setTyped('');
    setIndex(index + 1);
    if (index + 1 >= round.length) finish(all);
  };

  if (done)
    return (
      <section className="lesson arabic" aria-label="Spell it">
        {saved === 'failed' && <NotSaved api={api} />}
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">Spell it · done</p>
          {answered.length ? (
            <>
              <p className="arabic__pct">
                {right} / {answered.length}
              </p>
              <p>
                {enoughAnswered(answered.length, round.length)
                  ? 'Words spelled right. Spelling helps you read and write them.'
                  : 'More than half were skipped, so this round counts only as practice.'}
              </p>
              <p className="arabic__xp">+{spellXp(answered)} XP</p>
            </>
          ) : (
            <p>Nothing was graded: every word was skipped. Your progress is as it was.</p>
          )}
          <NextStep />
        </div>
      </section>
    );
  if (!word) return null;

  // A try already made stands: only a word with nothing shown yet can be skipped or held back.
  const deaf = shown === null && sound.deaf([word.audio]);
  const marks = markLetters(word.arabic, typed);
  return (
    <section className="lesson arabic" aria-label="Spell it">
      <div className="lesson__card wood-board arabic__slate">
        <p className="lesson__kicker">
          Spell it · word {index + 1} of {round.length}
        </p>
        <h2 className="lesson__subtitle">Spell “{word.meaning}”</h2>
        <button type="button" className="arabic__listen" onClick={() => play(word.audio)}>
          ▶ Hear it
        </button>
        <SoundNotice sound={sound} onSkip={deaf ? () => advance('skip') : undefined} />
        <form
          className="arabic__chat-form arabic__spell-form"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <input
            ref={box}
            lang="ar"
            dir="rtl"
            aria-label="Your spelling, in Arabic"
            value={typed}
            maxLength={40}
            autoComplete="off"
            readOnly={shown?.kind === 'done'}
            onChange={(e) => setTyped(e.target.value)}
            // Held, or pressed twice on the same words, Enter checks once. A word put right in
            // between is taken at once (#1945).
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || (!e.repeat && typed !== checked.current)) return;
              if (meantForDialog(e.nativeEvent)) e.preventDefault();
            }}
          />
          {shown?.kind !== 'done' && (
            <Button type="submit" disabled={!typed.trim() || deaf}>
              Check
            </Button>
          )}
        </form>
        <div className="arabic__feedback" aria-live="polite">
          {shown?.kind === 'wrong' && (
            <>
              <p className="arabic__bad">Not quite. Here is the spelling, letter by letter.</p>
              <Letters of={marks.right} label="The right spelling" />
              <p className="arabic__note">Your wrong letters are marked. Try once more.</p>
            </>
          )}
          {shown?.kind === 'done' && (
            <>
              <p className={shown.tries ? 'arabic__good' : 'arabic__bad'}>
                {shown.tries === 1
                  ? 'Right!'
                  : shown.tries === 2
                    ? 'Right this time.'
                    : 'Not this time. Here it is.'}
              </p>
              {shown.tries !== null && (
                <ComboMark before={spellAnswered(round.slice(0, index), tried).map(spelled)} />
              )}
              <p className="arabic__spell-full" lang="ar" dir="rtl">
                {word.arabic}
              </p>
              {shown.tries === null && <Letters of={marks.yours} label="What you wrote" />}
              <Button onClick={next} autoFocus>
                Next
              </Button>
            </>
          )}
        </div>
        {shown?.kind !== 'done' && <ArabicKeys punctuation={false} box={box} />}
      </div>
    </section>
  );
}
