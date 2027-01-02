import { describe, expect, it } from 'vitest';
import arabic from '../content/arabic/guide.json';
import morse from '../content/morse/guide.json';

// What the first-visit cards say a pair is (#1913, #1914), in plain short sentences.
describe('the first-visit cards of Pairs', () => {
  it('say what stays open', () => {
    expect(JSON.stringify(morse)).toContain(
      'Turn over two cards. A letter’s sound and that letter stay open, and the day’s first game pays 10 gold.',
    );
    expect(JSON.stringify(arabic)).toContain(
      'Turn over two cards. A word’s sound and that word, or for a beginner its first letter, stay open, and the day’s first game pays 10 gold.',
    );
  });
});
