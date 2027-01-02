import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Face, Pairs } from './Pairs.tsx';
import { somePairs } from './pairs.fixture.ts';

const pair = somePairs(1)[0] as ReturnType<typeof somePairs>[number];

describe('what the cards of Pairs show (#1913)', () => {
  it('the start card’s sample speaker is not sounding', () => {
    const html = renderToStaticMarkup(
      <Pairs
        intro=""
        few={null}
        sample={pair}
        pick={() => []}
        finish={async () => ({ paid: 0 })}
      />,
    );
    expect(html).toContain('pairs__speaker');
    expect(html).not.toContain('is-playing');
  });

  it('a sound that couldn’t play shows its writing with the switch off', () => {
    const face = (unheard: boolean) =>
      renderToStaticMarkup(
        <Face pair={pair} sound state="open" writing={false} unheard={unheard} />,
      );
    expect(face(false)).not.toContain(pair.written);
    expect(face(true)).toContain(pair.written);
  });

  it('names the sign’s language on the face, for its own styles', () => {
    const html = renderToStaticMarkup(
      <Face pair={pair} sound={false} state="open" writing={false} />,
    );
    expect(html).toContain('data-lang="en"');
  });
});
