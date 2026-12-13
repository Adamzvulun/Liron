import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// The repo is public (ADR 0054): raw sources, paid or copyrighted, are never committed. Only
// each source's README.md and the folders' .gitkeep are tracked in sources/.
const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);

describe('raw sources', () => {
  it('are never committed: sources/ holds only READMEs and .gitkeep', () => {
    const files = tracked.filter((f) => f.startsWith('sources/'));
    expect(files.filter((f) => !/(^|\/)(README\.md|\.gitkeep)$/.test(f))).toEqual([]);
  });

  it('no Anki deck is tracked anywhere', () => {
    expect(tracked.filter((f) => f.endsWith('.apkg'))).toEqual([]);
  });

  // The speech spike's 31 clips, made from deck sentences, sat in docs/research/ until
  // 2026-11-22. The game's sounds are made in the browser, so no recording belongs in git, except
  // our own phrases, voiced from our own text and passed by Adam (#769, ADR 0064).
  // plus one voice per Maknuune word, made once and Whisper-checked (#778)
  const ownAudio =
    /^public\/audio\/(phrases\/(salam|salam-reply|sabah-nur|inshallah|kif-halik|shu-ismik|min-wen-inti|law-samahti|asfe|bikhatrik|tfaddali|biddik-kis)|words\/\d+)\.mp3$/;
  it('the guard allows only our phrases and numbered word files', () => {
    expect(ownAudio.test('public/audio/words/33748.mp3')).toBe(true);
    for (const f of [
      'public/audio/words/x.mp3',
      'public/audio/words/1.wav',
      'public/audio/words/1/2.mp3',
      'public/audio/other/1.mp3',
    ])
      expect(ownAudio.test(f), f).toBe(false);
  });
  it('no recording is tracked anywhere but our own phrases and words', () => {
    const ours = ownAudio;
    expect(
      tracked.filter((f) => /\.(mp3|ogg|wav|m4a|aac|flac|opus)$/i.test(f) && !ours.test(f)),
    ).toEqual([]);
  });
});
