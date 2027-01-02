import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type Letter, letterById } from '../letters.ts';
import { Meet } from './ScriptLesson.tsx';

const card = (id: string) =>
  renderToStaticMarkup(
    <Meet
      letter={letterById(id) as Letter}
      index={0}
      count={1}
      words={[]}
      known={1}
      play={() => new Promise<never>(() => {})}
      onNext={() => {}}
    />,
  );

describe('the card that meets a letter (#1416)', () => {
  it('says alif’s sound in plain words, and another letter’s as before', () => {
    expect(() => card('letter:alef')).not.toThrow();
    expect(card('letter:alef')).toContain('Sound: a catch in the throat, or a long “aa”</p>');
    expect(card('letter:beh')).toContain('Sound: /b/</p>');
  });
});
