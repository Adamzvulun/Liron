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

**One city, every skill you’re after.**

Waymark is a small, private learning hub. Every subject has its own hall. You walk in, learn something, and your corner of the city gets a little bigger.

- Button: **Join the private testing**
- Quiet link, top corner: Sign in
- Under the button: *Already invited? Open the link you were sent.*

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

*(Adam's own words, 2026-11-29, with grammar fixes only. #595.)*

I wanted to learn in an efficient and practical way that would teach me the most with the least amount of effort and get me to fluency the fastest. I also wanted a place that actually rewards progress and knowledge expansion rather than mindless XP loop farming, and a way to practice not only remembering the lessons but implementing them, by simulating interactions with real people instead of doing the same futile minigames.

— Adam

## The medallions: what’s different here

Each point is true of the app; the sources are in [proposals/README.md](proposals/README.md).

- **The Arabic people actually speak.** Spoken Palestinian Arabic by native speakers, in Arabic script, with Hebrew as a bridge.
- **You talk with people, not a quiz.** The regulars at the coffee corner and the radio room reply the way real people would.
- **Morse that really sticks.** Learned the proven Koch way, by sound and at real speed. Then you key replies and chat on the radio.
  - Button under it (#701): **Hear W, for Waymark** · − −
- **Reviews at the right moment.** Each word comes back just before you’d forget it, so it stays with you.
- **Your progress is a place.** Your room fills up and your rank grows. Friends can visit, challenge you and leave gifts.
- **Rewarded for real skill.** Ranks open only for real skill, like keying Morse at 15 words a minute. No XP races, leagues or energy bars.

## The notice board: join the private testing

**Request an invitation** (the pinned form): Waymark is in early, private testing. We’ll send you an invitation when a place opens up.

- **Name**
- **Email**
- **What would you like to learn?** (optional)
- ☐ I agree that Waymark may store the details above to send me an invitation.

Button: **Request an invitation**

- **Without JavaScript, or when the form’s script doesn’t load** (in place of the form, #1231): *The form needs JavaScript. Turn it on, or reload the page.*

- **On success, and for an email already on the list:** *Thank you! You’re on the list.*
- **A name of only spaces** (under the Name field): *Type your name. Spaces alone don’t count.*
- **An address with no ending, such as `dana@example`** (under the Email field): *Finish the email address with its ending, such as name@example.com.*
- **Full for now:** *We’ve had a lot of requests. Please try again later.*
- **Any other error:** *Something went wrong. Please try again in a moment.*

**Wanted: a new hall** (a pinned note): The next hall goes on the empty lot. Tell us what you’d like to learn, and it may be the next one.

## Nour’s window: questions

*(Build note: each question is a `<details>`, closed until opened, with an “Open all” button above them. Printing opens every answer.)*

- **Is it free?** Yes. There’s nothing to pay for, and no ads.
- **Who can join?** Players can invite friends with a link. Anyone else can request an invitation, and we’ll send one when a place opens up.
- **What does “private testing” mean?** A small group uses Waymark while it’s still being built. Things will change, and your feedback shapes what comes next.
- **Do I need to know any Arabic or Morse first?** No. Arabic starts with the first letter, and Morse with the first two sounds.
- **How much time does it take?** Your daily goal starts at 15 minutes, and you can set it anywhere from 5 to 60.
- **What do I need?** A phone or a computer with a browser. Headphones help for Morse.
- **Who can see what I do?** Friends you add can see your progress, your room and which of your things they could trade for and which of theirs you have too, and when you visit together they see where you walk. A word you correct in a song is shared with all players. Your messages to the regulars, the radio room and the coach are sent to AI services so they can reply. Adam, who runs Waymark, sees your name, email, progress, settings, activity and the messages you send him, never your notes, recordings or pasted lyrics. Adam can also change your name, your daily goal and the stories you follow, give you gold or gems, and put you back at the start of a subject. Adam can block you from signing in, let you back in, and delete your account. Nothing is sold.
- **Can I take my data and leave?** Yes. In Settings you can download a file of your progress, reviews, room, notes and messages, or delete your account.
- **Who makes Waymark?** Adam, as a personal project. To suggest a new hall, use the form above.

*(Check before shipping: whether the free answer should say more about later, and whether "a personal project" is how Adam wants to put it. Both are Adam's call.)*

## Your privacy (a pinned note on the board)

Kept short at Adam's word (2026-11-29); the rest is in the questions (who sees what, taking your data).

- We use your name and email address only to send your invitation, and we delete them once you’ve been invited or your request is declined. To have them deleted sooner, reply to the invitation or email adam.zvulun@gmail.com (Adam chose this address on 2026-11-29. It’s a mailto link, on a line of its own.)
- There are no ads, your data is never sold, and visits to this page are counted without cookies.
- Who can see your activity, and how to export your data, is covered in the questions below.

## Footer

Sign in · Contact (a mailto to the same address). The link to the code was removed at Adam's word (2026-11-29).

(Credits join the footer once the repo has a credits page.)
