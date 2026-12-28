import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlayAgainButtons } from './PlayAgainButtons.tsx';
import { PlayingAgainContext } from './replay.ts';

const end = (first: boolean) =>
  renderToStaticMarkup(
    <PlayingAgainContext value={{ back() {}, again() {}, first }}>
      <PlayAgainButtons />
    </PlayingAgainContext>,
  );

describe('the end of a step played off the road', () => {
  it('never done before (#1548): offers it once more, never “again”', () => {
    expect(end(true)).toContain('Play once more');
    expect(end(true)).not.toContain('Play again');
  });

  it('done before: offers it again', () => {
    expect(end(false)).toContain('Play again');
  });
});
