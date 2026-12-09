# Songs no one has published lyrics for (2026-12-09)

Adam asked whether the singer's corner works on niche songs that have no lyrics anywhere. **Not well enough yet.**

## Where we stand
- **With lyrics** (LRCLIB): 0.9% of words wrong (8 songs).
- **Without lyrics, heard by ear:** about 12–17% of words wrong (#642).
  - That was measured on well-known songs, with clear studio audio.
  - Niche songs are often live recordings, in rarer dialects (Maghrebi, Sudanese, Gulf), with worse sound.
  - **We have never measured a niche song.**
- **Today's helps:**
  - Players can fix a word.
  - Since #643, a player can paste the lyrics.
  - A second listen plus Claude marks doubted words. It barely lowers the error (10.7% → 10.2%).
  - Tarab could correct the songs it holds (ADR 0063, Proposed). It holds none of the two misses in our eval.

**What a learner sees** (checked in the code):
- "heard by ear" never says that some words may be wrong.
- Doubted words are shown only by a dotted underline. A screen reader gets nothing, which fails WCAG 1.3.1.
- A line with doubted words can be kept as a review card, so a learner can drill a word that may be wrong. Adam is the learner and can't tell a wrong word from a right one.

## Research (outside facts)
Pricing and model names come from a page summary, so they need re-checking against the raw docs before building.
- **Gemini** ([pricing](https://aistudio.google.com/docs/pricing), [video](https://aistudio.google.com/docs/video-understanding)):
  - 3.8 Flash costs $0.75 per 1M tokens in and $3.75 out, doubling on 2027-01-01. A Pro preview costs about 3x.
  - A YouTube video costs about 100 tokens a second at default resolution. Audio costs 32 tokens a second.
  - The docs describe an audio-only mode, billed at audio rates. That makes a 4-minute song about 7.7K tokens instead of about 28K.
  - Whether audio-only, or Pro instead of Flash, changes accuracy on singing is **not published**. It must be tested on our songs.
- **YouTube** ([Terms](https://www.youtube.com/t/terms)):
  - Downloading a video's audio is not allowed. That rules out vocal separation (Demucs) and running our own speech model.
  - Captions can be downloaded only with the video owner's rights ([captions.download](https://developers.google.com/youtube/v3/docs/captions/download)).
  - Passing the link to Gemini, as we do now, is a feature Google provides.
- **Arabic singing:** there is no published benchmark. Whisper does badly on dialect even without music: 50% to over 100% of words wrong on Tunisian speech ([arXiv 2504.02604](https://arxiv.org/pdf/2504.02604)). No cheap model beats a multimodal LLM here.
- **Context in the prompt:**
  - Giving a transcriber the topic's words cuts errors on rare words: 23.7% → 18.0%, and 60% → 37% on unseen words, in English ([arXiv 2502.11572](https://arxiv.org/pdf/2502.11572)).
  - An LLM-written prompt cut errors by 17% relative ([arXiv 2602.18966](https://arxiv.org/html/2602.18966)).
  - Our listen today gets no title, artist or dialect.
- **Learning:**
  - Wrong guesses about a word's meaning left explicit knowledge less accurate than right ones ([Elgort 2017](https://www.cambridge.org/core/product/identifier/S0261444819000375/type/journal_article)).
  - No study compares flagging uncertain items with hiding them. Flagging is our inference: a learner can then hold the word loosely.
- **More lyric datasets** (licenses not yet checked): Habibi ([paper](https://www.lancaster.ac.uk/staff/elhaj/docs/habibi.pdf)), 1milion_token_EGY_songs, `atlasia/moroccan_lyrics`, `arbml/ArzEn_MultiGenre_songs`. A dataset's license does not clear the lyrics' own rights.

## Plan
Order: what is free and protects the learner first, then measurement, then what costs or needs Adam.

| # | Work | Needs |
|---|---|---|
| 1 (#659) | **Be honest on screen.** Say that "heard by ear" words may be wrong. Give doubted words text a screen reader reads, plus a one-line key. Keep doubted words out of review cards, or mark them as unsure. | Nothing |
| 2 (#660) | **Can doubts be trusted?** On saved eval data, measure how often a doubted word is really wrong, and how many wrong words are doubted. That decides how much item 1 can lean on doubts. | Nothing (data on disk) |
| 3 (#661) | **A niche eval set:** 12–15 songs with known lyrics, in rare dialects, live recordings and small channels, chosen through LRCLIB and Tarab, run by ear. Adam's songs (#654) join it. | Adam's OK: about $1.50 |
| 4 (#662) | **Context in the listen:** the title, the channel and a dialect guess. Measured on set 3, with and without. | About $1 on set 3 |
| 5 (#663) | **Audio-only and Pro, A/B:** the same set, audio-only Flash, video Flash and audio-only Pro. If audio-only holds accuracy, it costs about a third. | About $2 |
| 6 | **YouTube descriptions as a hint** (#644). | Adam's key |
| 7 | **Tarab** (ADR 0063, #652). | Adam's answer |
| 8 (#664) | **The other datasets' licenses and coverage**, for ADR 0063. | Research only |

What no plan can fix: a song that no one has published and that Gemini can't hear well will stay imperfect. The goal there is honesty: the learner sees which words are unsure and doesn't drill them.
