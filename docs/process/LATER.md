# Later: what stays open on purpose

What stays open on purpose: things Waymark’s docs promise but haven’t built yet (task 5.2, #341). Per [CLAUDE.md](../../.claude/CLAUDE.md), this is **ordering, not cutting**: nothing here is dropped. Each item says why it waits and what would un-park it. When one un-parks, it joins [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc), and its version number follows [Releasing](DEPLOY.md#releasing).

Checked against the code on 2026-11-17; issue numbers added 2026-11-29 (all parked work is under the epic #308).

## Waiting on a decision of Adam's

| Item | Why it waits | What un-parks it |
|---|---|---|
| **Pronunciation scoring** (#564) | No free service does it ([ADR 0013](../decisions/0013-speech-on-free-gemini.md)). Azure's does. Both finales say plainly that they can't judge it. | Adam's call on Azure. |
| **More Arabic word chapters** (#565) | Answered: the source is Maknuune ([ADR 0065](../decisions/0065-more-words-from-maknuune.md)), and chapters 114–124 are live. Adult and toilet words were skipped on purpose (Adam, 2026-11-15). | Nothing: batch 2 is epic #825. |
| **Recordings for the forms to a woman** (#566) | No free, licensed source could be verified ([research](../research/phrase-audio-sources.md)). Our own four phrases are built with a made voice (#769, [ADR 0064](../decisions/0064-the-regulars-speak-aloud.md)); eight forms to a woman with a source (how are you, name, where from, excuse me, sorry, goodbye, here you are, would you like a bag?) are our own text, voiced once (#783, #823). Still parked: see you later. | An open source for it. |
| **The third guild hall** (task 4.5, #337) | Parked by Adam on 2026-11-18: "third subject won't come soon". The subject is his choice. The guide is written: [ADDING-A-SUBJECT.md](ADDING-A-SUBJECT.md). | His pick. The build starts with that guide's "Known gaps". Don't start it before then. |
| **Songs: word-level timing, and being scored on your singing** (#563) | Out of scope for Phase 15 ([song-karaoke.md](../game/song-karaoke.md), "Singing back and being scored on it"): lines are timed, and words are estimated within a line. Scoring a player's singing needs a voice service. (Not the built *Sing back your kept lines* review.) | Adam's call on Azure (#564) for the scoring; a source of word times for the timing: Gemini's own, tried in #784, were a median 0.40 s off our line starts ([word-times-2026-12-13.md](../research/word-times-2026-12-13.md)), so it waits for forced alignment or a model that times words from the audio. |
| **Pre-rendered scenery** (#137) | Prototyped on 2026-11-09. It made the slowed phone slower, and Adam's yes depended on it helping ([the old handoff](../archive/HANDOFF.md), item 4). | Adam's report from his phone on how the square feels now. |

## Ordered after the roadmap, no decision needed

| Item | Where it was promised | Why it waits | What un-parks it |
|---|---|---|---|
| **Kill switches for songs and speech** in the admin dashboard (#862) | [ADR 0066](../decisions/0066-the-admin-dashboard.md), Adam's extras, 2026-12-13 | Adam left them out of the dashboard's first version. | Adam bringing it forward, or a spend spike. |
| **A combo bonus in the other activities** (#570; letters and word sessions have it, #787, and Instant Recognition, #822) | [economy.md](../game/economy.md) | Planned since E6. The end-of-activity screens came first, and the contracts and chests now carry the daily rhythm. | Adam wanting it after playing v3.0. |

## After release 2.0 (Adam, 2026-12-25)

| Item | What he asked | What un-parks it |
|---|---|---|
| **A picture of the whole software factory** (#1476) | One illustrated graph of the agents and the whole workflow, from Adam dropping a thought to the code being live. | 2.0 being live; then its place in the asks. |
| **The README** (#1477) | Update it. | The same. |
| **Clean up the branches** (#1477) | There are over 900. First research which ones a project like this keeps; Adam sees the list before anything is deleted. | The same. |
| **A dashboard for Adam** (#1481) | Work done, to do and in progress; what each agent does now and did before; usage as a slice of the limit and at API prices. | The same. |
| **Choose your story** (#1482) | A player picks which stories to follow, so someone who only wants Arabic isn't bothered with Morse quests and messages. | The same. |
| **Report a bug or suggest something** (#1495) | A player can report a bug, or send a suggestion, a fix or a complaint. | The five above being done. |
| **What’s new and what’s planned** (#1496) | A player sees a summary of the latest release and of what is planned. | The same. |

## Not on this list

Things that were once "later" and are now built are ticked in the [old plan](../archive/PLAN.md) and their design docs. Examples: world events, the city's sounds, the Fellowship, both finales, the long evenings, and friends learning from the deck (v1.1.0, [ADR 0050](../decisions/0050-friends-learn-from-the-deck.md)).
