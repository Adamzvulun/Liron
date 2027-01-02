// Where late arrivals go: below everything there is to press (#1412).
import { expect, it } from 'vitest';
import { endOf } from './useBelow.ts';

/** An element with just what `endOf` asks of one. */
type Fake = {
  parentElement: Fake | null;
  nextElementSibling: Fake | null;
  matches: (selectors: string) => boolean;
  querySelector: () => object | null;
};
const el = (is: string, parent: Fake | null = null, pressable = false): Fake => ({
  parentElement: parent,
  nextElementSibling: null,
  matches: (selectors) => selectors.split(', ').includes(is),
  querySelector: () => (pressable ? {} : null),
});
const end = (mark: Fake) => endOf(mark as unknown as Element) as unknown;

it('is the end of a plain card', () => {
  const card = el('.lesson__card', el('section'));
  expect(end(el('span', card))).toBe(card);
});

it('is outside a row of buttons, which would center them again', () => {
  const card = el('.lesson__card', el('section'));
  expect(end(el('span', el('.lesson__actions', card)))).toBe(card);
});

it('is below a card with more to press that follows the score’s', () => {
  const both = el('.lesson__result', el('section'));
  const score = el('.lesson__card', both);
  score.nextElementSibling = el('.lesson__card', both, true);
  expect(end(el('span', score))).toBe(both);
});

it('is below the Koch result even with nothing more to press: its score card stays as tall', () => {
  const both = el('.lesson__result', el('section'));
  const score = el('.is-koch', both);
  score.nextElementSibling = el('.lesson__card', both);
  expect(end(el('span', score))).toBe(both);
});

it('climbs no higher than the section', () => {
  const section = el('section', el('main'));
  section.nextElementSibling = el('a[href]');
  const card = el('.lesson__card', section);
  card.nextElementSibling = el('button', section);
  expect(end(el('span', card))).toBe(section);
});
