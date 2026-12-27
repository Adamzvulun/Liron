# The city's sound and motion (task 4.6, #338)

Every sound is made in the browser with Web Audio, like the Morse tones: no audio files, nothing to license. The synthesizer is `src/core/sound/citySound.ts`. It loads on the player's first tap, so the square's startup code only carries the volumes (`sound.ts`).

## What plays

| Sound | When | What it is |
|---|---|---|
| Click | Pressing a button, link or switch in the city | A short wooden tick, falling in pitch |
| Reward | Daily goal reached, a chest opened, something bought | Two bell notes a fifth apart |
| Level up | The level-up card | A rising arpeggio to the octave |
| Step | A step on the road is done | One soft bell |
| A place's bed | While you are in it, if its slider is up | Noise shaped into water (the square and the board), a hearth (Your House) or a far-off murmur (the market), swelling slowly |

Every sound is quiet: no note above a tenth of full volume, and no bed above 5% (tested).

## Rules

- **Nothing plays before the first tap** on a page: browsers require it, and a game shouldn't make noise you didn't ask for. Tested.
- **Four sliders in Settings (#1531),** 0 to 100 in steps of 10, kept on the device (`waymark:sound`). 100% is as loud as each sound was made; nothing goes louder. The gain is today’s times (percent / 100)². A choice from the two switches that came before is carried over.

| Slider | What it moves | Starts at |
|---|---|---|
| Voices | Recordings, spoken lines, your own recording played back, songs | 100% |
| Morse (`tones` in code) | Lessons, drills, the key’s tone, the radio and its noise | 100% |
| Clicks and chimes | Presses and rewards | 100% |
| Sounds of each place | The bed in the square, house, market and board | Off: a bed is something you choose |

- **One answer to “how loud”:** `loudness(kind)` in `sound.ts`, asked by every player. Morse gets a gain at the end of its chain, only below 100%, and the key’s tone takes it in its level. A recording gets `element.volume` (`recording()`), never a trip through Web Audio for it (WebKit bug 221334). A song gets YouTube’s `setVolume`, only once the Voices slider has been moved: YouTube keeps a volume of its own.
- **iPhone** ignores a page’s volume for recordings (`:volume-locked`): a line pointing to the phone’s buttons stands in place of the Voices slider.
- **Letting go of a slider** plays a short sample at the new level: a chime, a keyed tone (short then long), or the square’s bed for a moment. Voices have none: no recording is at hand without a download. The keyed tone comes from the city’s synthesizer, so the iPhone silent switch mutes the sample though not the lessons.
- With both city sliders at Off, the square makes no audio context. Tested.
- **The halls are quiet:** no clicks or beds there, since their sounds are the lessons; the message form over a hall or a station doesn’t click either. At Off, Voices and Morse warn that lessons will be silent.
- **The silent switch on iPhone mutes the city's sounds,** as it does any app's clicks. Lessons ask to play through it (`src/core/audio.ts`); the city doesn’t.

## Recordings: one loudness

The app's own recordings (`public/audio`) and a regular's line (`api/voice.ts`) are brought to one level, `TARGET_LUFS` in `api/_loudness.ts`: the middle of the private deck's (#1661). The deck's own recordings are not changed. About a fifth of them lie more than 3 dB from its middle, so those can still stand out.

- **The target is -20 LUFS:** the middle (median -20.1) of the private deck's 4,823 recordings, measured 2026-12-27; 80% of them lie from -23.1 to -17.4. Ours ran from -21.4 to -11.0 with the middle at -14.7, 5.4 dB louder than the deck; all 335 are now from -20.75 to -19.25, peaks at most -1.9 dB.
- **The measure** is the loudest 0.4 s (BS.1770's momentary loudness), with half a second of silence added at both ends: the whole-recording average rests on too few blocks for a word of a second.
- **In the files, not by a gain at play time:** an iPhone ignores a page's volume for recordings.
- **`node scripts/level-audio.ts`** changes each MP3 frame's own volume number, in steps of 1.5 dB, so nothing is encoded again. No true peak goes above -1 dB. The voice scripts run it after making files.
- **A test holds it:** a file that isn't on `scripts/audio-levels.json`, changed since, more than 1 dB off the target or over the peak fails.

## Motion

Motion answers the player, except the square's small life below, which runs by itself and has its own switch. All of it is off when the device asks for reduced motion.

- **The walk:** tapping a building on the square makes the avatar take a few steps toward its door (40% of the way, at most 240 stage pixels, with a small bob), and the place opens 300 ms later. The dock under a panned phone square opens places at once: the avatar may be off screen.
- **The lamps:** coming back to the square after a step on a guild's road, that guild's building glows for two seconds and the "step" bell rings. The square remembers each road's step for the page only (`src/core/player/stepsDone.ts`); nothing is saved.
- **The small life (#1042):** with a mouse, the lit windows and the Signal Tower's lamp breathe and smoke rises from a chimney, slowly. Settings has **Movement on the square** (on by default, kept on the device) to stop it, shown only where it can run. A touch screen holds still, as does reduced motion, and a hidden tab pauses it.
- **Reduced motion:** no walk (the place opens at once) and no glow. The bell still rings if sounds are on.
