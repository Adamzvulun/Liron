# Gemini's free TTS for the regulars' voices (#759)

- **Date:** 2026-12-10. Research only: nothing is built, and no ADR until Adam has listened.
- **Why:** the regulars speaking aloud (#342) is parked because no free Arabic voice met the rules, and Adam was going to look at Azure, whose free account usually asks for a card (per third parties, unverified: [speech APIs](speech-apis.md), "Account"). The phrases with no recording (#566) are parked for lack of a verified licensed source, and a voice is one way out ([LATER](../process/LATER.md)). Gemini's TTS was used in the November spike to make test audio (ADR 0013), but never checked for an accent or as a learner's voice.
- **Answer:** promising, not proven. Asked the documented way, Gemini 3.8 Flash TTS kept our Palestinian wording in 3 of 5 sentences exactly as Whisper hears it, and the other 2 differ by one word (sentence 2) and two words (sentence 5). Google lists no Palestinian or Levantine voice, so whether it *sounds* Palestinian, and whether ح and ع are said right, only Adam's ear can tell.

## What Gemini offers (its docs, read 2026-12-10)

- **Models** on our free key (`GET /v1beta/models`): `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`, `gemini-2.5-pro-preview-tts`.
- **Languages** ([speech generation](https://ai.google.dev/gemini-api/docs/speech-generation), "Supported languages"): *Standard Arabic* and *Egyptian Arabic* on both 3.8 models. No Levantine or Palestinian row.
- **Voices:** the Extended Voice Library (`GET /v1beta/voices`) holds 29 Modern Standard Arabic and 92 Egyptian Arabic voices, and none for `ar-PS`, `ar-LB`, `ar-SY` or `ar-JO` (each queried: 0).
- **How to ask for an accent:** 3.8 reads the `text` field "strictly as a verbatim transcript". Delivery, including an accent, goes in `speech_metadata.style` on the `/v1beta/interactions` endpoint (the docs' "Control speech style with metadata and tags"). The older `generateContent` call with a system instruction is refused on the lite model: "Developer instruction is not enabled for this model".
- **Output:** a WAV with a 44-byte header, 24 kHz mono.
- **Free quota:** about 10 calls a day per TTS model, as seen on 2026-11-01 ([STATUS](../process/STATUS.md), Gemini free tier). So a voice must be made once and kept, never live: the same rule as ADR 0013.
- **Data:** the free tier may use prompts and answers to improve Google's products, and humans may read them ([terms](https://ai.google.dev/gemini-api/terms), as read for [ADR 0036](../decisions/0036-ai-partner-first-slice.md) on 2026-11-10). This test sent five of our own sentences (`content/arabic/own-sentences.json`), never deck text and never a player's words. A build would send every line the regulars say. That is question 2 below.

## The samples

Five of our own sentences, each with ح or ع or both, on `gemini-3.8-flash-tts`, the prebuilt voice Kore, and the style "spoken in a natural Palestinian Arabic (Levantine) accent, relaxed and clear, for a learner". Each clip was checked by Groq's `whisper-large-v3` (`language=ar`, what our mic checks use). Whisper shows the words, not the accent. It also can't confirm ح or ع: it wrote a native ح as ه and smoothed ح/ه errors away 6 times in 6 ([ADR 0014](../decisions/0014-groq-whisper-for-speech.md)), and its spelling can lean to Standard Arabic.

| Sentence | Whisper heard | Same words? |
|---|---|---|
| أبو صاحْبي عايِش هِناك. *My friend’s father lives there.* | أبو صاحبي عايش هناك | Yes |
| عِنْدي أخو واحد. *I have one brother.* | عندي أخ واحد | No: أخ for أخو (ear check) |
| السّاعة تمانْيَة الصُّبِح. *It’s eight in the morning.* | الساعة 8 الصبح | Yes (Whisper writes the number) |
| بشْرب القهْوة مع حليب. *I drink my coffee with milk.* | بشرب القهوة مع حليب | Yes |
| بِدّك رُزّ مع اللحِم؟ *Do you want rice with the meat?* | بدك رزم على اللحم؟ | No: the dialect بدك is kept, but رز مع came out as رزم على (ear check) |

**The wrong way, also tried** (5 calls, the old preview style with the instruction in the text): the model read the instruction aloud before each sentence, and once turned بدك رز into Standard Arabic (هل تريد رز). That is why the style goes in its own field.

Calls used today: 5 wrong-way and 5 right-way on Flash TTS (likely the day's free quota), and 5 refused on the lite model.

## Questions for Adam

1. **Listen to the five clips.** They are attached as file cards to the 2026-12-10 `/away` report in the Claude Code session (open them from that message in the app); they aren't in the repo, and Claude can make them again on a new day's quota. Do they sound Palestinian, or Egyptian or Standard? Are ح and ع said right (صاحبي, عايش, الساعة, حليب, اللحم)? In clip 2, is it أخو or أخ? In clip 5, is it رز مع?
2. **The data:** a build would send each regular's lines (our own text) to Gemini's free tier once, then keep the audio. Adam's yes to the free tier in ADR 0036 covered the partner's English news, not this. OK to send these lines too?
3. **What next**, by what he hears:
   - **All pass:** Claude writes the ADR for the regulars' voices on Gemini (#342: a play button per line, made once and kept), and Azure and its card aren't needed for voices. Pronunciation *scoring* (#564) would still need Azure.
   - **Some pass** (for example the words but not ح and ع): try a designed voice described as Palestinian (below) on another day's quota, then ask again.
   - **None pass:** #342 stays parked on Azure, as now.
   - #566 (recordings for the phrases) needs a licensed source *or* a voice. If Adam accepts a made voice for those phrases, the same ADR could cover them; if not, #566 stays parked.

## Not verified

- The accent, and ح and ع (only Adam's ear can judge them).
- Today's exact free daily limit for the 3.8 TTS models. The [rate-limits page](https://ai.google.dev/gemini-api/docs/rate-limits) didn't list them when fetched; 10 a day is November's observation.
- Whether a designed voice ([Voice design](https://ai.google.dev/gemini-api/docs/voice-design)) described as Palestinian would do better. Not tried, because today's free quota is likely spent.

## Sources

- https://ai.google.dev/gemini-api/docs/speech-generation (single speaker, style metadata, supported languages, limitations), read 2026-12-10
- https://ai.google.dev/gemini-api/docs/rate-limits, fetched 2026-12-10 (no TTS rows)
- https://ai.google.dev/gemini-api/terms, as read on 2026-11-10 for ADR 0036
- `GET https://generativelanguage.googleapis.com/v1beta/models` and `/v1beta/voices` on our free key, 2026-12-10
- ADR 0013, ADR 0014, ADR 0036, [speech-apis.md](speech-apis.md) (Azure's card), LATER.md, and STATUS (the November quota note)
