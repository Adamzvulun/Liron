# Can signal math tell how close a recording is? (2027-01-02)

**Question** (issue #1849): can Waymark judge on the device, with MFCC and dynamic time warping (no model, no download, nothing sent), how close a player's word is to the speaker's?

**Verdict: don't build it.** The rule asked that the limit passing 95% of right attempts catch at least half of those with one wrong sound, and nearly all other words. It catches **15%** and **56%**. It is about as poor for every kind of voice. A first version of this page said 14% and 45%, and the verdict is the same. The move comes from the new silence trim, the length test and more ways to compare, together; the trim alone was not measured. On the new cuts the first version's way catches 12% and 47%.

## Data

The [University of Kansas Corpus of Arabic Recordings](https://kuppl.ku.edu/corpus-arabic-recordings): 12 native speakers of Urban Jordanian Arabic, 6 women and 6 men, words and made-up words. The materials are acknowledged as the page asks: work supported by the National Science Foundation, Grant No. 0518969 (Allard Jongman, principal investigator). The page states **no license**, so only numbers are published here, no clips.

Each file is the sentence "ehki ___ keman merah"; the word is cut out by matching the two carrier parts against one hand-marked file per speaker. 5,668 words are kept. 49 were dropped as under 0.12 s or over 1.4 s, and 435 more as over 1.5 times or under 0.6 of what the other speakers took for that word (allowing for the speaker's pace). That test never looks at the distance being judged. It is crude: of 24 left out and looked at, about 10 were visibly faulty (a repeat, or the carrier left in).

Speaker f6 lost most to that test: 396 words are kept, about 4 in 5, where every other speaker keeps at least 7 in 8. Her hand mark was checked and is right. Of 4 of her left-out files looked at, 2 had a breath after the word, 1 the carrier's "keman" and 1 its "ki" (after a click before the sentence, which likely moved where the match looks).

Lingua Libre's Levantine clips were meant to be used first: Wikimedia refused the bulk download, and they hold only 1 to 7 pairs for each consonant contrast.

## Is the measurement itself at fault?

**What the first version got wrong.**

- The silence trim took its noise floor from the word cut out of the sentence, which has no silence. A quiet first sound (s, h, th) could be cut off. The floor now comes from the whole file.
- It said 2 cuts in 24 were bad. A larger check found 14 of 156 clips (9%) bad.
- It had not tried measuring a voice over more than one short word.
- "Another word, like length" matched the length to one speaker and compared with another.
- The random numbers repeated after about half a billion to a billion steps. No draw came near that.

**Did bad cuts set the 95% limit?** Only in part. On the first version's cuts, 40 right attempts over the limit and 40 under it were drawn at random, and their 156 clips judged on spectrograms without knowing which was which. A bad cut was in **10 of the 40 over** and **4 of the 40 under**. Only 5.5% of right attempts were over, so three in four of those had two sound clips, and dropping every bad pair would have moved that share only to about 4.6%. Of the 14 bad clips, the length test now leaves out 5 and the new trim mends 1; **8 are still cut wrong** (about 5% of clips), mostly a first s lost where the carrier match ends inside it. The two groups are small.

**A control that leans on no limit.** A held-out speaker's word is compared with 20 words, the right one among them, all from one other speaker (25 words for each of the 12). The right one is nearest **63%** of the time the first version's way (chance 5%; 36% to 80% by speaker), and **66%** the way each fold chose (48% to 84%). The features and the warping do carry the word; they do not carry it well enough. The equal error rate (as many wrong either way) of the first version's way is **17%** for right against another word and **38%** against one wrong sound, where a coin gives 50%.

**At the limit that passes 95%, no way tried catches more than 16% of wrong sounds** with one reference (36 ways), or 23% with three.

## Result

The player is a speaker the limit was not set on, with half the words also held out; each speaker in turn. The variant and the limit are chosen on the rest. 9,829 comparisons were drawn. Brackets are 95% intervals, resampled by speaker and word; the count is in parentheses. "was" is the first version, given only where it measured the same thing.

| One reference | right passed | one sound wrong caught | another word caught | another, like length |
|---|---|---|---|---|
| all | 94% [92–96] (2400), was 95% | 15% [12–17] (3840), was 14% | 56% [52–60] (2400), was 45% | 67% [63–72] (1189) |
| women as the player | 93% [90–95] (1200), was 95% | 16% [13–21] (1920), was 14% | 56% [51–63] (1200), was 46% | 69% [61–77] (598) |
| men as the player | 96% [94–98] (1200), was 94% | 14% [10–17] (1920), was 13% | 55% [49–61] (1200), was 44% | 66% [60–72] (591) |
| reference of the same sex | 97% [94–98] (1070), was 97% | 10% [7–14] (1706), was 10% | 53% [48–60] (1082), was 41% | 66% [59–73] (566) |
| reference of the other sex | 92% [89–95] (1330), was 93% | 19% [16–23] (2134), was 17% | 58% [53–63] (1318), was 48% | 69% [63–76] (623) |
| noise at 20 dB | 94% [91–96] (2400) | 16% [13–19] (3840) | 49% [44–54] (2400) | 62% [55–68] (1189) |
| noise at 10 dB | 89% [85–92] (2400) | 22% [18–26] (3840) | 49% [43–56] (2400) | 61% [53–68] (1189) |
| phone band | 93% [91–96] (2400) | 17% [14–20] (3840) | 57% [53–61] (2400) | 70% [65–75] (1189) |
| *extra:* three references, the best | 95% [92–97] (2400), was 95% | 23% [20–27] (3840), was 23% | 77% [73–80] (2400), was 80% | 80% [76–84] (1189) |
| *extra:* three references, the mean | 94% [91–97] (2400), was 95% | 22% [18–26] (3840), was 22% | 78% [74–81] (2400), was 78% | 82% [78–86] (1189) |

Each change tried, on the same cuts, clean, one reference. The first line is the first version's way.

| Way | right passed | wrong caught | other caught | like length | equal error, other word | equal error, one sound |
|---|---|---|---|---|---|---|
| numbers scaled by the word itself | 95% [93–97] (2400) | 12% [10–15] (3840) | 47% [43–51] (2400) | 68% [64–73] (1189) | 17% | 38% |
| shifted by the word's mean, not scaled | 95% [92–97] (2400) | 13% [11–16] (3840) | 64% [58–69] (2400) | 70% [63–75] (1189) | 15% | 39% |
| scaled by 20 of the speaker's other words | 95% [93–96] (2400) | 15% [12–18] (3840) | 56% [52–62] (2400) | 71% [66–76] (1189) | 17% | 36% |
| a cost for unlike length | 95% [92–97] (2400) | 9% [7–11] (3840) | 36% [31–42] (2400) | 2% [1–3] (1189) | 20% | 39% |
| the way most folds chose (20 words, mean and worst stretch) | 95% [93–96] (2400) | 16% [13–19] (3840) | 53% [49–58] (2400) | 67% [62–72] (1189) | 17% | 36% |

- **20 words of the speaker** is something an app could do from earlier recordings. It changes little.
- **A cost for unlike length** makes it worse, and was never chosen.
- **Not scaling each word** catches the most other words, but fewer wrong sounds than 20 words, and the choosing weighs wrong sounds ten times as heavy.

| One sound wrong | caught | was | as the first sound | in the middle | as the last sound |
|---|---|---|---|---|---|
| ت/ط | 16% [9–24] (480) | 14% | 22% [11–34] (170) | 7% [0–19] (131) | 16% [7–28] (179) |
| د/ض | 17% [10–26] (480) | 14% | 21% [9–35] (117) | 15% [6–27] (179) | 17% [7–32] (184) |
| س/ص | 9% [5–15] (480) | 10% | 11% [4–21] (185) | 8% [0–20] (61) | 8% [2–16] (234) |
| ذ/ظ | 7% [3–12] (480) | 10% | 7% [2–12] (257) | 10% [2–24] (111) | 6% [0–20] (112) |
| ح/خ/ق among themselves | 10% [5–15] (480) | 11% | 11% [5–19] (280) | not shown | 8% [2–17] (200) |
| other consonant (b, w, y, j and so on) | 18% [12–25] (480) | 13% | 22% [12–36] (147) | 18% [9–28] (169) | 13% [6–24] (164) |
| short against long vowel | 11% [6–17] (480) | 14% | not shown | 11% [6–17] (480) | not shown |
| i, a, u | 32% [24–40] (480) | 24% | not shown | 32% [24–40] (480) | not shown |
| the four emphatics together | 12% [9–17] (1920) | 12% | 14% [9–20] (729) | 11% [6–17] (482) | 12% [8–18] (709) |
| ح/ه, ع/ء, ق/ك | not shown: the corpus has no such pair | | | | |

**A two-step verdict** ("that was another word") does not rescue it: the limit that catches 95% of other words calls **37%** [32–42] of right attempts (2400) another word (was 40%) and catches 95% [93–97] of other words (2400).

**Time** for one comparison in Chromium with the processor slowed 4 times: 53 ms for two 1-second takes and 168 ms for two 3-second takes, with three voice warps. Speed is not the problem.

All 24 folds chose a way with a vocal tract length warp and no length cost: 13 the mean with the worst stretch scaled by 20 words, 5 the mean scaled by 20 words, 6 the mean shifted by the word's own.

## What it can't show

- **The speakers are native, not learners.** A learner's right word is likely further from the speaker's than another native's, so passing 95% would need a looser limit, and catch even less.
- The accent is Urban Jordanian, not Palestinian, and the recordings are from one lab and one microphone.
- A word one sound away stands in for a learner's mistake.
- Many of these words differ from each other very little, so "another word" is probably harder here than among Waymark's words. This does not change the wrong-sound result.
- Noise and the phone band are added after the word is cut from clean audio, so the cutting is not tested in noise.
- Only one MFCC recipe was tried: no second differences, no loudness. Other features might do better.
- Cuts made by hand would be cleaner. The 8 bad clips found in 151 are still in, and there are surely more in the rest.

Published results for stronger methods point the same way: [Lee and Glass 2013](https://people.csail.mit.edu/jrg/2013/lee-slate13.pdf) reached a correlation of 0.49 with an expert on Levantine learners, and [Richter and Guðnason 2023](https://catir.github.io/art/richter_gudnason_2023_relative_dtw.pdf) judged about 1 word in 3 wrongly with native references only.

## Again

Download the 12 zips from the corpus page into a folder, then `node scripts/closeness-eval.ts <folder>` (about 20 minutes, 3 GB of memory).
