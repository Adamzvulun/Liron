// What a refused check says and offers (#1828), and the note at the inn and in the song (#1799).
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SpeechProblem } from '../../../core/speech.ts';
import { SayNote } from '../chat/SayLine.tsx';
import { SingNote } from '../song/SongReview.tsx';
import { CheckView } from './Compare.tsx';

const html = (node: React.ReactElement) => renderToStaticMarkup(node).replaceAll('&#x27;', "'");
const card = (problem: SpeechProblem, hint = false) =>
  html(<CheckView state={{ kind: 'problem', problem }} hint={hint} onRun={() => {}} />);

describe('a refused check', () => {
  it.each([
    [
      'site-limit',
      'The checks everyone shares are used up for now. They come back little by little. Compare by ear, and try again in a while.',
      'The listening everyone shares is used up for now. It comes back little by little. Type your line instead.',
      'The listening everyone shares is used up for now. It comes back little by little. Go on without it, and try again in a while.',
    ],
    [
      'others-first',
      'Others are practicing too, and the last checks go to them first. Compare by ear for now, and try again later.',
      'Others are practicing too, and the last checks go to them first. Type your line instead.',
      'Others are practicing too, and the last checks go to them first. Go on without a check, and try again later.',
    ],
  ] as const)('%s reads true in each place', (problem, corner, inn, song) => {
    expect(card(problem)).toContain(corner);
    expect(card(problem, true)).toContain(corner);
    expect(html(<SayNote note={problem} />)).toContain(inn);
    expect(html(<SingNote note={problem} />)).toContain(song);
    // There the button to record again is already on the page.
    expect(html(<SayNote note={problem} />)).not.toContain('<button');
    expect(html(<SingNote note={problem} />)).not.toContain('<button');
  });

  it.each(['busy', 'failed', 'site-limit', 'others-first'] as const)(
    '%s can be checked again',
    (problem) => {
      expect(card(problem)).toContain('Check again</button>');
      expect(card(problem, true)).toContain('Check again</button>');
    },
  );

  it.each(['too-big', 'signed-out', 'not-allowed', 'not-set-up', 'resting'] as const)(
    '%s offers no second press',
    (problem) => {
      expect(card(problem)).toContain('<p class="arabic__note">');
      expect(card(problem)).not.toContain('<button');
    },
  );

  it('the inn’s note is on the page before there is anything to say', () => {
    expect(html(<SayNote note="" />)).toBe('<p class="arabic__note" role="status"></p>');
  });
});
