import { describe, expect, it } from 'vitest';
import { bare, heardMatches } from '../scripts/voice-words-match.ts';

describe('voice-words matching (#778)', () => {
  it('strips harakat and folds alef, ة and ى', () => {
    expect(bare('إِشِي')).toBe('اشي');
    expect(bare('شِرْكِة')).toBe('شركه');
    expect(bare('مَدِينَى.')).toBe('مديني');
  });
  it('accepts an exact match whatever the marks and forms', () => {
    expect(heardMatches('شِرْكِة', 'شركة.')).toBe(true);
    expect(heardMatches('إِشِي', 'اشي')).toBe(true);
  });
  it('allows one edit only for words of 4+ letters', () => {
    expect(heardMatches('مْنِيح', 'منيخ')).toBe(true);
    expect(heardMatches('مْنِيح', 'منيخه')).toBe(false); // two edits
    expect(heardMatches('يَوم', 'يوه')).toBe(false); // 3 letters: exact only
  });
  it('refuses empty or non-Arabic hearings', () => {
    expect(heardMatches('يَوم', '')).toBe(false);
    expect(heardMatches('يَوم', 'you')).toBe(false);
  });
});
