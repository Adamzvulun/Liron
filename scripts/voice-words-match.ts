// The pure part of voice-words.ts: does what Whisper heard match the word we asked for (#778)?

/** Bare spelling: no harakat or tatweel, one alef, ة as ه, ى as ي, no spaces or punctuation. */
export function bare(s: string): string {
  return s
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{Script=Arabic}]/gu, '');
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = row;
  }
  return prev[b.length] ?? 0;
}

/** Exact match, or one edit away for words of 4+ letters. */
export function heardMatches(lemma: string, heard: string): boolean {
  const want = bare(lemma);
  const got = bare(heard);
  if (want === '' || got === '') return false;
  return want === got || (want.length >= 4 && distance(want, got) <= 1);
}
