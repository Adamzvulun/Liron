import { describe, expect, it } from 'vitest';
import type { InnTurn } from '../../../core/partner.ts';
import { hidesVoice } from './voiceHide.ts';

const them = (text: string): InnTurn => ({ who: 'them', text });
const you = (text: string): InnTurn => ({ who: 'you', text });

describe('hidesVoice (ADR 0064)', () => {
  const greeting = them('أهلين يا آدم!');

  it('hides the greeting, the first line of a sitting', () => {
    expect(hidesVoice([greeting], 0, 'Adam')).toBe(true);
  });

  it('hides a later line that holds the name in the greeting’s spelling', () => {
    const turns = [greeting, you('منيح'), them('شو أخبارك يا آدم؟')];
    expect(hidesVoice(turns, 2, 'Adam')).toBe(true);
  });

  it('matches the greeting’s word through diacritics, punctuation and alef forms', () => {
    const turns = [greeting, you('منيح'), them('ادَم، كيفك؟')];
    expect(hidesVoice(turns, 2, 'Adam')).toBe(true);
  });

  it('hides a later line that holds a Latin name, in any case', () => {
    const turns = [greeting, you('منيح'), them('Nice to meet you, ADAM')];
    expect(hidesVoice(turns, 2, 'adam')).toBe(true);
  });

  it('shows a later line with only common greeting words and no name', () => {
    const turns = [greeting, you('منيح'), them('منيح! وإنت شو بتشتغل؟')];
    expect(hidesVoice(turns, 2, 'Adam')).toBe(false);
  });

  it('shows a later line when the name is empty', () => {
    const turns = [them('أهلا وسهلا!'), you('منيح'), them('كيفك اليوم؟')];
    expect(hidesVoice(turns, 2, '  ')).toBe(false);
  });

  it('hides lines that are not a regular’s', () => {
    expect(hidesVoice([greeting, you('منيح')], 1, 'Adam')).toBe(true);
  });
});
