# The landing page's words

**Status:** draft 3 (2026-11-29), live on `dev` with the trail design (proposal C, [proposals/README.md](proposals/README.md)). Draft 2's words stay where the sections stayed; the street's doorways and the day strip are gone.

**Adam's rules:**
- Waymark is a **learning hub that currently has** Arabic and Morse.
- No technicalities.
- Rounded numbers.
- A short privacy section.

**How draft 2 was made:** draft 1 was rewritten with the method in [humanizing-the-words-2026-11-29.md](../../research/humanizing-the-words-2026-11-29.md). It drops the triads and the "not X, Y" slogans, varies sentence length, and ends each section on a fact. Then it was laid out as places on one street, per [landing-page-ux-2026-11-29.md](../../research/landing-page-ux-2026-11-29.md) §7.

**Before it ships:** read it aloud, and have a second person read it cold and mark anything that sounds machine-made. If this file and the page disagree, fix this file first.

## Title and link card

- **Title:** Waymark: a learning hub you walk through like a city
- **Description:** Waymark is a small, private learning hub laid out as a city. Arabic and Morse code are open so far, and it’s in private testing.

**What draft 2 drops from draft 1, and where it went:**
- The three "What Waymark is" cards: the street's promise and the day strip say the same.
- "Together": folded into the day strip.
- The FAQ's "What will I learn?": the doorways answer it.
- "How long until I get an invite?" is answered inside "Who can join?".

## The first screen

**Learn things by walking around a city.**

Waymark is a small, private learning hub. Every subject has its own hall. You walk in, learn something, and your corner of the city gets a little bigger.

- Button: **Join the private testing**
- Quiet link, top corner: Sign in
- Under the button: *Have an invite? Open the link you were sent.*

**The viewer's tabs and captions:**
- **The square.** Two halls are open. More are being built. The empty lot is where the next one goes.
- **The Caravanserai.** The Arabic hall. Start with the first letter, then chat with the regulars over coffee.
- **The Signal Tower.** The Morse hall. Learn each letter by ear, then send messages on a key.
- **Your house.** It starts bare and fills up as you learn. Friends can visit and leave a gift.

## Nour on the trail

Nour walks down the trail as you scroll and says a line beside each signboard. Clicking Nour gives the stop's second line.

| Stop | First line | Second line |
|---|---|---|
| Why I built this | I’m Nour. I light the lamps along this trail. Walk with me. | Adam built this city one hall at a time. |
| What’s different here | Try the medallions. Each one does a little something. | No energy bar here. Walk as long as you like. |
| Join the private testing | Pin your name on the board, and I’ll carry your invite. | Tell us what to build on the empty lot! |
| Questions | Ask away. I keep the lamp lit all night. | That’s the end of the trail. Thanks for walking it. |

- Typing a name in the form: *Nice to meet you, Dana!* (the first name typed).
- After the form goes through: *Pinned! See you in the city, Dana.*

## The sealed letter: why I built this

*(Claude's draft from `docs/vision.md`, shown without a draft mark at Adam's word, 2026-11-29, until he rewrites it, #595.)*

I wanted to learn the Arabic people speak around me in Israel, and Morse code by ear. I wanted both in one place, so I built one: a small city where each subject gets its own hall. It’s made for me and a few friends, and it gets a new hall when one is ready.

— Adam

## The medallions: what’s different here

Each point is true of the app; the sources are in [proposals/README.md](proposals/README.md).

- **The Arabic people actually speak.** Spoken Palestinian Arabic, recorded by native speakers, in Arabic script from day one. Hebrew helps as a bridge.
- **You talk with people, not a quiz.** The regulars at the coffee corner and the radio room answer the way a person would.
- **Morse that really sticks.** The proven Koch way: one letter at a time, at real speed, by sound. Then you key replies yourself, and the key reads your timing. You end up chatting with operators on the radio.
- **Reviews at the right moment.** Words come back just before you’d forget them, so they stick.
- **Your progress is a place.** Your room fills up and your rank grows. Friends visit, challenge you and leave a gift.
- **Rewarded for real skill.** A new rank opens only when you can really do something, like key Morse at 15 words a minute. No XP races, no leagues, no ads, and no energy bar that runs out.

## The notice board: join the private testing

**Leave your name** (the pinned form): Waymark is early and small. We’ll send you an invite when there’s room.

- **Name**
- **Email**
- **What would you like to learn?** (optional)
- ☐ I agree that Waymark keeps my name and email to invite me.

Button: **Ask to join**

- **On success, and for an email already on the list:** *Thank you! You’re on the list.*
- **Full for now:** *We’ve had a lot of requests. Please try again later.*
- **Any other error:** *Something went wrong. Please try again in a moment.*

**Wanted: a new hall** (a pinned note): The next hall goes on the empty lot. Tell us what you’d like to learn, and it may be the next one.

## Nour’s window: questions

*(Build note: each question is a `<details>`, closed until opened, with an “Open all” button above them. Printing opens every answer.)*

- **Is it free?** Yes. There’s nothing to pay for, and no ads.
- **Who can join?** Friends of players can join with an invite link. Anyone else can leave a name, and we’ll invite them when there’s room.
- **What does “private testing” mean?** A small group uses Waymark while it’s still being built. Things change, and what you tell Adam about it shapes what comes next.
- **Do I need to know any Arabic or Morse first?** No. Arabic starts with the first letter, and Morse with the first two sounds.
- **How much time does it take?** Your daily goal starts at 15 minutes, and you can set it anywhere from 5 to 60.
- **What do I need?** A phone or a computer with a browser. Headphones help for Morse.
- **Who can see what I do?** Friends you add can see your progress and your room, and when you visit together they see where you walk. A word you fix in a song is shared with every player. What you say to the regulars, the radio room and the coach goes to AI services so they can reply. Nothing is sold.
- **Can I take my data and leave?** Yes. In Settings you can download a file of your progress, reviews, room and notes, or delete your account.
- **Who makes this?** Adam, as a personal project. Ask for a new hall in the form above.

*(Check before shipping: whether the free answer should say more about later, and whether "a personal project" is how Adam wants to put it. Both are Adam's call.)*

## Your privacy, plainly (a pinned note on the board)

- We use your name and email only to invite you. We delete them once you’re invited or turned down, or when you ask by replying to the invite or writing to adam.zvulun@gmail.com. (Adam chose this address on 2026-11-29. It’s a mailto link.)
- Waymark is private and invite-only.
- We keep your progress and your email address. We sell nothing and run no ads. Friends you add can see your progress.
- What you say to the regulars, the radio room and the coach goes to AI services so they can reply.
- This page counts visits without cookies and without knowing who you are.
- You can download your data or delete your account whenever you like.

## Footer

Sign in · Contact (a mailto to the same address). The link to the code was removed at Adam's word (2026-11-29).

(Credits join the footer once the repo has a credits page.)
