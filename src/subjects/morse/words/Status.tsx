import './words.css';

/**
 * The small line over a card whose ending changes while it is on screen. With `ends`, both lines
 * stand unseen under the one shown (words.css), so nothing under it moves when it wraps (#1413).
 */
export function Status({
  start,
  ends,
  now = '',
  live,
}: {
  start: string;
  ends?: readonly [string, string];
  now?: string;
  live?: 'polite';
}) {
  return (
    <p
      className="lesson__kicker words__status"
      aria-live={live}
      data-one={ends && start + ends[0]}
      data-other={ends && start + ends[1]}
    >
      <span>
        {start}
        {now}
      </span>
    </p>
  );
}
