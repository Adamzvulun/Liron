// The road inside a hall (docs/game/the-road.md §6): where you stand, the one thing to do now,
// and the way to your journey (Journey.tsx), where the tale can be read again.
import { guardTap } from '../player/useDialogFocus.ts';
import { HALL_DOOR, standingLine, type RoadAnswer } from './road.ts';
import './road.css';

export interface RoadLineProps {
  answer: RoadAnswer;
  /** Opens a door of the hall, or `journey`. Not called for the hall itself. */
  onOpen: (door: string) => void;
}

export function RoadLine({ answer, onOpen }: RoadLineProps) {
  const { now } = answer;
  const door = now.kind === 'step' ? now.step.door : now.door;
  const words = now.kind === 'step' ? now.step.invite : now.line;
  return (
    <div className="road">
      <button
        type="button"
        className="road__count"
        onClick={() => {
          // The panel closes under the finger: a double tap's second presses nothing there.
          guardTap();
          onOpen('journey');
        }}
      >
        {standingLine(answer)} <span className="road__sofar">· your journey</span>
      </button>
      {answer.waiting && <p className="road__wait">{answer.waiting.line}</p>}
      {door === HALL_DOOR ? (
        <p className="road__next">
          <strong>Next:</strong> {words}
        </p>
      ) : (
        <button type="button" className="road__next" onClick={() => onOpen(door)}>
          <strong>Next:</strong> {words}
        </button>
      )}
    </div>
  );
}
