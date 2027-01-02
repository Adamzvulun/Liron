# The home: a room you walk in, decorate and invite friends into

**Status:** planned (Phase 7, v1.4). Adam asked for it on 2026-11-22: "an actual home that you can design and walk and interact in. That'll be better also for the visit feature that's already in." Research: [walkable-home.md](../research/walkable-home.md). Decision: [ADR 0055](../decisions/0055-a-walkable-home-drawn-in-the-page.md) (proposed).

## 1. What changes, in one paragraph

Today Your House is a painted picture with panels stacked over it: the wardrobe, the ledger, the trophy wall and the Fellowship. Instead, it becomes a room your avatar stands in. You tap the floor and walk there. You tap the cupboard and the wardrobe opens. You tap the shelf and your trophies open, and the desk opens your ledger. The furniture is yours to move, swap and add to with pieces from the Market and from chests. A friend who visits walks into *your* room as themselves, sees it as you arranged it, and finds you standing in it.

## 2. Who it's for, and why

- **For the player:**
  - a place that is theirs;
  - a reason to spend gold that isn't clothing;
  - the house's four panels found where they belong in the room.
- **For visits:** today a friend's house is a card: their avatar, ranks and achievements in a column. A room says far more about a friend, and gives the visit something to do.
- **Not for:** building houses, more rooms, or live chat. Those are later phases or never (§9).

## 3. The room

- **The view.** Your house, and a friend’s, are seen from the corner ([ADR 0069](../decisions/0069-your-house-seen-from-the-corner.md)): two walls, the floor and the lamp’s light, low and warm ([ADR 0006](../decisions/0006-art-direction.md)).
- **The floor grid.** The house and the roof are **18 squares across and 13 deep**. A square is walkable, holds a piece, or is the door, on the left wall.
- **The walls** have **6 wall places**, three on each side of the window: pictures, the trophy shelf, a clock, a banner.
  - A wall piece hangs in 1 to 3 neighboring places on one wall (the shelf takes 3).
  - You use what hangs there from the first free square straight out from it, in the app and in `save_home`.
- **The starter room.** Every player starts with the bed, the cupboard (column 13), the chest, the lantern, the rug, the shelf and the picture over the bed, a **writing desk** (the ledger) and a **letterbox** (the fellowship). A room saved earlier is never rewritten.
- **The Market** shows what is for your house with this view’s own walls, floor and pieces, on your walls and floor; “See it at home” has your figure in it (#1365). The first view (one vanishing point, 12 × 5) was deleted in #1366.
- **The browser’s Back** closes what is open over your room, a friend’s or the Market (a panel, the roof’s offer, a try-on), as its own way out does; the next Back leaves the place (#1407, `src/core/ui/backStep.ts`).

### What you see

Your House (`/house`) shows your saved room as [ADR 0069](../decisions/0069-your-house-seen-from-the-corner.md) has it: the walls, the floor, the lamp's light, the figure and every piece of furniture, on the floor or on either wall, which the figure walks around (over the rugs). The walk there (#1023) is driven by distance, so a planted foot stays put (a turn, which mirrors the figure, shifts it about 9 stage pixels, or 10 on the broad build): the figure speeds up and slows down at the ends, turns at corners, and takes a new tap or arrow key from where the figure is (a held key stops it just ahead when let go). A new way turns only past both feet, up to a square on. The pet follows a square behind, hopping from square to square (only as far as it moves). Under `prefers-reduced-motion` there is no walk, and no frames run in a hidden tab. It shows 1,000 to 1,250 of the stage’s height, twice the screen’s in px: a step back on a tall screen, while a phone on its side keeps the nearer view; on the roof it steps back less where tall lines below (large text) would cover the front of the floor. An upright phone or tablet sees it from farther (ADR 0069, #1473): from the back corner to the front one between the buttons, a finger slides to the sides, and a near miss still counts. The old `?view=corner` link opens the same.

Its pieces do what §5 says (#1024): you tap a piece as it is painted, or use "In this room" (on a roof, "On the roof"), and the gold button names what you last went to use, until you walk on, and otherwise what the figure stands beside (beside two, the one you face, and a press toward one turns you). A panel or a line that is more than about two seconds' walk away comes as you set off; a seat and the lantern wait for you to get there. The figure sits on every seat, facing as the seat does; from behind there is no sitting pose, so the body comes down to the seat and the legs aren't drawn. A friend's note puts mail in the letterbox, an earned achievement puts trophies on the shelf, and the coziness line is at the bottom. While you sit, the gold button and that seat’s entry say “get up”. Friends and you share the long seats (#1387, #1694): a chair or a cushion holds one, a bench, a window seat or the long divan (along its long run) three (the middle, then one to either side, 0.9 of a square apart), the bed or the canopy bed two (the middle, then one toward the headboard, on the canopy bed toward its left post), the nearer one drawn in front, and nobody moves as another sits or gets up. One too many stands on a free square beside the seat and sits once a place is free, if their seat reached your screen while it was taken. By a bench, a window seat, the divan or the canopy bed that square is an end of the row sat on, else in front, and behind only when nothing else is free, so they aren’t hidden; by the others, the nearest. Nobody picks a square somebody stands on while another is free, and a waiting friend whose square you take walks to the next best. Your own press on a full seat walks you up to it and says it is taken; it doesn’t sit you down later. Each screen places its own, so who is in the middle, or who stands, can differ between two screens. The pet goes by the look the figure is drawn in, so it stays in sight while a new piece of the look loads (#1387). Until the room is in there is no “In this room” and no coziness line. A room that couldn’t be read shows its walls and floor with no furniture and no coziness, and “In this room” keeps the four things that open a panel, which open at once. A friend's room, and friends walking by, are there too (#1026, §17). So is the roof (#1027, §16): "Up to the roof" and "Down to your room" sit under the way back, as do the offer to open it and, in a friend's house, "Up to their roof"; you walk and sit on its 18 × 13 squares, as in the house, and it is one picture with the city around it, so a screen wider than it shows less of its height; above, the view passes the picture’s edge by what the buttons cover, and the sky goes on. A room or a roof left changed by Decorate stays so after a climb. On a short screen or with large text the coziness line is its name alone, and how many more new things the next name needs is under “In this room”; the view keeps the figure clear of the buttons. With very little height for the text’s size, the lines sit at the bottom of the screen and move up when the gold button comes; while friends’ names are there, the coziness line is heard only, and on the shortest upright screens it always is, and the names wait while the gold button shows. That is only where “In this room” is there to say it too; the line that a roof is a sample always stays written. The open list starts under the ways out and ends over the gold button where there is room for both. A friend’s house says whose it is under "In this room" on a phone or a short screen.

Decorating there (#1025, and on the roof #1027) is §6 on the 18 × 13 floor, the roof’s as the room’s, and **Done** saves it: the buttons read “Saving…” until it lands, the room takes no moves meanwhile and its other buttons and pickers show as waiting, and a save that fails keeps your changes and Decorate open (“Couldn’t save your room. Try again in a moment.”). With no answer in 10 seconds the buttons come back and the line says the room may not be saved yet (a new Decorate then starts from what was sent, never from anything older); saves are sent one after another, so an older one can’t land last, and a late answer closes Decorate only if nothing was done since. Cancel puts the room back. While a save is on its way, the room you walk in and the other room’s tray go by what was sent; if it fails they go back to the last that landed (#1441). With changes not saved, the browser’s Back and “← Back to the square” stay the first time and say so; the second time leaves them. While it is saving they say that first, and the save goes on; one that fails after you left is said when the room shows, unless the page was reloaded (#1387). A room that couldn’t be read can be walked in but not decorated, so the real one is kept; while the roof can’t be read, nothing that may stand up there is offered downstairs, and the room says so, with **Try again for the roof** to read it again, which says it is reading and, if it fails, says again that the roof couldn’t be read, also under the room’s own failure line. A roof still being read after a second is said too, and the room can be decorated by the same rule. A round with the keeper’s samples never saves them, and both rooms are read again after it. The room is drawn without the figure; each square is a diamond and a button, at least 24 px both ways; a finger or a mouse drag moves the view and never sets a piece down, and stops while some floor is still in sight; the arrows move from diamond to diamond, and a held piece moves one square with each. While a wall piece is held, the six wall places are marked, each a named button that hangs it, and the arrows step between the places it fits; the diamond at a place’s foot hangs it too. Picking a wall piece up from the tray or by keyboard brings a free place into view and focuses it; a finger or mouse that takes one off the wall leaves the view where it is. The second press of a double tap does nothing, and neither do the repeats of a held Enter on **Store** or **Put it back** (#1458). Too low for the controls and the tray to scroll apart (400% zoom), the whole side scrolls. A screen reader also hears, out of sight, whether a held piece fits where an arrow takes it, and where a piece was set down. Before a piece is held a line says to tap one, and with every wall place taken a line says so. A refused place is outlined and crossed out over every piece. Whenever the controls’ line changes, the controls scroll to it, and the tray, which scrolls by itself, keeps its place. Each hanging piece is a button of its own, so a keyboard can take it down. On the roof it is furniture only, with no wallpaper or floor to choose; each floor knows what the other holds as Done left it; and when your room can’t be read, the roof says it can’t be decorated.

- **The two walls.** The left wall runs along the 13 rows of column 0 and holds the door on row 4. The right wall runs along the 18 columns of row 0 and holds the window, between columns 5 and 8.
- **The six wall places** keep their number and their side of the window:

| Place | Before | Now |
|---|---|---|
| 0, 1, 2 | back wall, left of the window | left wall, rows 2, 1 and 0 |
| 3, 4, 5 | back wall, right of the window | right wall, columns 9, 10 and 11 |

So the lantern, the picture and the letterbox stay over the bed, and the shelf stays where it was.

## 4. Walking

- **Tap or click the floor:** the avatar walks there along the shortest path around the pieces (A* on the grid, written by us, a few dozen lines).
- **Tap a piece:** the avatar walks to the cell in front of it and the piece does its thing (§5).
- **Arrow keys or WASD:** one cell per press. Enter or Space uses the piece you face.
- **Speed and motion:** about 4 cells a second. The walk animates `transform` only. Under `prefers-reduced-motion` the avatar moves straight to the cell, with no stepping.
- **On a phone:** the view follows the figure, and held upright a finger slides it (§3).
- **The companion** (your pet) follows one cell behind.

## 5. What the pieces do

| Piece | In your room | In a friend's room |
|---|---|---|
| Cupboard | Opens the wardrobe | Says it is theirs ("Their clothes. No peeking.") |
| Shelf (wall) | Opens your trophy wall | Shows their ranks and achievements (their card) |
| Desk, or the book on it | Opens your ledger | Nothing (the ledger is private) |
| Door | Back to the square | Back to your own house |
| Letterbox by the door | Opens the Fellowship: friends, gifts, codes | Nothing |
| Chair, bench, bed | Your avatar sits there (lying on the bed is for later, #447) | Your avatar sits there |
| Lantern, lamp | Turns its light on and off | The same, for you only |
| Anything else | A one-line description | The same |

- **A panel opens over the room** as a dialog, with its focus kept inside and given back (`useDialogFocus`). Closing it leaves you standing by the piece.
- **Today's addresses still work.** `/house` opens the room. A link to the wardrobe opens the room with the wardrobe open. A piece of the look whose file can’t be loaded is said under the mirror’s buttons, with **Try again** (#1418). The room says it too, with its own **Try again**, and says when a piece is slow to load (#1694).
- **A plain list.** "In this room" (on a roof, "On the roof") lists every piece that does something, as buttons. It is for the keyboard, for screen readers, and for anyone who'd rather not walk. Using an entry walks there and opens it, so the room never has to be walked to be used. A screen reader hears sitting down and getting up, a light lit or put out, where a walk by arrow ended or what stopped it, and a friend sitting down or getting up.

## 6. Decorating

- **Decorate** (a button in the room, yours only) shows the grid and a tray of the pieces you own but haven't placed.
- **To place a piece,** tap it in the tray (or in the room), then tap a cell. A drag moves the view and never moves a piece, so nothing needs dragging ([XAG 107](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107)). On a keyboard, the arrows move the held piece and Enter sets it down.
- **A held piece** shows the cells it would cover; a refused place is outlined and crossed out.
- **A piece faces the middle of the room** and turns itself as it crosses it. A Flip button, and four facings, would need more drawings of every piece, so they wait.
- **Rules,** checked in the browser as you place and again by the database when you save:
  - A piece covers its footprint, 1×1 to 5×4 cells (a rug up to 6×3), and every cell must be free floor.
  - **Every piece that does something must stay reachable from the door,** and so must the door itself. A placement that would block the way is refused with a reason ("That would block the way to the cupboard.").
  - At most **20 floor pieces** and **6 wall pieces**. Rugs lie under everything and don't block, but they count. The wallpaper and the floor are styles, not pieces, and don't count.
  - The cupboard, the shelf, the desk and the letterbox can be moved but not stored, so the four panels always have a home.
- **Done** saves. **Cancel** puts everything back as it was. Nothing is saved piece by piece.
- **The keeper's samples** (#1216, #1249; [ADR 0066](../decisions/0066-the-admin-dashboard.md)): after "Unlock everything" the tray also has every piece they don't own, and the pickers every wallpaper and floor, marked "Sample", and the roof is open, said to be a sample. They are kept in that browser over the saved room: a save sends only the keeper's own, friends see the real rooms, and they don't count for coziness.

## 7. Furniture in the economy

- **Furniture is a new kind of item** in `content/core/items.json`: `kind: "furniture"`, with `footprint`, `place` (`floor`, `wall` or `rug`) and what it does (`does`: `sit`, `light`, `look`, or one of the four panels).
- **Bought and won the same way as gear** ([ADR 0033](../decisions/0033-inventory-chests-and-market.md)):
  - The Market's daily stock gains one furniture slot.
  - Chests can drop a piece you don't own.
  - Prices follow gear: common 60, rare 180, epic 450.
  - Every payment is the database's ([ADR 0029](../decisions/0029-database-is-the-only-writer-of-rewards.md)).
- **The first set,** painted in the house's style:
  - the 7 starter pieces;
  - 4 for the panels (the cupboard, the shelf, a desk and a letterbox);
  - about 16 more to buy or find: chairs, a bench, a table, plants, a bookcase, a clock, two pictures, a banner per guild, a stove, a cushion, a second rug, a window seat;
  - 4 wallpapers and 4 floors.
  - *Painted in 7.4 ([#439](https://github.com/Adamzvulun/Liron/issues/439)):* a chair, a bench, a table, a plant, a bookcase, a cushion, a clock and a desert picture, with all 4 wallpapers (plaster, sea-wash, rose stripe, zellige) and 4 floors (planks, terracotta, flagstone, dark oak). The other pieces and the guild banners follow in v1.4.x.
- *Built in 7.8, first part ([#443](https://github.com/Adamzvulun/Liron/issues/443)):* the 8 painted pieces are items (`kind: "furniture"` in `items.json`; their shape stays in `home.json` and the `home_pieces` table, so it is written once). Common 60: the chair, the cushion and the plant. Rare 180: the bench, the table, the clock and the desert picture. Epic 450: the bookcase. The Market sets out one a day as a fifth ware, shown in a small picture of the room, and a chest's item roll can give one. *Second part:* 4 more pieces (common: the harbor picture; rare: the stove and the kilim; epic: the window seat) and a banner for each guild, the Signalers' (given at Listener) and the Crossing's (given at Guest), never sold. *Third part:* the wallpapers and floors are items of kind `style` (`wallpaper-<style>`, `floor-<style>`; names in `home.json` as `home-style`), sold in the Market's furniture slot and found in chests: common 60 the sea-wash wallpaper and the terracotta floor, rare 180 the rose-stripe wallpaper, the flagstone and the dark oak floors, epic 450 the zellige tiles. Decorate's Wallpaper and Floor pickers list the plain room's and the ones you own; the database saves only those.
- *Grand furniture ([#1908](https://github.com/Adamzvulun/Liron/issues/1908)):* eight more pieces are items of kind `treasure`: the courtyard fountain (3 × 3, 3,000 gold), canopy bed (4 × 4, 2,500, a seat), long divan (5 × 3, 2,000, a seat), pearl cabinet (3 × 1, 1,800), lamp tree (1 × 1, 1,500, a light of its own), carved screen (3 × 1, 1,200), lemon tree (2 × 2, 1,000) and standing loom (3 × 1, 1,000). The kind keeps them out of the day’s wares, gifts and chests ([ADR 0079](../decisions/0079-spending-safely-and-chests-to-buy.md)); the database sells them every day (#1909, [economy.md](economy.md#rare-things)), though no screen shows them yet. The three that are seats or a light show their line when used, as the others do when looked at.
- **Trophies:** a rank won can be hung as a guild banner. It is a wall piece, given by the rank like rank gear, and never sold.

## 8. Visiting

- **A friend's house is still `/house/visit/<id>`,** and still only for friends ("This door is closed." for anyone else).
- **You walk in through their door as yourself.** You see their room as they arranged it, and them standing by the window: their saved look, standing still.
- **What you can do:** walk, sit, light their lamps for yourself, look at their trophy shelf. You can't move anything or open their cupboard, ledger or letters.
- **What a visit sends:** nothing yet. "Dana stopped by" in the party feed is a later slice (§9). It needs its own privacy line in FRIENDS.md.
- **What the database gives a friend:**
  - the room layout: which pieces, where, which way they face, the wallpaper and the floor;
  - the card it already gives.
  - Nothing about what they own but haven't placed.
- *Built in 7.10 ([#445](https://github.com/Adamzvulun/Liron/issues/445)), the guide:* Nour's eighth introduction points at Your House once the player owns something for the room ("You have something new for your room. In Your House, tap Decorate and set it wherever you like."). The Guidebook's "Your House" page covers walking, the four pieces, Decorate, the caps (`{floorPieces}` and `{wallPieces}`, read from `home.json`) and visits; the Market and Fellowship pages mention the room. All in `guide-words.md` for Adam's read (#413).
- *Built in 7.9 ([#444](https://github.com/Adamzvulun/Liron/issues/444)):* `FriendHouse` draws the friend's room from `home_of` (the starter room if they never decorated) with the same room as your own (`CornerRoom` since #1029), given a `host`: they stand still on the free cell nearest the window (`byTheWindow`), which you can't walk through; tapping them says they're glad you came by. The list "In this room" says "see their trophies" for the shelf, which opens their card as a panel; the cupboard, desk and letterbox only "look", with a line written for a visitor (`visit` in `home.json`, also on the bed, the bookcase and the banners, whose lines say "your"). No Decorate button, nothing saved. FRIENDS.md says what a friend sees.

## 9. Later, in order, not cut

1. **"Stopped by" in the party feed,** and a guestbook of one line per visit, friends only.
2. **Visiting together, live.** Both avatars walk in the same room, in real time, over Supabase Realtime, which the wire already uses ([walkable-home.md §4](../research/walkable-home.md#4-visiting-together-live-later)). *Built in task 9.1 (#482), §17.*
3. **Four facings** for pieces that need them.
4. **A second room** (a study or a roof), bought with gems.
5. **A coziness rating** that only ever rises, never punishing an empty room.

## 10. Requirements (EARS)

- **R1** When the player opens Your House, the room shall show their saved layout, or the starter layout if none is saved, with their avatar standing inside the door.
- **R2** When the player taps a walkable cell, the avatar shall walk the shortest path to it around the pieces. If none exists, it shall not move, and a line shall say "Can't get there."
- **R3** When the player taps a piece that does something, the avatar shall walk to the cell in front of it and then do it (§5).
- **R4** The room shall be fully usable without a pointer: arrow keys walk, Enter uses, and the list "In this room" opens any piece.
- **R5** Where `prefers-reduced-motion: reduce` is set, the avatar shall move without stepping or easing.
- **R6** When the player places a piece, the room shall refuse a placement that overlaps, leaves the floor, goes over the caps, or cuts the door off from a piece that does something, and say why.
- **R7** When the player presses Done, the layout shall be saved through one database call that checks ownership, bounds, overlaps, caps and the path again, and keeps nothing if any check fails.
- **R8** When a friend visits, the room shall show the owner's layout and their avatar, let the visitor walk and sit, and give no way to change anything.
- **R9** When someone who isn't a friend opens a visit address, the database shall return nothing, and the page shall say "This door is closed."
- **R10** On a touch screen, the room's painting and each piece shall be drawn as pictures, with no live filters, and the phone filter test shall pass.
- **R11** The house's code shall add no engine or library. The house chunk shall stay within 60 kB gzipped more than today's, and the startup budget shall not change.

## 11. Acceptance, in the browser

- **A new player:**
  - **Given** a new account, **when** it opens Your House, **then** the room is the starter room, with the avatar inside the door and four things that open something.
  - **Given** that room, **when** the player taps the cupboard, **then** the avatar walks to it and the wardrobe opens. **When** it closes, focus is back on the room.
- **Decorating:**
  - **Given** a chair bought at the Market, **when** the player places it and presses Done, **then** it is there after a reload, and on another device.
  - **Given** a layout where one more piece would wall off the shelf, **when** the player tries to set it there, **then** it is refused with the reason, and Done stays possible.
- **Visiting and safety:**
  - **Given** two friends, **when** one visits, **then** they walk in as themselves, see the other's layout, and find no Decorate button and nothing that changes it.
  - **Given** a stranger, **when** they open a visit address, **then** "This door is closed", and the database test shows they read no layout.
- **Phones and speed:** on a phone, the view follows the figure, walking by tapping works, no live filter is drawn, and the frame budget holds while walking.

## 12. What could go wrong (pre-mortem)

- **It's slow on a phone.** The room has more moving parts than the square, and the square once crashed an iPhone.
  - *Guard:* pictures on touch screens, `transform`-only motion, and the frame and filter tests extended to the room. The engine is not the fix: it costs 178 kB.
- **The furniture art takes longer than the code.** The Market's 26 wares were E10's biggest art job.
  - *Guard:* ship the starter set and 8 pieces first (7.4), then more in v1.4.x.
- **Walking to the cupboard is slower than a panel was.**
  - *Guard:* tapping a piece opens it as the walk starts, if the walk is more than 2 seconds. The list opens anything at once.
- **Players wall themselves in.**
  - *Guard:* the path rule, checked twice (R6, R7).
- **A friend's room leaks something.**
  - *Guard:* the database gives the layout only through a friends-only function, with the same three-player test as the cards (ADR 0042).

## 13. Notes at the letterbox (task 8.1, #469)

The first of §9's later items: "stopped by" and a guestbook, built as notes.

- **In a friend's room,** the letterbox says "leave a note". It opens the set: five of our own Arabic sentences (the tea is very hot, the house is clean, the weather's nice, see you tonight, okay bye), three Morse sign-offs the Codebook teaches (73, CUL, TNX) and two plain lines. Each Arabic note shows its script, its reading and its meaning, so a note is a little practice too.
- **One a day per friend.** Picking again the same day replaces the note. The letterbox says which note you left today.
- **No free text.** A note is a code from `content/core/home.json`, like the feed's rows (ADR 0043), so nothing anyone writes reaches a friend's screen. `home_note_ids()` in the database keeps the same list, and a test holds them equal. The Arabic notes are tested word for word against `own-sentences.json`, and the Morse ones against the Codebook.
- **Your letterbox** opens the Fellowship as before, with "Notes in your letterbox" at the top: who, which note, and the day.
- **The Notice Board** says "Basma stopped by your room and left a note: …". Only you see that line.
- **Privacy:** only the host and the writer read a note. A note from someone who is no longer a friend is hidden, and notes are deleted after 60 days, like the feed. A visit that leaves no note records nothing. FRIENDS.md says so.
- **Tests:** `supabase/tests/notes.test.ts` (strangers, yourself, outside the set, one a day, who can read, the feed, unfriending, 60 days); `src/core/home/notes.test.ts`; `tests/e2e/fellowship.spec.ts` (leave, replace, remember, read, the feed line).

## 14. Coziness (task 8.2, #470)

§9's coziness rating, which only ever rises.

- **What counts:** each different piece of furniture a room has ever held, and each wallpaper and floor that isn't the room's own. The starter pieces don't count, so a new room is at 0, and moving things around adds nothing.
- **It never falls.** The database keeps the list (`homes.held`). A trigger adds what each save holds, so storing a piece or going back to plaster and planks loses nothing. An empty room is never punished.
- **Its names** are in `content/core/home.json` (`home:coziness`): Just moved in (0), Settling in (1), Lived in (3), Snug (6), Cozy (10), Warm as fresh bread (15). There are 20 things to own, so the top can be reached.
- **Where it shows:** under your room, beside Decorate, with how many more new things the next name needs. After a Done that sets out something new, the line says "Your room is cozier: …", or "a little cozier" between names. A friend's shelf says "Their room: Snug". A friend sees the count's name, never the list. fellowship.md §3 and FRIENDS.md say so.
- **Tests:** `src/core/home/cozy.test.ts`; `supabase/tests/homes.test.ts`, where the database counts every fixture layout as `heldOf` does, the count only grows, and a friend's card carries the count; `tests/e2e/home.spec.ts` and `fellowship.spec.ts`.

## 15. Four facings (task 8.3, #471)

- **What turns:** the chair four ways (facing the room, right, the wall, left) and the window seat two (facing the room or the wall). The rest look the same from any side (the bench, the cushion, the stove) or stand against a wall (the bed, the desk, the bookcase), so they don't turn. Each piece's turns are data: `turns` in `content/core/home.json`.
- **In Decorate:** holding a piece that turns shows **Turn the chair**, and R does the same. The line says which way it now faces ("The chair, facing the wall."). A turned piece keeps its turn as it moves. Facing the room again, it faces the middle as before.
- **In a layout:** `facing` was `left` or `right`, set by where a piece stands, and both mean "facing the room". They keep that meaning, so no saved room changes and nothing is rewritten. The new values are `away`, `to-left` and `to-right` (migration `20270121000000_facings.sql`; `save_home` accepts the five).
- **Drawn:** each turn is its own picture (`art/corner/pieces/`).
- **Tests:** `decorate.test.ts` (the order, keeping a turn, what turns); `corner-furniture-pictures.test.ts` (the pictures); the fixture's turned chair, which `save_home` takes (homes.test.ts); `home.spec.ts` (Turn, saved, no Turn for the chest).


## 16. The roof, a second room (task 8.4, #472)

- **What it is:** a flat roof above the house at dusk, opened once for **15 gems**. Two neighbors' walls stand at the back, with a string of little lights between them and the city's rooftops and the Signal Tower beyond a low wall. Low parapets run along both sides. You come up through a hatch at the door's cell, front left. Drawn by `art/corner/roof.py` on the house’s grid, so every piece stands and hangs there as it does indoors.
- **Why 15 gems:** gems are scarce. The 24 achievements paid 60 in all (25 and 63 since the speed ladder), and chests give one now and then. Nothing spent them before. 15 is a real goal that most players reach within a few weeks of play, not a wall.
- **Opening it:** under your room, **The roof…** says what it is, its price and how many gems you have. **Open the roof for 15 gems** is greyed out until you have enough, with how many more you need. With no answer in 10 seconds it says it may still have gone through and can be pressed again, which never pays twice; a late answer still counts. Once it's open, **Up to the roof** and **Down to your room** take the stairs. `/house#roof` opens on the roof.
- **Its rules:** the same grid, caps and wall slots as the house (18 × 13; the wall places are on the two walls). Only furniture goes up: the starter pieces stay in the house, so the roof needs none of the four panels. It keeps its own lime wash and slabs; bought wallpapers and floors are for indoors. **A piece stands in one room at a time:** the tray leaves out what's in the other room, and a save that would put a piece in both is refused ("The chair is up on the roof. Store it there first.").
- **Coziness** counts both rooms together, the roof's own lime and slabs as nothing new.
- **Friends** see your roof once it's open: **Up to their roof** in their house. You stand by the low wall, as you stand by the window indoors.
- **In the database** (migration `20270122000000_roof.sql`): a row of `homes` per room (`room` is `home` or `roof`). `open_roof()` takes the gems and gives the empty roof in one transaction, once. `save_home`, `my_home` and `home_of` take the room (the house by default, so an old tab still works). `home_refusal` checks either room (since #1294 both floors there are 18 × 13), and save_home takes a per-player lock so two rooms saved at once can't both hold a piece. The roof's shape, starter and price are constants, kept equal to `content/core/home.json` by `homes.test.ts`.
- **Tests:** `layout.test.ts` and `layouts.fixture.ts` (the roof's cases, checked by both the browser and `save_home`); `homes.test.ts` (opening, the price, one room per piece, coziness, friends); `home.spec.ts` (the offer, the stairs, decorating the roof, a friend's roof); `corner-roof.spec.ts` (the same from the corner view, decorating with it); the axe suite.
- **Known:** the stairs are buttons, not a painted stair in the room.

## 17. Visiting together, live (task 9.1, #482)

The last of §9's later items, on the wire's Realtime ([ADR 0056](../decisions/0056-visiting-together-live.md), built on [ADR 0046](../decisions/0046-the-wire.md)).

- **What a player sees:** in a friend's house, when the friend is home too, they walk, sit and climb where they really are, instead of standing by the window. A line under the room says "Basma is home.", or "Basma is home, up on the roof." when they're in the other room; with no way up after them, it says only that they're home (#1283). At home, a friend who comes by walks in your room, and a line says "Basma is here." (or "Basma is up on your roof."). Tapping a friend makes them wave. A friend who is home blocks nobody's way, and one on your square stands on a whole free square beside yours, on the side your pet leaves free; two friends on one square do the same between them. A screen reader hears who comes, who changes floor and who has left, each once: someone gone for under 8 seconds hasn’t left (#1332).
- **A friend who isn't home** stands by the window, as before, and is in the way there (not of someone already standing on that square).
- **How:** a private channel per friendship, `visit:<low id>:<high id>`. Only the two friends may join (`may_use_wire` takes the new name, migration `20270123000000_visiting_live.sql`). A guest opens the line to their host. At home, your house opens one to each friend (at most 40), so whoever comes by is seen.
- **What goes over it:** whose house you're in, which room, the cell, who sent it (#1270), when you last did something in that tab (#1303, ADR 0056) and the seat: the seat’s own square (`q`) and the way faced (`f`) (ADR 0069). It walks a sitting friend to a square their seat is used from. You say it once as each line opens (and again 3 seconds later), then every 5 seconds and on every step only to a friend in the same house, and "bye" when you leave; a house nobody visits sends nothing more (but with several tabs, one that starts speaking again says "here" once). Silence for 16 seconds means they've gone. With several tabs open you're in one place for each friend, the tab you last did something in; your other tabs say nothing to that friend until it is gone or you use them, except to ask "who" after a friend they still show and haven't heard for 12 seconds (ADR 0056). Visiting Basma in one tab with your own house open in another, a third friend still sees you at home. Nothing is stored, and nothing is said while you're out of a house.
- **What a friend learns:** that you're home, and where you stand, only while they're in a house too. Their browser also gets the time you last did something in the house, which isn't shown. FRIENDS.md says so.
- **Known:** two guests in one house see the host but not each other. Decorating hides everyone but the room.
- **Tests:** `liveLink.test.ts` (what is said and heard, who is in the house, the lines), `fellowship.test.ts` (who may join a `visit:` line), `visiting-live.spec.ts` (two pages over the fake Realtime, walking, sitting, the roof, leaving), `friends.test.ts`, `useFriends.test.ts` and `use.test.ts` (the seats).
