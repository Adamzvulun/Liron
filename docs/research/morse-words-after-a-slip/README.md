# Counting words after a slip (#1556)

**Status:** waits for Adam's word (the question is in #1541). A sketch with simulated hands; no person has keyed it.

**The fault.** Once a letter is wrong, `readAsked` guesses from the pauses where a word ended. Where words stand only a little further apart than letters, one slip then often costs two words. Two repairs of that guess failed.

**The way sketched.** Pauses never decide a word. When the line is done, the letters read are shared out, in order, over the words on the screen so that as many words as possible are right; a word is right only if its share is exactly that word (`share` in [sketch.ts](sketch.ts), a dozen lines). While keying, spaces come from the line. The space rules after a slip (`wordPause` and what hangs on it) go.

**Still open for the build.** The text shown after Done should be spaced by the same sharing out, so what a player reads agrees with the count. `keyedRight` (radio room, Far Station) and the finale read the text too: they must get the same.

**Numbers.** 1,500 lines of five words a row, one slip past the first two letters; `l4 w6` means 4 dits between letters and 6 between words; "human" adds 15% unevenness and pauses to think. Percent of lines that lost one word, and two or more.

```
l3 w7 even  none     words lost 1 / 2+ %:  dev   0.0   0.0 | #1561   0.0   0.0 | shared out   0.0   0.0
l3 w7 even  missing  words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  99.1   0.9 | shared out  99.9   0.1
l3 w7 even  wrong    words lost 1 / 2+ %:  dev 100.0   0.0 | #1561 100.0   0.0 | shared out 100.0   0.0
l3 w7 even  doubled  words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  96.5   2.5 | shared out 100.0   0.0
l3 w7 human none     words lost 1 / 2+ %:  dev  24.5  66.1 | #1561   0.0   0.1 | shared out   0.0   0.1
l3 w7 human missing  words lost 1 / 2+ %:  dev  15.8  84.2 | #1561  95.3   4.7 | shared out  98.8   1.2
l3 w7 human wrong    words lost 1 / 2+ %:  dev  15.6  84.4 | #1561  98.5   1.5 | shared out  99.5   0.5
l3 w7 human doubled  words lost 1 / 2+ %:  dev  15.8  83.5 | #1561  89.7   2.7 | shared out  99.5   0.5
l3 w4.5 even  none     words lost 1 / 2+ %:  dev   0.0 100.0 | #1561   0.0   0.0 | shared out   0.0   0.0
l3 w4.5 even  missing  words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  51.1  48.9 | shared out  99.9   0.1
l3 w4.5 even  wrong    words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  73.4  26.6 | shared out 100.0   0.0
l3 w4.5 even  doubled  words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  72.7  27.3 | shared out 100.0   0.0
l3 w4.5 human none     words lost 1 / 2+ %:  dev   0.2  99.7 | #1561   0.0   0.1 | shared out   0.0   0.1
l3 w4.5 human missing  words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  64.4  35.6 | shared out  99.1   0.9
l3 w4.5 human wrong    words lost 1 / 2+ %:  dev   0.2  99.8 | #1561  82.7  17.3 | shared out  99.7   0.3
l3 w4.5 human doubled  words lost 1 / 2+ %:  dev   0.2  99.8 | #1561  77.7  16.9 | shared out  99.8   0.2
l4 w6 even  none     words lost 1 / 2+ %:  dev   0.0   0.0 | #1561   0.0   0.0 | shared out   0.0   0.0
l4 w6 even  missing  words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  53.1  46.9 | shared out 100.0   0.0
l4 w6 even  wrong    words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  75.5  24.5 | shared out 100.0   0.0
l4 w6 even  doubled  words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  70.3  29.7 | shared out 100.0   0.0
l4 w6 human none     words lost 1 / 2+ %:  dev  16.3  77.7 | #1561   0.0   0.0 | shared out   0.0   0.0
l4 w6 human missing  words lost 1 / 2+ %:  dev   8.4  91.6 | #1561  88.8  11.2 | shared out  99.5   0.5
l4 w6 human wrong    words lost 1 / 2+ %:  dev   8.8  91.2 | #1561  93.5   6.5 | shared out  99.9   0.1
l4 w6 human doubled  words lost 1 / 2+ %:  dev  10.7  89.0 | #1561  86.3   6.7 | shared out  99.8   0.2
l5 w7 even  none     words lost 1 / 2+ %:  dev   0.0 100.0 | #1561   0.0   0.0 | shared out   0.0   0.0
l5 w7 even  missing  words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  52.3  47.7 | shared out 100.0   0.0
l5 w7 even  wrong    words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  78.7  21.3 | shared out 100.0   0.0
l5 w7 even  doubled  words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  69.5  30.5 | shared out 100.0   0.0
l5 w7 human none     words lost 1 / 2+ %:  dev   0.3  99.5 | #1561   0.2   0.1 | shared out   0.2   0.1
l5 w7 human missing  words lost 1 / 2+ %:  dev   0.0 100.0 | #1561  82.1  17.9 | shared out  99.5   0.5
l5 w7 human wrong    words lost 1 / 2+ %:  dev   0.3  99.7 | #1561  93.7   6.3 | shared out  99.5   0.5
l5 w7 human doubled  words lost 1 / 2+ %:  dev   0.2  99.8 | #1561  84.1   8.6 | shared out  99.7   0.3
l8 w14 even  none     words lost 1 / 2+ %:  dev   0.0   0.0 | #1561   0.0   0.0 | shared out   0.0   0.0
l8 w14 even  missing  words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  98.6   1.4 | shared out 100.0   0.0
l8 w14 even  wrong    words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  99.8   0.2 | shared out 100.0   0.0
l8 w14 even  doubled  words lost 1 / 2+ %:  dev 100.0   0.0 | #1561  55.3   0.5 | shared out 100.0   0.0
l8 w14 human none     words lost 1 / 2+ %:  dev   9.5  75.1 | #1561   1.1   0.8 | shared out   1.3   0.5
l8 w14 human missing  words lost 1 / 2+ %:  dev  17.3  82.7 | #1561  94.5   5.5 | shared out  97.9   2.1
l8 w14 human wrong    words lost 1 / 2+ %:  dev  18.1  81.9 | #1561  97.3   2.7 | shared out  98.5   1.5
l8 w14 human doubled  words lost 1 / 2+ %:  dev  17.1  82.6 | #1561  57.6   2.1 | shared out  98.5   1.5
```
