# Can signal math tell how close a recording is? (2027-01-02)

**Question** (issue #1849): can Waymark judge on the device, with MFCC and dynamic time warping (no model, no download, nothing sent), how close a player's word is to the speaker's?

**Verdict: don't build it.** The rule asked that the limit passing 95% of right attempts catch at least half of those with one wrong sound, and nearly all other words. It catches **18%** and **55%**. It is about as poor for every kind of voice. A first version of this page said 14% and 45%: the measurement had a fault, now fixed, and the verdict did not change.

## Data

The [University of Kansas Corpus of Arabic Recordings](https://kuppl.ku.edu/corpus-arabic-recordings): 12 native speakers of Urban Jordanian Arabic, 6 women and 6 men, words and made-up words. The materials are acknowledged as the page asks: work supported by the National Science Foundation, Grant No. 0518969 (Allard Jongman, principal investigator). The page states **no license**, so only numbers are published here, no clips.

Each file is the sentence "ehki ___ keman merah"; the word is cut out by matching the two carrier parts against one hand-marked file per speaker. 5,668 words are kept. 49 were dropped as under 0.12 s or over 1.4 s, and 435 more as over 1.5 times or under 0.6 of what the other speakers took for that word (allowing for the speaker's pace). That test never looks at the distance being judged. It is crude: of 24 left out and looked at, about 10 were visibly faulty (a repeat, or the carrier left in).

Lingua Libre's Levantine clips were meant to be used first: Wikimedia refused the bulk download, and they hold only 1 to 7 pairs for each consonant contrast.

## Is the measurement itself at fault?

**What the first version got wrong.**

- The silence trim took its noise floor from the word cut out of the sentence, which has no silence. A quiet first sound (s, h, th) could be cut off. The floor now comes from the whole file.
- It said 2 cuts in 24 were bad. A larger check found 14 of 156 clips (9%) bad.
- It had not tried measuring a voice over more than one short word.

**Did bad cuts set the 95% limit?** Only in part. On the first version's cuts, 40 right attempts over the limit and 40 under it were drawn at random, and their 156 clips judged on spectrograms without knowing which was which. A bad cut was in **10 of the 40 over** and **4 of the 40 under**. Only 5.5% of right attempts were over, so three in four of those had two sound clips, and dropping every bad pair would have moved that share only to about 4.6%. Of the 14 bad clips, the length test now leaves out 5 and the new trim mends 1; **8 are still cut wrong** (about 5% of clips), mostly a first s lost where the carrier match ends inside it. The two groups are small.

**A control that leans on no limit.** A held-out speaker's word is compared with 20 words, the right one among them, all from one other speaker. The right one is nearest **62%** of the time (chance 5%; 44% to 84% by speaker). The features and the warping do carry the word; they do not carry it well enough. The equal error rate (as many wrong either way) is **16%** for right against another word and **37%** against one wrong sound, where a coin gives 50%. No limit can pass 95% of right attempts and catch half of the wrong sounds: even at the even balance, 37% of each go wrong.

## Result

The player is a speaker the limit was not set on, with half the words also held out; each speaker in turn. The variant and the limit are chosen on the rest. 9,824 comparisons were drawn. Brackets are 95% intervals, resampled by speaker and word. "was" is the first version.

| One reference | right passed | one sound wrong caught | another word caught | another, like length |
|---|---|---|---|---|
| all | 94% [92–96], was 95% | 18% [15–20], was 14% | 55% [51–58], was 45% | 62% [58–67], was 53% |
| women as the player | 94%, was 95% | 18%, was 14% | 54%, was 46% | 62%, was 54% |
| men as the player | 94%, was 94% | 18%, was 13% | 55%, was 44% | 63%, was 52% |
| reference of the same sex | 96%, was 97% | 13%, was 10% | 53%, was 41% | 59%, was 49% |
| reference of the other sex | 92%, was 93% | 22%, was 17% | 56%, was 48% | 65%, was 56% |
| noise at 20 dB | 92%, was 92% | 21%, was 16% | 54%, was 44% | 60%, was 52% |
| noise at 10 dB | 86%, was 85% | 28%, was 24% | 56%, was 49% | 63%, was 52% |
| phone band | 93%, was 93% | 20%, was 16% | 56%, was 49% | 64%, was 54% |
| *extra:* three references, the best | 95%, was 95% | 23%, was 23% | 76%, was 80% | 78%, was 79% |
| *extra:* three references, the mean | 95%, was 95% | 21%, was 22% | 73%, was 78% | 78%, was 81% |

Each change tried, on the same cuts, clean, one reference. The first line is the first version's way.

| Way | right passed | wrong caught | other caught | like length | equal error, other word | equal error, one sound |
|---|---|---|---|---|---|---|
| numbers scaled by the word itself | 95% | 16% | 53% | 62% | 16% | 37% |
| shifted by the word's mean, not scaled | 95% | 15% | 63% | 65% | 15% | 38% |
| scaled by 20 of the speaker's other words | 95% | 16% | 55% | 62% | 17% | 35% |
| a cost for unlike length | 95% | 12% | 40% | 24% | 20% | 39% |
| the way most folds chose (20 words, mean and worst stretch) | 95% | 17% | 52% | 58% | 18% | 35% |

- **20 words of the speaker** is something an app could do from earlier recordings. It changes little.
- **A cost for unlike length** makes it worse, and was never chosen.
- **Not scaling each word** catches more other words, but not more wrong sounds, which the choosing weighs ten times as heavy.

| One sound wrong (480 each) | caught | was |
|---|---|---|
| ت/ط | 15% [8–22] | 14% |
| د/ض | 21% [14–29] | 14% |
| س/ص | 11% [6–16] | 10% |
| ذ/ظ | 16% [9–25] | 10% |
| ح/خ/ق among themselves | 11% [6–18] | 11% |
| other consonant (b, w, y, j and so on) | 20% [14–26] | 13% |
| short against long vowel | 14% [9–20] | 14% |
| i, a, u | 35% [28–43] | 24% |
| ح/ه, ع/ء, ق/ك | not shown: the corpus has no such pair | |

By place in the word the four emphatics are caught 17% as the first sound, 20% in the middle and 11% at the end.

**A two-step verdict** ("that was another word") does not rescue it: the limit that catches 95% of other words calls **36%** of right attempts another word (was 40%).

**Time** for one comparison in Chromium with the processor slowed 4 times: 53 ms for two 1-second takes and 168 ms for two 3-second takes, with three voice warps. Speed is not the problem.

The folds mostly chose between two ways, both with a vocal tract length warp: the mean distance scaled by the word, and the mean with the worst stretch scaled by 20 words.

## What it can't show

- **The speakers are native, not learners.** A learner's right word is likely further from the speaker's than another native's, so passing 95% would need a looser limit, and catch even less.
- The accent is Urban Jordanian, not Palestinian, and the recordings are from one lab and one microphone.
- A word one sound away stands in for a learner's mistake.
- Many of these words differ from each other very little, so "another word" is probably harder here than among Waymark's words. This does not change the wrong-sound result.
- Other features might do better than MFCC. Not tried.
- Cuts made by hand would be cleaner. The 8 bad clips found in 151 are still in, and there are surely more in the rest.

Published results for stronger methods point the same way: [Lee and Glass 2013](https://people.csail.mit.edu/jrg/2013/lee-slate13.pdf) reached a correlation of 0.49 with an expert on Levantine learners, and [Richter and Guðnason 2023](https://catir.github.io/art/richter_gudnason_2023_relative_dtw.pdf) judged about 1 word in 3 wrongly with native references only.

## Again

Download the 12 zips from the corpus page into a folder, then `node scripts/closeness-eval.ts <folder>` (about 20 minutes, 3 GB of memory).
