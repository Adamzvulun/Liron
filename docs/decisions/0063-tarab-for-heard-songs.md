# 0063 — Tarab's lyrics to correct songs heard by ear

- **Status:** Accepted (Adam, 2026-12-09: "Ok to all else"). Option 1; the matching threshold is checked on a larger sample before it ships (#652).
- **Date:** 2026-12-09
- **Issues:** #652, #655

## Context
A song LRCLIB lacks is heard by ear, with about 12–17% of its words wrong (#642). With lyrics as a hint, the same pipeline is at 0.9% (`snapToHint`, v1.16.0). A player can now paste lyrics (#643), but only if they have them.

[Tarab](https://huggingface.co/datasets/drelhaj/Tarab) holds 34,240 Arabic songs in six dialect files (Egyptian, Levantine, Iraqi, Gulf, Maghrebi, Sudanese), under CC BY 4.0. Its lyrics came from public song websites, and the dataset card says nothing about the lyrics' own rights ([research](../research/lyrics-sources-2026-12-09.md)). On 2026-12-09, Adam OK'd using it internally.

**Measured on 2026-12-09:**
- **Matching works from the by-ear words, on a small sample.** The eight eval songs' by-ear transcripts (#642) were scored against all six song files (34,240 songs). A song's score is the share of the transcript's distinct words (three letters or more, diacritics removed) that the song holds. With n = 8:
  - Six found their song, scoring 0.59 to 0.90.
  - Across all eight, the best *other* song scored 0.30 at most. One exception: Natasha's recording of *Makanak Khali* scored 0.88 against Assaf's, but it is the same lyrics.
  - The two misses are absent from Tarab. Tarab has 228 Nancy Ajram songs, none of them *Ya Albo*, and no Saint Levant at all. Their best scores were 0.28 and 0.29.
  - A threshold of 0.5 separates the groups here. It is provisional: the false-match rate needs a larger sample before building.
  - **Checked on a larger sample (2026-12-10, #652):** 118 by-ear transcripts (Flash and Hydrogen, video and audio-only, first and settled listens) of 15 songs, 10 of them in Tarab. At 0.5, all 80 transcripts of songs in Tarab found their song (or the same lyrics under another singer), and none of the 118 matched a wrong song. The best wrong score was 0.34, always one very long Egyptian song (*Samah*) that holds many common words; 0.55 would lose 1 of 80 and 0.6 would lose 9. The transcripts come from only 15 songs, so this is still a small sample of songs.
- **It is small and fast enough.** The six song files, reduced to artist, title and verses, are 70 MB raw and 10.3 MB gzipped.
  - In Node, unzipping, parsing and building each song's word set take 3.2 s, with 335 MB of heap. With the app's own `normalize()`, building took 5.2 s and 338 MB (2026-12-10), so a cold load starts only in a listen's first 10 s, beside Gemini's call, and is waited for until 35 s in (amended 2026-12-10: it used to be asked for after Gemini answered, about 20 s in, and never ran). Vercel's Hobby functions have 2 GB.
  - Scoring all songs directly, with no index, then takes about 100 ms a transcript.
  - This happens once per heard song, and a listen already takes about 30 s.
- **There is room.** `waymark-prod`'s database is 27 MB of the free 500 MB. Free Storage is 1 GB. Egress is 5 GB a month; the extra 5 GB of cached egress does not cover a private bucket's signed downloads ([Supabase pricing](https://supabase.com/pricing)). Vercel functions can be up to 250 MB unzipped ([limits](https://vercel.com/docs/functions/limitations)).

**Other datasets (#664, checked 2026-12-09):**
- [Habibi](https://huggingface.co/datasets/drelhaj/Habibi) (CC BY 4.0) is already inside Tarab: 30,072 of Tarab's 34,240 songs come from it.
- [1milion_token_EGY_songs](https://huggingface.co/datasets/HeshamHaroon/1milion_token_EGY_songs) (tagged Apache-2.0) holds 6,554 Egyptian songs, each one block of text with no line breaks. In a sample of 300, 179 were already in Tarab, so about 2,600 would be new. With no lines, it can't be laid along heard lines as they are, and its lyrics have the same unclear rights as Tarab's. A later add-on at most.
- [arabic-music-lyrics](https://huggingface.co/datasets/akbargherbal/arabic-music-lyrics) (license "other") is mostly a Genius dump, and Genius's terms rule it out. `arbml/ArzEn_MultiGenre_songs` and `atlasia/moroccan_lyrics` state no license. Not used.

## Options
1. **A private Storage bucket holding the one gzipped file.**
   - A script fetches the six files at a pinned dataset revision (`7a7792a`), packs them and uploads the result with the service role.
   - `api/song.ts` downloads the file only when a song is heard by ear (the load starts before Gemini answers, so a listen that then fails can count a download too), and keeps it while the function stays warm. Each cold download is 10 MB, so 5 GB covers about 500 a month. The game's caps (7 hours of video a day) allow more heard songs than that in theory. A counter therefore stops Tarab lookups at 300 downloads a month, leaving room for everything else.
   - Nothing in the public repo. Free.
2. **Commit the file, or bundle it with the function.** This is the fastest option and needs no Storage. But our repo is public, so this republishes lyrics whose own rights are unclear. Rejected for that reason.
3. **A Postgres table and a word index.** Matching would run in SQL. The data fits, though the index size is not measured. It needs a migration, an RLS'd table and a bigger weekly backup, and it does more than the need calls for.
4. **Download from Hugging Face at run time.** 210 MB per cold start. Rejected.
5. **A paid tier.** Not needed: option 1 fits the free plans. Option 3's data fits too, but its index size is not measured.

## Decision
Option 1.
- When a song is heard by ear, take its heard words. Find the Tarab song that holds the largest share of them. If that share is at least 0.5, pass that song's verses to the existing `snapToHint` as the hint. Below 0.5, do nothing.
- A corrected song is saved with a new source, `tarab` (a migration widens the `source` check). The settle, which rewrites every unfixed line of a `heard` song from two by-ear listens, then leaves it alone. Players can still fix words and paste lyrics (the paste accepts `heard` and `tarab`), and a paste still wins over Tarab.
- Pasted lyrics and players' fixes are never sent to Tarab: the match runs only inside our function. Once saved, they are lines of the shared song, and are explained like the rest: a pasted line by Claude, Gemini or Groq, a player's fix by Claude or Groq only (`explainBatch` in `api/song.ts`; clarified 2026-12-22, #972).

**For Adam to confirm, plainly:** with this design, a line that Tarab corrects shows Tarab's wording to players, the same way LRCLIB's wording shows today. Only lines the singer was heard singing are corrected, and Tarab's full text is never shown as a lyrics sheet. If "internal" meant that no Tarab word may ever reach the screen, the design would have to change. Tarab could then only flag doubtful words, which helps much less.

## Consequences
- Songs that Tarab holds and LRCLIB lacks go from about 15% wrong words toward LRCLIB's 0.9%. This is not measured yet on songs LRCLIB actually lacks (#654 needs Adam's examples).
- **Attribution (CC BY 4.0):** credit Tarab and its authors, with the license link, wherever we credit LRCLIB, plus a line in RUNNING.
- **Updates:** the dataset is pinned to one revision. A new revision means a script run and a new upload, by hand.
- **New moving parts:** one script, one bucket, one download path in `api/song.ts`, the `tarab` source (a migration), a monthly download counter (in the `songs_budget` pattern), and their tests: a match above and below the threshold, a missing or failed download falling back to the plain by-ear lines, and a `tarab` song that the settle leaves alone.
- **Egress:** at most 300 downloads (3 GB) a month by the counter. Going over Supabase's free quota can restrict the whole project, not only this feature. Any failed or refused download, or the counter at its limit, leaves the plain by-ear lines.
- **If Tarab's lyrics are ever challenged:** delete the bucket's one file. Songs already corrected keep their lines, like any heard song.
