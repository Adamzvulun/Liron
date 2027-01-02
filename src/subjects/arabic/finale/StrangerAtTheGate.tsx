import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useRef, useState } from 'react';
import { PlayAgainButtons } from '../../../core/road/PlayAgainButtons.tsx';
import { usePlayingAgain } from '../../../core/road/replay.ts';
import { lessonNow } from '../../../core/pause.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { PartnerError, type InnTurn, type Verdict } from '../../../core/partner.ts';
import { FinalePicture } from '../../../core/places/FinalePicture.tsx';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { reloadIfStale } from '../../../core/staleTab.ts';
import { parseProgress, type ArabicProgress } from '../progress.ts';
import { loadOwnSentences } from '../core/coreWords.ts';
import { LineInput } from '../chat/LineInput.tsx';
import { FitWord } from '../ArabicText.tsx';
import { lineInHebrew, MAX_LINES, typesHebrew } from '../chat/innChat.ts';
import { Pad } from '../write/Slate.tsx';
import { glyphGrid, prepareShapes, rivalsOf } from '../write/glyph.ts';
import { judgeInk, missText, type Verdict as InkVerdict } from '../write/trace.ts';
import {
  FINALE_STORY,
  finaleOpen,
  finalePassed,
  FINALE_XP,
  guestPage,
  PAGE_LINES,
  PAGE_PASS,
  pageRead,
  pickStranger,
  readVerdict,
  afterFinale,
  reportFinale,
  STORY_LINES,
  STRANGERS,
  storyPassed,
  yourLines,
  type PageLine,
  type Stranger,
} from './stranger.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import '../../../core/city/finale.css';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import './stranger.css';
import { useAfresh } from '../../../core/road/roadHere.ts';

// The Stranger at the Gate (tasks 4.2 and 4.3; ADR 0047): the Long Road In's last chapter. Read
// the guest book, write the stranger's name, tell the table your story; then the finale screen.
// The rules are in stranger.ts, the story in content/arabic/finale.json.

/**
 * Why the table stopped listening, said plainly, and whether asking it again would be refused
 * too (today's limit, or a site with no table), so no verdict is offered.
 */
function quiet(e: unknown, otherwise: string): { ended: string; limited: boolean } {
  const no = (ended: string) => ({ ended, limited: true });
  if (e instanceof PartnerError && e.problem === 'daily-limit')
    return no('You’ve used today’s lines at the inn. Come back tomorrow and tell it again.');
  if (e instanceof PartnerError && e.problem === 'site-limit')
    return no('The inn is full tonight: everyone’s talk has used up the day. Come back tomorrow.');
  if (e instanceof PartnerError && e.problem === 'not-set-up')
    return no('The table can’t hear stories on this site right now.');
  return { ended: otherwise, limited: false };
}

/** Tries at the stranger's name before the part is missed. */
const NAME_TRIES = 3;

type Stage =
  | { kind: 'intro' }
  | { kind: 'book'; page: PageLine[]; started: number }
  | { kind: 'slate'; stranger: Stranger; tries: number; started: number }
  | {
      kind: 'story';
      turns: InnTurn[];
      waiting: boolean;
      ended?: string;
      /** Judging would be refused too: today's partner limit, or no table on this site. */
      limited?: boolean;
      started: number;
    }
  | { kind: 'judging'; turns: InnTurn[]; started: number }
  | { kind: 'missed'; why: string; verdict?: Verdict }
  | { kind: 'passed'; xp: number };

export function StrangerAtTheGate({
  api,
  onTable,
}: {
  api: SubjectApi;
  /** Opens "Sit and talk": the table is never empty (the daily loop, docs/game/the-road.md §6). */
  onTable?: () => void;
}) {
  const afresh = useAfresh();
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const replay = usePlayingAgain() !== null;
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });
  const [noPage, setNoPage] = useState(false);
  useRound(
    stage.kind === 'slate' || stage.kind === 'judging' || (stage.kind === 'story' && !stage.ended),
  );
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    api.loadState().then(
      (s) => live.current && setProgress(parseProgress(s)),
      () => live.current && setFailed(true),
    );
    return () => {
      live.current = false;
    };
  }, [api]);

  if (failed) return <FailedCard>The innkeeper’s book couldn’t be found.</FailedCard>;
  if (!progress) return <p className="arabic__loading">Lighting the lamps…</p>;

  const end = (passed: boolean, started: number, why: string, verdict?: Verdict) => {
    const first = passed && !progress.finale;
    setStage(
      passed
        ? { kind: 'passed', xp: first ? FINALE_XP.pass : FINALE_XP.try }
        : { kind: 'missed', why, verdict },
    );
    // At once: a save that fails is kept and sent again, with its event (#1698).
    setProgress(afterFinale(progress, passed));
    reportFinale(api, progress, passed, (lessonNow() - started) / 1000).then(
      () => live.current && setSaveFailed(false),
      () => live.current && setSaveFailed(true),
    );
  };

  const begin = () => {
    if (afresh()) return;
    const started = lessonNow();
    loadOwnSentences().then(
      (sentences) => {
        if (!live.current) return;
        const page = guestPage(progress.words.met, sentences);
        if (!page) {
          setNoPage(true);
          return;
        }
        setStage({ kind: 'book', page, started });
      },
      (e: unknown) => {
        if (!live.current) return;
        reloadIfStale(e);
        setFailed(true);
      },
    );
  };

  const ask = (s: Extract<Stage, { kind: 'story' }>, turns: InnTurn[]) => {
    setStage({ ...s, turns, waiting: true });
    api
      .partner({ kind: 'inn-story', learner: { name: progress.chat.name || 'traveler' }, turns })
      .then(
        (reply) => {
          if (!live.current) return;
          setStage({ ...s, turns: [...turns, { who: 'them', text: reply.text }], waiting: false });
        },
        (e: unknown) => {
          if (!live.current) return;
          setStage({
            ...s,
            turns,
            waiting: false,
            ...quiet(e, 'The innkeeper is called to the kitchen. Tell your story another evening.'),
          });
        },
      );
  };

  const judge = (turns: InnTurn[], started: number) => {
    setStage({ kind: 'judging', turns, started });
    // No verdict is no try: the story stays, to ask again.
    const lost = (e: unknown) =>
      setStage({
        kind: 'story',
        turns,
        started,
        waiting: false,
        ...quiet(e, 'No verdict came. You can ask again.'),
      });
    api.partner({ kind: 'inn-judge', turns }).then(
      (reply) => {
        if (!live.current) return;
        const verdict = readVerdict(reply.text);
        if (!verdict) {
          lost(null);
          return;
        }
        const passed = storyPassed(verdict, turns);
        end(passed, started, verdict.why, verdict);
      },
      (e: unknown) => live.current && lost(e),
    );
  };

  return (
    <section className="lesson arabic finale" aria-label={FINALE_STORY.title}>
      {/* The “passed” card has its box after its buttons. */}
      {saveFailed && !(stage.kind === 'passed' && !replay) && <NotSaved api={api} />}
      {stage.kind === 'intro' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">The finale · the Long Road In</p>
          <h2 className="lesson__title">{FINALE_STORY.title}</h2>
          <p>{FINALE_STORY.intro}</p>
          <p className="arabic__note">{FINALE_STORY.rules}</p>
          <p className="arabic__note">
            Said openly: the innkeeper’s lines and the judge are an AI (Groq), and what you type or
            say is sent to it. Say nothing private.
          </p>
          {finalePassed(progress) && (
            <p className="arabic__note">Passed. The table is never empty: tell it again.</p>
          )}
          {noPage && (
            <p className="arabic__note">
              The guest book needs more of the words you’ve met. Meet more at the innkeeper’s table.
            </p>
          )}
          {finaleOpen(progress) ? (
            <Button onClick={begin}>Go to the gate</Button>
          ) : (
            <p className="arabic__note">Opens once you are a Storyteller.</p>
          )}
        </div>
      )}
      {stage.kind === 'book' && (
        <GuestBook
          page={stage.page}
          onDone={(answers) => {
            const read = pageRead(stage.page, answers);
            if (read < PAGE_PASS)
              end(
                false,
                stage.started,
                `You read ${read} of ${PAGE_LINES} lines; the book needs ${PAGE_PASS}.`,
              );
            else
              setStage({
                kind: 'slate',
                stranger: pickStranger(),
                tries: 0,
                started: stage.started,
              });
          }}
        />
      )}
      {stage.kind === 'slate' && (
        <NameSlate
          key={stage.tries}
          stranger={stage.stranger}
          tries={stage.tries}
          onDone={(ok) => {
            if (ok) {
              const s = {
                kind: 'story' as const,
                turns: [],
                waiting: true,
                started: stage.started,
              };
              ask(s, []);
            } else if (stage.tries + 1 >= NAME_TRIES) {
              end(false, stage.started, `The name didn’t come out right in ${NAME_TRIES} tries.`);
            } else setStage({ ...stage, tries: stage.tries + 1 });
          }}
        />
      )}
      {(stage.kind === 'story' || stage.kind === 'judging') && (
        <Story
          api={api}
          progress={progress}
          onHebrew={(on) => setProgress({ ...progress, chat: { ...progress.chat, hebrew: on } })}
          turns={stage.turns}
          waiting={stage.kind === 'judging' || stage.waiting}
          judging={stage.kind === 'judging'}
          ended={stage.kind === 'story' ? stage.ended : undefined}
          limited={stage.kind === 'story' && stage.limited === true}
          onSay={(line) => {
            if (stage.kind !== 'story') return;
            const turns: InnTurn[] = [...stage.turns, { who: 'you', text: line }];
            if (yourLines(turns) >= MAX_LINES) judge(turns, stage.started);
            else ask(stage, turns);
          }}
          onFinish={() => judge(stage.turns, stage.started)}
          onLeave={() => setStage({ kind: 'intro' })}
        />
      )}
      {stage.kind === 'missed' && (
        <div className="lesson__card wood-board stranger__result">
          <p className="lesson__kicker">The table goes quiet</p>
          <h2 className="lesson__title">Not tonight</h2>
          <p>{FINALE_STORY.missed}</p>
          {stage.verdict && <Verdicts verdict={stage.verdict} />}
          <p className="arabic__note">{stage.why}</p>
          <p className="arabic__xp">+{FINALE_XP.try} XP</p>
          <div className="lesson__actions">
            <NextStep onHere={begin} />
            <Button onClick={begin}>Try again</Button>
          </div>
        </div>
      )}
      {stage.kind === 'passed' && <Finale api={api} xp={stage.xp} onTable={onTable} />}
    </section>
  );
}

function GuestBook({ page, onDone }: { page: PageLine[]; onDone: (answers: string[]) => void }) {
  const [answers, setAnswers] = useState<string[]>([]);
  useRound(answers.length > 0);
  const filled = page.every((_, i) => answers[i]);
  return (
    <form
      className="lesson__card wood-board stranger__card"
      data-answers
      onSubmit={(e) => {
        e.preventDefault();
        if (filled) onDone(answers);
      }}
    >
      <p className="lesson__kicker">The guest book · part 1 of 3</p>
      <p>{FINALE_STORY.book}</p>
      {page.map((l, i) => (
        <fieldset key={l.arabic} className="stranger__choices">
          <legend>
            <span lang="ar" dir="rtl" className="finale__arabic">
              {l.arabic}
            </span>
          </legend>
          {l.choices.map((c) => (
            <label key={c} className={answers[i] === c ? 'is-picked' : ''}>
              <input
                type="radio"
                name={`line${i}`}
                value={c}
                checked={answers[i] === c}
                onChange={() =>
                  setAnswers((a) => {
                    const next = [...a];
                    next[i] = c;
                    return next;
                  })
                }
              />
              {c}
            </label>
          ))}
        </fieldset>
      ))}
      <div className="lesson__actions">
        <Button type="submit" disabled={!filled}>
          Read it to them
        </Button>
      </div>
    </form>
  );
}

function NameSlate({
  stranger,
  tries,
  onDone,
}: {
  stranger: Stranger;
  tries: number;
  onDone: (ok: boolean) => void;
}) {
  const [score, setScore] = useState<InkVerdict | null>(null);
  useEffect(() => prepareShapes(STRANGERS.map((s) => s.arabic)), []);
  return (
    <div className="lesson__card wood-board arabic__slate">
      <p className="lesson__kicker">The slate · part 2 of 3</p>
      <p>{FINALE_STORY.slate}</p>
      <p className="finale__say">
        “My name is {stranger.latin}” · like <bdi lang="he">{stranger.hebrew}</bdi>
      </p>
      {/* “Try again” goes with its pad: the focus moves to which try this is. */}
      <p className="arabic__note" ref={tries > 0 ? moveFocus : undefined}>
        Write it in Arabic letters, from memory. Try {tries + 1} of {NAME_TRIES}.
      </p>
      <Pad
        letter={stranger.arabic}
        guide={false}
        score={score}
        onCheck={(ink) => {
          const shape = glyphGrid(stranger.arabic);
          if (!shape) return;
          const names = STRANGERS.map((s) => s.arabic);
          setScore(judgeInk(shape, ink, 'free', rivalsOf(stranger.arabic, names)));
        }}
      />
      {score && (
        <div className="arabic__feedback" aria-live="polite" data-held>
          <p className={score.passed ? 'arabic__good' : 'arabic__bad'}>
            {score.passed ? (
              <>
                Good: <bdi lang="ar">{stranger.arabic}</bdi>. The stranger nods.
              </>
            ) : (
              `The stranger tilts their head. That isn’t quite their name. ${missText(score, 'name')}`
            )}
          </p>
          <Button onClick={() => onDone(score.passed)} autoFocus>
            {score.passed ? 'Write it in the book' : 'Try again'}
          </Button>
        </div>
      )}
    </div>
  );
}

function Story({
  api,
  progress,
  onHebrew,
  turns,
  waiting,
  judging,
  ended,
  limited = false,
  onSay,
  onFinish,
  onLeave,
}: {
  api: SubjectApi;
  progress: ArabicProgress;
  onHebrew: (on: boolean) => void;
  turns: InnTurn[];
  waiting: boolean;
  judging: boolean;
  ended?: string;
  limited?: boolean;
  onSay: (line: string) => void;
  onFinish: () => void;
  onLeave: () => void;
}) {
  const [shown, setShown] = useState<ReadonlySet<number>>(new Set());
  const mine = yourLines(turns);
  const lines = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = lines.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, waiting]);
  // The button or the line field that had the focus goes while the table talks: the focus goes to
  // what it is doing, and then to what happened, which reads it out.
  const said = useRef<HTMLParagraphElement>(null);
  // Where the player has put the focus elsewhere it stays, and a live region that was there from
  // the start says it instead; it stays empty when the focus reads it, so it is heard once.
  const aside = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const lost = isLost(document.activeElement);
    if (lost) moveFocus(said.current);
    if (aside.current) aside.current.textContent = lost ? '' : (ended ?? '');
  }, [judging, ended]);
  return (
    <div className="lesson__card wood-board arabic__chat">
      <p className="lesson__kicker">
        Your story · part 3 of 3 · {mine} of {MAX_LINES}
      </p>
      {turns.length <= 1 && <p>{FINALE_STORY.story}</p>}
      <ol className="arabic__chat-lines" aria-live="polite" ref={lines}>
        {turns.map((t, i) => (
          <li key={i} className={`arabic__bubble arabic__bubble--${t.who}`}>
            {t.who === 'them' ? (
              <button
                type="button"
                aria-pressed={shown.has(i)}
                onClick={() =>
                  setShown((now) => {
                    const next = new Set(now);
                    if (next.has(i)) next.delete(i);
                    else next.add(i);
                    return next;
                  })
                }
              >
                <span lang="ar" dir="rtl">
                  <FitWord>{t.text}</FitWord>
                </span>
                {shown.has(i) && (
                  <span lang="he" dir="rtl" className="arabic__bubble-he">
                    {lineInHebrew(t.text)}
                  </span>
                )}
              </button>
            ) : (
              <span lang="ar" dir="rtl">
                <FitWord>{t.text}</FitWord>
              </span>
            )}
          </li>
        ))}
        {waiting && !judging && (
          <li className="arabic__bubble arabic__bubble--them arabic__typing">…</li>
        )}
      </ol>
      <p className="visually-hidden" role="status" ref={aside} />
      {judging ? (
        <p className="arabic__note" aria-live="polite" ref={said}>
          The table talks it over…
        </p>
      ) : ended ? (
        <>
          <p className="arabic__note" ref={said}>
            {ended}
          </p>
          <div className="lesson__actions" data-held>
            {/* Enough lines told already: the story can still be judged, so the whole evening
                isn't lost to one reply that didn't come (review, 2026-11-19). */}
            {/* Not after today's limit: the table's verdict would be refused the same way
                (third review, 2026-11-19). */}
            {mine >= STORY_LINES && !limited && <Button onClick={onFinish}>That’s my story</Button>}
            <Button kind={mine >= STORY_LINES && !limited ? 'plain' : 'main'} onClick={onLeave}>
              Back to the gate
            </Button>
          </div>
        </>
      ) : (
        <>
          <LineInput
            api={api}
            hebrew={typesHebrew(progress)}
            onHebrew={onHebrew}
            disabled={waiting}
            onSay={onSay}
          />
          <div className="lesson__actions">
            {mine >= STORY_LINES ? (
              <Button onClick={onFinish} busy={waiting}>
                That’s my story
              </Button>
            ) : (
              <p className="arabic__note">
                Tell at least {STORY_LINES} lines; the table listens to {MAX_LINES}.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const PARTS: [keyof Omit<Verdict, 'why'>, string][] = [
  ['understood', 'You understood them'],
  ['answered', 'You answered, in Arabic they could follow'],
  ['keptGoing', 'You kept it going'],
];

function Verdicts({ verdict }: { verdict: Verdict }) {
  return (
    <ul className="stranger__log">
      {PARTS.map(([k, label]) => (
        <li key={k} className={verdict[k] ? 'is-right' : 'is-wrong'}>
          <span>{label}</span>
          <strong>{verdict[k] ? 'Yes' : 'Not yet'}</strong>
        </li>
      ))}
    </ul>
  );
}

/** The finale screen: worth reaching. */
function Finale({ api, xp, onTable }: { api: SubjectApi; xp: number; onTable?: () => void }) {
  // Opened by the keeper (#1554): nothing is won, so nothing is claimed.
  const replay = usePlayingAgain() !== null;
  return (
    <div className="lesson__card wood-board finale__card">
      <FinalePicture place="stranger-table" alt={FINALE_STORY.screen} />
      <p className="lesson__kicker">The Long Road In · the end of the road</p>
      <h2 className="lesson__title">{FINALE_STORY.title}</h2>
      <p className="finale__epilogue">{FINALE_STORY.epilogue}</p>
      {!replay && (
        <>
          <p className="finale__reward">
            You are <strong>Keeper of the Table</strong>. The innkeeper’s pen is in your wardrobe.
          </p>
          <p className="arabic__xp">+{xp} XP</p>
        </>
      )}
      <div className="lesson__actions">
        <PlayAgainButtons />
        {onTable && <Button onClick={onTable}>The table is never empty: sit and talk</Button>}
      </div>
      <ContractPaid />
      {!replay && <NotSaved api={api} result />}
    </div>
  );
}
