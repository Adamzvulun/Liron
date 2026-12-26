# Release checklist, 2.0.0

What Adam looks at on the **dev site** (https://dev.waymarrk.com) before 2.0.0 goes live ([#1328](https://github.com/Adamzvulun/Liron/issues/1328)). About 35 minutes, on a phone or a computer; both if there is time. Tick a line, or write under it what is wrong: Claude fixes it, with a test, before the release. What each thing should be is in [the notes](releases/v2.0.0.md). A later X.0 rewrites this page.

## 1. The city (10 minutes)

- [ ] **The front page,** signed out. Good: the redrawn city, and nothing from the old look. Your House's picture is the new one.
- [ ] **Sign in.** Good: the redrawn gate, then the square.
- [ ] **The square.** Good: on a phone and a computer you see it from farther back than before, and every sign can be read and tapped; the bar at the bottom says your next step, and *Go* takes you there.
- [ ] **Every place on it:** the Signal Tower, the Caravanserai, the Market, the Arena, the Notice Board. Good: all in the new look, no large empty stretch, no words cut off.
- [ ] **Both halls on a phone.** Good: you see the room, and the small tags are easy to tap.
- [ ] **One lesson in each hall.** Good: the room's picture behind it, everything easy to read, and Back returns you to the hall.

## 2. Your House (8 minutes)

- [ ] **The room.** Good: larger, seen from the corner, with every piece you had.
- [ ] **Walk, sit, open the cupboard.** Good: the figure goes where you tapped, and the wardrobe opens.
- [ ] **Decorate:** move a piece, tap Done, leave and come back. Good: it stands where you put it.
- [ ] **The house and the roof on a phone.** Good: you see more of each than before, nothing at the bottom is out of reach, a finger slides the view, and a tap right after a quick slide still walks (watch for this one: our test browser missed such a tap).
- [ ] **The roof.** Good: as large as the room, and it can be decorated too.
- [ ] **The Market.** Try a ware on, and see a piece of furniture at home, then leave without buying. Good: the piece stands in a room with your own wallpaper and floor, and your gold and your look are as before.

## 3. Finding your way (5 minutes)

- [ ] **The Guidebook** (from Nour, or Settings → Help). Good: a book with pictures, and pages that are short and true.
- [ ] **Settings.** Good: six groups, “Your stories” among them (Friends shows once you have a friend or may invite one), nothing cluttered, the goal's change is at the hourglass on the square.
- [ ] **A new player's start,** if you want to see it, with a new account (ask Claude for one). Good: the first page, then, after *Look around the square first*, Nour introduces themselves.

## 4. Two accounts, and the keeper's room (10 minutes)

- [ ] **Two accounts:** Settings → *Another account*, sign in to a second one, then *Switch to* the other, there and back. Good: each keeps its own progress.
- [ ] **A visit, on two devices:** the phone as one account, the computer as the other, the two being friends. One stays in Your House, the other visits it from the Fellowship; each takes a few steps. Good: each sees the other arrive and walk.
- [ ] **The keeper's room,** with the keeper account: the key button beside the gear. Good: the four sections open, and the numbers look true.

## 5. Last line

- [ ] **Anything cluttered, messy or in the old look.** Write it here, however small:

&nbsp;

## After the release

Claude's:
- [ ] The live site serves 2.0.0, and its database has every migration in the notes' table.
- [ ] An account from before still has its progress and its room.

Adam's:
- [ ] Sign in on the live site. Good: your own level, gold and room.
- [ ] The keeper account on the live site ([#923](https://github.com/Adamzvulun/Liron/issues/923)); Claude writes out the steps then.
