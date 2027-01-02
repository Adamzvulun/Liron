// A word chapter is shown by its number in the hall, one on (#1672).
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { GrammarCardView, TaleView } from './WordLessons.tsx';

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

it('numbers a grammar card and a tale as the hall does', () => {
  const card = { id: 'g', chapter: 3, title: 't', points: [], lines: [] };
  const tale = { id: 't', chapter: 3, title: 't', lines: [] };
  const grammar = html(
    <GrammarCardView card={card as never} play={() => Promise.resolve('ok' as never)}>
      {null}
    </GrammarCardView>,
  );
  expect(grammar).toContain('Grammar · chapter 4');
  expect(html(<TaleView tale={tale as never}>{null}</TaleView>)).toContain('Chapter 4 · a tale');
});
