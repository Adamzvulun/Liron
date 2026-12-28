# Word times in songs: the spike (#784, 2026-12-13)

**Question:** can Gemini, in the same kind of listen `api/song.ts` already makes, give each word's start time well enough to highlight a song word by word, karaoke style?

**Answer: no-go for now.** The word times come back whole and in order, but they disagree with the line times we have by a median 0.40 s. That is unproven rather than shown bad: we have no word-level truth, and our line times carry about as much error as the gap. Without hand-timed truth the 0.2 s a word highlight needs can't be checked, so lines stay the unit we highlight. Adam said yes to this paid spike on 2026-12-12 (BACKLOG list 2), at about $0.10.

## What was run

- **The script:** `scripts/song-words.ts`, a one-off, by hand, not part of the live path, and removed in #1818 (`git show d2876dec:scripts/song-words.ts > scripts/song-words.ts` brings it back). For each song, Gemini gets the video and the song's own saved lines, numbered. It answers with each word as sung and its start, MM:SS.s. The listen uses the same model (`gemini-3.8-flash`), clip and media resolution as `api/song.ts`.
- **The songs:** 3 ready songs on `waymark-dev` that have lyrics behind them (two from LRCLIB and one from Tarab), with 67 lines and 335 words. Their ids and lyrics stay out of git.
- **No word-level truth:** we don't have word timings for any song. Each word is checked against the line times we saved instead. Those line times are themselves a median 0.31 s off LRCLIB's (the songs eval, #525).
- **The cost:** 75,686 tokens in all, about $0.09, with 25–44 s per listen.

## The numbers

| | Result |
|---|---|
| Lines answered | 67 of 67 |
| A line's first word vs the line's saved start, median | **0.40 s** (by song: 0.55, 0.10, 0.50) |
| First word within 0.3 s of the line's start | **29 of 67 (43%)** |
| Words inside their own line (±0.3 s) | 327 of 335 (98%) |
| Words in order within a line | 268 of 268 (100%) |

## Reading it

- **What works:** the shape is right. Every line comes back with its words in order, and nearly all fall inside the line.
- **What doesn't:** the timing within a line isn't trustworthy. The first word, the one that should match best, is off by a median 0.40 s from our line start, and two songs of three are about 0.5 s off. Both sets of times carry error, so we can't tell which one is wrong. Either way, a highlight that moves 0.4–0.5 s off the voice reads as wrong. That is a stricter bar than for a line, which stays lit for several seconds.
- **One song (0.10 s) agreed closely.** Two didn't, and we don't know why. Word highlighting that works on some songs and drifts on others would undercut the line timing that players already trust.

## Decision

- **No-go on word-level highlighting for now.** Line-level highlighting stays as it is.
- **What would reopen it:** a model or an API that returns word timestamps from the audio itself, such as forced alignment against the known lyrics. Measure it against a hand-timed song, with a target of a median ≤ 0.2 s. This costs nothing to keep open. It goes in [LATER.md](../process/LATER.md) under the songs.
