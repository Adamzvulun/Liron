# 0077. The Radio Room runs on Groq alone

**Status:** accepted, 2026-12-28 ([#1771](https://github.com/Adamzvulun/Liron/issues/1771))

## Context
The radio asked Google’s Gemini first and Groq after it ([ADR 0036](0036-ai-partner-first-slice.md), [0037](0037-ai-partner-answers-your-news.md)), and both left the free tier to be looked at again before friends join. Friends have joined. Gemini’s free tier may use prompts, and people may read them ([terms](https://ai.google.dev/gemini-api/terms)); Groq keeps no inference data by default, and abuse logs up to 30 days ([your data](https://console.groq.com/docs/your-data)).

## Decision
- **Groq alone** (`qwen/qwen3.8-27b`), for the news and the answer. A failure, or a line it can’t key, is asked for once more (one the browser drops, such as one that says AI, goes straight to the script); a rate limit stops at once. Then the operator’s script. No second company.
- **Time:** each try has 2.5 s, so both end inside the room’s 6 s, which the claim shares.
- **The site’s ceiling** ([ADR 0041](0041-fair-shares-of-the-free-ai.md)) is **80** partner replies a day (was 500). Groq’s free day for this model is 100 requests (its headers, 2026-12-26), shared with the eval. The rule: ceiling × (1 + the share of second asks) ≤ 90; measured 0 of 12, so 80. Tokens: 80 × 334 ≈ 27,000, well under 200,000. Each player’s 40 stays.
- **Gemini stays** for the regulars’ voices only ([ADR 0064](0064-the-regulars-speak-aloud.md)) and, with their own paid key, for songs ([ADR 0059](0059-songs-from-youtube.md)).

## Consequences
- When Groq is down, the operators use their scripts.
- The eval (`scripts/partner-eval.ts`, 2026-12-28): 11 of 12 lines kept, slowest 455 ms, 12 requests, no second asks, 334 tokens a line. The one miss was a rate limit (429), with the asks 5 s apart, so a busy minute at the radio can fall to the script.
- The ceiling is for the whole site: two players at their 40 use it up.

## Corrects 0064
Google’s [terms](https://ai.google.dev/gemini-api/terms) (effective 2026-03-23, read 2026-12-26) say, on any plan, that the site may not be one that people under 18 are likely to use, and that players in the EEA, Switzerland or the UK may be served only on the paid service. Adam confirmed on 2026-12-26 that all players are adults in Israel. Inviting anyone else means looking at this again.
