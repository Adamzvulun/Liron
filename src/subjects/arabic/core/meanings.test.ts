import { describe, expect, it } from 'vitest';
import { seeded } from '../lesson/questions.ts';
import { formOf, meaningKey, wrongMeanings } from './meanings.ts';

describe('wrong meanings (#1854)', () => {
  it('tells a question, a saying and a word apart, whatever the note', () => {
    expect(formOf('Where is it? (to a man)')).toBe('question');
    for (const m of ['Thank you.', 'Excuse me (to a man)', 'Goodbye!'])
      expect(formOf(m)).toBe('saying');
    for (const m of ['seven', 'how much, how many', 'Turkish coffee', 'Arabic coffee'])
      expect(formOf(m)).toBe('word');
  });

  it('takes the same words in another order for the same meaning', () => {
    expect(meaningKey('I slept late, so I’m tired.')).toBe(
      meaningKey('I’m tired because I slept late.'),
    );
  });

  it.each([
    ['Could you open it?', 'Can you open it?'],
    ['Mom sings at night.', 'Mother sings at night.'],
    ['The kids draw boats.', 'The children draw boats.'],
    ['We prefer the window.', 'We like the window.'],
    ['This story sounds unbelievable.', 'This story sounds impossible.'],
    ['Her soup smells delicious.', 'Her soup smells tasty.'],
    ['My examination starts soon.', 'My exam starts soon.'],
    ['His operation went well.', 'His surgery went well.'],
    ['She recites poems nightly.', 'She reads poems nightly.'],
    ['Our truck has a stick shift.', 'Our truck has a manual.'],
  ])('never offers %s beside %s', (a, b) => {
    expect(wrongMeanings(a, [b], 1, seeded(1))).toEqual([]);
  });

  it('counts a note’s words in a meaning’s length, since the player reads them', () => {
    const short = ['Sit down.', 'Eat now.', 'Come in.'];
    const long = ['Sit (to a guest at the door)', 'Eat (to a child at the table)'];
    const right = 'Wait (to a friend at the door)';
    for (let s = 1; s <= 20; s++)
      expect(wrongMeanings(right, [...short, ...long], 2, seeded(s)).sort()).toEqual(
        [...long].sort(),
      );
  });

  it('leaves out a sentence that is the right one with a word or two more', () => {
    const right = 'I’m full, thank you.';
    const near = ['No thank you, I’m full.'];
    expect(wrongMeanings(right, [...near, 'Sit down.'], 3, seeded(1))).toEqual(['Sit down.']);
    // Three more words, or a term inside a longer one, may stand beside it.
    expect(wrongMeanings('coffee', ['Turkish coffee'], 3, seeded(1))).toEqual(['Turkish coffee']);
    expect(
      wrongMeanings(right, ['I’m full, thank you, but tea would be nice.'], 3, seeded(1)),
    ).toHaveLength(1);
  });

  it('gives the wrong ones the same shared word, so the right one is not in the middle', () => {
    const right = 'My brother has a car.';
    const others = [
      ...[1, 2, 3].map((n) => `My friend ${n} is here.`),
      ...[1, 2, 3].map((n) => `The brother ${n} is here.`),
    ];
    for (let s = 1; s <= 20; s++) {
      const wrong = wrongMeanings(right, others, 3, seeded(s));
      expect(new Set(wrong.map((m) => m.split(' ')[1])).size).toBe(1);
    }
  });

  it('keeps the number of choices from a pool of near-twins, never the right one’s', () => {
    const twins = (a: string, b: string) => a !== 'Yes' && b !== 'Yes';
    expect(
      wrongMeanings('Yes', ['No', 'Maybe', 'Sit', 'yes!'], 3, seeded(1), () => 0, twins),
    ).toHaveLength(3);
    expect(wrongMeanings('Yes', ['yes!'], 3, seeded(1))).toEqual([]);
  });
});
