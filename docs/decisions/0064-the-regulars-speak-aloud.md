# 0064 — The regulars speak aloud, with Gemini's free TTS

- **Status:** Accepted (Adam, 2026-12-10: "All ok and confirmed", after listening to the five clips in [the TTS note](../research/gemini-tts-voices-2026-12.md) and answering its three questions). Built (#765–#768); ships in v1.17.0.
- **Date:** 2026-12-10
- **Changed by [0077](0077-the-radio-on-groq-alone.md)** (2026-12-28): the radio no longer uses Gemini, and Google’s terms on who may be served are corrected there.
- **Issues:** #342, the epic: #765 the allowance, #766 the function, #767 the button, #768 the docs. #566 in part (see "The phrases the deck lacks").
- **Builds on:** [0013](0013-speech-on-free-gemini.md) (free Gemini, TTS planned), [0036](0036-ai-partner-first-slice.md) (the partner function and its terms check), [0038](0038-talking-with-the-regulars.md) (talking at the inn), [0041](0041-fair-shares-of-the-free-ai.md) (the site's ceilings)
- **Changes:** ADR 0013's "generate once and cache, never live per message", for the regulars' lines only (see Decision). ADR 0038's "never to Gemini's free tier", for the voice only.

## Context
At the inn, the regulars answer in Arabic script, written live by Groq (ADR 0038). They have never spoken. #342 waited for a free Arabic voice that met the rules: free tier, hosted, no card, and said openly what is sent where. Azure's free account usually asks for a card.

On 2026-12-10 (#759), Gemini 3.8 Flash TTS read five of our Palestinian sentences with their own words, with the accent asked for in `speech_metadata.style`. Adam listened and passed them. He also said yes to sending the regulars' lines to Gemini's free tier.

Measured the same day:
- Both 3.8 TTS models take the accent in the style field.
- A line takes about 3 s.
- Flash answered an 11th call in a day, so its free limit is at least that. Lite's limit wasn't measured.
- The output is a WAV of about 115 KB for a short line (24 kHz mono).

## Options
1. **Gemini's free TTS, on press** (chosen). Free and on a key we already have (`GEMINI_API_KEY`). No card. The cost: a few free calls a day per model, shared by every player, and no listed Palestinian voice.
2. **Azure TTS** (its `ar-JO`, `ar-LB` or `ar-SY` neural voices). Real Levantine voices, but a card at sign-up and a new provider. Adam passed Gemini first.
3. **No voice.** The regulars stay silent, as now.

## Decision
- **A "Hear it" button on each regular's line** at the inn, fetched only on press, never automatically.
  - Once played, the line's audio is kept in the page's memory, so a replay costs nothing until the page reloads.
  - It plays from a `blob:` URL, which the CSP's `media-src` already allows.
  - Nothing is stored on a server.
- **Live, not made ahead.** This changes ADR 0013's rule for these lines. The regulars' lines are written live, so there is nothing to make ahead, and the allowance and the site's ceiling below keep the live calls inside the free quota.
- **A new function, `api/voice.ts`, in the pattern of `api/partner.ts`.**
  - It takes the regular's number (as `partner.ts` names them), which must be a known regular, and the line's text, which must be Arabic only and at most 160 characters (`cleanArabic`'s rule).
  - It answers a WAV.
  - Only the text goes to Google. The player's words never go directly, but a regular's line can echo them (a place, a thing they told the table). Adam accepted this on 2026-12-10.
- **The player's name stays out.** A regular's greeting often holds the player's name in Arabic (`greeting` in `api/partner.ts`). Adam's yes covered the regulars' lines, not players' names. So, until Adam says otherwise:
  - the button is never shown on the greeting (the regular's first line of a sitting, and the story's opening line), which is asked to use the name;
  - on a later line, it is hidden when the line holds the name as the player wrote it, or any word of the greeting outside a short list of common greeting words kept with the button (the greeting is where Groq wrote the name in Arabic script, so its other words are the name's likely spellings);
  - words are compared after folding spellings (marks, alef and hamza forms, ة and ه), and inside other words, so a name glued to و, ل or ب is caught; over-hiding is the safe side;
  - when the greeting has no word outside the common list, nothing can be watched for, so the sitting has no voice at all;
  - #767 tests each of these, with a Latin name, a Hebrew one and Arabic spellings.
  - **The limit:** a later line could spell the name in Arabic differently from the greeting, or glue a name of under 3 letters (جو) to a prefix. That is rare, but not ruled out. The other side: every content word of the greeting counts as a possible name, so the button may hide often; Adam judges that on the dev site. Before friends join, ADR 0036's terms are read again.
- **The model chain:** `gemini-3.8-flash-tts`, then `gemini-3.8-flash-lite-tts` when the first is busy or out of quota (429 or 503). Each call has a time limit (`AbortSignal.timeout`), and `vercel.json` sets the function's `maxDuration`.
- **The style:** "spoken in a natural Palestinian Arabic (Levantine) accent, relaxed and clear, for a learner", as Adam heard it.
- **A voice per regular:** a prebuilt voice picked by the regular's gender (the `she` flag in `questline.json`) from a short list per gender. Regulars who share a gender share a voice when the list runs out. Kore is the women's first voice, since Adam heard it.
- **An allowance, and a ceiling for the site** (ADR 0041's pattern):
  - `claim_voice_line()` gives each player 10 voiced lines a day, on their own counter.
  - Each line also takes a share of the site's day: 11 a day across all players, kind `voice` in `site_ceiling`. That is Flash's measured free calls; Lite's limit wasn't measured, so it is a fallback on top, not counted (ADR 0041: a ceiling stays below the key's own day).
  - Over either limit, the button says kindly that the regular's voice is resting until tomorrow, and the text still works.
  - As in `partner.ts`, a call that fails after the claim keeps the claim.
- **No key, no button:** `api/services.ts` reports whether the voice is set up, and the button is hidden when it isn't.
- **Said openly:** the table's note names Google's Gemini for the regulars' voices, next to Groq for their words.
- **No voice for the Coach** (as #342 said).

## The phrases the deck lacks (#566)
- **Covered:** السلام عليكم, وعليكم السلام, صباح النور and إن شاء الله are not in the deck ([survival-phrases.md](../game/survival-phrases.md), "What the deck doesn’t have"), so they are our own text. They are fixed, so they follow ADR 0013's own rule: made once by a script, kept as files, and never fetched live. Adam's "All ok" answered the TTS note's question 3, which said the same ADR could cover them. They are built (#769). Google's terms (effective 2026-03-23) put no limit on keeping or serving the output, and Adam passed ح and ع by ear on 2026-12-10 (Whisper can't judge them).
- **Not covered:** the "to a woman" forms are changed from the deck's phrases, which are private and licensed (ADR 0011), and no deck Arabic leaves the app (ADR 0038, point 5). They stay parked until a licensed source exists. Six were later written as our own text from cited open phrasebooks, not from the deck, and voiced the same way (#783, `docs/research/maknuune-2026-12.md` §4); the rest stay parked.

## Consequences
- The free quota is small and shared. If players often hit "resting", the answer is a paid tier or Azure, and that is Adam's call (money). The allowance and the kind message keep the text working whatever happens.
- Gemini's free tier may use the lines to improve Google's products, and humans may read them. Adam accepted this on 2026-12-10, and the table says it openly.
- **An accepted limit:** the server can't tell that a text was really a regular's line, since nothing is stored. A signed-in player with a changed client could have any short Arabic text voiced, up to 10 a day and inside the site's 11. Our own client only ever sends the regulars' lines.
- It uses a provider we already have, not a new one: no new key, dependency or card.

## Undoing it
Remove the button and `api/voice.ts`. The counter's table can stay, or be dropped in a later migration. Nothing else depends on it.
