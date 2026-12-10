# Lyrics sources for songs LRCLIB lacks (#644)

- **Date:** 2026-12-09. Research only; nothing is built.
- **Why:** songs LRCLIB lacks are *heard by ear*, at about 12–17% of words wrong ([RUNNING](../process/RUNNING.md), #642). With lyrics to snap to, it's 0.9%. Adam found songs with no lyrics even on Google.
- **Answer:** no legitimate source gives full Arabic lyrics for free. The one cheap win is a video's own YouTube description, used as a hint.

## What each source gives

| Source | What it gives | Cost and limits | Terms | Fit |
|---|---|---|---|---|
| **YouTube Data API v3, `videos.list` (`part=snippet`)** | A public video's title and description (often holds the lyrics), with only an API key | 1 unit a call; the default quota is 10,000 units a day ([quota costs](https://developers.google.com/youtube/v3/determine_quota_cost), [videos.list](https://developers.google.com/youtube/v3/docs/videos/list)) | Data read without a user's authorization may be kept 30 days at most, then deleted or refreshed; scraping YouTube is banned ([Developer Policies](https://developers.google.com/youtube/terms/developer-policies)) | **Yes, as a hint.** Many descriptions have no lyrics, or have them in Latin letters |
| **YouTube captions (`captions.download`)** | Caption text | 200 units; `captions.list` 50 | Needs OAuth and permission to edit the video's captions ([captions.download](https://developers.google.com/youtube/v3/docs/captions/download)), so only for videos we own | No |
| **Musixmatch API** | Lyrics; the free tier reportedly returns about 30% of a song | Free tier reportedly low; full lyrics on quote-based paid plans | Display limits on the free tier (aggregator snippets only: [1](https://freeapihub.com/apis/musixmatch), [2](https://jentic.com/apis/musixmatch.com/musixmatch.md); the official pages were blocked from here) | No: partial lyrics, or money |
| **Genius API** | Metadata only, no lyrics text ([lyricsgenius notes](https://pypi.org/project/lyricsgenius/0.9.5)) | Free | Getting lyrics means scraping, which may breach its terms ([background](https://www.theregister.com/2023/06/26/supreme_court_google_genius/)) | No |
| **LyricFind** | Licensed lyrics | Quote-based, no public prices ([an old thread](https://news.ycombinator.com/item?id=1862555)) | Commercial licensing | No: money |
| **Tarab dataset** ([Hugging Face](https://huggingface.co/datasets/drelhaj/Tarab)) | 34,239 Arabic songs and 54,927 poems, many dialects | Free | The dataset is CC BY 4.0, but its lyrics came from public song websites, and the card says nothing about the lyrics' own copyright. No timings and no YouTube links | Maybe, for internal correction only (Adam's call) |

All pages accessed 2026-12-09. Other datasets (1milion_token_EGY_songs, Habibi, moroccan_lyrics, ArzEn) have licenses this pass couldn't verify.

## Recommendation

1. **The YouTube description as a hint**, when LRCLIB has nothing: one `videos.list` call (1 unit), its text given to Gemini and to `snapToHint` like LRCLIB's lyrics. Cache it for at most 30 days, per YouTube's policy.
2. **Skip** Genius scraping, caption scrapers and Musixmatch.
3. **Keep *heard by ear*** for the rest, and the paste box (#643) for what a player has.
4. **Maybe later:** match a by-ear transcript against Tarab to correct words, never showing its text. Only on Adam's yes.

## Questions for Adam

1. **The YouTube key:** a free Google API key, within 10,000 units a day. It sends the video ids we look up to YouTube (the player is already watching that video there). OK to add?
2. **Tarab:** OK to use a dataset whose lyrics' rights are unclear, for internal correction only, never shown?
3. **Paid licenses** (Musixmatch, LyricFind): not advised.

## Update, 2026-12-10

A second pass (the queue's #644; its pages accessed 2026-12-10) changed nothing above and added:
- **Lyrics.ovh** ([site](https://lyrics.ovh), [code](https://github.com/NTag/lyrics.ovh)): plain text, no timings, no key, no stated limits or terms. The MIT license covers its code, not the lyrics. It asks LRCLIB first, then NetEase, eLyrics.net and Paroles.net, with no sign of Arabic coverage. It would send the artist and title to a third party. **No.**
- **ArzEn-MultiGenre** ([Mendeley](https://data.mendeley.com/datasets/6k97jty9xg/3)): CC BY 4.0, but 25,557 Egyptian–English segment pairs, not whole songs. **No.**
- Question 2 is half answered: Adam's OK covers internal correction, and Tarab matching is built (ADR 0063); whether Tarab's wording may reach players is still open there. Question 1, the YouTube key, is still his.

## Not verified

Musixmatch's official plans and terms, Genius's terms page, LyricFind's prices, the other datasets' licenses, and how many of our songs Tarab holds. Confidence is high on YouTube and low on the rest.
