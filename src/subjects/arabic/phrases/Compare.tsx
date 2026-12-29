// Record yourself and compare with the speaker (#45, ADR 0013), with the "would they
// understand me?" check (ADR 0014). Used by the coffee corner and the word path (#195).
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { newRecording } from '../../../core/audio.ts';
import { guardPage, guardTap } from '../../../core/player/useDialogFocus.ts';
import { SpeechError, type Heard, type SpeechProblem } from '../../../core/speech.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { intoSight } from '../../../core/ui/useSaveFirst.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { judge, type Verdict } from './understood.ts';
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
 * Record yourself and play it back beside the speaker. With `check` (the Say it cards only) a
 * take goes to Groq once the learner said yes to that (#1791), or when they press the check;
 * otherwise nothing leaves the browser.
 */
export function Compare({
  audio,
  target,
  play,
  check,
  savingRef,
}: {
  /** The speaker's recording (a private media path). */
  audio: string;
  /** What should be said, in Arabic, for the "understood" check. */
  target: string;
  play: (path: string) => unknown;
  check?: CheckApi;
  /** With `check`. */
  savingRef?: Saving;
}) {
  const rec = useRecorder();
  const said = useRef<HTMLDivElement>(null);
  /** A new take is being made: the one on the card is as good as gone. */
  const replacingRef = useRef(false);
  useLayoutEffect(() => {
    replacingRef.current = rec.state === 'starting' || rec.state === 'recording';
  }, [rec.state]);
  if (rec.state === 'unsupported')
    return <p className="arabic__note">Say it aloud, then play the speaker again to compare.</p>;
  return (
    <div className="arabic__compare">
      {rec.state === 'recording' ? (
        <Button className="arabic__rec is-on" onClick={rec.stop}>
          ■ Stop
        </Button>
      ) : (
        <Button
          kind="plain"
          className="arabic__rec"
          // Not `disabled`: the keyboard keeps its place while the microphone starts (#1708).
          busy={rec.state === 'starting'}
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
      {check && savingRef && (
        // Here before there is a take, so a screen reader is already listening.
        <div className="arabic__say-check" aria-live="polite" tabIndex={-1} ref={said}>
          {rec.url && rec.blob && (
            <SayCheck
              key={rec.url}
              audio={rec.blob}
              target={target}
              api={check}
              card={said}
              savingRef={savingRef}
              replacingRef={replacingRef}
            />
          )}
        </div>
      )}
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
    </div>
  );
}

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
  failed: 'Couldn’t check that one. Try again, or judge it by ear.',
};

/** After these a second press can help; after the others it can't (#1828). */
const AGAIN: readonly SpeechProblem[] = ['busy', 'failed', 'site-limit', 'others-first'];
const offersAgain = (state: Checked) => state.kind === 'problem' && AGAIN.includes(state.problem);

/** The focus is never dropped with a button that goes: the box that stays takes it. */
function keepFocus(box: HTMLElement | null) {
  if (box?.contains(document.activeElement)) box.focus({ preventScroll: true });
}

/**
 * One take on a Say it card (#1791). The choice is read from the profile first: yes sends the
 * take, no offers the button, and until there is an answer it is asked. Whenever in doubt,
 * nothing is sent. A take that was replaced or left is never sent.
 */
function SayCheck({
  audio,
  target,
  api,
  card,
  savingRef,
  replacingRef,
}: {
  audio: Blob;
  target: string;
  api: CheckApi;
  card: RefObject<HTMLDivElement | null>;
  savingRef: Saving;
  replacingRef: RefObject<boolean>;
}) {
  const [step, setStep] = useState<'reading' | 'ask' | 'press' | 'send' | 'unread'>('reading');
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

  const look = async () => {
    const saved = await savingRef.current;
    if (!here.current) return;
    // The take that gave the answer may be gone, so the one asking again says why.
    if (saved === false) setUnsaved(true);
    let choice: boolean | null | 'unread';
    try {
      choice = await api.recordingsChoice();
    } catch (e) {
      console.warn('recordings choice: not read', e);
      choice = 'unread';
    }
    if (!here.current) return;
    keepFocus(card.current);
    if (choice === 'unread') setStep('unread');
    else if (choice === null) setStep('ask');
    else setStep(choice === true && !replacingRef.current ? 'send' : 'press');
  };
  useEffect(() => {
    here.current = true;
    // It sets state only after waiting.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void look();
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

type Checked =
  | { kind: 'ready' }
  | { kind: 'checking' }
  | { kind: 'heard'; heard: string; verdict: Verdict; left: number }
  | { kind: 'problem'; problem: SpeechProblem };

/**
 * "Did it understand you?" (ADR 0014): on a press, or by itself with `auto` (the learner said
 * yes, #1791), sends this one recording to Groq and shows what it heard; a press again after a
 * refusal that may pass sends the same one (#1828). It only advises; the learner still rates the phrase. With `hint` (shadowing,
 * #196) it only shows what it heard, with no verdict: a take made over the speaker may hold the
 * speaker's voice too.
 */
export function UnderstoodCheck({
  audio,
  target,
  check,
  hint = false,
  auto = false,
}: {
  audio: Blob;
  target: string;
  check: (audio: Blob) => Promise<Heard>;
  hint?: boolean;
  auto?: boolean;
}) {
  const [state, setState] = useState<Checked>({ kind: auto ? 'checking' : 'ready' });
  const box = useRef<HTMLDivElement>(null);
  const done = (result: Checked) => {
    // A key still held from the press must not press “Check again” (#1708).
    guardPage(true);
    // The button that stays keeps the focus.
    if (!offersAgain(result)) keepFocus(box.current);
    setState(result);
  };
  const send = () =>
    check(audio).then(
      ({ text, left }) => done({ kind: 'heard', heard: text, verdict: judge(text, target), left }),
      (e: unknown) => {
        console.warn('speech check failed', e);
        done({ kind: 'problem', problem: e instanceof SpeechError ? e.problem : 'failed' });
      },
    );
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
    setState({ kind: 'checking' });
    void send();
  };
  return (
    <div className="arabic__check" aria-live="polite" tabIndex={-1} ref={box}>
      <CheckView state={state} hint={hint} onRun={run} />
    </div>
  );
}

/** What the check shows. The button keeps its place here, so it stays one element from press to
 * refusal and the keyboard isn't dropped. */
export function CheckView({
  state,
  hint = false,
  onRun,
}: {
  state: Checked;
  hint?: boolean;
  onRun: () => void;
}) {
  const going = state.kind === 'ready' || state.kind === 'checking';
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
        <p className={`arabic__heard ${state.verdict.understood ? 'is-right' : 'is-wrong'}`}>
          {state.verdict.understood ? 'Understood ✓' : 'Not quite'} · Groq heard{' '}
          <bdi lang="ar" dir="rtl" className="arabic__heard-ar">
            {state.heard || '(nothing)'}
          </bdi>
        </p>
      )}
      {state.kind === 'problem' && <p className="arabic__note">{PROBLEMS[state.problem]}</p>}
      {(going || offersAgain(state)) && (
        <Button kind="plain" busy={state.kind === 'checking'} onClick={onRun}>
          {state.kind === 'checking'
            ? 'Listening…'
            : state.kind === 'problem'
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
