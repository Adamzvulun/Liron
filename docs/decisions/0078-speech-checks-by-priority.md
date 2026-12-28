# 0078. Speech checks by priority

**Status:** accepted, 2026-12-28 ([#1778](https://github.com/Adamzvulun/Liron/issues/1778), part of [#1608](https://github.com/Adamzvulun/Liron/issues/1608))

## Context
Our key gets 100 speech checks at Groq, not the 2,000 of [ADR 0014](0014-groq-whisper-for-speech.md), and the site’s limits (1,500 for the site, 100 and 30 a day for each player) didn’t know it. Measured on 2026-12-28 with a made tone on `whisper-large-v3-turbo`, which the site doesn’t use (103 answered calls, 6 refused):
- There is no midnight. One check comes back for each full 14 min 24 s (864 s) **since the last call**, up to 100. After 14 min 44 s of quiet exactly 1 was back; after 29 min 23 s exactly 2.
- Each call starts that wait again: 100 calls over 31 minutes, never more than 10 minutes apart, brought none back.
- Used up, it answers 429 with `retry-after: 864`. Asked too fast (it takes 10 a minute) also 429, with a few seconds.
- Not tested: the model the site uses (its headers read the same), and whether a refused call starts the wait again too.

Adam, 2026-12-26: “Let it be based on priority, so it’s not a hard 25 recordings a day. Let’s say just one player plays per day. Let him use all of the usage. Don’t limit him. Make it priority based.”

## Decision
- **The site keeps what is left as Groq does:** 90 at most (10 kept back), one back for each full 864 s since the last check given. A check we refuse changes nothing, as Groq never hears of it.
- **Who gets it,** in one database function (`take_speech_check`) for Say it, the inn’s spoken line and song lines:
  1. No limit for each player. Alone, all that is left is yours.
  2. While more than 30 are left, whoever asks gets one.
  3. The last 30: with others there (anyone who asked in the last 30 minutes, given or not), you get one if your checks of the last 24 hours × the players there is less than 90, or than the checks of all players there together + 1 if that is more. So whoever used fewest can always get one.
  4. Alone again for 30 minutes, the rest is yours.
- **Two answers:** used up (`site-limit`) and others first (`others-first`). A 429 from Groq asking for a minute or more is `site-limit`, not “try again in a minute”, for speech and for the partner.
- **The inn’s ceiling** ([ADR 0041](0041-fair-shares-of-the-free-ai.md)) is **70** a day (was 150): Groq gives its model 100 requests; 70 × 1.25 ≈ 88 if one line in four is asked twice, and songs use it as a fallback.

## Turned down
- **A count that starts again at midnight:** it would promise checks Groq doesn’t have.
- **Asking Groq’s headers each time:** they are known only after the call.

## Consequences
- More than one site on one Groq account (the dev site and the live one) count apart but share Groq’s 100, so Groq can refuse first.
- One player can use it all.
- Checks come back only while nobody gets one.
- The database keeps who asked for a check, and when, until the first ask after 24 hours (`speech_asks`); it goes with the account. `speech_checks` and `song_checks` are no longer written.
