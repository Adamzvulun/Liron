// Record yourself and compare with the speaker (#45, ADR 0013), with the opt-in "would they
// understand me?" check (ADR 0014). Used by the coffee corner and the word path (#195).
import { useState } from 'react';
import { newRecording } from '../../../core/audio.ts';
import { SpeechError, type Heard, type SpeechProblem } from '../../../core/speech.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { judge, type Verdict } from './understood.ts';
import { MIC_FAILED, useRecorder } from './useRecorder.ts';

/**
 * Record yourself and play it back beside the speaker. Nothing leaves the browser unless the
 * learner presses the "understood" check (`check`, on the Say it cards only).
 */
export function Compare({
  audio,
  target,
  play,
  check,
}: {
  /** The speaker's recording (a private media path). */
  audio: string;
  /** What should be said, in Arabic, for the "understood" check. */
  target: string;
  play: (path: string) => unknown;
  check?: (audio: Blob) => Promise<Heard>;
}) {
  const rec = useRecorder();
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
      {rec.url && rec.blob && check && (
        <UnderstoodCheck key={rec.url} audio={rec.blob} target={target} check={check} />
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
  'daily-limit': 'That’s all of today’s checks. Judge it by ear; more tomorrow.',
  'site-limit': 'Today’s checks are used up for everyone. Compare by ear; more tomorrow.',
  'others-first':
    'Others are practicing too, and today’s last checks go to them first. Compare by ear for now, and try again later.',
  busy: 'Groq is busy right now. Try again in a minute.',
  'too-big': 'That one’s too long to check. Keep it under half a minute.',
  'not-set-up': 'The check isn’t set up yet. Judge it by ear.',
  'signed-out': 'Sign in again to use the check.',
  'not-allowed': 'The check isn’t open to your account. Judge it by ear.',
  resting: 'The check is resting for now. Judge it by ear.',
  failed: 'Couldn’t check that one. Try again, or judge it by ear.',
};

type Checked =
  | { kind: 'ready' }
  | { kind: 'checking' }
  | { kind: 'heard'; heard: string; verdict: Verdict; left: number }
  | { kind: 'problem'; problem: SpeechProblem };

/**
 * "Did it understand you?" (ADR 0014): on request, sends this one recording to Groq and shows
 * what it heard. It only advises; the learner still rates the phrase. With `hint` (shadowing,
 * #196) it only shows what it heard, with no verdict: a take made over the speaker may hold the
 * speaker's voice too.
 */
export function UnderstoodCheck({
  audio,
  target,
  check,
  hint = false,
}: {
  audio: Blob;
  target: string;
  check: (audio: Blob) => Promise<Heard>;
  hint?: boolean;
}) {
  const [state, setState] = useState<Checked>({ kind: 'ready' });
  const run = () => {
    setState({ kind: 'checking' });
    check(audio).then(
      ({ text, left }) =>
        setState({ kind: 'heard', heard: text, verdict: judge(text, target), left }),
      (e: unknown) =>
        setState({ kind: 'problem', problem: e instanceof SpeechError ? e.problem : 'failed' }),
    );
  };
  return (
    <div className="arabic__check" aria-live="polite">
      {(state.kind === 'ready' || state.kind === 'checking') && (
        <>
          <Button kind="plain" busy={state.kind === 'checking'} onClick={run}>
            {state.kind === 'checking'
              ? 'Listening…'
              : hint
                ? 'What would they hear?'
                : 'Would they understand me?'}
          </Button>
          <p className="arabic__note">
            Sends this recording to Groq, which writes down what it heard.
            {hint && ' Wear headphones when you shadow, or it hears the speaker too.'}
          </p>
        </>
      )}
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
    </div>
  );
}
