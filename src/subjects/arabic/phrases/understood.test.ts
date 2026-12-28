import { describe, expect, it } from 'vitest';
import { judge, normalizeArabic } from './understood.ts';

describe('normalizeArabic (ADR 0014)', () => {
  it('drops vowel marks, tatweel and punctuation, and writes alef, ى, ة and hamza one way', () => {
    expect(normalizeArabic('أَهْلاً وَسَهْلاً!')).toBe('اهلا وسهلا');
    expect(normalizeArabic('كيف حالك؟')).toBe('كيف حالك');
    expect(normalizeArabic('على')).toBe('علي');
    expect(normalizeArabic('صباح الخيـــر (morning)')).toBe('صباح الخير');
    expect(normalizeArabic('مدرسة')).toBe('مدرسه');
    expect(normalizeArabic('مسؤول')).toBe('مسءول');
  });
});

describe('judge', () => {
  it('accepts the phrase however Whisper spells it', () => {
    expect(judge('أهلاً وسهلاً.', 'أهلا وسهلا').understood).toBe(true);
    expect(judge('الحمد لله', 'الحمدُ لله').difference).toBe(0);
    expect(judge('تصبح على خير', 'تصبح علی خير').understood).toBe(true);
  });

  it('accepts ق heard as ج or غ, the way this dialect says it', () => {
    expect(judge('جديش', 'قديش').difference).toBe(0);
    expect(judge('غهوة', 'قهوة').difference).toBe(0);
    // Only that way round: the phrase's ج isn't a ق.
    expect(judge('قمل', 'جمل').difference).toBeGreaterThan(0);
  });

  it('accepts the standard ث, ذ and ظ for the dialect’s ت, د and ض', () => {
    expect(judge('الساعة ثلاثة', 'الساعة تلاتة').difference).toBe(0);
    expect(judge('هذا', 'هدا').difference).toBe(0);
  });

  it('accepts digits for numbers', () => {
    expect(judge('15', 'خمستاعش').understood).toBe(true);
    expect(judge('٣ ساعات', 'تلات ساعات').difference).toBe(0);
    expect(judge('3 ساعات', 'ثلاث ساعات').difference).toBe(0);
    expect(judge('٢', 'اتنين').understood).toBe(true);
  });

  it('allows a slip or two, but not a different phrase', () => {
    expect(judge('صباح الخيل', 'صباح الخير').understood).toBe(true);
    expect(judge('مساء الخير', 'صباح الخير').understood).toBe(false);
    expect(judge('شكرا', 'مرحبا').understood).toBe(false);
    expect(judge('صباح', 'صباح الخير').understood).toBe(false);
  });

  it('wants short words exactly: one letter makes a different word', () => {
    expect(judge('شاي', 'باي').understood).toBe(false);
    expect(judge('بكرا', 'شكرا').understood).toBe(false);
    expect(judge('يمين', 'مين').understood).toBe(false);
    expect(judge('هلا', 'لا').understood).toBe(false);
  });

  it('counts words split or joined differently as close', () => {
    expect(judge('اهلاوسهلا', 'أهلا وسهلا').understood).toBe(true);
    expect(judge('الحمد للّه', 'الحمدلله').understood).toBe(true);
  });

  it("doesn't count silence or Latin-only answers as understood", () => {
    expect(judge('', 'مرحبا')).toEqual({
      understood: false,
      difference: 1,
      words: [{ word: 'مرحبا', heard: false }],
    });
    expect(judge('Thank you.', 'مرحبا').understood).toBe(false);
  });
});

describe('judge: which words were heard', () => {
  const marks = (heard: string, target: string) =>
    judge(heard, target).words.map((w) => `${w.word} ${w.heard ? '+' : '-'}`);

  it('marks the word left out, and the others heard', () => {
    expect(marks('بدي قهوة', 'بدي فنجان قهوة')).toEqual(['بدي +', 'فنجان -', 'قهوة +']);
    expect(marks('', 'صباح الخير')).toEqual(['صباح -', 'الخير -']);
    expect(marks('Thank you.', 'صباح الخير')).toEqual(['صباح -', 'الخير -']);
  });

  it('spells the words as the phrase does, without punctuation or a mark standing alone', () => {
    expect(marks('اهلا كيفك', 'أَهْلاً ، كيفَك ؟ َ ـ')).toEqual(['أَهْلاً +', 'كيفَك +']);
    expect(marks('مرحبا', '(hello) !')).toEqual([]);
  });

  it('counts a word said once only once', () => {
    expect(marks('شوي', 'شوي شوي')).toEqual(['شوي +', 'شوي -']);
    expect(marks('شوي شوي', 'شوي شوي')).toEqual(['شوي +', 'شوي +']);
  });

  it('doesn’t hear a short word inside another word', () => {
    expect(marks('هلا شكرا', 'لا شكرا')).toEqual(['لا -', 'شكرا +']);
  });

  it('hears words split or joined differently', () => {
    expect(marks('اهلاوسهلا', 'أهلا وسهلا')).toEqual(['أهلا +', 'وسهلا +']);
    expect(marks('الحمد لله', 'الحمدلله')).toEqual(['الحمدلله +']);
  });

  it('hears numbers written as digits', () => {
    expect(marks('٣ ساعات', 'تلات ساعات')).toEqual(['تلات +', 'ساعات +']);
    expect(marks('15', 'خمستاعش')).toEqual(['خمستاعش +']);
    // The phrase may write digits itself, however they are heard.
    expect(marks('فينا 10', 'فينا 10')).toEqual(['فينا +', '10 +']);
    expect(marks('فينا عشرة', 'فينا ١٠')).toEqual(['فينا +', '١٠ +']);
    expect(marks('فينا', 'فينا 10')).toEqual(['فينا +', '10 -']);
    expect(marks('8', '8 و 8')).toEqual(['8 +', 'و -', '8 -']);
  });

  it('keeps today’s verdict where the marks are stricter', () => {
    const verdict = judge('هلا شكرا', 'لا شكرا');
    expect(verdict.understood).toBe(true);
    expect(verdict.words[0]?.heard).toBe(false);
  });

  it('hears a one-letter word joined to the next, though the next has a slip to spare', () => {
    expect(marks('عالسوق', 'عَ السّوق')).toEqual(['عَ +', 'السّوق +']);
    expect(marks('والقهوة', 'و القهوة')).toEqual(['و +', 'القهوة +']);
    expect(marks('بالسيارة', 'ب السيارة')).toEqual(['ب +', 'السيارة +']);
    expect(marks('للمدرسة', 'ل المدرسة')).toEqual(['ل +', 'المدرسة +']);
    // With a slip in the joined word too.
    expect(marks('عالسوء', 'عَ السّوق')).toEqual(['عَ +', 'السّوق +']);
    expect(marks('وبالمستشفه', 'وب المستشفى')).toEqual(['وب +', 'المستشفى +']);
    expect(marks('عالمستشفيا', 'عَ المستشفى')).toEqual(['عَ +', 'المستشفى +']);
    expect(marks('السوق', 'عَ السّوق')).toEqual(['عَ -', 'السّوق +']);
  });

  it('knows how the speech model spells some short words', () => {
    expect(marks('على السوق', 'عَ السّوق')).toEqual(['عَ +', 'السّوق +']);
    expect(marks('انتي منيحة', 'إنتِ منيحة')).toEqual(['إنتِ +', 'منيحة +']);
    expect(marks('عليكي', 'عليكِ')).toEqual(['عليكِ +']);
  });

  it('hears a word said with the article the phrase doesn’t have', () => {
    expect(marks('بدي القهوة', 'بدي قهوة')).toEqual(['بدي +', 'قهوة +']);
    expect(marks('والقهوة', 'و قهوة')).toEqual(['و +', 'قهوة +']);
    expect(marks('القهوة', 'قهوة قهوة')).toEqual(['قهوة +', 'قهوة -']);
    expect(marks('القهوة', 'قهوة القهوة')).toEqual(['قهوة -', 'القهوة +']);
    // اللي and الله aren’t لي and له with the article.
    expect(marks('اللي', 'لي')).toEqual(['لي -']);
    expect(marks('الله', 'له')).toEqual(['له -']);
    expect(marks('الو', 'و')).toEqual(['و -']);
  });
});
