# Avatar: the paper doll

The player's character (#28) and the wardrobe in Your House (#29). The look is A3's cut people ([the picture](../design/redrawn-v0/A3-people.jpg), [ADR 0071](../decisions/0071-the-city-in-pictures.md)): flat faceted shapes, the same on every screen since #1039. Adam approved the first concept on 2026-11-03 ("looks good for now, we can add more stuff later").

## Where the code lives
- [`src/core/avatar/looks.ts`](../../src/core/avatar/looks.ts): every option and gear item, as data. **Add options and items here.**
- `src/core/avatar/parts/` and `pieces/`: the shapes of the bodies and of each piece of gear, written by [`art/people/`](../../art/README.md). A new item needs its file in `pieces/`, and a test fails if it has none.
- [`src/core/avatar/figure.ts`](../../src/core/avatar/figure.ts): stacks the shapes of a look into SVG, in a 200×320 box (feet on y = 300): front, back, sitting, holding Nour's pole.
- [`src/core/avatar/shapes.ts`](../../src/core/avatar/shapes.ts): loads only the shapes someone on the screen needs, one data file each (fetched, not imported: a failed import can stay failed until the page reloads), and asks again after a failure.
- [`src/core/avatar/Avatar.tsx`](../../src/core/avatar/Avatar.tsx): the component. `view="full"` gives the whole figure (city, Your House); `view="portrait"` gives head and shoulders (HUD, cards). It keeps the old look on screen until the new one is whole.
- [`src/core/avatar/Wardrobe.tsx`](../../src/core/avatar/Wardrobe.tsx): the customizer in Your House. Closing it with a look that isn’t saved says so first, and a second press closes, and the browser’s Back is such a press (#1407); a save that fails after you have closed it is told in the room (#1398). On a low window, such as a phone on its side, only the choices scroll and Save and Undo stay in sight.
- **In the city:** `City.tsx` places the figure, with its ground shadow, at `AVATAR_SPOT` (`layout.ts`), over the square’s picture.

## Layers, back to front
Back hair, legs, torso, arms, then the head with its face, beard and hair or headscarf; from behind, the arms come before the torso. Each piece of gear is drawn over the parts it covers, in the order legs, feet, torso, back, hand, head, and turns with them. A companion stands beside the person, on the side of the empty hand.

## Options (v0)
| Part | Choices |
|---|---|
| Build | slim, average, broad |
| Skin | porcelain, sand, olive, bronze, umber, ebony |
| Face | cheerful, determined, calm, bold |
| Hair | crop, swept, curls, long, bun, shaved |
| Hair color | black, brown, auburn, blond, gray (stored as `grey`) |
| Beard | none, stubble, full |
| Headscarf (2026-11-11) | none, sand, rose, olive, indigo, black, white |

## Gear
**Slots:** head, torso, legs, feet, hand and back, and (2026-11-11) a companion (ADR 0006). An empty slot shows the plain clothes underneath: a linen shirt, trousers and shoes.

| Item | Slot | How you get it |
|---|---|---|
| Traveler's tunic | torso | starter |
| Desert wrap | head | starter |
| Courier satchel | back | starter |
| Walking staff | hand | starter |
| Signaler's headset | head | reach level 5 in the Signal Tower |
| Merchant cloak | back | keep a 7-day streak |
| Copper-toe boots | feet | finish 10 daily contracts |
| Rider's breeches | legs | pass a first-chapter trial in any guild |

**The Market's wares (#49).** No milestone gives these: they come out of chests and are sold in the Market. Prices by rarity: common 60 gold, rare 180, epic 450 (`content/core/items.json`). Adam may rename them.

| Slot | Common | Rare | Epic |
|---|---|---|---|
| Head | Red tarboosh, Straw sun hat, Embroidered kufi | Scholar's turban | |
| Torso | Embroidered vest (over the shirt), Woven shawl | Scholar's robe | Guildmaster's coat |
| Legs | Sirwal trousers | Indigo silks | Gold-stitched sirwal |
| Feet | Leather sandals | Riding boots | Gilded slippers |
| Hand | Signal flags, Map scroll | Brass signal lamp | Falconer's glove (with the falcon) |
| Back | Bedroll, Water skin | Oud | Guild banner |

The kufi, shawl, gold-stitched sirwal, gilded slippers, falconer's glove and water skin came on 2026-11-11 (migration `20261206000000_more_wares.sql`), one more for each slot.

**Companions (2026-11-11):** a pet beside you, on the side of your empty hand, so it never covers what you hold (the city and the wardrobe show it, the portraits don't; in Your House it walks on its own). They're gear in the `pet` slot, sold and found like the wares: sand cat and desert hedgehog (common), fennec fox (rare), camel calf (epic). Migration `20261207000000_companions.sql` adds the slot to the `items` check.

**Rank gear (#176, ADR 0035):** six pieces only a rank gives, never sold or found in a chest: Listener's ear-cups, Keyer's brass key, Operator's coat, Night-watch lantern, Sash of the house and Traveler's keffiyeh. See [ranks and achievements](ranks-and-achievements.md#4-rank-gear).

**Rare clothes (#1955):** the embroidered thobe and the star coat (torso), the field radio (back), the tasseled parasol and the inlaid drum (hand). They're items of kind `treasure` with a slot, so they're never in the day's wares, gifts or chests, and nothing sells them yet; the Wardrobe says so. Their prices and Market lines are in `items.json`. The parasol reaches past the figure's box: a mirror widens its view for it, and on the square it is painted apart, under every figure, name and sign, and takes no press.

**Tunic dyes (#49):** crimson, saffron, indigo, forest, and (2026-11-11) rose and charcoal, 60 gold each. They're color items, not gear: an owned dye recolors the traveler's tunic, picked under "Tunic dye" in the wardrobe. Without one the tunic stays teal.

**The locked items are earned (#48, ADR 0033).** The database gives each one when its milestone is met: the headset at level 5 in the Signal Tower, the cloak on a 7-day streak, the boots after 10 daily contracts, the breeches when a first-chapter trial is passed. Chests can also give them, and the Market sells them. Adam may rename them.

## Saved data
- The look is stored in `profiles.avatar` (jsonb). There's no migration: the column has been there since the E2 schema, and players can only update their own row.
- The shape is `{ build, skin, face, hair, hairColour, beard, scarf?, dye?, gear: { head?, torso?, legs?, feet?, hand?, back? } }`. A new player has `{}`, which reads as the default traveler: average build, sand skin, cheerful face, brown crop, tunic and satchel.
- **Reading is forgiving.** An unknown value falls back to its default. Gear that's locked or in the wrong slot is taken off, so a hand-edited row can't wear locked items.
- **Unlocks live in the database** (`owned_items`), not in the look. Reading the look takes off gear and a dye the player doesn't own.

## Ideas for later (Adam: "we can add more stuff later")
~~The companion pet~~ (built 2026-11-11: see Companions above; more pets can follow), and still more items per slot (six came on 2026-11-11, one per slot, with two dyes: see the Market's wares above). ~~A headscarf as a look option~~ **built (2026-11-11):** a "Headscarf" choice in the wardrobe, open to everyone from the start like hair and beard: none, or a cloth in sand, rose, olive, indigo, black or white (`SCARVES` in `looks.ts`, `look.scarf`). It covers the hair and ears and falls to the shoulders, with a small pin; head gear is worn over it.
