import { useRound } from '../../../core/ui/leaveRound.ts';
import { FitWord } from '../ArabicText.tsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { newRecording } from '../../../core/audio.ts';
import { lessonNow } from '../../../core/pause.ts';
import { guardTap } from '../../../core/player/useDialogFocus.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { usePlayingAgain } from '../../../core/road/replay.ts';
import { PartnerError, type CoachTip, type InnTurn } from '../../../core/partner.ts';
import { leftBehind } from '../../../core/auth/pageAccount.ts';
import { parseProgress, type ArabicProgress } from '../progress.ts';
import type { Regular } from '../questline.ts';
import { CoachPhrases } from './CoachPhrases.tsx';
import { LineInput } from './LineInput.tsx';
import { Glosses } from './Glosses.tsx';
import { DECK } from '../words.ts';
import { hidesVoice } from './voiceHide.ts';
import { unplayable } from './unplayable.ts';
import {
  afterChat,
  CHAT_XP,
  chatAsk,
  GOODBYE,
  lineInHebrew,
  linesOf,
  LINES_FOR_XP,
  MAX_LINES,
  regularsToTalkTo,
  standingWith,
  typesHebrew,
  glossaryFrom,
  type Glossary,
  tipsFrom,
  dueTips,
  withTips,
} from './innChat.ts';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';

// "Sit and talk" at the innkeeper's table (E17, ADR 0038): a short chat in Palestinian Arabic
// with one of the regulars. Their lines are written live by api/partner.ts on Groq; when it
// can't answer, the regular has to go and serve someone, and the chat ends kindly.

type Stage =
  | { kind: 'pick' }
  /** Practicing the Coach's phrases that are due. */
  | { kind: 'tips'; tips: ArabicProgress['chat']['tips'] }
  | {
      kind: 'chat';
      regular: Regular;
      turns: InnTurn[];
      waiting: boolean;
      /** The connection dropped: the chat stays open, to send again. */
      offline?: boolean;
      /** A try again found it still down: said aloud. */
      still?: boolean;
      /** Why the chat ended, once it has. */
      ended?: string;
      started: number;
    };

/** When the chat starts saying how many lines are left today (of 60, ADR 0038). */
const FEW_LEFT = 10;
/** How many regulars the table lists before "Everyone else at the inn". */
const FIRST_SHOWN = 8;

function endLine(r: Regular, e: unknown): string {
  if (e instanceof PartnerError && e.problem === 'daily-limit')
    return 'That’s enough talk for one day. The regulars will be here tomorrow.';
  if (e instanceof PartnerError && e.problem === 'site-limit')
    return 'The inn is full tonight: everyone’s talk has used up the day. Come back tomorrow.';
  return `${r.who} has to serve a customer. Come back in a while.`;
}

/** Asking again can never work after these, so the button goes and the reason is said. */
function coachFailure(r: Regular, e: unknown): 'failed' | { over: string } {
  const problem = e instanceof PartnerError ? e.problem : 'failed';
  if (problem === 'daily-limit' || problem === 'site-limit') return { over: endLine(r, e) };
  if (problem === 'not-set-up') return { over: 'It isn’t set up on this site yet.' };
  // Another account's page gets no token (#1142). Otherwise "signed-out" may only be a lapsed token
  // that couldn't be renewed (offline). A sign-out leaves this screen by itself (useAuth.ts), but
  // "Add another account" in another tab ends the session unheard (accounts.ts), until a reload.
  if (problem === 'signed-out' && leftBehind())
    return { over: 'This device switched to another account. Reload the page to go on.' };
  return 'failed';
}

/**
 * A note under a line can land below the log’s edge: the log alone moves (`scrollIntoView` would
 * move the page too), by as little as shows the whole bubble. A line the player has scrolled
 * away from stays away.
 */
const showNote = (note: HTMLElement | null) => {
  const bubble = note?.closest('li');
  const log = bubble?.parentElement;
  if (!bubble || !log) return;
  const line = bubble.getBoundingClientRect();
  const box = log.getBoundingClientRect();
  const inView = line.top < box.bottom && line.bottom > box.top;
  if (inView && line.bottom > box.bottom) log.scrollTop += Math.ceil(line.bottom - box.bottom);
};

/** "Hear it" (ADR 0064): fetched on press only; a played line's audio is kept in `urls`. */
function HearIt({
  api,
  regular,
  text,
  urls,
}: {
  api: SubjectApi;
  regular: Regular;
  text: string;
  urls: React.RefObject<Map<string, string>>;
}) {
  // “retrying” is loading after a failure: the note keeps its room, so nothing moves.
  const [state, setState] = useState<'idle' | 'loading' | 'retrying' | 'resting' | 'failed'>(
    'idle',
  );
  const note = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (state === 'failed' || state === 'resting') showNote(note.current);
  }, [state]);
  const loading = state === 'loading' || state === 'retrying';
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const key = `${regular.number}:${text}`;
  const play = (url: string) => {
    void unplayable(newRecording(url).play()).then((bad) => {
      // After the chat has closed, its URLs are already revoked, and there is no one to tell.
      if (!live.current) return;
      // Only now that it plays does the note go.
      if (!bad) return setState('idle');
      // Not kept, so the next press asks for it anew.
      if (urls.current.get(key) === url) {
        urls.current.delete(key);
        URL.revokeObjectURL(url);
      }
      setState('failed');
    });
  };
  const press = () => {
    // What comes or goes under this line moves the others: a double tap’s second presses nothing.
    guardTap();
    if (loading) return;
    const kept = urls.current.get(key);
    if (state === 'failed') setState('retrying');
    else if (!kept) setState('loading');
    if (kept) return play(kept);
    api.voice(regular.number, text).then(
      (blob) => {
        // After the chat has closed, its URLs are already revoked: keep nothing.
        if (!live.current) return;
        const url = urls.current.get(key) ?? URL.createObjectURL(blob);
        urls.current.set(key, url);
        play(url);
      },
      (e: unknown) => {
        if (!live.current) return;
        const limit =
          e instanceof PartnerError && (e.problem === 'daily-limit' || e.problem === 'site-limit');
        setState(limit ? 'resting' : 'failed');
      },
    );
  };
  if (state === 'resting')
    return (
      <p ref={note} className="arabic__note" role="status">
        {regular.who}’s voice is resting until tomorrow.
      </p>
    );
  // The button stays, to press again.
  return (
    <>
      <Button
        kind="plain"
        aria-label={`Hear it, said by ${regular.who}`}
        busy={loading}
        onClick={press}
      >
        {loading ? '…' : 'Hear it'}
      </Button>
      {(state === 'failed' || state === 'retrying') && (
        // Hidden while retrying, so a screen reader hears it anew when it’s back.
        <p
          ref={note}
          className="arabic__note"
          role="status"
          style={state === 'retrying' ? { visibility: 'hidden' } : undefined}
        >
          {regular.who} can’t speak just now.
        </p>
      )}
    </>
  );
}

/** What was pressed is gone: a keyboard goes to what took its place (#1194). */
const takeLostFocus = (table: HTMLElement | null) => {
  if (isLost(document.activeElement)) moveFocus(table);
};

export function InnChat({ api }: { api: SubjectApi }) {
  const afresh = useAfresh();
  const [voiceOn, setVoiceOn] = useState(false);
  const urls = useRef(new Map<string, string>());
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'pick' });
  const [name, setName] = useState('');
  /** The table shows the newest regulars first; the older ones wait behind a button. */
  const [everyone, setEveryone] = useState(false);
  const [shown, setShown] = useState<ReadonlySet<number>>(new Set());
  /** The Coach after a chat (ADR 0007): not asked, asking, the tips, or no answer. */
  // A string is why the Coach can't be asked again (a limit, or no Coach on this site).
  const [coach, setCoach] = useState<'idle' | 'asking' | 'failed' | { over: string } | CoachTip[]>(
    'idle',
  );
  const replay = usePlayingAgain() !== null;
  /** Whether the Coach's tips are saved: only then does it say so. */
  const [kept, setKept] = useState(false);
  /** Review items due now (only the Coach's `tip:` ones matter here). */
  const [due, setDue] = useState<readonly { itemId: string }[]>([]);
  /** Our glosses of the deck words, to show under a regular's line (built here, never sent). */
  const [glossary, setGlossary] = useState<Glossary>(new Map());
  /** Lines left today across all chats (the function's count), once a reply has said. */
  const [left, setLeft] = useState<number | null>(null);
  /** The chat at the table now (its start time), and the chats already saved, by start time. */
  const open = useRef<number | null>(null);
  const saved = useRef(new Set<number>());
  const lines = useRef<HTMLOListElement>(null);
  // The newest line is always in view: the list scrolls to its end as the chat grows.
  // Lines and the wait are counted apart: a reply takes the wait's place, and must scroll too.
  const count = stage.kind === 'chat' ? stage.turns.length : 0;
  const waiting = stage.kind === 'chat' && Boolean(stage.waiting);
  useEffect(() => {
    const el = lines.current;
    if (el && (count || waiting)) el.scrollTop = el.scrollHeight;
  }, [count, waiting]);
  const live = useRef(true);
  /** Saves a chat held open with no connection, if the screen is left before it is over. */
  const held = useRef<(() => void) | null>(null);
  useEffect(() => () => held.current?.(), []);
  // Not while held offline: leaving saves that chat (`held`, above), so nothing is lost.
  useRound(stage.kind === 'chat' && !stage.ended && !stage.offline && linesOf(stage.turns) > 0);
  // The line box and Try again take each other's place: a focus lost with one goes to the other.
  const offline = stage.kind === 'chat' && Boolean(stage.offline) && !stage.ended;
  const wasOffline = useRef(false);
  const retry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (offline === wasOffline.current) return;
    wasOffline.current = offline;
    if (isLost(document.activeElement)) moveFocus(offline ? retry.current : lines.current);
  }, [offline]);

  // Held with no connection, the chat is unsaved work: another tab asks before signing out.
  const unsent = offline && stage.kind === 'chat' && linesOf(stage.turns) > 0;
  useEffect(() => (unsent ? api.holdUnsaved() : undefined), [api, unsent]);

  useEffect(() => {
    const kept = urls.current;
    api.voiceOn().then(
      (on) => live.current && setVoiceOn(on),
      () => undefined,
    );
    return () => {
      kept.forEach((u) => URL.revokeObjectURL(u));
      kept.clear();
    };
  }, [api]);

  useEffect(() => {
    live.current = true;
    api.loadState().then(
      (s) => {
        if (!live.current) return;
        const p = parseProgress(s);
        setProgress(p);
        setName(p.chat.name);
        // The Coach's phrases only add a button: if they can't be read, it doesn't show. Only
        // the kept tips are asked about, so other due cards can't crowd them out (review,
        // 2026-11-19).
        const only = p.chat.tips.map((t) => t.id);
        if (!only.length) return;
        api.dueItems({ limit: only.length, only }).then(
          (d) => live.current && setDue(d),
          () => undefined,
        );
      },
      () => live.current && setFailed(true),
    );
    // The glosses only add a line under the Hebrew letters: without the deck, there are none.
    api.privateContent(DECK).then(
      (pack) => live.current && setGlossary(glossaryFrom(pack.items)),
      () => undefined,
    );
    return () => {
      live.current = false;
    };
  }, [api]);

  if (failed) return <FailedCard>The innkeeper’s table couldn’t load.</FailedCard>;
  if (!progress) return <p className="arabic__loading">Setting the table…</p>;
  const regulars = regularsToTalkTo(progress);
  if (!regulars.length)
    return (
      <p className="lesson__card wood-board">
        The regulars talk with guests of the house: pass the Painted Sign first.
      </p>
    );

  const save = (
    s: Extract<Stage, { kind: 'chat' }>,
    turns: InnTurn[],
    now: number,
    p: ArabicProgress,
  ) => {
    if (saved.current.has(s.started) || !linesOf(turns)) return;
    saved.current.add(s.started);
    const next = afterChat(p, s.regular, turns);
    setProgress(next);
    api
      .saveSession({
        state: next,
        xp: linesOf(turns) >= LINES_FOR_XP ? CHAT_XP : 0,
        // For the daily contract and the achievement (migration 20261209000000).
        events: [
          { kind: 'inn-chat' },
          ...(p.chat.told[String(s.regular.number)] ? [] : [{ kind: 'inn-regular' }]),
        ],
        minutes: Math.round((now - s.started) / 60000),
      })
      .then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
  };

  const ask = (s: Extract<Stage, { kind: 'chat' }>, turns: InnTurn[], p: ArabicProgress) => {
    setStage({ ...s, turns, waiting: true });
    // A reply counts only for the chat still going (not one you've left).
    const same = (now: Stage) => now.kind === 'chat' && now.started === s.started && !now.ended;
    api.partner(chatAsk(s.regular, p, turns)).then(
      (reply) => {
        if (!live.current) return;
        setLeft(reply.left);
        // A late reply from a chat you left must not drop the new one's pending save.
        if (open.current === s.started) held.current = null;
        const them: InnTurn[] = [...turns, { who: 'them', text: reply.text }];
        setStage((now) =>
          same(now) ? { ...s, turns: them, waiting: false, offline: false } : now,
        );
      },
      (e: unknown) => {
        if (!live.current) return;
        // A chat you've already left (and maybe replaced) was saved then; don't save it again.
        if (open.current !== s.started) return;
        // With no connection the chat isn't over: it stays, and the same lines go again.
        const offline = !navigator.onLine;
        setStage((now) =>
          same(now)
            ? {
                ...s,
                turns,
                waiting: false,
                offline,
                still: offline && s.offline,
                ended: offline ? undefined : endLine(s.regular, e),
              }
            : now,
        );
        if (offline) held.current = () => save(s, turns, lessonNow(), p);
        else {
          held.current = null;
          save(s, turns, lessonNow(), p);
        }
      },
    );
  };

  const sit = (regular: Regular, now: number) => {
    if (afresh()) return;
    const clean = name.trim().slice(0, 24);
    const p = { ...progress, chat: { ...progress.chat, name: clean } };
    setProgress(p);
    open.current = now;
    setShown(new Set());
    setCoach('idle');
    ask({ kind: 'chat', regular, turns: [], waiting: true, started: now }, [], p);
  };

  if (stage.kind === 'tips')
    return (
      <section className="lesson arabic" aria-label="The Coach’s phrases">
        <CoachPhrases
          api={api}
          tips={stage.tips}
          glossary={glossary}
          onDone={() => {
            const done = new Set(stage.tips.map((t) => t.id));
            setDue((d) => d.filter((x) => !done.has(x.itemId)));
            setStage({ kind: 'pick' });
          }}
        />
      </section>
    );

  const practice = dueTips(progress, due);
  const newestFirst = [...regulars].reverse();
  if (stage.kind === 'pick')
    return (
      <section className="lesson arabic" aria-label="Sit and talk">
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">The innkeeper’s table · sit and talk</p>
          <h2 className="lesson__title">Who will you sit with?</h2>
          <p>
            Talk with a regular in Arabic, up to {MAX_LINES} of your lines. Tap their line to see it
            in Hebrew letters.
          </p>
          <p className="arabic__note">
            Said openly: the regulars’ lines are written by an AI (Groq), and what you type, or say
            into the microphone, is sent to it. Say nothing private. Their voices come from Google’s
            Gemini: when you press “Hear it”, only that line is sent there, and never your name.
          </p>
          <label className="arabic__chat-name">
            The name they know you by
            <input
              value={name}
              maxLength={24}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <ul className="arabic__chat-who">
            {(everyone ? newestFirst : newestFirst.slice(0, FIRST_SHOWN)).map((r) => (
              <li key={r.number}>
                <Button kind="plain" disabled={!name.trim()} onClick={() => sit(r, lessonNow())}>
                  <strong>{r.who}</strong> · {r.title}
                  <span className="arabic__chat-standing">{standingWith(progress, r)}</span>
                </Button>
              </li>
            ))}
          </ul>
          {!everyone && newestFirst.length > FIRST_SHOWN && (
            <Button kind="plain" onClick={() => setEveryone(true)}>
              Everyone else at the inn · {newestFirst.length - FIRST_SHOWN}
            </Button>
          )}
          {practice.length > 0 && (
            <div className="lesson__actions">
              <Button onClick={() => setStage({ kind: 'tips', tips: practice })}>
                The Coach’s phrases · {practice.length}
              </Button>
            </div>
          )}
        </div>
      </section>
    );

  const s = stage;
  const mine = linesOf(s.turns);
  const over = typeof coach === 'object' && 'over' in coach ? coach.over : null;
  const why = coach === 'failed' ? 'You can ask again.' : over;
  const hebrew = typesHebrew(progress);
  const setHebrew = (on: boolean) =>
    setProgress({ ...progress, chat: { ...progress.chat, hebrew: on } });
  const send = (text: string, now: number) => {
    if (!text || s.waiting || s.ended) return;
    const turns: InnTurn[] = [...s.turns, { who: 'you', text }];
    if (linesOf(turns) >= MAX_LINES) {
      const last: InnTurn[] = [...turns, { who: 'them', text: GOODBYE }];
      setStage({ ...s, turns: last, ended: `${s.regular.who} has to go.` });
      save(s, last, now, progress);
      return;
    }
    ask(s, turns, progress);
  };
  const leave = (now: number) => {
    held.current = null;
    setStage({ ...s, ended: 'You leave the table.' });
    save(s, s.turns, now, progress);
  };
  const askCoach = () => {
    setCoach('asking');
    setKept(false);
    api.partner({ kind: 'inn-coach', turns: s.turns }).then(
      (reply) => {
        // An answer about a chat you've moved on from is dropped.
        if (!live.current || open.current !== s.started) return;
        const tips = tipsFrom(reply.text);
        setCoach(tips ?? 'failed');
        if (!tips?.length) return;
        // Kept for practice: each new tip becomes a review item, due again soon.
        const next = withTips(progress, tips);
        const have = new Set(progress.chat.tips.map((t) => t.id));
        const fresh = next.chat.tips.filter((t) => !have.has(t.id));
        setProgress(next);
        api
          .saveSession({
            state: next,
            reviews: fresh.map((t) => ({ itemId: t.id, grade: 'good' as const })),
          })
          .then(
            () => {
              setSaveFailed(false);
              if (open.current === s.started) setKept(true);
            },
            () => setSaveFailed(true),
          );
      },
      (e: unknown) =>
        live.current && open.current === s.started && setCoach(coachFailure(s.regular, e)),
    );
  };
  const toggle = (i: number) =>
    setShown((now) => {
      const next = new Set(now);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <section
      className="lesson arabic"
      aria-label={`Talking with ${s.regular.who}`}
      ref={takeLostFocus}
    >
      {saveFailed && <NotSaved api={api} />}
      <div className="lesson__card wood-board arabic__chat">
        <p className="lesson__kicker">
          Sit and talk · {s.regular.who} · {mine} of {MAX_LINES}
        </p>
        {left !== null && left <= FEW_LEFT && !s.ended && (
          <p className="arabic__note">
            {left === 1 ? '1 line' : `${left} lines`} of talk left today, at every table.
          </p>
        )}
        <ol className="arabic__chat-lines" aria-live="polite" ref={lines}>
          {s.turns.map((t, i) => (
            <li key={i} className={`arabic__bubble arabic__bubble--${t.who}`}>
              {t.who === 'them' ? (
                <button type="button" onClick={() => toggle(i)} aria-pressed={shown.has(i)}>
                  <span lang="ar" dir="rtl">
                    <FitWord>{t.text}</FitWord>
                  </span>
                  {shown.has(i) && (
                    <span lang="he" dir="rtl" className="arabic__bubble-he">
                      {lineInHebrew(t.text)}
                    </span>
                  )}
                  {shown.has(i) && <Glosses line={t.text} glossary={glossary} />}
                </button>
              ) : (
                <span lang="ar" dir="rtl">
                  <FitWord>{t.text}</FitWord>
                </span>
              )}
              {t.who === 'them' && voiceOn && !hidesVoice(s.turns, i, progress.chat.name) && (
                <HearIt api={api} regular={s.regular} text={t.text} urls={urls} />
              )}
            </li>
          ))}
          {s.waiting && <li className="arabic__bubble arabic__bubble--them arabic__typing">…</li>}
        </ol>
        {s.ended ? (
          <>
            <p className="arabic__note">{s.ended}</p>
            {mine >= LINES_FOR_XP && <p className="arabic__xp">+{CHAT_XP} XP</p>}
            {Array.isArray(coach) && (
              <div
                className="arabic__coach"
                role="group"
                aria-label="The Coach"
                ref={takeLostFocus}
              >
                <p className="lesson__kicker">The Coach</p>
                {coach.length === 0 ? (
                  <p>Nothing to fix. Well said!</p>
                ) : (
                  <ol>
                    {coach.map((t) => (
                      <li key={t.said}>
                        <span className="arabic__coach-said" lang="ar" dir="rtl">
                          <FitWord>{t.said}</FitWord>
                        </span>
                        <span className="arabic__coach-better" lang="ar" dir="rtl">
                          <FitWord>{t.better}</FitWord>
                        </span>
                        <span className="arabic__bubble-he" lang="he" dir="rtl">
                          {lineInHebrew(t.better)}
                        </span>
                        <Glosses line={t.better} glossary={glossary} />
                        <span className="arabic__coach-why">{t.why}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {coach.length > 0 && kept && !replay && (
                  <p className="arabic__note">
                    Kept for practice: they’ll come back at this table.
                  </p>
                )}
              </div>
            )}
            {/* There before its words, so they are said (WCAG 4.1.3). */}
            <p
              className={why ? 'arabic__note' : 'visually-hidden'}
              role="status"
              ref={over ? takeLostFocus : undefined}
            >
              {why && `The Coach couldn’t look at this chat. ${why}`}
            </p>
            <div className="lesson__actions">
              {mine > 0 && (coach === 'idle' || coach === 'asking' || coach === 'failed') && (
                <Button kind="plain" busy={coach === 'asking'} onClick={askCoach}>
                  {coach === 'asking' ? 'The Coach is reading…' : 'Ask the Coach'}
                </Button>
              )}
              <NextStep />
              <Button
                onClick={() => {
                  open.current = null;
                  setStage({ kind: 'pick' });
                }}
              >
                Back to the table
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="visually-hidden" role="status">
              {/* The greeting too: the focus is already in the chat, so only this says it (WCAG 4.1.3). */}
              {s.offline &&
                (s.waiting
                  ? 'Trying again…'
                  : s.still
                    ? 'Still no connection.'
                    : 'The connection dropped.')}
            </p>
            {s.offline ? (
              // The same words while it tries: a row that moved could put Leave under a finger.
              <p className="arabic__note" id="chat-offline">
                The connection dropped before {s.regular.who} could answer. Try again once you’re
                connected.
              </p>
            ) : (
              <LineInput
                api={api}
                hebrew={hebrew}
                onHebrew={setHebrew}
                disabled={s.waiting}
                onSay={(text) => send(text, lessonNow())}
              />
            )}
            {/* Held: a double tap on Say it must not press what takes its place. */}
            <div className="lesson__actions" data-held>
              {s.offline && (
                <Button
                  ref={retry}
                  aria-describedby="chat-offline"
                  busy={s.waiting}
                  onClick={() => ask(s, s.turns, progress)}
                >
                  Try again
                </Button>
              )}
              <Button kind="plain" onClick={() => leave(lessonNow())}>
                Leave the table
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
