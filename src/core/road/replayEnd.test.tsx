// The end of a step played again: nothing missed draws no box for it.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReplayEnd } from './ReplayEnd.tsx';

const html = (children: React.ReactNode) =>
  renderToStaticMarkup(
    <ReplayEnd kind="words" share={1} score="1 / 1">
      {children}
    </ReplayEnd>,
  );

describe('ReplayEnd', () => {
  it('draws no empty box when there is nothing under the score', () => {
    // As the coffee corner passes them: nothing missed, nothing checked.
    expect(html([false, null])).not.toContain('lesson__missed');
    expect(html([false, <p key="count">1 of 1</p>])).toContain('lesson__missed');
  });
});
