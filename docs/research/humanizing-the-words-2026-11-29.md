# Making the landing page read as human (2026-11-29)

Adam: "run all the page text through a humanizer, so it doesnt sound like ai (let the researcher find out how to do that effectively)". Researched by the `researcher` agent; saved by the orchestrator.

## Answer

**Don't use a humanizer tool.**
1. Edit by hand to the checklist in section 1, using the method in section 3.
2. Then have a person read the result aloud.

Anything that costs money or sends text out is Adam's to decide; see the flags at the end.

## 1. Markers of AI prose: a checklist

Wikipedia's [Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing) catalogs these. About the first 100,000 of its 250,000 characters were read. The page says no single sign proves AI use, and the word lists shift with each model generation.

- **Vocabulary:** delve, tapestry, testament, pivotal, crucial, intricate, showcasing, fostering, enduring, underscores, "stands as", "a key turning point".
  - [Kobak et al. 2025](https://arxiv.org/abs/2406.07016) studied more than 15 million PubMed abstracts. It found 379 excess style words in 2024, mostly verbs: "delves" (28 times more often than expected), "underscores", "showcasing", "crucial" and "intricate".
- **Verbs and links:**
  - "serves as", "boasts" and "features" in place of "is" or "has";
  - vague links such as "associated with";
  - vague authorities such as "experts say".
- **Structure:**
  - the rule of three by reflex;
  - "not X, but Y" and "Y rather than X", correcting a view nobody held;
  - tidy parallel lists;
  - trailing "-ing" clauses ("highlighting…");
  - broad praise in place of specifics;
  - sentences of similar length, roughly 8 to 20 words.
- **Punctuation and format:** heavy em dashes, and bold-and-bullet everywhere.
- **Tone:** promotional, generic warmth, smoothed-over neutrality.
- **Endings:** a vague upbeat close ("continues to thrive", "come and try it with me").
- **Who spots it:** [Russell et al. 2025](https://arxiv.org/abs/2501.15654).
  - Frequent ChatGPT users were strong detectors: a majority vote of five got only 1 of 300 articles wrong.
  - They beat most commercial detectors, even on "humanized" text.
  - They relied on AI vocabulary, and also on formality, originality and clarity.

## 2. Humanizer tools

- **What they do:** they paraphrase so that detectors score the text as human. The aim is evasion, not quality.
- **QuillBot:**
  - **Price:** Premium is $8.33 a month, billed annually ([quillbot.com/premium](https://quillbot.com/premium)).
  - **Free tier:** 125 words per run.
  - **How it works:** not stated.
- **StealthWriter:**
  - **Price:** 10 free runs a day; paid plans cost $20 to $400 a month ([stealthwriter.ai/pricing](https://stealthwriter.ai/pricing)).
  - **Privacy:** nothing stated.
- **Undetectable.ai:**
  - **Price:** no price or limits shown ([undetectable.ai/pricing](https://undetectable.ai/pricing)).
  - **Refund:** offered if the output is still flagged.
  - **Privacy policy:** not reachable (404).
- **Evidence on quality:** thin.
  - A [2025 ACL workshop paper](https://aclanthology.org/2025.genaidetect-1.9.pdf) tested 19 tools for evasion and for keeping the meaning. Only its search snippet was seen.
  - [An audit preprint](https://arxiv.org/pdf/2611.00359) is reported to show the tools can change facts. Not read; known from a search summary.
  - [Tom's Guide](https://tomsguide.com/ai/i-tested-popular-ai-humanizers-and-they-made-my-writing-much-worse): "made my writing much worse" (headline only).
  - Online rankings of the "best" tools are mostly vendor or affiliate posts.
- **Recommendation:** skip them. Our text is short, and every fact must survive. They can alter facts and add randomness rather than quality, and trained readers still spot their output.

## 3. The method, without a tool

Apply these rules in order to every string.

1. **Facts first.** List what the string must say, then rewrite from the list, not from the old sentence.
2. **Say the concrete thing.** Name the object (lanterns, coffee, a key) instead of a quality word. Use only details that are true of Waymark; never invent one.
3. **Cut adjectives.** Delete each one, then put back only those that change the meaning.
4. **Break symmetry.** Turn each triad into two items or one. Drop "not X, but Y". Don't start three lines the same way.
5. **Vary length.** Follow a long sentence with a very short one. Fragments are fine.
6. **One voice.** The site is warm and plain, and Adam's note is first person. No corporate lines.
7. **End on the last fact.** No slogan, no invitation line.
8. **Read it aloud.** Fix anything you wouldn't say to a friend.
9. **Keep a human quirk.** Leave one slightly odd or specific phrase per section, rather than smoothing it out.

**Testing:**
- Run the marker checklist.
- Have a second person read it cold and mark anything that feels machine-made.
- **Don't rely on detectors:**
  - [Liang et al. (Stanford, Patterns 2023)](https://arxiv.org/abs/2304.02819) tested seven detectors. They flagged 61.22% of human-written TOEFL essays by non-native writers as AI, and at least one detector flagged 97.8% of them.
  - In the same study, one self-edit prompt cut detection of AI essays from 100% to 13%.
  - [OpenAI's own classifier](https://openai.com/index/new-ai-classifier-for-indicating-ai-written-text/) caught only 26% of AI text, flagged 9% of human text, and was withdrawn on July 20, 2023.

## 4. Applied: before and after

Facts, rounded numbers, American English and curly apostrophes are all kept.

Marker codes:
- T = triad;
- NXY = "not X, but Y";
- SYM = symmetry;
- ABS = abstraction;
- GEN = generic warmth;
- END = stock ending;
- PASS = passive or vague;
- LEN = uniform length.

| Where | Before | After | Removed |
|---|---|---|---|
| Description | A small, private learning hub where every subject is a hall in a city, and your progress is a place that grows. Now in private testing, with more halls on the way. | Waymark is a small, private learning hub laid out as a city. Arabic and Morse code are open so far, and it’s in private testing. | ABS, T, GEN |
| 1 Headline | Learning, built like a city you want to come back to. | Learn things by walking around a city. | GEN |
| 1 Lead | Waymark is a small, private learning hub. Each subject is a hall you walk into, and everything you learn makes your place in the city grow. | Waymark is a small, private learning hub. Every subject has its own hall. You walk in, learn something, and your corner of the city gets a little bigger. | LEN, ABS |
| 2 Card 1 | A city, not a list of lessons. You walk the streets, step into a hall, and pick up where you left off. Your home and your rank remember you. | **You walk through it.** Go down a street, into a hall, and carry on where you stopped. Your home and your rank are still there when you get back. | NXY, T |
| 2 Card 2 | A little every day, and it sticks. A few minutes is enough. What you learned comes back just before you’d forget it, so it stays. | **A few minutes a day.** Words you’ve learned come back just before you’d forget them. | SYM |
| 2 Card 3 | Better with friends. Visit each other’s homes, take on a challenge, leave a gift at the door. | **Friends can drop in.** Visit a friend’s home and leave a gift at the door. Or challenge them. | T, SYM |
| 3 Lead | Every subject is a hall in the city. Two are open today, and more are being built. | Every subject gets its own hall. Two are open, and more are being built. | SYM |
| 3 Arabic | From the first letter to chatting with the regulars over coffee, and soon singing along to songs. Thousands of words, one courtyard. | Start with the first letter. Later you chat with the regulars over coffee, and soon you’ll sing along to songs. Thousands of words live in this courtyard. | "From X to Y", SYM |
| 3 Morse | From the first beeps to sending your own messages with a key, by ear and not by chart. | Start with the first beeps. You end up sending messages with a key. You learn it by ear, with no chart to lean on. | "From X to Y", NXY |
| 4 Heading | How a day feels | How a day goes | vague verb |
| 4 Step 1 | The city is where you left it, lanterns lit. | The city is where you left it, with the lanterns lit. | (kept the image) |
| 4 Step 2 | A handful, never a wall. | Just a handful. | NXY |
| 4 Step 3 | They come back right when you’re about to lose them. | They show up as you’re about to lose them. | SYM |
| 4 Step 4 | New rooms, new ranks, a streak to keep. | Rooms and ranks come as you go, and there’s a streak to keep. | T |
| 5 Why (placeholder) | I kept starting things… come and try it with me. | I kept starting things I wanted to learn, and I kept quietly stopping. The apps I tried felt like homework, and I ignored their reminders. So I built a city I’d want to walk back into. Each subject is a hall, and what I learn turns into something I can see. It’s made for a few people, and it gets a new hall when one is ready. If that sounds like you, there’s a form below. | T, END, LEN |
| 6 Together | Learning is better in company. Add friends, visit their homes, challenge them in the arena, and send each other gifts. | Add a friend and you can walk into their home. Challenge them in the arena. Send a gift either way. | GEN, T |
| 7 Privacy 2 | We keep your progress and your email address. Nothing is sold, and there are no ads. | We keep your progress and your email address. We sell nothing and run no ads. | PASS |
| 7 Privacy 3 | …is sent to AI services so they can answer you. | …goes to AI services so they can reply. | PASS |
| 7 Privacy 4 | This page counts visits anonymously, with no cookies. | This page counts visits without cookies and without knowing who you are. | — |
| 7 Privacy 5 | …at any time. | …whenever you like. | — |
| 8 Intro | Waymark is early, small, and shaped by the people who use it. | Waymark is early and small, and the people who use it shape it. | T, PASS |
| 8 Note | We use this only to invite you, and delete it once you’re invited, turned down, or ask us to. | We use this only to invite you. We delete it once you’re invited or turned down, or when you ask. | T |
| 9 Who | Everyone else can leave their name… | Anyone else can leave a name… | — |
| 9 Learn | For now, Arabic and Morse code. More halls are coming, and you can tell us what you’d like next. | Arabic and Morse code for now. More halls are coming, and you can tell us what you want next. | — |
| 9 Safe | It’s kept private, never sold, and yours to download or delete. | We keep it private and never sell it. You can download or delete it yourself. | T, PASS |

**Left unchanged, already plain:**
- the title;
- the buttons;
- the empty plot;
- the first privacy line;
- the form fields, consent, button and messages;
- "Is it free?" and "What do I need?";
- the footer.

**Section 5** stays a marked placeholder. Adam should rewrite it from real specifics: what he quit, which app, what he tried. No model can write a human's own note.

## Flags for Adam

- **Money:** QuillBot, StealthWriter and Undetectable.ai are all paid beyond small free tiers. None is recommended.
- **Data:** every humanizer receives the page text. No privacy terms were found for StealthWriter or Undetectable.ai.

**Not verified:**
- Undetectable.ai's price and privacy policy;
- the part of the Wikipedia page beyond about 100,000 characters;
- the audit preprint and the ACL paper, seen only as search summaries;
- the body of the Tom's Guide article.

## Sources

- Wikipedia, Signs of AI writing: https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
- Kobak et al. 2025, excess vocabulary in PubMed abstracts: https://arxiv.org/abs/2406.07016
- Russell et al. 2025, people who use ChatGPT often detect AI text: https://arxiv.org/abs/2501.15654
- Liang et al. 2023, GPT detectors are biased against non-native writers: https://arxiv.org/abs/2304.02819
- OpenAI, the AI classifier (withdrawn): https://openai.com/index/new-ai-classifier-for-indicating-ai-written-text/
- QuillBot Premium: https://quillbot.com/premium
- StealthWriter pricing: https://stealthwriter.ai/pricing
- Undetectable.ai pricing: https://undetectable.ai/pricing
- ACL GenAIDetect 2025: https://aclanthology.org/2025.genaidetect-1.9.pdf
- Humanizer audit preprint: https://arxiv.org/pdf/2611.00359
- Tom's Guide: https://tomsguide.com/ai/i-tested-popular-ai-humanizers-and-they-made-my-writing-much-worse
