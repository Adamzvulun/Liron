import { useEffect, useRef, type ReactNode } from 'react';
import { guardTap } from '../player/useDialogFocus.ts';
import { isLost, moveFocus } from '../ui/screenFocus.ts';
import { PlayAgainButtons } from './PlayAgainButtons.tsx';
import { replayLine } from './replay.ts';
import './road.css';

/**
 * The end of a step played again (replay.ts), inside the lesson's own card: “Session done”, the
 * score, one line, what was missed (`children`) and the two ways on.
 */
export function ReplayEnd({
  kind,
  share,
  score,
  children,
}: {
  kind: Parameters<typeof replayLine>[0];
  /** 0 to 1. */
  share: number;
  score: string;
  children?: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The second of a double tap on the last answer presses neither way on.
    guardTap();
    if (isLost(document.activeElement)) moveFocus(title.current);
  }, []);
  return (
    <>
      <h2 ref={title} className="lesson__kicker">
        Session done
      </h2>
      <p className={`lesson__pct${share >= 0.9 ? ' is-good' : ''}`}>{score}</p>
      <p>{replayLine(kind, share)}</p>
      {children && <div className="lesson__missed">{children}</div>}
      <div className="lesson__actions">
        <PlayAgainButtons />
      </div>
    </>
  );
}
