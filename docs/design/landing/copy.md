# The landing page's words

**Status:** draft 2 (2026-11-29), for Adam to edit. Draft 1 is live on `dev`. Draft 2 replaces it when the street layout is built (#573, 16.9–16.12).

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

## The street (first screen)

**Learn things by walking around a city.**

Waymark is a small, private learning hub. Every subject has its own hall. You walk in, learn something, and your corner of the city gets a little bigger.

- Button: **Join the private testing**
- Quiet link, top corner: Sign in
- Under the button: *Have an invite? Open the link you were sent.*
- Nour, by the lamp post: *“Lost? I light the lamps here. Follow them.”*

## The doorways: the halls

**Two halls are open. More are being built.**

- **The Caravanserai: Arabic.** Start with the first letter. Later you chat with the regulars over coffee, and soon you’ll sing along to songs. Thousands of words live in this courtyard.
- **The Signal Tower: Morse code.** Start with the first beeps. You end up sending messages with a key. You learn it by ear.
- **The empty lot.** *The next hall goes here.* What would you like to learn? Tell us when you sign up.

## The lamplit strip: how a day goes

1. **Walk in.** The city is where you left it, with the lanterns lit.
2. **Learn a few new things.** Just a handful.
3. **Meet the old ones again.** They show up as you’re about to lose them.
4. **Watch your place grow.** Rooms and ranks come as you go, and there’s a streak to keep.

Friends can drop in, too. Add one and you can walk into their home. Challenge them in the arena. Send a gift either way.

## The door with a note: why I built this

*(Placeholder. Adam writes this himself, even if it’s three lines. Every personal claim below is Claude’s guess.)*

I kept starting things I wanted to learn, and I kept quietly stopping. The apps I tried felt like homework, and I ignored their reminders. So I built a city I’d want to walk back into. Each subject is a hall, and what I learn turns into something I can see. It’s made for a few people, and it gets a new hall when one is ready.

— Adam

## The notice board: join the private testing

Waymark is early and small, and the people who use it shape it. Leave your name and we’ll send you an invite when there’s room.

- **Name**
- **Email**
- **What would you like to learn?** (optional)
- ☐ I agree that Waymark keeps my name and email to invite me.

Beside the button: *We use this only to invite you. We delete it once you’re invited or turned down, or when you ask by replying to the invite or writing to the address in the footer.*

*(Adam to decide: which address goes in the footer for this. Until then, the note ends at “turned down”.)*

Button: **Ask to join**

- **On success, and for an email already on the list:** *Thank you! You’re on the list.*
- **Full for now:** *We’ve had a lot of requests. Please try again later.*
- **Any other error:** *Something went wrong. Please try again in a moment.*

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

## Your privacy, plainly (on the notice board, beside the form)

- Waymark is private and invite-only.
- We keep your progress and your email address. We sell nothing and run no ads. Friends you add can see your progress.
- What you say to the regulars, the radio room and the coach goes to AI services so they can reply.
- This page counts visits without cookies and without knowing who you are.
- You can download your data or delete your account whenever you like.

## Footer

Sign in · Join the private testing · The code, for the curious

(Credits join the footer once the repo has a credits page.)
