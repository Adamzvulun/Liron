// A word chapter is shown by its number in the hall, one on (#1672).
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import grammar from '../../../../content/arabic/grammar.json' with { type: 'json' };
import { journeyRows } from '../../../core/road/journey.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS } from '../road.ts';
import { GRAMMAR_CARDS } from './grammarCards.ts';
import { ChapterOfRoad, GrammarCardView, TaleView } from './WordLessons.tsx';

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

it('gives the innkeeper’s table the journey’s total of chapters', () => {
  const journey = journeyRows(ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, () => false, 0);
  expect(html(<ChapterOfRoad wordChapter={2} />)).toBe(`chapter 3 of\u00a0${journey.chapters}`);
});

const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

it('cites another grammar card by the number on that card’s label', () => {
  const label = (card: unknown) =>
    /Grammar · chapter (\d+)/.exec(
      html(
        <GrammarCardView card={card as never} play={() => Promise.resolve('ok' as never)}>
          {null}
        </GrammarCardView>,
      ),
    )?.[1];
  let cited = 0;
  for (const { id, data } of grammar.items) {
    const shown = GRAMMAR_CARDS.find((c) => c.id === id);
    const named = strings(data).flatMap((s) =>
      [...s.matchAll(/\bchapter (\d+)/gi)].map((m) => Number(m[1])),
    );
    const labels = named.map((n) => label({ ...GRAMMAR_CARDS[0], lines: [], chapter: n }));
    expect(
      strings(shown).flatMap((s) => [...s.matchAll(/\bchapter (\d+)/gi)].map((m) => m[1])),
      id,
    ).toEqual(labels);
    // The card named exists.
    for (const n of named) expect(grammar.items.map((i) => i.data.chapter)).toContain(n);
    cited += named.length;
  }
  expect(cited).toBeGreaterThan(0);
});

it('has no citation in a form that isn’t mapped', () => {
  // Only “this chapter” and “chapter 7”: a plural, a range or a list needs the mapping widened.
  const left = strings(grammar.items)
    .join('\n')
    .replace(/\bthis chapter\b/gi, '')
    .replace(/\bchapter \d+(?!\d| ?(?:and|to|or|[–&-]|, ?)\s*\d)/gi, '');
  expect(left).not.toMatch(/chapter/i);
});
