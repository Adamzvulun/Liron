import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lessonNow } from '../../../core/pause.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import {
  applyWordSession,
  applyWordTrial,
  enoughAnswered,
  parseProgress,
  PASS_SCORE,
  PASSES_NEEDED,
  wordsOpen,
  type ArabicProgress,
} from '../progress.ts';
import { endsSentence, longChoices, seeded } from '../lesson/questions.ts';
import { guardPage, guardTap } from '../../../core/player/useDialogFocus.ts';
import { ArabicText, FitWord } from '../ArabicText.tsx';
import { hallChapter, regularStatus, type Regular } from '../questline.ts';
import { FINALE_CHAPTER } from '../road.ts';
import { ChestWaits, SkippedResult } from '../lesson/SkippedResult.tsx';
import { useAudio } from '../lesson/useAudio.ts';
import { SoundNotice } from '../lesson/Sound.tsx';
import { useSound, type Play } from '../lesson/useSound.ts';
import { DECK } from '../words.ts';
import { Compare, type Saving } from '../phrases/Compare.tsx';
import {
  coreWordsFrom,
  loadOwnSentences,
  byRoot,
  pickSession,
  shapeMates,
  shuffle,
  WORD_CHAPTERS,
  wordQuestions,
  wordXp,
  type CoreWord,
  type WordQuestion,
} from './coreWords.ts';
import { MaknuuneCredit } from './MaknuuneCredit.tsx';
import { FIRST_MAK_CHAPTER } from './wordChapters.ts';
import {
  cardDue,
  cardsRead,
  grammarFrom,
  loadGrammarCards,
  withCardRead,
  type GrammarCard,
} from './grammar.ts';
import { reportWords, reportWordTrial, scoreOfWords, type WordAnswer } from './report.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { reloadIfStale } from '../../../core/staleTab.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { NoDeck } from '../NoDeck.tsx';
import { BINYAN } from './verbShapes.ts';
import { taleOf, talesEarned, type Tale } from './tales.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';

/** Focus a view's heading when it opens, so a keyboard or screen-reader player keeps their place (#803). Stable, so it runs once per mount. */
const focusOnOpen = (el: HTMLElement | null) => el?.focus();

type Stage =
  /** `from`: the view just closed, whose button takes the focus back (#803). */
  | { kind: 'start'; from?: 'book' | 'roots' | 'tales' }
  | { kind: 'card'; card: GrammarCard; fresh: CoreWord[]; words: CoreWord[] }
  | { kind: 'book'; open: GrammarCard | null }
  | { kind: 'tales'; open: Tale | null }
  | { kind: 'roots' }
  | { kind: 'meet'; fresh: CoreWord[]; words: CoreWord[]; index: number }
  | {
      kind: 'ask';
      questions: WordQuestion[];
      index: number;
      answers: WordAnswer[];
      trial?: Regular;
    }
  | {
      kind: 'result';
      answers: WordAnswer[];
      passed: boolean;
      sameDay: boolean;
      trial?: Regular;
      skipped?: number;
    };

/** `?run=short` makes a session 3 words (for tests). */
const sessionSize = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('run') === 'short'
    ? 3
    : undefined;

/** Where a word chapter stands on the road, with the total the journey gives. */
export function ChapterOfRoad({ wordChapter }: { wordChapter: number }) {
  return `chapter ${hallChapter(wordChapter)} of\u00a0${FINALE_CHAPTER}`;
}

/**
 * The innkeeper's table (#160): the word path's lessons. Meet a session's new words, then
 * practice them with the words due and the words you know: hear it, read it, or recall it.
 * With `trial`, it's the current regular's trial instead (#161).
 */
export function WordLessons({
  api,
  trial = false,
  onChat,
  skipped,
  onLeave,
}: {
  api: SubjectApi;
  trial?: boolean;
  /** Opens "Sit and talk" with the regulars (E17, ADR 0038). */
  onChat?: () => void;
  /** With `trial`: the road chapter whose skipped trial is faced, from Your journey (#1550). */
  skipped?: number;
  onLeave?: () => void;
}) {
  const afresh = useAfresh();
  const replay = usePlayingAgain() !== null;
  const before = useDoneBefore();
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [chapters, setChapters] = useState<CoreWord[][] | null>(null);
  const [grammar, setGrammar] = useState<GrammarCard[]>([]);
  const [due, setDue] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'start' });
  const [started, setStarted] = useState(0);
  const [size] = useState(sessionSize);
  /** Here, not with a word: a quick “Next” mustn’t ask about recordings again. */
  const savingRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let live = true;
    Promise.all([
      api.loadState(),
      api.privateContent(DECK),
      // As many as the platform gives: letters, phrases and shadowing share the subject's
      // due cards, and mustn't crowd the words out (review, 2026-11-19).
      api.dueItems({ limit: 500 }),
      loadOwnSentences(),
      loadGrammarCards(),
    ]).then(
      ([state, pack, dueItems, own, cards]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setChapters(coreWordsFrom(pack.items, own));
        setGrammar(grammarFrom(pack.items, cards));
        setDue(new Set(dueItems.map((d) => d.itemId)));
      },
      (e: unknown) => {
        // Someone who has left may be in the middle of another lesson by now.
        if (!live) return;
        reloadIfStale(e);
        setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  const chapterNo = Math.min(progress?.words.chapter ?? 1, WORD_CHAPTERS.length);
  // Roots with 2 or more met words, the biggest family first (#782).
  const roots = useMemo(
    () =>
      [...byRoot((chapters ?? []).flat(), new Set(progress?.words.met))]
        .filter(([, ws]) => ws.length >= 2)
        .sort((a, b) => b[1].length - a[1].length),
    [chapters, progress],
  );
  const upcoming = useMemo(() => {
    if (stage.kind === 'meet')
      return stage.fresh.flatMap((w) => [w.audio, ...(w.sentence ? [w.sentence.audio] : [])]);
    if (stage.kind === 'ask') return stage.questions.map((q) => q.word.audio);
    if (stage.kind === 'card') return stage.card.lines.map((l) => l.audio);
    if (stage.kind === 'book') return stage.open?.lines.map((l) => l.audio) ?? [];
    // the first few only: deck clips are signed in batches, and a long list would sign hundreds
    if (stage.kind === 'roots')
      return roots.flatMap(([, ws]) => ws.map((x) => x.audio)).slice(0, 20);
    return (chapters?.[chapterNo - 1] ?? []).slice(0, 5).map((w) => w.audio);
  }, [stage, chapters, chapterNo, roots]);
  const play = useAudio(api, upcoming);
  // The list of roots has no card of its own to say it.
  const rootSound = useSound(play, stage.kind);
  // As in the lessons: a card that takes its button with it hands the focus to the new title.
  const view =
    'index' in stage
      ? `${stage.kind} ${stage.index}`
      : 'open' in stage
        ? `${stage.kind} ${stage.open?.id ?? ''}`
        : 'from' in stage
          ? `${stage.kind} ${stage.from}`
          : stage.kind;
  useEffect(() => {
    // A held key that changed the view presses nothing on the new one (#1412).
    if (view !== 'start') guardPage(true);
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [view]);

  if (failed) return <FailedCard>The innkeeper’s table couldn’t load.</FailedCard>;
  if (!progress || !chapters) return <p className="arabic__loading">Setting the table…</p>;
  if (!wordsOpen(progress))
    return (
      <p className="lesson__card wood-board">
        The innkeeper’s table opens once you’re a guest of the house: pass the Painted Sign first.
      </p>
    );
  const chapter = WORD_CHAPTERS[chapterNo - 1];
  // The Maknuune chapters need no deck, so "no deck" means no deck word at all (#779).
  if (!chapter || !chapters.flat().some((w) => !w.deck.startsWith('mak:')))
    return <NoDeck what="words" />;

  const met = new Set(progress.words.met);
  const pool = chapters.flat();

  const ask = (words: CoreWord[], now: number, regular?: Regular) => {
    setStage({
      kind: 'ask',
      questions: wordQuestions(words, pool, seeded(now)),
      index: 0,
      answers: [],
      ...(regular && { trial: regular }),
    });
  };

  /** The due list without the words just answered. */
  const without = (answers: readonly WordAnswer[]) => (now: ReadonlySet<string>) => {
    const done = new Set(answers.map((x) => x.question.word.itemId));
    return new Set([...now].filter((id) => !done.has(id)));
  };

  const road = regularStatus(progress, skipped);
  const faceTrial = (regular: Regular, now: number) => {
    if (afresh()) return;
    setStarted(lessonNow());
    // Words you've met first: a trial tests what the path taught you.
    const all = shuffle(chapters[regular.wordChapter - 1] ?? [], seeded(now));
    const words = [...all.filter((w) => met.has(w.deck)), ...all.filter((w) => !met.has(w.deck))];
    ask(words.slice(0, regular.trial.words), now, regular);
  };

  const finishTrial = (regular: Regular, answers: WordAnswer[]) => {
    const { next, passed } = applyWordTrial(
      progress,
      regular.number,
      scoreOfWords(answers),
      regular.trial.accuracy,
    );
    setProgress(next);
    setDue(without(answers));
    setStage({ kind: 'result', answers, passed, sameDay: false, trial: regular });
    reportWordTrial(
      api,
      next,
      answers,
      { road: regular.number, xp: regular.trial.xp, passed },
      (lessonNow() - started) / 1000,
      met,
    ).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const practice = (words: CoreWord[], fresh: CoreWord[], now: number) => {
    if (fresh.length) setStage({ kind: 'meet', fresh, words, index: 0 });
    else ask(words, now);
  };

  const begin = (now: number) => {
    if (afresh()) return;
    setStarted(lessonNow());
    // A chapter played again is its own words alone, and brings no grammar card.
    const from = before ? [chapters[chapterNo - 1] ?? []] : chapters;
    const upTo = before ? 1 : chapterNo;
    const { words, fresh } = pickSession(from, upTo, met, due, seeded(now), size);
    // A grammar card comes first when this chapter brings one you haven't read (#162).
    const card = before ? undefined : cardDue(grammar, progress);
    if (card) setStage({ kind: 'card', card, words, fresh });
    else practice(words, fresh, now);
  };

  const finish = (answers: WordAnswer[], asked: number) => {
    const skipped = asked - answers.length;
    // Nothing graded: nothing is saved, and the pass stays where it was.
    if (!answers.length) {
      setStage({ kind: 'result', answers, passed: false, sameDay: false, skipped });
      return;
    }
    const fresh = answers.map((a) => a.question.word.deck).filter((d) => !met.has(d));
    const nowMet = new Set([...met, ...fresh]);
    const allMet = (chapters[chapterNo - 1] ?? []).every((w) => nowMet.has(w.deck));
    const counts = enoughAnswered(answers.length, asked);
    const { next, passed, sameDay } = applyWordSession(
      progress,
      scoreOfWords(answers),
      fresh,
      WORD_CHAPTERS.length,
      undefined,
      allMet,
      counts,
    );
    setProgress(next);
    // Just reviewed: not due again for "Another session" (review, 2026-11-15).
    setDue(without(answers));
    setStage({ kind: 'result', answers, passed, sameDay, skipped });
    reportWords(api, next, answers, passed, (lessonNow() - started) / 1000, undefined, counts).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const advance = (at: Extract<Stage, { kind: 'ask' }>, answers: WordAnswer[]) => {
    if (at.index + 1 < at.questions.length) setStage({ ...at, index: at.index + 1, answers });
    else if (at.trial) finishTrial(at.trial, answers);
    else finish(answers, at.questions.length);
  };

  const current = stage.kind === 'ask' ? stage.questions[stage.index] : undefined;
  const w = progress.words;
  const book = cardsRead(grammar, progress);
  const tales = talesEarned(progress.words.trials);
  return (
    <section className="lesson arabic" aria-label="The innkeeper’s table">
      {saveFailed &&
        // A skipped trial’s result has its box after its buttons.
        !(stage.kind === 'result' && !replay && stage.trial && onLeave) &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {stage.kind === 'start' && trial && (
        <div className="lesson__card wood-board lesson__start">
          {road?.trialReady ? (
            <>
              <p className="lesson__kicker">The Long Road In · {road.regular.who}</p>
              <h2 className="lesson__title">{road.regular.trial.name}</h2>
              {/* The trial’s own words name the mark. */}
              <p>
                {before
                  ? `Hear and read ${road.regular.trial.words} of the chapter’s words.`
                  : road.regular.trial.text}
              </p>
              <div className="lesson__actions">
                <Button onClick={() => faceTrial(road.regular, Date.now())}>Begin the trial</Button>
              </div>
            </>
          ) : (
            <p>
              {road?.passed
                ? `You’ve passed ${road.regular.trial.name}.`
                : `Not yet: pass the chapter “${WORD_CHAPTERS[(road?.regular.wordChapter ?? 1) - 1]?.title ?? ''}” at the innkeeper’s table first.`}
            </p>
          )}
        </div>
      )}
      {stage.kind === 'start' && !trial && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">
            The innkeeper’s table ·{' '}
            {w.done ? 'every chapter' : <ChapterOfRoad wordChapter={chapterNo} />}
          </p>
          <h2 className="lesson__title">{w.done ? 'Keep them fresh' : chapter.title}</h2>
          <p>
            {w.done
              ? 'You’ve passed every chapter. A session keeps your words fresh.'
              : chapter.theme}
          </p>
          {!w.done && chapterNo === FIRST_MAK_CHAPTER && <MaknuuneCredit />}
          {/* The line is the current regular’s, not this chapter’s. */}
          {!before && road && (
            <blockquote className="arabic__beat">
              <ArabicText text={road.beat ?? road.regular.intro} />
            </blockquote>
          )}
          {!before && !w.done && (
            <p className="arabic__note">
              {chapter.words.filter((x) => met.has(x.deck)).length} of {chapter.words.length} words
              met. Score {Math.round(PASS_SCORE * 100)}% in two sessions, on different days, to pass
              the chapter.
              {w.streak > 0 && ` ${w.streak}/${PASSES_NEEDED} so far.`}
            </p>
          )}
          <div className="lesson__actions">
            <Button onClick={() => begin(Date.now())}>Start a session</Button>
            {!before && road?.trialReady && (
              <Button onClick={() => faceTrial(road.regular, Date.now())}>
                Trial: {road.regular.trial.name}
              </Button>
            )}
            {!before && book.length > 0 && (
              <Button
                kind="plain"
                onClick={() => setStage({ kind: 'book', open: null })}
                autoFocus={stage.from === 'book'}
              >
                Grammar book · {book.length}
              </Button>
            )}
            {!before && roots.length > 0 && (
              <Button
                kind="plain"
                onClick={() => setStage({ kind: 'roots' })}
                autoFocus={stage.from === 'roots'}
              >
                Roots · {roots.length}
              </Button>
            )}
            {!before && tales.length > 0 && (
              <Button
                kind="plain"
                onClick={() => setStage({ kind: 'tales', open: null })}
                autoFocus={stage.from === 'tales'}
              >
                Tales · {tales.length}
              </Button>
            )}
            {onChat && (
              <Button kind="plain" onClick={onChat}>
                Sit and talk
              </Button>
            )}
          </div>
        </div>
      )}
      {stage.kind === 'card' && (
        <GrammarCardView card={stage.card} play={play}>
          <Button
            autoFocus
            onClick={() => {
              setProgress(withCardRead(progress, stage.card.id));
              practice(stage.words, stage.fresh, Date.now());
            }}
          >
            Got it
          </Button>
        </GrammarCardView>
      )}
      {stage.kind === 'book' &&
        (stage.open ? (
          <GrammarCardView card={stage.open} play={play}>
            <Button kind="plain" onClick={() => setStage({ kind: 'book', open: null })}>
              Back to the book
            </Button>
          </GrammarCardView>
        ) : (
          <div className="lesson__card wood-board lesson__start">
            <p className="lesson__kicker">The innkeeper’s table · grammar book</p>
            <h2 className="lesson__title" tabIndex={-1} ref={focusOnOpen}>
              Grammar book
            </h2>
            <ul className="arabic__book">
              {book.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="arabic__book-card"
                    onClick={() => setStage({ kind: 'book', open: c })}
                  >
                    <span className="arabic__book-chapter">Chapter {hallChapter(c.chapter)}</span>{' '}
                    {c.title}
                  </button>
                </li>
              ))}
            </ul>
            <div className="lesson__actions">
              <Button kind="plain" onClick={() => setStage({ kind: 'start', from: 'book' })}>
                Back to the table
              </Button>
            </div>
          </div>
        ))}
      {stage.kind === 'roots' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">The innkeeper’s table · roots</p>
          <h2 className="lesson__title" tabIndex={-1} ref={focusOnOpen}>
            Roots
          </h2>
          <p className="arabic__note">Words you’ve met that grow from the same root letters.</p>
          <ul className="arabic__book">
            {roots.map(([root, ws]) => (
              <li key={root}>
                <h3 className="arabic__root" lang="ar" dir="rtl">
                  {root.split('.').join(' ')}
                </h3>
                {ws.map((x) => (
                  <div key={x.deck} className="arabic__sentence">
                    <button
                      type="button"
                      className="arabic__play"
                      onClick={() => rootSound.play(x.audio)}
                      aria-label={`Play ${x.arabic}`}
                    >
                      ▶
                    </button>
                    <bdi lang="ar" dir="rtl" className="arabic__sentence-ar">
                      <FitWord>{x.arabic}</FitWord>
                    </bdi>
                    <span className="arabic__sentence-en">{x.meaning}</span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
          <SoundNotice sound={rootSound} />
          <div className="lesson__actions">
            <Button kind="plain" onClick={() => setStage({ kind: 'start', from: 'roots' })}>
              Back to the table
            </Button>
          </div>
        </div>
      )}
      {stage.kind === 'tales' &&
        (stage.open ? (
          <TaleView tale={stage.open}>
            <Button kind="plain" onClick={() => setStage({ kind: 'tales', open: null })}>
              Back to the tales
            </Button>
          </TaleView>
        ) : (
          <div className="lesson__card wood-board lesson__start">
            <p className="lesson__kicker">The innkeeper’s table · tales</p>
            <h2 className="lesson__title" tabIndex={-1} ref={focusOnOpen}>
              Tales at the table
            </h2>
            <p>Each regular whose trial you’ve passed tells you a tale, in words you know.</p>
            <ul className="arabic__book">
              {tales.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="arabic__book-card"
                    onClick={() => setStage({ kind: 'tales', open: t })}
                  >
                    <span className="arabic__book-chapter">Chapter {hallChapter(t.chapter)}</span>{' '}
                    {t.title}
                  </button>
                </li>
              ))}
            </ul>
            <div className="lesson__actions">
              <Button kind="plain" onClick={() => setStage({ kind: 'start', from: 'tales' })}>
                Back to the table
              </Button>
            </div>
          </div>
        ))}
      {stage.kind === 'meet' && stage.fresh[stage.index] && (
        <MeetWord
          key={stage.index}
          word={stage.fresh[stage.index] as CoreWord}
          index={stage.index}
          count={stage.fresh.length}
          play={play}
          pool={pool}
          onNext={(now) =>
            stage.index + 1 < stage.fresh.length
              ? setStage({ ...stage, index: stage.index + 1 })
              : ask(stage.words, now)
          }
        />
      )}
      {stage.kind === 'ask' && current && (
        <Ask
          key={stage.index}
          question={current}
          index={stage.index}
          count={stage.questions.length}
          play={play}
          pool={pool}
          check={api}
          savingRef={savingRef}
          before={stage.answers.map((a) => a.right)}
          onAnswered={(right) => advance(stage, [...stage.answers, { question: current, right }])}
          // A trial has no skip: only Try again, or leave.
          onSkip={stage.trial ? undefined : () => advance(stage, stage.answers)}
        />
      )}
      {stage.kind === 'result' && replay && stage.answers.length > 0 && (
        <div className="lesson__card wood-board lesson__start">
          <ReplayEnd
            kind="words"
            share={scoreOfWords(stage.answers)}
            score={`${stage.answers.filter((a) => a.right).length} / ${stage.answers.length}`}
          >
            {stage.answers.some((a) => !a.right) && (
              <Words answers={stage.answers.filter((a) => !a.right)} />
            )}
          </ReplayEnd>
        </div>
      )}
      {stage.kind === 'result' && !replay && stage.trial && onLeave && (
        <SkippedResult
          name={stage.trial.trial.name}
          score={`${stage.answers.filter((a) => a.right).length} / ${stage.answers.length}`}
          accuracy={stage.trial.trial.accuracy}
          passed={stage.passed}
          xp={wordXp(stage.answers, false) + (stage.passed ? stage.trial.trial.xp : 0)}
          chest={<ChestWaits progress={progress} trial={stage.trial.number} />}
          onAgain={() => stage.trial && faceTrial(stage.trial, Date.now())}
          onLeave={onLeave}
          saves={api}
        />
      )}
      {stage.kind === 'result' && !replay && stage.trial && !onLeave && (
        <div className="lesson__card wood-board lesson__start">
          <h2 className="lesson__kicker">{stage.trial.trial.name}</h2>
          <p className="arabic__pct">
            {stage.answers.filter((a) => a.right).length} / {stage.answers.length}
          </p>
          {stage.passed ? (
            <blockquote className="arabic__beat">
              <ArabicText text={stage.trial.outro} />
            </blockquote>
          ) : (
            <p>
              You need {Math.round(stage.trial.trial.accuracy * 100)}% to pass. {stage.trial.who}{' '}
              waits: try again when you’re ready.
            </p>
          )}
          <p className="arabic__xp">
            +{wordXp(stage.answers, false) + (stage.passed ? stage.trial.trial.xp : 0)} XP
          </p>
          {stage.passed && <ChestWaits progress={progress} trial={stage.trial.number} />}
          {stage.passed && taleOf(stage.trial.number) && (
            <Button
              kind="plain"
              onClick={() =>
                setStage({ kind: 'tales', open: taleOf(stage.trial?.number ?? 0) ?? null })
              }
            >
              {stage.trial.who.split(' ')[0]}’s tale
            </Button>
          )}
          <NextStep />
          {!stage.passed && (
            <Button onClick={() => stage.trial && faceTrial(stage.trial, Date.now())}>
              Try again
            </Button>
          )}
        </div>
      )}
      {stage.kind === 'result' && !stage.trial && !stage.answers.length && (
        <div className="lesson__card wood-board lesson__start">
          <h2 className="lesson__kicker">
            {replay ? 'Session done' : 'The innkeeper’s table · done'}
          </h2>
          <p>Nothing was graded: every question was skipped. Your progress is as it was.</p>
          <NextStep onHere={() => setStage({ kind: 'start' })} />
          {!replay && (
            <Button onClick={() => afresh() || setStage({ kind: 'start' })}>Another session</Button>
          )}
        </div>
      )}
      {stage.kind === 'result' && !replay && !stage.trial && stage.answers.length > 0 && (
        <div className="lesson__card wood-board lesson__start">
          <h2 className="lesson__kicker">The innkeeper’s table · done</h2>
          <p className="arabic__pct">
            {stage.answers.filter((a) => a.right).length} / {stage.answers.length}
          </p>
          <p>
            {!enoughAnswered(stage.answers.length, stage.answers.length + (stage.skipped ?? 0))
              ? progress.words.done
                ? 'More than half were skipped, so this round counts only as practice.'
                : 'More than half were skipped, so this one doesn’t count toward passing.'
              : stage.passed
                ? progress.words.done
                  ? `Chapter passed! That’s all ${WORD_CHAPTERS.reduce((n, c) => n + c.words.length, 0)} words.`
                  : `Chapter passed! Next: ${WORD_CHAPTERS[progress.words.chapter - 1]?.title ?? ''}.`
                : progress.words.done
                  ? 'Your words are fresher for it.'
                  : stage.sameDay
                    ? 'Another good session. Come back tomorrow for the second pass.'
                    : scoreOfWords(stage.answers) >= PASS_SCORE
                      ? `A good session: ${progress.words.streak}/${PASSES_NEEDED} toward the chapter.`
                      : `Reach ${Math.round(PASS_SCORE * 100)}% to count toward the chapter.`}
          </p>
          <p className="arabic__xp">+{wordXp(stage.answers, stage.passed)} XP</p>
          <Words answers={stage.answers} />
          <NextStep onHere={() => setStage({ kind: 'start' })} />
          <Button onClick={() => afresh() || setStage({ kind: 'start' })}>Another session</Button>
        </div>
      )}
    </section>
  );
}

/** The words of those answers, each marked right or wrong. */
function Words({ answers }: { answers: readonly WordAnswer[] }) {
  return (
    <ul className="arabic__words">
      {answers.map((a) => (
        <li key={a.question.word.deck} className={a.right ? 'is-right' : 'is-wrong'}>
          <bdi lang="ar" dir="rtl">
            <FitWord>{a.question.word.arabic}</FitWord>
          </bdi>{' '}
          {softHyphens(a.question.word.meaning)}
        </li>
      ))}
    </ul>
  );
}

/** “Congratulations” is wider than its box at large text on a small phone (#1217). Its own soft
 * hyphen, because not every browser can hyphenate by itself. */
const softHyphens = (text: string) => text.replace('Congratulations', 'Congratu\u00adlations');

/** A grammar card (#162): the rule in a few lines, then deck sentences that show it. */
export function GrammarCardView({
  card,
  play: rawPlay,
  children,
}: {
  card: GrammarCard;
  play: Play;
  children: ReactNode;
}) {
  const sound = useSound(rawPlay, card.id);
  const { play } = sound;
  return (
    <div className="lesson__card wood-board arabic__grammar">
      <p className="lesson__kicker">Grammar · chapter {hallChapter(card.chapter)}</p>
      <h2 className="lesson__title">{card.title}</h2>
      {card.points.map((p) => (
        <p key={p}>{p}</p>
      ))}
      {card.table && (
        <table className="arabic__grammar-table">
          <tbody>
            {card.table.map(([ending, meaning]) => (
              <tr key={ending}>
                <th scope="row">{ending}</th>
                <td>{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {card.letters && (
        <p className="arabic__grammar-letters">
          <bdi lang="ar" dir="rtl">
            {card.letters}
          </bdi>
        </p>
      )}
      {card.lines.map((l) => (
        <div key={l.audio} className="arabic__sentence">
          <button
            type="button"
            className="arabic__play"
            onClick={() => play(l.audio)}
            aria-label="Play the sentence"
          >
            ▶
          </button>
          <bdi lang="ar" dir="rtl" className="arabic__sentence-ar">
            <FitWord>{l.arabic}</FitWord>
          </bdi>
          <span className="arabic__sentence-latin">{l.latin}</span>
          <span className="arabic__sentence-en">{l.english}</span>
        </div>
      ))}
      <SoundNotice sound={sound} />
      <div className="lesson__actions">{children}</div>
    </div>
  );
}

/** A word's card: the Arabic, how it sounds (Hebrew letters and the deck's Latin), its meaning. */
function WordCard({ word, play, pool }: { word: CoreWord; play: Play; pool: readonly CoreWord[] }) {
  return (
    <div className="arabic__phrase">
      <button
        type="button"
        className="arabic__play"
        onClick={() => play(word.audio)}
        aria-label="Play the word"
      >
        ▶
      </button>
      <bdi
        lang="ar"
        dir="rtl"
        className={`arabic__phrase-ar${longChoices([word.arabic]) ? ' is-long' : ''}`}
      >
        <FitWord>{word.arabic}</FitWord>
      </bdi>
      <bdi lang="he" dir="rtl" className="arabic__phrase-he">
        {word.hebrew}
      </bdi>
      <span className="arabic__phrase-latin">{word.latin}</span>
      <span className="arabic__phrase-meaning">{softHyphens(word.meaning)}</span>
      {word.kin && (
        <span className="arabic__kin" title="This word shares its root with a Hebrew word">
          Same root as{' '}
          <bdi lang="he" dir="rtl">
            {word.kin.hebrew}
          </bdi>
          {word.kin.note && ` (${word.kin.note})`}
        </span>
      )}
      {word.shape && <ShapeBadge key={word.deck} word={word} pool={pool} />}
    </div>
  );
}

/**
 * A verb whose shape matches a binyan (ADR 0002): the badge names it, and opens to how the Arabic
 * shows it and the other verbs of that shape met so far.
 */
function ShapeBadge({ word, pool }: { word: CoreWord; pool: readonly CoreWord[] }) {
  const [open, setOpen] = useState(false);
  if (!word.shape) return null;
  const b = BINYAN[word.shape];
  const mates = shapeMates(word, pool);
  return (
    <>
      <button
        type="button"
        className="arabic__kin arabic__shape"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Shaped like {b.name},{' '}
        <bdi lang="he" dir="rtl">
          {b.example}
        </bdi>
        <span className="arabic__shape-arrow" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <div className="arabic__shape-more">
          <p>{b.how}</p>
          {mates.length > 0 && (
            <>
              <p>More verbs of this shape, from your chapters so far:</p>
              <ul>
                {mates.map((m) => (
                  <li key={m.deck}>
                    <bdi lang="ar" dir="rtl">
                      {m.arabic.split('،')[0]}
                    </bdi>{' '}
                    {m.meaning}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** A regular's tale (#491): our own lines, the English one tap away. */
export function TaleView({ tale, children }: { tale: Tale; children: ReactNode }) {
  const [english, setEnglish] = useState(false);
  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">Chapter {hallChapter(tale.chapter)} · a tale</p>
      <h2 className="lesson__title">{tale.title}</h2>
      <ol className="arabic__tale">
        {tale.lines.map((l) => (
          <li key={l.latin} className="arabic__sentence is-written">
            <bdi lang="ar" dir="rtl" className="arabic__sentence-ar">
              <FitWord>{l.arabic}</FitWord>
            </bdi>
            <bdi lang="he" dir="rtl" className="arabic__sentence-he">
              {l.hebrew}
            </bdi>
            <span className="arabic__sentence-latin">{l.latin}</span>
            {english && <span className="arabic__sentence-en">{l.english}</span>}
          </li>
        ))}
      </ol>
      <p className="arabic__sentence-note">Our own tale · no recording</p>
      <div className="lesson__actions">
        <Button onClick={() => setEnglish((e) => !e)}>
          {english ? 'Hide the English' : 'Show the English'}
        </Button>
        {children}
      </div>
    </div>
  );
}

function Sentence({ word, play }: { word: CoreWord; play: (path: string) => void }) {
  const s = word.sentence;
  const w = word.written;
  if (!s && w)
    return (
      <div className="arabic__sentence is-written">
        <bdi lang="ar" dir="rtl" className="arabic__sentence-ar">
          <FitWord>{w.arabic}</FitWord>
        </bdi>
        <bdi lang="he" dir="rtl" className="arabic__sentence-he">
          {w.hebrew}
        </bdi>
        <span className="arabic__sentence-latin">{w.latin}</span>
        <span className="arabic__sentence-en">{softHyphens(w.english)}</span>
        <span className="arabic__sentence-note">Our own sentence · no recording</span>
      </div>
    );
  if (!s) return null;
  return (
    <div className="arabic__sentence">
      <button
        type="button"
        className="arabic__play"
        onClick={() => play(s.audio)}
        aria-label="Play the sentence"
      >
        ▶
      </button>
      <bdi lang="ar" dir="rtl" className="arabic__sentence-ar">
        <FitWord>{s.arabic}</FitWord>
      </bdi>
      <span className="arabic__sentence-en">{softHyphens(s.english)}</span>
    </div>
  );
}

/**
 * Say the word yourself (#195): optional, once you've met it. Record and compare with the
 * speaker, and see whether you were heard (#1794). It doesn't change your answer.
 */
function SayWord({
  word,
  play,
  check,
  savingRef,
}: {
  word: CoreWord;
  play: (path: string) => void;
  check?: SubjectApi;
  savingRef?: Saving;
}) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button
        kind="plain"
        className="arabic__say"
        onClick={() => {
          // The recorder comes where this was: a held key or a second tap mustn’t record.
          guardPage(true);
          guardTap();
          setOpen(true);
        }}
      >
        Say it yourself
      </Button>
    );
  return (
    <Compare
      audio={word.audio}
      target={word.arabic}
      play={play}
      check={check}
      savingRef={savingRef}
      word
    />
  );
}

function MeetWord({
  word,
  index,
  count,
  play: rawPlay,
  pool,
  onNext,
}: {
  word: CoreWord;
  index: number;
  count: number;
  play: Play;
  pool: readonly CoreWord[];
  onNext: (now: number) => void;
}) {
  const sound = useSound(rawPlay);
  const { play } = sound;
  useEffect(() => {
    play(word.audio);
  }, [play, word.audio]);
  // One held Enter moves one word on: the next word’s button takes the focus (#1412).
  useEffect(() => {
    guardPage(true);
  }, []);
  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        New word · {index + 1} of {count}
      </p>
      <WordCard word={word} play={play} pool={pool} />
      <SoundNotice sound={sound} />
      <Sentence word={word} play={play} />
      <div className="lesson__actions">
        <Button onClick={() => onNext(Date.now())} autoFocus>
          {index + 1 < count ? 'Next word' : 'Practice'}
        </Button>
      </div>
    </div>
  );
}

const PROMPT: Record<WordQuestion['kind'], string> = {
  listen: 'What does it mean?',
  read: 'What does it mean?',
  recall: 'Which one is it?',
};

export function Ask({
  question,
  index,
  count,
  play: rawPlay,
  pool,
  before,
  onAnswered,
  onSkip,
  test,
  check,
  savingRef,
}: {
  question: WordQuestion;
  index: number;
  count: number;
  play: Play;
  pool: readonly CoreWord[];
  /** The answers so far, for the combo mark. */
  before: readonly boolean[];
  onAnswered: (right: boolean) => void;
  onSkip: (() => void) | undefined;
  /** The entrance test: an answer goes straight on, unmarked, and “I don’t know” is one. */
  test?: boolean;
  /** For “Say it yourself”, which the entrance test never shows. */
  check?: SubjectApi;
  savingRef?: Saving;
}) {
  const sound = useSound(rawPlay);
  const { play } = sound;
  const [picked, setPicked] = useState<string | null>(null);
  useRound(!test && (index > 0 || picked !== null)); // the entrance test says to leave any time
  // “Next” takes the focus: not for the Enter that answered, still held (#1412).
  useEffect(() => {
    if (picked !== null) guardPage(true);
  }, [picked]);
  const { word, kind } = question;
  const deaf = picked === null && kind === 'listen' && sound.deaf([word.audio]);
  useEffect(() => {
    if (kind === 'listen') play(word.audio);
  }, [play, word.audio, kind]);
  const pick = (c: string) => {
    if (test) return onAnswered(c === question.answer);
    setPicked(c);
    if (kind !== 'listen') play(word.audio);
  };
  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        {kind === 'listen' ? 'Listen' : kind === 'read' ? 'Read' : 'Recall'} · {index + 1} of{' '}
        {count}
      </p>
      <h2 className="lesson__subtitle">{PROMPT[kind]}</h2>
      {kind === 'listen' && (
        <button type="button" className="arabic__listen" onClick={() => play(word.audio)}>
          ▶ Play it again
        </button>
      )}
      {kind === 'listen' && (
        <SoundNotice sound={sound} onSkip={deaf && onSkip ? () => onSkip() : undefined} />
      )}
      {kind === 'read' && (
        <bdi
          lang="ar"
          dir="rtl"
          className={`arabic__word${longChoices([word.arabic]) ? ' is-long' : ''}`}
        >
          <FitWord>{word.arabic}</FitWord>
        </bdi>
      )}
      {kind === 'recall' && (
        <p className="arabic__word arabic__word--meaning">{softHyphens(word.meaning)}</p>
      )}
      <div
        className={`arabic__choices${kind === 'recall' ? ' is-words' : ' is-meanings'}${longChoices(question.choices) ? ' is-long' : ''}`}
        role="group"
        aria-label="Choices"
      >
        {question.choices.map((c) => (
          <button
            key={c}
            type="button"
            lang={kind === 'recall' ? 'ar' : undefined}
            dir={kind === 'recall' ? 'rtl' : undefined}
            className={`arabic__choice${picked === null ? '' : c === question.answer ? ' is-right' : c === picked ? ' is-wrong' : ''}`}
            disabled={picked !== null || (kind === 'listen' && !sound.heard(word.audio))}
            onClick={() => pick(c)}
          >
            {kind === 'recall' ? <FitWord>{c}</FitWord> : softHyphens(c)}
          </button>
        ))}
      </div>
      {test && (
        <Button kind="plain" onClick={() => onAnswered(false)}>
          I don’t know
        </Button>
      )}
      {picked !== null && (
        <div className="arabic__feedback arabic__feedback--word" aria-live="polite">
          <p className={picked === question.answer ? 'arabic__good' : 'arabic__bad'}>
            {picked === question.answer ? (
              'Right!'
            ) : (
              <>
                Not quite: it was{' '}
                {endsSentence(question.answer) ? (
                  <>
                    “
                    <bdi lang={kind === 'recall' ? 'ar' : undefined}>
                      {softHyphens(question.answer)}
                    </bdi>
                    ”
                  </>
                ) : (
                  <>
                    <bdi lang={kind === 'recall' ? 'ar' : undefined}>
                      {softHyphens(question.answer)}
                    </bdi>
                    .
                  </>
                )}
              </>
            )}
          </p>
          {picked === question.answer && <ComboMark before={before} />}
          {kind !== 'listen' && <SoundNotice sound={sound} />}
          <WordCard word={word} play={play} pool={pool} />
          <SayWord key={word.deck} word={word} play={play} check={check} savingRef={savingRef} />
          <Button onClick={() => onAnswered(picked === question.answer)} autoFocus>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
