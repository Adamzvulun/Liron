import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useRef, useState } from 'react';
import type { Item } from '../../../core/content/schema.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { NoDeck } from '../NoDeck.tsx';
import { Ar } from '../lesson/ScriptLesson.tsx';
import { seeded } from '../lesson/questions.ts';
import { latinToHebrew } from '../phrases/hebrew.ts';
import type { ArabicProgress } from '../progress.ts';
import { shuffle } from '../core/coreWords.ts';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { hearCard, hearPool, markPlaced, pickSentences, type HearCard } from './hear.ts';
import { heardWhole, reportHear, xpOfHear } from './report.ts';
import { SLOW_RATE } from './shadow.ts';
import { usePlayer } from './usePlayer.ts';
import { guardPage } from '../../../core/player/useDialogFocus.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';

type Answered = { card: HearCard; meaning: boolean; order: boolean };
type Player = ReturnType<typeof usePlayer>;

/** Others' lines to draw spare words from. */
const OTHERS = 30;

/**
 * Hear it (#504, docs/game/arabic-listening.md): a deck sentence plays with no text; pick its
 * meaning, put its words in order, then see it. One save at the end (ADR 0031).
 */
export function HearIt({
  api,
  items,
  progress,
  onLeave,
}: {
  api: SubjectApi;
  items: readonly Item[];
  progress: ArabicProgress;
  onLeave: () => void;
}) {
  const [cards, setCards] = useState<HearCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState<Answered[]>([]);
  const [startedAt] = useState(() => lessonNow());
  const [saveFailed, setSaveFailed] = useState(false);
  const saved = useRef(false);
  const player = usePlayer(api, cards?.map((c) => c.line.audio) ?? []);

  useEffect(() => {
    let live = true;
    const { pool, lines } = hearPool(items);
    const build = (due: Set<string>, done: Set<string>) => {
      const rand = seeded(Date.now());
      const picked = pickSentences(progress, due, done, rand, pool);
      const taught = pool.filter((s) => s.chapter <= progress.words.chapter);
      const meanings = taught.flatMap((s) => lines.get(s.deck)?.english ?? []);
      const mine = shuffle(taught, rand).slice(0, OTHERS + 1);
      return picked.flatMap((s) => {
        const l = lines.get(s.deck);
        if (!l) return [];
        const others = mine
          .filter((o) => o.deck !== s.deck)
          .flatMap((o) => lines.get(o.deck) ?? []);
        return [hearCard(s, l, others, rand, meanings)];
      });
    };
    api
      .reviewStatus(pool.map((s) => s.itemId))
      .then(
        (status) => {
          const now = Date.now();
          const due = new Set(
            [...status].filter(([, s]) => s.due.getTime() <= now).map(([id]) => id),
          );
          return build(due, new Set(status.keys()));
        },
        () => build(new Set(), new Set()),
      )
      .then((c) => live && setCards(c));
    return () => {
      live = false;
    };
    // A round's sentences are chosen once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, items]);

  if (!cards) return <p className="arabic__loading">Drawing water…</p>;
  if (cards.length === 0) return <NoDeck what="sentences" />;

  const card = cards[index];
  if (!card) {
    const good = answered.filter(heardWhole).length;
    return (
      <div className="lesson__card wood-board lesson__start">
        <p className="lesson__kicker">Hear it · done</p>
        {saveFailed && <NotSaved api={api} />}
        {answered.length === 0 ? (
          <p>None of these played. Try again later.</p>
        ) : (
          <>
            <p className="arabic__pct">
              {good} / {answered.length}
            </p>
            <p>sentences heard whole: the meaning and every word in its place.</p>
            <p className="arabic__xp">+{xpOfHear(answered)} XP</p>
          </>
        )}
        <div className="lesson__actions">
          <NextStep />
          <Button kind="plain" onClick={onLeave}>
            Back to the well
          </Button>
        </div>
      </div>
    );
  }

  // `done` is null when the recording wouldn't play: the sentence is skipped, not graded.
  const next = (done: { meaning: boolean; order: boolean } | null) => {
    player.stop();
    const all = done ? [...answered, { card, ...done }] : answered;
    setAnswered(all);
    setIndex(index + 1);
    if (index + 1 < cards.length || saved.current || all.length === 0) return;
    saved.current = true;
    reportHear(
      api,
      all.map((a) => ({ sentence: a.card.sentence, meaning: a.meaning, order: a.order })),
      (lessonNow() - startedAt) / 1000,
      undefined,
      cards.length,
    ).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  return (
    <HearQuestion
      key={card.sentence.itemId}
      card={card}
      index={index}
      count={cards.length}
      before={answered.map(heardWhole)}
      player={player}
      onDone={next}
    />
  );
}

function HearQuestion({
  card,
  index,
  count,
  before,
  player,
  onDone,
}: {
  card: HearCard;
  index: number;
  count: number;
  before: readonly boolean[];
  player: Player;
  onDone: (done: { meaning: boolean; order: boolean } | null) => void;
}) {
  const { line, words, choices, bank } = card;
  const [picked, setPicked] = useState<string | null>(null);
  const [placed, setPlaced] = useState<number[]>([]);
  useRound(index > 0 || picked !== null || placed.length > 0);
  const [broken, setBroken] = useState(false);
  /** It has started to sound once: until then a meaning picked would be a guess. */
  const [heard, setHeard] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // A line once shown keeps its place, unseen, so nothing below moves under a finger.
  const [said, setSaid] = useState({ broken: false, blocked: false });
  if ((broken && picked !== null && !said.broken) || (blocked && !heard && !said.blocked))
    setSaid({
      broken: said.broken || (broken && picked !== null),
      blocked: said.blocked || (blocked && !heard),
    });
  const played = useRef(false);
  const bank$ = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  const hear = (rate: number) => {
    const fail = () => {
      // The card that says so goes again if the recording then plays, or on “Try again”.
      retried.current = true;
      setBroken(true);
    };
    // Unsaid as a new try starts, so a second failure is read out again.
    if (picked !== null) setBroken(false);
    void player
      .play(line.audio, rate, {
        start: () => {
          setHeard(true);
          setBlocked(false);
          // One said to have stalled that plays after all: its card goes.
          setBroken(false);
        },
        blocked: () => setBlocked(true),
        stall: fail,
      })
      .then((how) => how === 'failed' && fail());
  };
  // “Try again” goes with its card: the keyboard goes back to the play button.
  const again = useRef<HTMLButtonElement>(null);
  const retried = useRef(false);
  useEffect(() => {
    if (broken || !retried.current) return;
    retried.current = false;
    if (isLost(document.activeElement)) moveFocus(again.current);
  }, [broken]);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    hear(1);
    // Plays once, as the sentence opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const text = (id: number) => bank[id]?.text ?? '';
  const meaningRight = picked === line.english;
  const full = placed.length === words.length;
  const marks = full ? markPlaced(placed.map(text), words) : [];
  const orderRight = full && marks.every(Boolean);
  const place = (id: number) => {
    refocus.current = true;
    setPlaced((p) => (p.includes(id) || p.length >= words.length ? p : [...p, id]));
  };
  // One held Enter places one word, and never goes on to press “Next” (#1412).
  useEffect(() => {
    if (placed.length) guardPage(true);
  }, [placed]);
  // Focus follows the player: the words after a pick, then the next tile left (WCAG 2.4.3).
  useEffect(() => {
    if (picked !== null) bank$.current?.focus();
  }, [picked]);
  useEffect(() => {
    if (!refocus.current || full) return;
    (bank$.current?.querySelector('button') ?? bank$.current)?.focus();
  }, [placed, full]);

  // An answer once given stands: a replay that fails after it is only said, beside it.
  if (broken && picked === null)
    return (
      <div className="lesson__card wood-board arabic__question">
        <p className="lesson__kicker">
          Hear it · {index + 1} of {count}
        </p>
        <p role="alert">
          This one won’t play. Check your connection. Skipping doesn’t count for or against you.
        </p>
        <div className="lesson__actions">
          {/* Focused, so a failed try leaves the keyboard here and not on the way past. */}
          <Button
            kind="plain"
            autoFocus
            onClick={() => {
              setBroken(false);
              hear(1);
            }}
          >
            Try again
          </Button>
          <Button kind="plain" data-skip onClick={() => onDone(null)}>
            Skip it
          </Button>
        </div>
      </div>
    );

  return (
    <div className="lesson__card wood-board arabic__question echo__hearit">
      <p className="lesson__kicker">
        Hear it · {index + 1} of {count}
      </p>
      <div className="arabic__bar" aria-hidden="true">
        <span style={{ width: `${(index / count) * 100}%` }} />
      </div>
      <div className="lesson__actions">
        <button ref={again} type="button" className="arabic__listen" onClick={() => hear(1)}>
          ▶ Again
        </button>
        <button type="button" className="arabic__listen" onClick={() => hear(SLOW_RATE)}>
          ▶ Slower
        </button>
      </div>
      {said.broken && (
        <div
          className="lesson__warning arabic__sound-note"
          style={broken ? undefined : { visibility: 'hidden' }}
        >
          <p role="alert">This one won’t play. Check your connection.</p>
          <div className="lesson__actions">
            <Button
              kind="plain"
              onClick={() => {
                // This button goes: the keyboard goes to the card’s play button.
                moveFocus(again.current);
                hear(1);
              }}
            >
              Try again
            </Button>
          </div>
        </div>
      )}
      {said.blocked && (
        <p
          className="lesson__warning arabic__sound-note"
          role="alert"
          style={blocked && !heard ? undefined : { visibility: 'hidden' }}
        >
          Your browser didn’t start the sound by itself. Press play to hear it.
        </p>
      )}
      <h2 className="lesson__subtitle">What did it say?</h2>
      <div className="echo__meanings" role="group" aria-label="Meanings">
        {choices.map((c) => (
          <button
            key={c}
            type="button"
            lang="en"
            className={`arabic__choice echo__meaning${
              picked === null
                ? ''
                : c === line.english
                  ? ' is-right'
                  : c === picked
                    ? ' is-wrong'
                    : ''
            }`}
            disabled={picked !== null || !heard}
            onClick={() => setPicked(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="arabic__feedback" aria-live="polite">
        {picked !== null && (
          <p className={meaningRight ? 'arabic__good' : 'arabic__bad'}>
            {meaningRight ? 'Right!' : `Not quite: it was “${line.english}”.`}
          </p>
        )}
      </div>
      {picked !== null && (
        <>
          <h2 className="lesson__subtitle">Put it together, in the order you heard it</h2>
          <div className="echo__row" role="group" aria-label="Your sentence" dir="rtl" lang="ar">
            {placed.map((id, i) => (
              <button
                key={id}
                type="button"
                className={`echo__tile${full ? (marks[i] ? ' is-right' : ' is-wrong') : ''}`}
                disabled={full}
                aria-label={`${text(id)}, put back`}
                onClick={() => {
                  refocus.current = true;
                  setPlaced((p) => p.filter((x) => x !== id));
                }}
              >
                <Ar>{text(id)}</Ar>
              </button>
            ))}
          </div>
          <div
            ref={bank$}
            tabIndex={-1}
            className="echo__row"
            role="group"
            aria-label="Words"
            dir="rtl"
            lang="ar"
          >
            {bank
              .filter((w) => !placed.includes(w.id))
              .map((w) => (
                <button key={w.id} type="button" className="echo__tile" onClick={() => place(w.id)}>
                  <Ar>{w.text}</Ar>
                </button>
              ))}
          </div>
          <div className="arabic__feedback" aria-live="polite">
            {full && (
              <p className={orderRight ? 'arabic__good' : 'arabic__bad'}>
                {orderRight ? 'Every word in its place!' : 'Some words are out of place.'}
              </p>
            )}
            {orderRight && meaningRight && <ComboMark before={before} />}
          </div>
        </>
      )}
      {full && (
        <div className="echo__reveal">
          <Ar className="echo__sentence">{line.arabic}</Ar>
          <p className="echo__latin">
            <bdi lang="he">{latinToHebrew(line.latin)}</bdi>
          </p>
          <p className="echo__latin">{line.latin}</p>
          <p className="arabic__note">{line.english}</p>
          <Button kind="plain" onClick={() => hear(1)}>
            ▶ Hear it again
          </Button>
          <Button onClick={() => onDone({ meaning: meaningRight, order: orderRight })} autoFocus>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
