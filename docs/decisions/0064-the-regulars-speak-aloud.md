# 0064 — The regulars speak aloud, with Gemini's free TTS

- **Status:** Accepted (Adam, 2026-12-10: "All ok and confirmed", after listening to the five clips in [the TTS note](../research/gemini-tts-voices-2026-12.md)). Built on `dev` from #765–#768, with Adam's "Continue".
- **Date:** 2026-12-10
- **Issues:** #342 (the epic: #765 the allowance, #766 the function, #767 the button, #768 the docs); #566 is not this (see "Not covered")
- **Builds on:** [0013](0013-speech-on-free-gemini.md) (free Gemini, TTS planned), [0036](0036-ai-partner-first-slice.md) (the partner function and its terms check), [0038](0038-talking-with-the-regulars.md) (talking at the inn)

## Context
At the inn, the regulars answer in Arabic script, written live by Groq (ADR 0038). They have never spoken. #342 waited for a free Arabic voice that met the rules: free tier, hosted, no card, and said openly what is sent where. Azure's free account usually asks for a card.

On 2026-12-10 (#759) Gemini 3.8 Flash TTS, with the accent asked for in `speech_metadata.style`, read five of our Palestinian sentences with their own words. Adam listened and passed them, and said yes to sending the regulars' lines to Gemini's free tier.

Measured the same day:
- Both 3.8 TTS models take the accent in the style field.
- Each line takes about 3 s.
- Flash answered an 11th call in a day, so the free limit is at least that, per model.
- The output is a WAV of about 60–120 KB a line (24 kHz mono).

## Options
1. **Gemini's free TTS, on press** (chosen). Free and on a key we already have (`GEMINI_API_KEY`). No card. The text is the regular's own line, already written by an AI. The cost: a few free calls a day per model, shared by every player, and no listed Palestinian voice.
2. **Azure TTS** (`ar-JO`, `ar-LB` or `ar-SY` neural voices). Real Levantine voices, but a card at sign-up and a new provider. Adam passed Gemini first.
3. **No voice.** The regulars stay silent, as now.

## Decision
- **A play button on each regular's line** at the inn ("Hear it"), fetched only on press, never automatically. Once played, the line's audio is kept in the page's memory, so a replay costs nothing. Nothing is stored on a server.
- **A new function, `api/voice.ts`, in the pattern of `api/partner.ts`.** It takes:
  - the line's text, which must be Arabic only and at most 160 characters, the same rule as `cleanArabic`;
  - the regular's id, which must be a known regular.

  It answers a WAV. The text is all that goes to Google. The player's name and words never do.
- **The model chain:** `gemini-3.8-flash-tts`, then `gemini-3.8-flash-lite-tts` when the first is busy or out of quota (429 or 503). Each call has a time limit (`AbortSignal.timeout`) and `vercel.json` sets the function's `maxDuration`.
- **The style:** "spoken in a natural Palestinian Arabic (Levantine) accent, relaxed and clear, for a learner", as Adam heard it.
- **A voice per regular:** a prebuilt voice picked by the regular's gender (the `she` flag in `questline.json`) from a short list per gender. Regulars who share a gender share a voice when the list runs out. Kore is the women's first voice, since Adam heard it.
- **A daily allowance in the database:** `claim_voice_line()`, 20 lines a day per player, on its own counter. Over it, the button says kindly that the regular's voice is resting until tomorrow, and the text still works. When both models are out of free quota, it says the same thing.
- **No key, no button:** `api/services.ts` reports whether the voice is set up, and the button is hidden when it isn't.
- **Said openly:** the table's note names Google's Gemini for the regulars' voices, next to Groq for their words.
- **No voice for the Coach** (as #342 said).

## Not covered
- **#566, recordings for the phrases the deck lacks.** Those phrases are the Lingualism deck's text, which is private and licensed (ADR 0011), and no deck Arabic leaves the app (ADR 0038, point 5). Voicing them through Gemini would send it, so #566 stays parked until a licensed source exists. This corrects question 3 of the TTS note, which suggested the same ADR could cover them.
- **Pronunciation scoring (#564)** still needs Azure.

## Consequences
- The free quota is small and shared. If players often hit "resting", the answer is a paid tier or Azure, and that is Adam's call (money). The allowance and the kind message keep the text working whatever happens.
- Gemini's free tier may use the lines to improve Google's products, and humans may read them. They are the regulars' lines, but they can echo what a player said (a name, a place). Adam accepted this on 2026-12-10, and the table says it openly.
- A new provider use, not a new provider: no new key, dependency or card.

## Undoing it
Remove the button and `api/voice.ts`. The counter's table can stay, or be dropped in a later migration. Nothing else depends on it.
