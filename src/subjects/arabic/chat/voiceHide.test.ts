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

  it('hides the whole sitting when the greeting has no name word to watch for', () => {
    const turns = [them('أهلا وسهلا!'), you('منيح'), them('تشرفنا يا آدم')];
    expect(hidesVoice(turns, 2, 'אדם')).toBe(true);
    const plain = [them('أهلا وسهلا!'), you('منيح'), them('كيفك اليوم؟')];
    expect(hidesVoice(plain, 2, 'Adam')).toBe(true);
  });

  it('catches the name glued to و, ل or ب', () => {
    for (const later of ['وآدم كمان', 'هاد لآدم', 'بآدم']) {
      expect(hidesVoice([greeting, you('منيح'), them(later)], 2, 'Adam')).toBe(true);
    }
  });

  it('folds ة and ه, and the hamza seats, between the greeting and later lines', () => {
    const turns = [them('أهلين يا فاطمة!'), you('منيح'), them('فاطمه، شو بتحبي؟')];
    expect(hidesVoice(turns, 2, 'Fatima')).toBe(true);
    const hamza = [them('أهلين يا رؤى!'), you('منيح'), them('روى، كيفك؟')];
    expect(hidesVoice(hamza, 2, 'Ruaa')).toBe(true);
  });

  it('matches each word of a typed name, and a typed Arabic name through its marks', () => {
    const turns = [greeting, you('منيح'), them('Adam, welcome')];
    expect(hidesVoice(turns, 2, 'Adam Smith')).toBe(true);
    const arabic = [them('أهلين يا أحمد!'), you('منيح'), them('احمَد، تعال')];
    expect(hidesVoice(arabic, 2, 'أحمد')).toBe(true);
  });

  it('treats صباح as a name, not a common word', () => {
    const turns = [them('أهلين يا صباح!'), you('منيح'), them('شو أخبارك يا صباح؟')];
    expect(hidesVoice(turns, 2, 'Sabah')).toBe(true);
  });

  it('hides lines that are not a regular’s', () => {
    expect(hidesVoice([greeting, you('منيح')], 1, 'Adam')).toBe(true);
  });
});
