import { useCallback, useEffect, useRef, useState } from 'react';
import { holdForRecording } from '../../../core/audio.ts';
import { lessonsPaused, onPause } from '../../../core/pause.ts';
import { guardPage, guardTap } from '../../../core/player/useDialogFocus.ts';

export type RecorderState =
  'idle' | 'starting' | 'recording' | 'denied' | 'missing' | 'failed' | 'unsupported';

/** What a screen says of `failed`: not refused, so the next try may work (#1585). */
export const MIC_FAILED = 'The microphone didn’t start. Try again.';

interface Media {
  getUserMedia(c: { audio: true }): Promise<MediaStream>;
}
type MakeRecorder = (stream: MediaStream) => MediaRecorder;

/**
 * The microphone side of "Say it", without React, so it can be tested with fakes. It holds at
 * most one stream, ignores a second start while the first is pending, and stops every track it
 * ever opened on failure, on stop and on dispose (security review M4).
 */
export class RecorderCore {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private busy = false;
  /** The start still waiting for the browser. */
  private pending: Promise<boolean> | null = null;
  /** Stopped while still starting: the stream is let go as it arrives. */
  private unwanted = false;
  /** This take is thrown away: the one before it stays. */
  private discarded = false;
  private unfollow = () => {};
  private letGo = () => {};
  private disposed = false;

  constructor(
    private readonly media: Media,
    private readonly make: MakeRecorder,
    private readonly onState: (s: RecorderState) => void,
    private readonly onRecording: (blob: Blob) => void,
  ) {}

  /** True once it records. */
  start(): Promise<boolean> {
    // Asked again after a Stop: the browser’s one question answers this press too.
    if (this.unwanted && this.pending && !this.disposed) {
      this.unwanted = false;
      return this.pending;
    }
    if (this.busy || this.disposed) return Promise.resolve(false);
    this.busy = true;
    this.discarded = false;
    this.pending = this.open().finally(() => {
      this.pending = null;
      this.unwanted = false;
    });
    return this.pending;
  }

  private async open(): Promise<boolean> {
    this.onState('starting');
    let stream: MediaStream | null = null;
    // Kept here until there is a stream: leaving while the question is open must not let go.
    const letGo = holdForRecording();
    try {
      stream = await this.media.getUserMedia({ audio: true });
      if (this.disposed || this.unwanted) {
        release(stream);
        letGo();
        this.busy = false;
        if (!this.disposed) this.onState('idle');
        return false;
      }
      const rec = this.make(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        this.release();
        if (this.disposed) return;
        if (!this.discarded) this.onRecording(new Blob(chunks, { type: rec.mimeType }));
        this.onState('idle');
      };
      this.stream = stream;
      this.rec = rec;
      this.letGo = letGo;
      rec.start();
      // What is typed into a form over the lesson isn't recorded (#1555).
      const follow = (paused: boolean) => {
        if (paused && rec.state === 'recording') rec.pause();
        else if (!paused && rec.state === 'paused') rec.resume();
      };
      this.unfollow = onPause(follow);
      if (lessonsPaused()) follow(true);
      this.onState('recording');
      return true;
    } catch (e) {
      console.warn('Couldn’t start the microphone', e);
      if (stream) release(stream);
      this.release();
      // After the tracks: the session comes back only then.
      letGo();
      const name = (e as { name?: unknown } | null)?.name;
      const refused = name === 'NotAllowedError' || name === 'SecurityError';
      // No microphone at all: trying again helps only once one is plugged in.
      const why = name === 'NotFoundError' ? 'missing' : 'failed';
      if (!this.disposed) this.onState(refused ? 'denied' : why);
      return false;
    }
  }

  stop(discard = false): void {
    if (this.pending) this.unwanted = true;
    else if (this.rec && this.rec.state !== 'inactive') {
      this.discarded = discard;
      this.rec.stop();
    } else this.release();
  }

  dispose(): void {
    this.disposed = true;
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    this.release();
  }

  private release() {
    this.unfollow();
    if (this.stream) release(this.stream);
    this.letGo();
    this.stream = null;
    this.rec = null;
    this.busy = false;
  }
}

const release = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

/**
 * Record yourself to compare with the native speaker (#45, ADR 0013): the recording stays in
 * this browser tab as a blob URL. Nothing is uploaded here (the "understood" check sends it, on a
 * press or after the learner’s yes, #1791), and the microphone is released as soon as you stop or leave.
 */
export function useRecorder() {
  const supported =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined';
  const [state, setState] = useState<RecorderState>(supported ? 'idle' : 'unsupported');
  const [take, setTake] = useState<{ blob: Blob; url: string } | null>(null);
  const url = take?.url ?? null;
  const core = useRef<RecorderCore | null>(null);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    if (!supported) return;
    const c = new RecorderCore(
      navigator.mediaDevices,
      (s) => new MediaRecorder(s),
      setState,
      (blob) => setTake({ blob, url: URL.createObjectURL(blob) }),
    );
    core.current = c;
    return () => {
      c.dispose();
      core.current = null;
    };
  }, [supported]);

  // Record turns into Stop: a double tap, or Enter held where focus stays, must not end it (#1412).
  const start = useCallback(async () => {
    const recording = (await core.current?.start()) ?? false;
    // Failed too: the record button is back under a key that may still be held (#1708).
    guardPage();
    // Only then: a start that failed changes no button, and the next tap is taken.
    if (recording) guardTap();
    return recording;
  }, []);
  const end = useCallback((discard: boolean) => {
    guardPage();
    guardTap();
    core.current?.stop(discard);
  }, []);
  // No argument: both are click handlers too.
  const stop = useCallback(() => end(false), [end]);
  /** Ends a take that doesn’t count: an earlier one stays. */
  const discard = useCallback(() => end(true), [end]);
  const reset = useCallback(() => setTake(null), []);

  return { state, url, blob: take?.blob ?? null, start, stop, discard, reset };
}
