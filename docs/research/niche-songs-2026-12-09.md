# Songs no one has published lyrics for (2026-12-09)

Adam asked whether the singer's corner works on niche songs that have no lyrics anywhere. **Not well enough yet.**

## Where we stand
- **With lyrics** (LRCLIB): 0.9% of words wrong (8 songs).
- **Without lyrics, heard by ear:** about 12–17% of words wrong (#642).
  - That was measured on well-known songs, with clear studio audio.
  - Niche songs are often live recordings, in rarer dialects (Maghrebi, Sudanese, Gulf), with worse sound.
  - Niche songs were first measured on 2026-12-09: see Measured, below.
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
  - Downloading a video's audio is not allowed. That rules out vocal separation (Demucs) and running our own speech model. (Adam has since decided to download anyway: see Downloading the audio, below.)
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
| 1 (#659, done) | **Be honest on screen.** Say that "heard by ear" words may be wrong. Give doubted words text a screen reader reads, plus a one-line key. Keep doubted words out of review cards, or mark them as unsure. | Nothing |
| 2 (#660, done) | **Can doubts be trusted?** On saved eval data, measure how often a doubted word is really wrong, and how many wrong words are doubted. That decides how much item 1 can lean on doubts. | Nothing (data on disk) |
| 3 (#661, done: 17 uploads of 12 songs, about $0.91) | **A niche eval set:** 12–15 songs with known lyrics, in rare dialects, live recordings and small channels, chosen through LRCLIB and Tarab, run by ear. Adam's songs (#654) join it. | Adam's OK: about $1.50 |
| 4 (#662) | **Context in the listen:** the title, the channel and a dialect guess. Measured on set 3, with and without. | About $1 on set 3 |
| 5 (#663) | **Audio-only and Pro, A/B:** the same set, audio-only Flash, video Flash and audio-only Pro. If audio-only holds accuracy, it costs about a third. | About $2 |
| 6 | **YouTube descriptions as a hint** (#644). | Adam's key |
| 7 | **Tarab** (ADR 0063, #652). | Adam's answer |
| 8 (#664, done) | **The other datasets' licenses and coverage**, for ADR 0063. | Research only |
| 9 (#665) | **Download the audio and separate the vocals**, measured on set 3. Added after Adam's decision, and ranked first among the measurements once set 3 was measured (see below). | Adam's computer |

What no plan can fix: a song that no one has published and that Gemini can't hear well will stay imperfect. The goal there is honesty: the learner sees which words are unsure and doesn't drill them.

## Downloading the audio (Adam, 2026-12-09: "do it")
Adam decided to download YouTube audio despite YouTube's Terms. ADR 0059 rules this out today, so it needs an amendment once the experiment below shows a gain. Findings:
- **Cloud machines are blocked.**
  - yt-dlp 2026.12.06 from this cloud container answers "Sign in to confirm you're not a bot", even with `--js-runtimes node`.
  - The PO-token provider's README says bot checks are "common on datacenter IPs", and a token "does not guarantee" a way past them ([bgutil](https://github.com/Brainicism/bgutil-ytdlp-pot-provider)).
  - Vercel's servers would meet the same block.
  - Cookies from a Google account work around it, but yt-dlp warns the account may be banned ([wiki](https://github.com/yt-dlp/yt-dlp/wiki/Extractors)).
  - Residential proxies cost about $1–7 a GB (vendor pages), and nothing shows them working with YouTube in 2026.
- **A home connection is the likely route.** Even so, 2026 reports show intermittent 403s at home without a PO-token provider ([#17395](https://github.com/yt-dlp/yt-dlp/issues/17395)).
- **Vocal separation:**
  - [Demucs](https://github.com/facebookresearch/demucs) (MIT, now archived) takes about 1–2 minutes a song on CPU. Too slow and too big for a Vercel function.
  - On the one benchmark with numbers ([arXiv 2506.15514](https://arxiv.org/html/2506.15514), Whisper, Jam-ALT, four European languages), separating the vocals barely moved word error: 23.02% → 22.87%. Spanish got worse.
  - No Arabic numbers exist.
- **Transcribing a file:**
  - Gemini audio costs 32 tokens a second. Files up to 20 MB go inline, larger ones through the Files API ([audio](https://aistudio.google.com/docs/audio)).
  - Gemini's pricing page lists a new Gemini 3.5 Transcribe model at about $0.003 a minute. It is untested on singing.
  - Groq's `whisper-large-v3` costs $0.111 an hour ([Groq](https://console.groq.com/docs/speech-to-text)).

**So:** the download pays off only if a measurement on our songs shows a gain. The experiment runs on Adam's computer, connected to this session through Remote Control:
1. Download the niche set's audio (#661).
2. Separate the vocals.
3. Transcribe the full mix and the vocals with Gemini, Gemini 3.5 Transcribe and Groq Whisper.
4. Score each against the lyrics.

The experiment is #665. Production only follows a clear gain, on a small always-on machine rather than Vercel, behind an amended ADR 0059.

## Measured: the niche set (#661, #660; 2026-12-09, about $0.91)
I picked 17 uploads of 12 songs with timed LRCLIB lyrics, from rarer dialects and older or live recordings:
- Algerian rai: Cheb Hasni, Cheikha Rimitti, Cheb Bilal.
- Moroccan: Nass El Ghiwane, Douzi.
- Iraqi: Hatem Al Iraqi, Ilham Al Madfai, including a live take of each.
- Yemeni: Abu Bakr Salem.
- Gulf: Hussain Al Jassmi, Mohammed Abdu.
- Palestinian folk: Sanaa Moussa.
- Art song: Kamilya Jubran.

LRCLIB has no Sudanese song with timed Arabic lyrics. Each upload was heard by ear (`SONG_EVAL_BY_EAR=1`), with a settle.
- **Gemini refused 9 of the 17 uploads** (403 "The caller does not have permission"). Mostly these were label and "Provided to YouTube" uploads, the usual form a niche song takes on YouTube. One more upload (the live Ilham Al Madfai) timed out. #653 now tells the player plainly, but the song stays unheard.
- **Word error on the 6 scorable uploads:** settled 19%, 22%, 40%, 49%, 52% and 62%, about **41% on average**. Well-known studio songs by ear are about 12–17% (#642). The settle barely helps here either: the first listens were 21–62%.
  - A seventh upload (Al Shaki) was left out: its LRCLIB record holds only 88 of the song's words.
  - Some error comes from repeats and ad-libs that the lyrics leave out, so these numbers are an upper bound. The gap to studio songs is still large.
- **Doubt marks (#660):**
  - Precision 58%: a doubted word is wrong a bit more than half the time.
  - Recall 22%: about four in five wrong words carry no doubt mark.
  - So "unsure words are underlined" must never read as "the others are sure". #659's warning comes first for that reason.
- **A bug found and fixed:** 2 of the 12 lyric records store Arabic as presentation forms (ﺷﻌﻠﻮﻣﻪ). Those lyrics corrected nothing, and they scored as all wrong. LRCLIB's lyrics, pasted lyrics and the scoring now pass through NFKC.

**What this changes:**
- Through the YouTube link alone, niche songs fail twice: half can't be heard at all, and the rest are about 40% wrong.
- Downloading the audio (#665) should address the first failure. Gemini's refusal seems tied to the YouTube link, so a file sent to Gemini or Whisper is expected to go through. #665 has to confirm that. It makes #665 the most valuable next measurement, ahead of prompt context (#662) and audio-only or Pro (#663). #659 (honesty) shipped first because it was free and protects the learner today.

**Limits:**
- **Small sample:** 6 scorable uploads.
- **Selection bias:** they are the uploads Gemini could hear, so about 41% probably understates the error across all niche uploads.
- **Doubts:** measured on 1,463 heard words (545 wrong, 211 doubted) from 7 uploads.
- **Scoring:** all word errors were computed after the NFKC fix (rescored offline from the saved listens).
- **References:** LRCLIB's lyrics may themselves leave out repeats.

## Measured: context, audio-only and Hydrogen (#662, #663; 2026-12-09, about $2.60)
14 uploads (6 niche, 8 well-known), one first listen each, by ear, no settle. Word error rate, lower is better:

| Arm | Niche | Well-known | Cost a song |
|---|---|---|---|
| 3.8 Flash, video (today) | 40.8% | 17.5% | about $0.03 |
| + title and channel (#662) | 40.0% | 18.4% | about $0.03 |
| 3.8 Flash, audio only | 40.6% | 25.7% | about $0.017 |
| 4 Hydrogen, video | 40.2% (48.0% → 40.2% on the 5 songs both answered) | 18.8% | about $0.074 |
| 4 Hydrogen, audio only | 2 songs; Gemini answered 429 to the rest | — | — |

- **Context (#662):** within noise. Not adopted; the code is removed.
- **Audio only:** 3.6x fewer input tokens, same on niche songs, worse on well-known ones. It drops lines on lyric videos, so the video layer reads on-screen lyrics. Not adopted.
- **Hydrogen:** about 8 points better on the niche songs both models answered, the same on well-known ones. One run of 5 songs, so a hint, not proof. It costs about 2.5x today, but 3.8 Flash doubles to the same price ($1.50 in, $7.50 out) on 2027-01-01. Its rate limit is tight: the audio-only arm got mostly 429s right after the video arm.
- **Limits:** one run each, 13–14 songs, and refusals are not fixed by any arm (the refused uploads were left out).
- **Decision (Adam left it to Claude, 2026-12-09):** Hydrogen goes first for songs heard by ear, with 3.8 Flash next; with lyrics as a hint Flash stays first, since Hydrogen is unmeasured there. It also timed lines better on the same songs: 76% within 1 s against 61%. A busy or 429 Hydrogen makes the corner's next try use Flash. Until 2027-01-01 a by-ear song costs about 4 cents more. The server logs `song: Gemini busy` on each 429 or 503. If the dev site shows many, or a song set measures worse, put Flash back first (`SONGS_GEMINI_BY_EAR_MODELS`, no deploy needed).
