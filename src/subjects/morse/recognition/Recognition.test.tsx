import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ComboLine } from './Recognition.tsx';

const answer = (right: boolean, before: boolean[]) => ({ right, char: 'K', ms: 400, before });
const html = (f: Parameters<typeof ComboLine>[0]['feedback']) =>
  renderToStaticMarkup(<ComboLine feedback={f} />);

describe('the combo mark in Instant Recognition (#822)', () => {
  it('shows on the right answer that completes a run of 5', () => {
    expect(html(answer(true, [true, true, true, true]))).toContain('Combo ×1');
  });

  it('stays empty but present otherwise, so the live region is there before the mark', () => {
    for (const f of [
      null,
      answer(true, [true, true, true]),
      answer(false, [true, true, true, true]),
    ])
      expect(html(f)).toBe('<div aria-live="polite"></div>');
  });
});
