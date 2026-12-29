import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MorsePlayer } from '../player.ts';
import { Run } from './Lesson.tsx';
import { speedWords } from './progress.ts';

describe('the lesson says it plainly (#1416)', () => {
  it('spells out words per minute', () => {
    expect(speedWords({ charWpm: 20, effWpm: 6 })).toBe(
      'Letters at 20 words per minute · 6 overall',
    );
  });
  it('shows what the dash key does, not only to a screen reader', () => {
    const page = renderToStaticMarkup(
      <Run
        unlocked={['K', 'M']}
        weights={new Map()}
        speed={{ charWpm: 20, effWpm: 6 }}
        seconds={5}
        player={new MorsePlayer()}
        onDone={() => {}}
      />,
    );
    expect(page).toContain('>– Skip</button>');
  });
});
