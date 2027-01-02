# Songs: learn the words through music (Phase 15)

- **Status:** Released in v1.16.0 (2026-12-09). Code: `src/subjects/arabic/song/` and `api/song.ts`.
- **Research:** [song-karaoke-2026-11-23.md](../research/song-karaoke-2026-11-23.md). Part 2 has the tests on real songs. Part 3 covers songs no one has written down, and Claude.
- **Decision:** [ADR 0059](../decisions/0059-songs-from-youtube.md), Accepted.
- **Epic:** Phase 15 in [PLAN.md](../archive/PLAN.md), after Phase 14.

## Why

- **Songs are how most people first hear Arabic.** A song is heard twenty times by choice; a lesson sentence, twice by duty.
- **What there is today.** The Arabic road teaches from the deck's recordings only, and nothing lets a player bring the Arabic they actually listen to.

## The one rule (Adam, 2026-11-23)

**The player pastes a link, and that's all.** Everything else happens on its own:
- the song is listened to and written down;
- it's timed, translated and transliterated;
- it's laid out as karaoke.

No picking a match, no pasting words, no setting the timing.

## What it is

**The singer's corner**, a new corner of the caravanserai, next to the inn. It opens after chapter 5 of the Long Road In, so a player knows enough words for the song to light some up.

1. **Paste a link.** Any YouTube link (`watch?v=`, `youtu.be/`, `music.youtube.com`, `/shorts/`, `/embed/`). The corner shows the video's title and starts at once.
2. **The singer listens.** On our server:
   - **The shared songbook comes first.** If any player has opened this video before, the song is ready at once and costs nothing.
   - **Otherwise LRCLIB is asked** for the song's lyrics, by the video's title (the length is compared on our server). That takes under a second.
   - **Then the link goes to Gemini** (Google's own YouTube-link feature, no download), with LRCLIB's words, when found, given as a hint. Gemini writes down every sung line:
     - in Arabic script, in the singer's own dialect;
     - repeats included;
     - with its start and end in *this* video.

     The hint is only for words that are hard to hear. Gemini writes what's actually sung, as this video sings it.
   - **Then each heard line takes the lyrics' words** where it lines up with a lyric line, in order (up to half its letters off; two heard halves of one lyric line join). The times stay Gemini's. A line the lyrics don't have (a repeat they leave out, an ad-lib) keeps what Gemini heard. This took the eval's word error from 9% to under 1% (HANDOFF 229).
3. **The words are settled.** In the tests (research, Part 2):
   - **With the hint,** a Fairuz song came back near word-perfect.
   - **Without it,** about four lines in five were exact, and the rest were near-sounding words.
   - **Songs LRCLIB doesn't have** are marked *heard by ear* in small letters, since a machine can mishear a word.
4. **Songs no one has written down.** When LRCLIB has nothing, the song is heard twice, by two different models. Claude settles every word where the two differ, from the meaning and the dialect. Words it still doubts get a faint dotted underline. In the tests this left about 2 small mistakes in 39 lines (research, Part 3). Two listens cost two of Gemini's tries, so this runs only when there's no LRCLIB hint.
5. **They're explained.** By Claude, per line: the meaning in English, the Latin in the deck's scheme, a gloss for each word, and the song's dialect. Words found in the deck or lesson words take the deck's own spelling and meaning.
6. **Watch it, line by line.** YouTube's own player sits on top, at full width. The lyrics run underneath, never over it. Each line shows:
   - the Arabic, large, with the current line lit;
   - its Latin (or Hebrew letters, by the player's script setting);
   - its meaning in English, which can be hidden with one tap, to test yourself.
   - Inside the lit line, the current word is lit by estimate (the line's time spread over its words by length).
7. **Tap a word.** You see its gloss, its Latin, and whether you know it:
   - **known:** in your deck or lesson words, and in your reviews;
   - **met:** taught, but not yet reviewed;
   - **new.**

   Words from another dialect say so ("Egyptian: *3āyez*; ours is *bíddi*").

   **Fix this word.** Anyone who hears it differently can correct it. Songs are shared, so the fix is for everyone. It's kept in the song's history, can be undone, and the line is explained again.
8. **Keep this line.** Up to 10 lines per song become review cards (FSRS item `song:<videoId>:<line>`). A card:
   - plays that line from the video (`seekTo` and play, stopping at the next line's time, inside YouTube's player);
   - shows the line with one word missing, and 4 choices: the song’s words most like it (#1856);
   - later, two words missing.
9. **Your songbook.** Every song you've opened, with how many of its words you know, as a share (*"You know 34% of Habaytak bel sayf"*). It grows as you learn, which is the point.
10. **If it's a little off.** A timing nudge (−/+ 0.5 s) is there for anyone who wants it. It's never needed to start.

## While the singer is busy

Gemini's free tier is sometimes busy: it answers "high demand" (503). Part 2 of the research measured how often. The player still does nothing:

- **The server tries the next model.** The order is a setting, not code, because Google renames models often (`gemini-2.5-flash` was already gone for new keys on 2026-11-23).
  - **Gemini's paid tier is the plan** (Adam, 2026-11-23; about $0.03 a listen): `gemini-3.8-flash` first, then `gemini-3.6-flash`, then `gemini-3.5-flash-lite` (3.8 since 2026-12-09: it timed lines best of the Flash models, #525). A song heard by ear (no lyrics found) tries `gemini-4-hydrogen` first, then the same list (#663): it got fewer words wrong on niche songs and timed lines better by ear. About $0.07 a listen until 2027-01-01, when Flash rises to the same price. A busy Hydrogen gives way to Flash on the next try. Hydrogen is unmeasured with lyrics as a hint, so that path stays on Flash. The settle's second listen takes the next model in the Flash list that isn't the first listen's (3.8 after Hydrogen).
  - **Only if billing lapses, the free tier:** `gemini-3.5-flash-lite` first, then `gemini-flash-lite-latest`. `gemini-3.6-flash` allows only 20 requests a day per project, so it's kept for the second listen on songs without lyrics, with our own count stopping at 15 a day.
- **One attempt per server call.** The corner's retries drive the next attempt, so no call outlives Vercel's time limit.
- **One listen at a time, game-wide** (a lease in `claim_song()`), so two friends pasting the same new song don't pay for it twice, and bursts don't hit the per-minute limits.
- **The songs' calls use their own Google Cloud project** (limits are per project), so a busy evening of songs never uses up the Gemini quota of the regulars' voices.
- **If all are busy,** the song is saved as *listening* in the shared songbook. The corner says "The singer is learning this one…" with a small animation.
  - It retries on its own: at 30 s, 1, 2, 4 and 8 minutes while the page is open.
  - Then whenever anyone opens the corner.
- **If LRCLIB has synced lyrics whose length matches the video (±3 s),** the song is shown at once with LRCLIB's own timings, marked *timing approximate*, while Gemini is busy. When Gemini answers, the lines and times are replaced without a reload.

## Requirements (EARS)

1. When a player pastes a text, the system shall accept any YouTube video link and read the 11-character id from it. Anything else gets "That isn't a YouTube video link".
2. When a link is accepted, the system shall need nothing more from the player to play the song with timed, explained lines.
3. When a video id is already in the shared songbook and ready, the system shall show it without calling Gemini or LRCLIB.
4. When a video id is new, the system shall first look the song up on LRCLIB by title, and keep only a match within ±3 s of the video's length, compared on our server (plain or synced). Then it shall send the YouTube link to Gemini, clipped to the first 10 minutes (`video_metadata.end_offset: 600s`), at the lowest video resolution (or the audio layer alone, where the API offers it), with LRCLIB's words as a hint when found. It shall ask for every sung line, repeats included, with its start and end as `MM:SS.s` text, under a response schema.
5. The system shall parse each time from `MM:SS.s`, and shall reject an answer whose times don't run in order or run past the video's length (from `getDuration()`), retrying once. Where LRCLIB had no lyrics, the lines shall be marked *heard by ear*.
6. When Gemini answers 503 or 429, the system shall try the next model in the list. When every model is busy, it shall save the song as *listening* and retry by itself as above, with no action from the player.
7. The video shall play only through the YouTube IFrame Player (`youtube-nocookie.com`), at least 200 × 200 px, with nothing drawn over any part of it. The system shall never download, extract or record its audio itself. Listening is done by Gemini from the public link.
8. The system shall explain the lines with Claude (`claude-opus-5-5`, low effort, structured output), falling back to Gemini (`gemini-3.5-flash-lite`, text) and then Groq (`openai/gpt-oss-120b`), in batches of at most 20 lines. Per line: the meaning, the Latin in the deck's scheme and a gloss per word. Per song: the dialect. The answer shall be checked against a schema.
9. While the video plays, the system shall light the line whose time has come (with any nudge), and within it the word by estimate. It shall check the time at least 4 times a second.
10. The shared songbook (`songs`) shall hold, per video: the title, the lines, their times, the source (LRCLIB or heard), the explanations and the state (*listening*, *ready*, *failed*). Every signed-in player can read it (Adam, 2026-11-23), and only the server function writes it. Each player's own `songbook` rows hold which songs they've opened, their nudge and their kept lines.
11. Song lyrics shall never be put in `content/`, in git or in tests.
12. A player shall be able to start **5 new songs a day**. Opening a ready song costs nothing. Game-wide, the system shall stop sending new videos to Gemini at 7 hours of video in a day (a bounded bill, and under the free tier's 8 if billing lapses). Over the limit: "The singer is resting. Your songbook is open; new songs tomorrow."
13. *Keep this line* shall add an FSRS item `song:<videoId>:<line>`, at most 10 per song. Its review shall play the line through the player and ask for a hidden word (one the line doesn’t show again, if it has such a word) among 4: the three others are the song’s words most like it (the same article, then length, then first letter), none in the line and none a second spelling that sounds the same. It shall be graded like the other choice drills (first try Good, second Hard, otherwise Again), as a result in the `listen` skill.
14. When the player's script setting is Hebrew letters, the Latin shall be shown through `latinToHebrew`.
15. The events shall be `song-open`, `song-line-kept` and `song-review`, with one daily contract ("Sing along: keep 2 lines", 15 gold).
16. The LRCLIB requests shall name the game (`User-Agent: Waymark (…)`), go one at a time, and honor `Retry-After`. When a title in two scripts finds nothing, LRCLIB is searched once more by its Latin words (3 s, not after a `Retry-After` wait), and only a record whose title or artist names every one of those words counts (#654).
17. Where LRCLIB had no lyrics, the system shall listen with two different Gemini models and shall send both transcripts to Claude to settle each differing word. Words Claude marks as doubtful shall be shown with a dotted underline.
18a. Where a song was heard by ear (no LRCLIB lyrics), a player may paste its lyrics in an optional box (#643; Adam, 2026-12-09, widening the 2026-11-23 rule). The system shall lay them along the heard lines for everyone, change only the lines that fit, keep a line holding a fix, save the song with the source *pasted*, and allow 3 pastes per player in 2 days. A paste that would shift the line numbers of a song with fixes is held back, and the player is told why. A settle still running when the paste lands is dropped.
18b. Where a song was heard by ear, the system shall say that some words may be wrong, and where words are doubted, say that they are underlined with dots; each doubted word shall carry the hidden text “(unsure)” for a screen reader. A kept line with doubted words shall show them the same way on its review card, and shall never hide one as the missing word (#659).
18. When a player fixes a word (one word, at most 30 Arabic letters, 20 fixes a day per player), the system shall save the fix to the shared song, with the player and the time, keep the earlier text in the song's history, let any player undo it, and explain that line again.
19. The system shall explain each distinct line once; repeated lines (75% of one test song, 28% of another) reuse the first explanation.
20. Every Latin string shall pass through the scheme converter (ħ→ɧ, ʕ→3, ṣ→ʂ, ḍ→ɖ, ṭ→ʈ, ẓ→ʐ, ġ→ɣ, θ→ŧ, ð→đ, ʃ→š, ə→e and the like), and then the checker (the scheme's letters, spaces, hyphens and punctuation only). A line that still fails shall be shown without Latin, and asked again the next time that line is explained (after a fix or undo). Lines in another language (English, French) get no Latin.
21. A line that holds a player's fix shall be explained by Claude or Groq only, never Gemini (ADR 0038).
22. Claude's spend shall be counted in `songs_budget` each month. Before each call the most it could cost (at least $0.72) is reserved there, and settled to the real cost after it; a call that may have been billed with no known cost keeps the reservation. Claude is also skipped when the call’s maximum doesn’t fit in what is left of the budget, or can’t be reserved. At 80% of the month's budget, explaining shall fall back to Gemini text, then Groq.

## Non-functional

- **Security.**
  - The CSP gains only what the player needs: `frame-src https://www.youtube-nocookie.com`, `script-src https://www.youtube.com` (the IFrame API loads its script from there, checked 2026-11-23) and `img-src https://i.ytimg.com`.
  - Gemini, LRCLIB and oEmbed are called from our server function, so `connect-src` doesn't change.
  - The video id is checked against `^[A-Za-z0-9_-]{11}$` before it's used anywhere.
  - Every AI answer is checked against a schema and shown as text, never as HTML.
- **Privacy.**
  - The song's title goes to LRCLIB, to look up its lyrics (the length is compared on our server).
  - The video's link and any lyrics go to Gemini, which listens. The lines go to Claude, with Gemini and Groq as backups, to be explained. Never anything the player typed goes, except a word a player fixes or lyrics they paste, which become part of the song.
  - When a player sings a kept line back (#785), the recording goes to Groq Whisper to be written down, through the same `api/understood.ts` as Say it (ADR 0014), from the same count as Say it, shared by priority ([ADR 0078](../decisions/0078-speech-checks-by-priority.md); `claim_song_check`, any signed-in player). Nothing is stored; the browser judges the text and shows heard or not heard.
  - YouTube gets the link and sees the video play, in its own player.
  - Both facts go on the guidebook’s songs page (with 15.4; there is no separate privacy page).
- **Speed.**
  - A song in the shared songbook opens at once.
  - A new song is heard in about 7 s on a good day (6.4 s for a 5-minute song in the tests).
  - The explanation fills in while the song plays.
- **Function time.** Vercel's limit for a function is checked when built. The work is split into short calls (listen, then explain in batches), so no single call is long.
- **Accessibility.**
  - Lines can be read with the video paused.
  - The lit line is announced politely, and can be turned off.
  - The Arabic has `lang="ar"` and `dir="rtl"`.

## Acceptance criteria

- **Given** a `youtu.be` link to a song no one has opened, **when** it's pasted, **then** the player does nothing else. Within about 10 s on a good day, the song plays in YouTube's player, and the lines light up in time with the video.
- **Given** a song LRCLIB has, **then** the heard lines use LRCLIB's spelling where it's sung that way, timed to this video's intro and edit.
- **Given** a song LRCLIB doesn't have, **then** it's heard twice and settled by Claude, the lines are marked *heard by ear*, and doubtful words are underlined.
- **Given** a player fixes a word, **when** another player opens the song, **then** they see the fix, and either can undo it.
- **Given** Gemini answers 503 on every model, **then** the corner shows "The singer is learning this one…", and the song appears by itself when a retry succeeds, with no tap.
- **Given** a song another player opened yesterday, **when** a third player pastes its link, **then** it opens at once and uses none of that player's daily songs.
- **Given** a line with بيت, **when** the player has بيت in their reviews, **then** it's marked *known*.
- **Given** an Egyptian song, **then** its dialect is shown, and its Egyptian-only words are marked as not ours.
- **Given** a video whose owner has turned off embedding, **then** the corner says it can't play here, with a link to YouTube.
- **Given** a kept line, **when** it's due, **then** the review plays only that line, from the video, and asks for the missing word.
- **Tests:**
  - unit tests (with **made-up** lyrics only) for:
    - the link parser;
    - the LRC parser;
    - the `MM:SS.s` parser and the order check;
    - the model fallback order;
    - the retry schedule;
    - the word-timing estimate;
    - the known-word marking;
    - the limits;
  - a database test for `songs` (read by all signed-in players, written by the server only), the `songbook` RLS and the daily limits;
  - a browser test with YouTube, Gemini and LRCLIB mocked:
    - paste, then the *listening* state, then ready by itself;
    - play, the lines light up, a word tap, keep a line;
    - at phone size, with no element over the player.

## Errors

| Case | What happens |
|---|---|
| Not a YouTube link | “That isn’t a YouTube video link.” |
| The video can't be embedded (player errors 101/150) | “This video can’t play outside YouTube,” with a link to YouTube. |
| The video is private, unlisted or deleted | “This video isn’t public, so the singer can’t hear it.” (Gemini reads public videos only.) |
| The song has no row (`not-found`, from listen, explain, paste or undo) | “The singer can’t find that song.” |
| A server setting is missing: the songs key, the AI keys or the Supabase settings (`not-set-up`) | “The singer isn’t set up here yet.” |
| A request the function can't read (`bad-request`) | “The singer couldn’t read that request.” |
| Gemini busy on every model | *Listening*, with automatic retries (above). After the last retry: “The singer is still busy. Open this song again later.” |
| Gemini answers four times with nothing usable; a refusal of the video (a 400 or 403 for it) counts as one of the four | “The singer couldn’t hear this video. Another upload of the same song may work.” Saved as *failed* (`unheard`). |
| Gemini answers but hears no singing | “No singing in this one.” The song is saved as *failed*, so no one pays for it again. |
| The lyrics aren't Arabic | “This song isn’t in Arabic.” It's saved as *failed*, for the same reason. |
| LRCLIB says 429 or 503 | Honor `Retry-After` once. Then go on without it (Gemini's lines). |
| The explanation fails | The Arabic still plays and lights up. The meanings fill in on the next retry. |
| Over a daily limit, the player's or the site's | The resting message (requirement 12): “The singer is resting. Your songbook is open; new songs tomorrow.” |
| Over 20 word fixes in a day (`too-many-fixes`) | Under the fix: “That’s 20 fixes today. Come back tomorrow.” |
| A fix that isn't one Arabic word of at most 30 letters (`bad-word`) | Under the fix: “A fix is one Arabic word of at most 30 letters.” |
| Over 3 pastes in 2 days (`too-many-pastes`, requirement 18a) | Under the paste: “That’s 3 pastes in 2 days. Try again later.” |
| The keeper rests Songs (`resting`, #862): every request but opening a ready song | “Songs are resting for now: nothing new is being learned or changed. Finished songs still play.” |
| Signed out (`signed-out`) | “The singer needs a connection and your sign-in. Check yours and try again.” |
| Offline (`failed`) | “The singer needs a connection. Check yours and try again.” |
| The server answered with a failure or a code the corner doesn't know (`server`) | “Something went wrong on our side. Try again in a moment.” |
| The player itself can't play the video (any other player error) | “The player couldn’t play this video.” |
| The songbook won't load | “Your songbook couldn’t be opened. Check your connection.” and “Try again” |
| The corner can't start (no Supabase, or its first load fails) | “The singer’s corner couldn’t open. Check your connection.” and “Try again” |

The function's `method` (405) is never sent by the corner. The corner's own lines that aren't function errors (a held or unmatched paste, the player's own errors, the review cards) are in the requirements above, not here.

**Tried live on dev (#757, 2026-12-12).** Four odd videos, through the same calls the corner makes. The first three ended as designed and the fourth played. The oud, the French song and the lyric video each spent a listen; the embed-off video didn't, and no song's paid tries (`paid_tries`) went up:

| Video | What happened |
| --- | --- |
| A live concert whose owner turned off embedding | Refused at once by the server's embed check: `cant-embed` (no listen spent) |
| An oud taqsim, no voice | Listened once, then `failed` with `no-singing` |
| A French song (Piaf, live) | Listened once, then `failed` with `not-arabic` |
| A record label's lyric video (Mohammed Assaf) | `ready`, matched to Tarab, dialect Palestinian; explained |

A live recording that can be embedded is still untried.

## Tarab matching (ADR 0063)

A song heard by ear (no LRCLIB lyrics) is matched to the Tarab lyrics dataset (CC BY 4.0, 34,240 songs) inside `api/song.ts`, before it is saved.

- **Score:** the share of the transcript's distinct words of 3+ letters (after `normalize()`) that the best song holds. At 0.5 or more the heard lines are laid along that song's verses (`splitByHint`, `snapToHint`) and saved with source `tarab`; below it, or on any failure, as `heard`. Measured on 118 by-ear transcripts of 15 songs: the right song scored 0.55 to 0.94, the best wrong one 0.34 at most.
- **Loading:** the gzipped file sits in the private Storage bucket `tarab`. It is fetched on a cold load only, never on lookup and never for a song with LRCLIB lyrics, and kept in memory for a warm function. `add_tarab_download()` counts each cold load; over 300 a month, Tarab is skipped. A missing file or any error means no match for that call (retried after a minute). The load starts beside Gemini's listen (in its first 10 s); after Gemini answers, a load still in flight is waited for until 35 s into the listen, so the wait itself stays inside Vercel's 60 s; two cold listens share one download. (Until 2026-12-10 the load was only asked for after Gemini answered, about 20 s in, so it never ran.)
- **After:** a `tarab` song takes pasted lyrics like a heard one, is never settled, and says "Heard by ear, then matched to lyrics from the Tarab dataset by Mo El-Haj (CC BY 4.0)", linking the dataset and the license.

## Implementation checklist

- [ ] **Adam's setup, when 15.3 starts** (keys only in Vercel, never in chat):
  - a new Google Cloud project for songs, with billing on and a budget alert;
  - its Gemini key in Vercel as `GEMINI_SONGS_API_KEY`;
  - a Claude API key in Vercel as `ANTHROPIC_API_KEY`, with a monthly spend limit in the Claude Console.

- [x] CSP updated; a test reads `vercel.json` and checks the CSP carries exactly the new hosts (15.1).
- [x] The privacy lines, as the guidebook’s songs page (15.4).
- [x] `src/subjects/arabic/song/`: link parser, LRC parser, `MM:SS.s` parser and order check, timing, word marking. All pure and unit-tested.
- [x] `api/song.ts` (15.3b; the eval still waits on Adam's keys):
  - `lookup`: LRCLIB;
  - `listen`: Gemini with the YouTube link and LRCLIB's hint, with model fallback;
  - `settle`: Claude compares two listens (songs without lyrics);
  - `explain`: Claude, with Gemini text and Groq as backups;
  - `fix`: a player's word fix, saved with history;
  - the limits claimed in Supabase.
- [x] Migration (15.3a, `20270130000000_songs.sql`; also `begin_settle()`, once per song (`release_settle()` gives it back when the second listen was busy or timed out, #668, or when Claude got no reservation and the month had reached 80% by then; any other paid listen keeps it used), and `add_listen_try()`, which fails a song as *unheard* after 4 unusable listens; a listen Gemini refuses (a 4xx other than 429, or a blocked answer with no text) counts as unusable, #653):
  - `songs`: shared, read by signed-in players, written only through `security definer` functions the server calls;
  - `songbook` and `songbook_lines`: own rows, RLS;
  - `claim_song()`: 5 a day per player, and 7 hours of video a day game-wide.
- [x] The corner:
  - paste;
  - the *listening* state, with automatic retry;
  - the player (IFrame API, no overlay);
  - the lines and word taps;
  - the nudge and the songbook.
- [x] *Keep this line*, the review card (`song:` items), the events and the contract.
- [x] Docs: `docs/process/RUNNING.md` holds the songs’ architecture (*How a song is made*, #696; there is no `ARCHITECTURE.md`; the subject contract is ADR 0019), the limits and how to see songs stuck in *listening*; the guidebook’s songs page holds the privacy lines.

## Out of scope (kept, not dropped)

- Word-level timing heard from the audio (lines are timed; words are estimated within a line).
- A pitch or timing score for singing (#342). Singing a kept line back is checked as heard or not heard, with no number (#785).
- Songs in the Morse track. A Morse "song" is the rhythm itself, and that's the Radio Room.
