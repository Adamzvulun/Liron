import { useEffect, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { SpeechError } from '../../../core/speech.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { MIC_FAILED, useRecorder } from '../phrases/useRecorder.ts';
import { guardPage } from '../../../core/player/useDialogFocus.ts';

// Say your line instead of typing it (E17, ADR 0014, 0038): one recording goes to Groq Whisper
// through our own function, the same check as "Say it", and what it heard lands in the text box
// for you to fix before you send. Nothing is recorded until you press the button.

const PROBLEM: Record<string, string> = {
  'others-first':
    'Others are practicing too, and the last checks go to them first. Type your line instead.',
  'site-limit':
    'The listening everyone shares is used up for now. It comes back little by little. Type your line instead.',
  'too-big': 'That was too long. Say a shorter line.',
  'not-allowed': 'Listening isn’t open to your account. Type your line instead.',
  resting: 'Listening is resting for now. Type your line instead.',
};

/** Why it didn't work: a problem's own words, or the words given. Always on the page, so a screen
 * reader hears what comes into it (#1799). */
export function SayNote({ note }: { note: string }) {
  return (
    <p className="arabic__note" role="status">
      {PROBLEM[note] ?? note}
    </p>
  );
}

export function SayLine({
  api,
  disabled,
  sends,
  onHeard,
}: {
  api: SubjectApi;
  disabled: boolean;
  /** How many lines were sent: one more, and the note has had its day. */
  sends: number;
  onHeard: (text: string) => void;
}) {
  const rec = useRecorder();
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  const [seen, setSeen] = useState(sends);
  if (seen !== sends) {
    setSeen(sends);
    setNote('');
  }
  const sent = useRef<Blob | null>(null);
  const { blob, reset } = rec;

  useEffect(() => {
    if (!blob || sent.current === blob) return;
    sent.current = blob;
    let live = true;
    setListening(true);
    api.transcribe(blob).then(
      (heard) => {
        if (!live) return;
        // A key still held from “Listening…” starts no take (#1708).
        guardPage(true);
        setListening(false);
        reset();
        const text = heard.text.trim();
        setNote(text ? '' : 'Nothing was heard. Try again, a little louder.');
        if (text) onHeard(text);
      },
      (e: unknown) => {
        if (!live) return;
        // A key still held from “Listening…” starts no take (#1708).
        guardPage(true);
        setListening(false);
        reset();
        const problem = e instanceof SpeechError ? e.problem : 'failed';
        setNote(
          PROBLEM[problem]
            ? problem
            : 'The listening didn’t work just now. Type your line instead.',
        );
      },
    );
    return () => {
      live = false;
    };
  }, [api, blob, reset, onHeard]);

  if (rec.state === 'unsupported') return null;
  const recording = rec.state === 'recording';
  return (
    <div className="arabic__say-line">
      <Button
        kind="plain"
        disabled={disabled}
        // Not `disabled`: the keyboard keeps its place while it starts and listens (#1708).
        busy={listening || rec.state === 'starting'}
        aria-pressed={recording}
        onClick={() => {
          setNote('');
          if (recording) rec.stop();
          else void rec.start();
        }}
      >
        {listening ? 'Listening…' : recording ? '■ Stop' : '🎙 Say your line'}
      </Button>
      {rec.state === 'denied' && (
        <p className="arabic__note" role="alert">
          The microphone is off for this site. Type your line instead.
        </p>
      )}
      {rec.state === 'missing' && (
        <p className="arabic__note" role="alert">
          No microphone found. Type your line instead.
        </p>
      )}
      {rec.state === 'failed' && (
        <p className="arabic__note" role="alert">
          {MIC_FAILED}
        </p>
      )}
      <SayNote note={note} />
    </div>
  );
}
