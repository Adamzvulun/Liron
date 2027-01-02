import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { parseProgress } from '../lesson/progress.ts';
import { LongCopy } from './LongCopy.tsx';
import * as rules from './longCopy.ts';

vi.mock('./longCopy.ts', async (original) => {
  const real = await original<typeof rules>();
  return { ...real, buildLine: vi.fn(real.buildLine) };
});

describe('the milestone check’s Long Copy (#1856)', () => {
  it('draws its line as the probe, and the drill doesn’t', () => {
    const draw = (onScore?: () => void) => {
      vi.mocked(rules.buildLine).mockClear();
      renderToStaticMarkup(
        <LongCopy
          api={{} as SubjectApi}
          progress={parseProgress({})}
          onAgain={() => {}}
          onLeave={() => {}}
          onScore={onScore}
        />,
      );
      return vi.mocked(rules.buildLine).mock.lastCall?.[2];
    };
    expect(draw(() => {})).toBe(true);
    expect(draw()).toBe(false);
  });
});
