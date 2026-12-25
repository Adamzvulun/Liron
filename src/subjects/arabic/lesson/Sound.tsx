// A recording that couldn't play is said so, with the way on (#1373).
import { useEffect, useRef, useState } from 'react';
import { focusStation, isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import type { useSound } from './useSound.ts';

/**
 * The line and its buttons. `onSkip` is for a question asked by ear, outside a trial. `what`
 * names the recordings where a card has several. Once shown, it keeps its place while the card is
 * open, unseen, so the choices don’t move under a finger.
 */
export function SoundNotice({
  sound,
  onSkip,
  what = 'This recording',
}: {
  sound: ReturnType<typeof useSound>;
  onSkip?: (() => void) | undefined;
  what?: string;
}) {
  // “Try again” goes once it has worked: the keyboard goes back to the card’s play button.
  const card = useRef<{ key: string; el: Element | null } | null>(null);
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sound.problem || !card.current) return;
    // Pressed on a card that has since gone: its heading has the keyboard.
    if (card.current.key !== sound.key) return void (card.current = null);
    const spot = card.current.el?.querySelector(
      '.arabic__listen, .arabic__play, [role=group] button',
    );
    card.current = null;
    const active = document.activeElement;
    if (isLost(active) || note.current?.contains(active)) moveFocus(spot ?? null);
  }, [sound.problem, sound.key]);
  const [was, setWas] = useState({ key: '', text: '', failed: false, skip: false });
  const failed = sound.problem === 'failed';
  const now = sound.problem && {
    key: sound.key,
    text: failed
      ? `${what} couldn’t play. Check your connection.${onSkip ? ' Skipping doesn’t count for or against you.' : ''}`
      : 'Your browser didn’t start the sound by itself. Press play to hear it.',
    failed,
    skip: !!onSkip,
  };
  if (now && (now.key !== was.key || now.text !== was.text || now.skip !== was.skip)) setWas(now);
  const shown = now || (was.text && was.key === sound.key ? was : null);
  if (!shown) return null;
  return (
    <div
      ref={note}
      className="lesson__warning arabic__sound-note"
      style={now ? undefined : { visibility: 'hidden' }}
    >
      <p role="alert">
        {/* A new element for each try, so a second failure is read out again. */}
        <span key={sound.tries}>{shown.text}</span>
      </p>
      {shown.failed && (
        <div className="lesson__actions">
          <Button
            kind="plain"
            busy={sound.busy}
            onClick={(e) => {
              card.current = { key: sound.key, el: e.currentTarget.closest('.wood-board') };
              void sound.retry();
            }}
          >
            Try again
          </Button>
          {shown.skip && (
            <Button
              kind="plain"
              data-skip
              onClick={() => {
                // This button goes with the question: the keyboard goes to the next one’s title.
                focusStation();
                onSkip?.();
              }}
            >
              Skip it
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
