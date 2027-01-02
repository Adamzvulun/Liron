// Record yourself and compare with the speaker (#45, ADR 0013), with the "would they
// understand me?" check (ADR 0014). Used by the coffee corner and the word path (#195).
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { newRecording } from '../../../core/audio.ts';
import { guardPage, guardTap } from '../../../core/player/useDialogFocus.ts';
import type { Heard, SpeechProblem } from '../../../core/speech.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { intoSight } from '../../../core/ui/useSaveFirst.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { recordingHasSound } from './silence.ts';
import {
  noteTake,
  sendTake,
  stepAfterRead,
  threeTries,
  type Checked,
  type Takes,
} from './takes.ts';
import type { Verdict } from './understood.ts';
import { MIC_FAILED, useRecorder } from './useRecorder.ts';

/** What a Say it card asks of the platform for its check. */
type CheckApi = Pick<SubjectApi, 'transcribe' | 'recordingsChoice' | 'setRecordingsChoice'>;

/** An answer on its way, kept for the whole set: the next card's take reads the choice after it. */
export type Saving = RefObject<Promise<unknown>>;

/**
 * The answers take no press until this long after the question has come to rest and the last press,
 * so a tap meant for what stood there before answers nothing: Firefox's own delay for this (security.dialog_enable_delay).
 */
const ANSWER_AFTER_MS = 1000;
const ANSWERS = [
  [true, 'Yes, send them'],
  [false, 'No, keep them here'],
] as const;

/**
 * Record yourself and play it back beside the speaker. With `check` (meeting a phrase, Say it and
 * the word lessons) a take with sound in it goes to Groq once the learner said yes to that (#1791), or when they
 * press the check; otherwise nothing leaves the browser.
 */
export function Compare({
  audio,
  target,
  play,
  check,
  savingRef,
  onChecked,
  word = false,
}: {
  /** The speaker's recording (a private media path). */
  audio: string;
  /** What should be said, in Arabic, for the "understood" check. */
  target: string;
  play: (path: string) => unknown;
  check?: CheckApi;
  /** With `check`. */
  savingRef?: Saving;
  /** Each checked take of this phrase: was it understood. */
  onChecked?: (understood: boolean) => void;
  /** One word in a lesson (#1794), even a two-word one: opened by a press, inside a live region. */
  word?: boolean;
}) {
  const rec = useRecorder();
  const said = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  /** This phrase's checked takes: a card is one phrase's. */
  const [takes, setTakes] = useState<Takes>(new Map());
  const replacing = rec.state === 'starting' || rec.state === 'recording';
  /** A new take is being made: the one on the card is as good as gone. */
  const replacingRef = useRef(false);
  useLayoutEffect(() => {
    replacingRef.current = replacing;
  }, [replacing]);
  const recording = rec.state === 'recording';
  // A kept height (`keepHeight`) is for this width: turning the phone lets it go. Not a change of
  // height alone, as when a phone’s address bar comes and goes.
  useEffect(() => {
    let width = window.innerWidth;
    const resize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      under.current?.removeAttribute('style');
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  /** A press here may take words away for a moment: what is under the buttons gets no shorter. */
  const keepHeight = () => {
    const height = under.current?.getBoundingClientRect().height;
    if (under.current && height) under.current.style.minHeight = `${height}px`;
  };
  if (rec.state === 'unsupported')
    return (
      // The button that opened a word’s recorder is gone: the focus comes here.
      <p className="arabic__note" tabIndex={-1} ref={word ? focusIt : undefined}>
        Say it aloud, then play the speaker again to compare.
      </p>
    );
  return (
    <div className="arabic__compare" onClickCapture={keepHeight}>
      {recording ? (
        // As wide as the button it stands in for, so nothing beside it moves.
        <Button
          className="arabic__rec arabic__room is-on"
          data-room={`● ${rec.url ? 'Record again' : 'Record yourself'}`}
          onClick={rec.stop}
        >
          <span>■ Stop</span>
        </Button>
      ) : (
        <Button
          kind="plain"
          className="arabic__rec"
          // Not `disabled`: the keyboard keeps its place while the microphone starts (#1708).
          busy={rec.state === 'starting'}
          autoFocus={word}
          onClick={() => void rec.start()}
        >
          ● {rec.url ? 'Record again' : 'Record yourself'}
        </Button>
      )}
      {rec.url && (
        <>
          <Button kind="plain" onClick={() => play(audio)}>
            ▶ Speaker
          </Button>
          <Button kind="plain" onClick={() => void newRecording(rec.url ?? '').play()}>
            ▶ You
          </Button>
        </>
      )}
      {/* All under the buttons. The kept height is on this, so the microphone’s note comes and
          goes inside it, right under them. */}
      <div className="arabic__under" ref={under}>
        {(rec.state === 'denied' || rec.state === 'missing') && (
          <p className="arabic__note" role="alert">
            No microphone, so no recording: say it aloud and compare by ear.
          </p>
        )}
        {rec.state === 'failed' && (
          <p className="arabic__note" role="alert">
            {MIC_FAILED}
          </p>
        )}
        {check && savingRef && (
          // Here before there is a take, so a screen reader is already listening.
          // The lesson’s feedback around a word is live already: two would read the marks twice.
          <div
            // The last take’s answer is neither seen nor read while a new one is made.
            className={`arabic__say-check${recording ? ' is-old' : ''}`}
            aria-live={word ? undefined : 'polite'}
            tabIndex={-1}
            ref={said}
          >
            {rec.url && rec.blob && (
              <SayCheck
                key={rec.url}
                audio={rec.blob}
                target={target}
                api={check}
                card={said}
                savingRef={savingRef}
                replacingRef={replacingRef}
                held={replacing}
                tries={threeTries(takes)}
                word={word}
                onResult={(result) => {
                  setTakes((t) => noteTake(t, rec.url ?? '', result));
                  if (result.kind === 'heard') onChecked?.(result.verdict.understood);
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const focusIt = (el: HTMLElement | null) => el?.focus();

const PROBLEMS: Record<SpeechProblem, string> = {
  'site-limit':
    'The checks everyone shares are used up for now. They come back little by little. Compare by ear, and try again in a while.',
  'others-first':
    'Others are practicing too, and the last checks go to them first. Compare by ear for now, and try again later.',
  busy: 'Groq is busy right now. Try again in a minute.',
  'too-big': 'That one’s too long to check. Keep it under half a minute.',
  'not-set-up': 'The check isn’t set up yet. Judge it by ear.',
  'signed-out': 'Sign in again to use the check.',
  'not-allowed': 'The check isn’t open to your account. Judge it by ear.',
  resting: 'The check is resting for now. Judge it by ear.',
  offline: 'You’re offline, so nothing was checked. Compare by ear.',
  failed: 'Couldn’t check that one. Try again, or judge it by ear.',
};

/** A press while still offline changes the words, after a moment without them: it was taken. */
const STILL = 'Still offline, so nothing was checked. Compare by ear.';
const STILL_MS = 300;

/** After these a second press can help; after the others it can't (#1828). */
const AGAIN: readonly SpeechProblem[] = ['busy', 'failed', 'site-limit', 'others-first', 'offline'];
const offersAgain = (state: Checked) => state.kind === 'problem' && AGAIN.includes(state.problem);

/** The focus is never dropped with a button that goes: the box that stays takes it. */
function keepFocus(box: HTMLElement | null) {
  if (box?.contains(document.activeElement)) box.focus({ preventScroll: true });
}

/**
 * One take of a phrase (#1791). A silent one says so and goes nowhere (#1793). Else the choice is
 * read from the profile first: yes sends the take, no offers the button, and until there is an
 * answer it is asked. Whenever in doubt, nothing is sent. A take replaced or left is never sent.
 */
function SayCheck({
  audio,
  target,
  api,
  card,
  savingRef,
  replacingRef,
  held,
  tries,
  word,
  onResult,
}: {
  audio: Blob;
  target: string;
  api: CheckApi;
  card: RefObject<HTMLDivElement | null>;
  savingRef: Saving;
  replacingRef: RefObject<boolean>;
  held: boolean;
  tries: boolean;
  word: boolean;
  onResult: (result: Checked) => void;
}) {
  const [step, setStep] = useState<'reading' | 'silent' | ReturnType<typeof stepAfterRead>>(
    'reading',
  );
  /** “Check again” was pressed where the choice couldn’t be read offline. */
  const [retried, setRetried] = useState(false);
  const [rereading, setRereading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const here = useRef(true);
  const id = useId();
  /** Reading has taken a while, so the card says so. */
  const [slow, setSlow] = useState(false);
  const [ready, setReady] = useState(false);
  /** The button a press under way began on before the answers were ready. */
  const early = useRef<Element | null>(null);
  /** That press is over with no click to come, or its click has come. */
  const over = (button: Element) => {
    if (early.current === button) early.current = null;
  };

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 1000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (step !== 'ask') return;
    let timer: ReturnType<typeof setTimeout>;
    // A page still moving starts the time again, and so does any press, so hurried ones never
    // answer. Not Tab: it is how a keyboard gets to the buttons.
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setReady(true), ANSWER_AFTER_MS);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') wait();
    };
    wait();
    window.addEventListener('scroll', wait, true);
    window.addEventListener('pointerdown', wait, true);
    window.addEventListener('keydown', key, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', wait, true);
      window.removeEventListener('pointerdown', wait, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [step]);

  /** `again`: by the offline “Check again”. */
  const look = async (again = false) => {
    const saved = await savingRef.current;
    if (!here.current) return;
    // The take that gave the answer may be gone, so the one asking again says why.
    if (saved === false) setUnsaved(true);
    let choice: boolean | null | 'unread' = 'unread';
    // Offline the client would retry for seconds: don’t read, and so send nothing.
    if (navigator.onLine !== false) {
      try {
        choice = await api.recordingsChoice();
      } catch (e) {
        console.warn('recordings choice: not read', e);
      }
    }
    if (!here.current) return;
    const next = stepAfterRead(choice, replacingRef.current, navigator.onLine !== false);
    // Still offline, the button stays and keeps the focus; a key still held must not press it.
    if (again && next === 'offline') guardPage(true);
    else keepFocus(card.current);
    setRereading(false);
    setStep(next);
  };
  useEffect(() => {
    here.current = true;
    void recordingHasSound(audio).then((sound) => {
      if (!here.current) return;
      if (sound) return look();
      setStep('silent');
    });
    return () => {
      here.current = false;
    };
    // Once per take: this is remounted for each.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answer = (yes: boolean) => {
    // The buttons go: a double tap or a held key mustn't press what comes where they were.
    guardTap();
    guardPage();
    setBusy(true);
    setUnsaved(false);
    const write = api.setRecordingsChoice(yes).then(
      () => true,
      (e: unknown) => {
        console.warn('recordings choice: not saved', e);
        return false;
      },
    );
    savingRef.current = write;
    void write.then(async (saved) => {
      if (saved) await look();
      else setUnsaved(true);
      setBusy(false);
    });
  };

  if (step === 'reading')
    return slow ? <p className="arabic__note arabic__loading">One moment…</p> : null;
  if (step === 'silent')
    return (
      <p className="arabic__note">
        I couldn’t hear you. Try again, a little closer to the microphone.
      </p>
    );
  if (step === 'offline')
    return (
      <div className="arabic__check">
        <CheckView
          state={
            rereading
              ? { kind: 'checking', was: 'offline', still: navigator.onLine === false }
              : { kind: 'problem', problem: 'offline', still: retried }
          }
          held={held}
          onRun={() => {
            guardTap();
            setRetried(true);
            setRereading(true);
            if (navigator.onLine === false) setTimeout(() => void look(true), STILL_MS);
            else void look(true);
          }}
        />
      </div>
    );
  if (step === 'unread')
    return (
      <p className="arabic__note" role="alert">
        Couldn’t check your choice about recordings, so nothing was sent. Compare by ear.
      </p>
    );
  if (step === 'press' || step === 'send')
    return (
      <UnderstoodCheck
        audio={audio}
        target={target}
        check={api.transcribe}
        auto={step === 'send'}
        was={retried ? 'offline' : undefined}
        held={held}
        tries={tries}
        word={word}
        onResult={onResult}
      />
    );
  return (
    <div className="arabic__ask" role="group" aria-labelledby={id} ref={intoSight}>
      <p>
        <span id={id}>
          May your recordings of words and phrases go to Groq, a company in the US, which writes
          down what it hears?
        </span>{' '}
        Then you get feedback each time you stop, starting with this recording. You can change this
        in Settings.
      </p>
      <div className="arabic__ask-answers">
        {ANSWERS.map(([yes, words]) => (
          <Button
            key={words}
            kind="plain"
            busy={busy || !ready}
            onPointerDown={({ currentTarget: button }) => {
              early.current = ready ? null : button;
              // Let go elsewhere, or taken by a scroll: no click follows.
              const up = (e: PointerEvent) => {
                const under = document.elementFromPoint(e.clientX, e.clientY);
                if (e.type === 'pointercancel' || !button.contains(under)) over(button);
              };
              window.addEventListener('pointerup', up, { once: true });
              window.addEventListener('pointercancel', up, { once: true });
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              // A key still held never answers.
              if (e.repeat) e.preventDefault();
              else early.current = ready ? null : e.currentTarget;
            }}
            // A held Space that is let go elsewhere clicks nothing.
            onBlur={(e) => over(e.currentTarget)}
            // Capture: `busy` keeps `onClick` from a press that must still be seen to end.
            onClickCapture={(e) => {
              const refused = early.current === e.currentTarget;
              over(e.currentTarget);
              if (!refused && ready && !busy) answer(yes);
            }}
          >
            {words}
          </Button>
        ))}
      </div>
      {unsaved && (
        <p className="lesson__warning" role="alert">
          Couldn’t save that, so nothing was sent. Try again.
        </p>
      )}
    </div>
  );
}

/**
 * "Did it understand you?" (ADR 0014): on a press, or by itself with `auto` (the learner said
 * yes, #1791), sends this one recording to Groq and shows which words it heard (#1793); a press
 * again after a refusal that may pass sends the same one (#1828). It only advises; the learner
 * still rates the phrase. With `hint` (shadowing, #196) it only shows what it heard, with no
 * verdict: a take made over the speaker may hold the speaker's voice too.
 */
export function UnderstoodCheck({
  audio,
  target,
  check,
  hint = false,
  auto = false,
  was,
  held = false,
  tries = false,
  word = false,
  onResult,
}: {
  audio: Blob;
  target: string;
  check: (audio: Blob) => Promise<Heard>;
  hint?: boolean;
  auto?: boolean;
  was?: SpeechProblem;
  /** A new take is being made: nothing is sent. */
  held?: boolean;
  tries?: boolean;
  word?: boolean;
  onResult?: (result: Checked) => void;
}) {
  const [state, setState] = useState<Checked>(auto ? { kind: 'checking', was } : { kind: 'ready' });
  const box = useRef<HTMLDivElement>(null);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const done = (result: Checked) => {
    // A key still held from the press must not press “Check again” (#1708).
    guardPage(true);
    // The button that stays keeps the focus.
    if (!offersAgain(result)) keepFocus(box.current);
    setState(result);
    onResult?.(result);
  };
  const send = () => sendTake(check, audio, target, () => here.current, done);
  const sent = useRef(false);
  useEffect(() => {
    if (!auto || sent.current) return;
    sent.current = true;
    void send();
    // The take and the choice are fixed for this one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const run = () => {
    // Nor may a double tap send twice, however fast the refusal: each send can use up a check.
    guardTap();
    const was = state.kind === 'problem' ? state.problem : undefined;
    // Pressed again with still no connection: nothing to send, and nothing to listen to.
    if (was === 'offline' && navigator.onLine === false) {
      setState({ kind: 'checking', was, still: true });
      setTimeout(() => {
        if (here.current) done({ kind: 'problem', problem: 'offline', still: true });
      }, STILL_MS);
      return;
    }
    setState({ kind: 'checking', was });
    void send();
  };
  return (
    // On a phrase’s card the box around it is already read out, and was there before (#1793).
    <div className="arabic__check" aria-live={hint ? 'polite' : undefined} tabIndex={-1} ref={box}>
      <CheckView state={state} hint={hint} held={held} tries={tries} word={word} onRun={run} />
    </div>
  );
}

/** Each word of the phrase, heard or not caught, then what was written and what to do next. */
function Marks({
  verdict,
  heard,
  tries,
  word,
}: {
  verdict: Verdict;
  heard: string;
  tries: boolean;
  word: boolean;
}) {
  const missedWord = word && !verdict.understood && verdict.words.some((w) => !w.heard);
  return (
    <>
      {/* Beside a lesson’s “Not quite: it was…”, a miss here would read as a wrong answer. */}
      {(!word || verdict.understood) && (
        <p className={`arabic__heard ${verdict.understood ? 'is-right' : 'is-wrong'}`}>
          {verdict.understood ? 'Understood ✓' : 'Not quite yet'}
        </p>
      )}
      <ul
        className="arabic__marks"
        dir="rtl"
        aria-label={word ? 'Your word' : 'Your phrase, word by word'}
      >
        {verdict.words.map((w, i) => (
          <li key={i} className={w.heard ? 'is-right' : 'is-wrong'}>
            <bdi lang="ar" dir="rtl" className="arabic__heard-ar">
              {w.word}
            </bdi>{' '}
            <span dir="ltr">
              <span aria-hidden="true">{w.heard ? '✓' : '✕'}</span>{' '}
              {w.heard ? 'heard' : 'not caught'}
            </span>
          </li>
        ))}
      </ul>
      <p className="arabic__note">
        Groq wrote:{' '}
        <bdi lang="ar" dir="rtl" className="arabic__heard-ar">
          {heard || '(nothing)'}
        </bdi>
      </p>
      {!verdict.understood && (
        <p className="arabic__note">
          {tries
            ? 'That’s three tries. Go on, and come back to it later.'
            : missedWord
              ? 'Not caught this time. Groq can miss a single word, even one said well. Hear it again and retry, or go on.'
              : word
                ? 'Your word was heard, with something else around it. Say it once, by itself, or go on.'
                : 'Hear the speaker and record again, or go on.'}
        </p>
      )}
    </>
  );
}

/** What the check shows. The button keeps its place here, so it stays one element from press to
 * refusal and the keyboard isn't dropped. */
export function CheckView({
  state,
  hint = false,
  held = false,
  tries = false,
  word = false,
  onRun,
}: {
  state: Checked;
  hint?: boolean;
  held?: boolean;
  tries?: boolean;
  word?: boolean;
  onRun: () => void;
}) {
  const checking = state.kind === 'checking';
  const going = state.kind === 'ready' || (checking && !state.was);
  const problem = state.kind === 'problem' ? state.problem : checking ? state.was : undefined;
  const still = state.kind === 'problem' && state.still;
  return (
    <>
      {state.kind === 'heard' && hint && (
        <p className="arabic__heard">
          It heard:{' '}
          <bdi lang="ar" dir="rtl" className="arabic__heard-ar">
            {state.heard || '(nothing)'}
          </bdi>
        </p>
      )}
      {state.kind === 'heard' && !hint && (
        <Marks verdict={state.verdict} heard={state.heard} tries={tries} word={word} />
      )}
      {/* While it is checked again the words keep their room, so the button doesn’t jump. */}
      {problem && (
        <p
          className={`arabic__note${checking ? ' arabic__note--was' : ''}${
            problem === 'offline' ? ' arabic__room' : ''
          }`}
          // Offline has two wordings of different lengths: room for both.
          data-room={problem === 'offline' ? (still ? PROBLEMS.offline : STILL) : undefined}
        >
          {problem === 'offline' ? (
            <span>{still ? STILL : PROBLEMS[problem]}</span>
          ) : (
            PROBLEMS[problem]
          )}
        </p>
      )}
      {(state.kind === 'ready' || checking || offersAgain(state)) && (
        <Button kind="plain" busy={held || checking} onClick={onRun}>
          {checking && !state.still
            ? 'Listening…'
            : state.kind === 'problem' || checking
              ? 'Check again'
              : hint
                ? 'What would they hear?'
                : 'Would they understand me?'}
        </Button>
      )}
      {going && (
        <p className="arabic__note">
          Sends this recording to Groq, which writes down what it heard.
          {hint && ' Wear headphones when you shadow, or it hears the speaker too.'}
        </p>
      )}
    </>
  );
}
