# Adding a subject: the guild-hall kit

How to add a third guild to Waymark, written from the subject contract ([ADR 0019](../decisions/0019-subject-contract.md)) and from how the Signal Tower and the Caravanserai were actually built (task 4.5, #337). Follow it top to bottom. Where a step forces a change in `src/core/`, the kit has a gap; the gaps known today are listed at the end, and fixing them is part of building the third hall.

**Adam picks the subject.** Nothing here starts until he has, and nobody raises it with him: he dropped the third hall on 2026-12-25 (#337).

## 1. Decide, and write it down

- **The subject, and what "learned" means for it.** One learner goal in plain words, like "send and receive without thinking". The capstone at the end of the road will test exactly that (task 4.3).
- **Its place and guild:** the building's name on the sign, the guild's name, its color (no blue backgrounds: the night is warm), and its first chapter's story. Write it in `docs/game/` like `morse-lessons.md` and `arabic-script-lessons.md`.
- **Its sources and their licenses**, checked before anything is proposed ([CLAUDE.md](../../.claude/CLAUDE.md): research first). Free sources only. Licensed material stays private (ADR 0008, ADR 0023).
- **An ADR** for anything new in kind: a new service, a new kind of content, a new way of judging.

## 2. The folder and the registry

- Copy `src/subjects/example/` to `src/subjects/<id>/`. The id is lowercase, stable forever, and used in URLs and storage keys.
- Fill in its `SubjectInfo` (`src/core/subject.ts`): `id`, `place`, `tagline`, `teaches`, `guildColor`, `building`, `quest`, `welcome`, and later `road`, `ledger`, `skills` and `Hall`.
- A subject with a `building` gets its switch in Settings, “Your stories”, by itself, and is on for everyone (#1487). Switching it off needs contract templates (§5): the database counts a story by them. In the hall of an off story, `HallFrame` puts “Its quests are off” and the button to follow it again in place of the next step, by itself: give the frame its `next`.
- List it in `src/subjects/index.ts`. `defineSubjects` refuses a bad or repeated id, place or building.
- **Rules the tests enforce** (`tests/boundaries.test.ts`): a subject imports nothing from another subject, `src/core/` imports no subject, only the scheduler imports ts-fsrs, and site code never imports `sources/` or `scripts/`. Shared code moves to `src/core/`. For example, the finale card's CSS moved to `core/city/finale.css` when both halls needed it.

## 3. Its saved state

- One zod schema in `<id>/progress.ts` with `.catch(...)` on every field, so old saves always parse, plus a `NEW_PROGRESS`. The platform stores it and never reads it.
- **One save per finished session** (ADR 0031): `api.saveSession({ state, xp, minutes, events, reviews, results })`. Never write the tables yourself. The database gives every reward (ADR 0029).
- Spaced repetition goes through `api.recordReview` (FSRS, ADR 0022), and skill ratings through `results` (ADR 0024, the skills listed in `skills`).

## 4. Content is data

Everything a player reads lives in `content/<id>/`, never in code. It is checked by zod schemas when loaded, and kept equal to the database by `supabase/tests/schema.test.ts`.

| File | Holds | Read by |
|---|---|---|
| `questline.json` | Chapters, milestones, intro and outro lines | the hall’s chapter story (a press on the chapter’s name), the road |
| `ranks.json` | Ranks and what each needs | `ranksFrom(pack)`, the rank-up card |
| `road.json` | Every step: chapter, kind, door, title, invite, beat | the road |
| `contracts.json` | Daily contract templates | the database (copied by a migration) |
| `finale.json` | The last trial, its screen, epilogue and missed lines | the finale |

Copy the shape of `content/morse/` or `content/arabic/`. Players' text is American English with typographic apostrophes (’) (`tests/spelling.test.ts`). A contract's text says its own numbers (`tests/trial-text.test.ts`).

## 5. The database

One migration per change, each with its own version prefix (`supabase/migrations/YYYYMMDDHHMMSS_name.sql`). Applied to dev on merge, and to live on release (ADR 0018). A subject needs:

- `insert into public.subjects (id) values ('<id>')`.
- **Event kinds** (`subject_event_kinds`): every event the subject reports, with a daily cap. Any other kind is ignored. A numbered trial `trial-N` gets its `requires` (trial N−1) by itself.
- **Contract templates** (`contract_templates`), as in `contracts.json`. Use `requires_kind` for a drill that opens late, and `tier: 1` for the master contracts after the finale (ADR 0048).
- **Rank gear and achievements:** `items` with a `rank` or `trial` milestone, and `achievements` with an `events` condition. Both are mirrored in `content/core/items.json` and `achievements.json`. Each piece of gear needs its shapes in `src/core/avatar/pieces/<gear id>.json` (modeled in `art/people/pieces/`, [art](../../art/README.md)) and its name in `looks.ts`.
- Test it with PGlite (`supabase/tests/`): `preparedDatabase()` gives the migrations on the shim (`supabase-shim.sql`).

## 6. The road

Every subject has exactly one road (docs/game/the-road.md), built in `<id>/road.ts` the way `morse/road.ts` and `arabic/road.ts` are:

- a `*_DOORS` list (its hall's doors, and `HALL_DOOR`);
- a check for every written step (`done` and `open`, and `tomorrow` for a lesson that needs a second day), and a step for every check;
- step kinds `lesson`, `visit`, `practice`, `trial`, `rank`, and one `finale` at the very end;
- a `meanwhile` that names something real for every day once the road waits or ends: reviews, then a contract, then the station of the day, with personal bests to beat (ADR 0048).

Its tests walk from the first step to the last, with one open next step at every point, then 30 days past the end, never the same station two days running (copy `road.test.ts`). The tale is regenerated with `UPDATE_TALE=1 npx vitest run tests/tale.test.ts`.

## 7. The hall

- `Hall` is the subject's screen inside its building, given its own `SubjectApi`. `?open=<door>` in the address opens a door directly (for tests). Every result screen ends with `NextStep`, so the player is never lost.
- **A new hall is drawn with the frame** (`src/core/hall/`, [ADR 0070](../decisions/0070-two-rooms-in-each-hall.md)). Both halls use it: the Signal Tower (`morse/hall/Hall.tsx`) and the Caravanserai (`arabic/hall/Courtyard.tsx`). List the rooms’ places in `SubjectInfo`’s `hallPlaces`, so their pictures are fetched as the player heads there.

```tsx
<HallFrame
  color="var(--teal)"
  room={room}
  onRoom={setRoom} // kept above the hall, so a station's way back returns to its room
  from={left} // the sign of the station just left: it takes the focus on the way back
  rank={{ name: rank.name, panel: <Standing /> }}
  rooms={[
    {
      id: 'ground',
      name: 'Ground floor',
      place: 'ground', // an entry in src/assets/places/places.json
      stations: [
        { id: 'lessons', title: 'Lessons', note: 'Lesson 11: add W', icon, next: true, onOpen },
      ],
      children: <span className="hall-spot" style={spotStyle('ground', 'lamp1')}>K</span>,
    },
    {
      id: 'lamp',
      name: 'Lamp room',
      place: 'lamp',
      stations: [
        { id: 'radio', title: 'Radio Room', note: 'Opens at step 60', icon, locked: true, onOpen },
      ],
    },
  ]}
  next={{ room: 'ground', icon, chapter: 'Chapter 2: The Upper Stair', story, storyId, line, onGo }}
/>
```

- **The pictures** are drawn by `art/` ([its README](../../art/README.md)). `places.json` names each station's point in both the wide and the tall picture, under the station's `id`. A sign hangs under that point, so leave room there.
- **An upright phone** (`PHONE` and `SHELF` in `layout.ts`, ADR 0070): the things in the tall picture are the buttons. The tall picture in `places.json` needs a `boxes` entry for each station's thing (the scripts in `art/` write them); `BY_HAND` in `layout.ts` has what is set by hand, `you` (where the player's feet stand) and `taps` where the area to tap differs from the box. A station with no box is its tag alone. Where tags don't fit, a shelf takes over.
- **Elsewhere, two layouts, one page** (`FLOW` in `layout.ts`). Most screens get the picture layout: one screen, signs over the picture. A short screen, a small window or large text gets a page that scrolls: the way back and the switch, the next step, the picture as a band, then the signs as a grid. The `stations`’ order is the reading order, and `children` must sit inside the band.
- **Signs have a fixed box** in the picture layout. `signBox(place, station, width, height)` and `onScreen(place, name, width, height)` in `layout.ts` say where things land; test that nothing overlaps at 1280 × 720 and 1366 × 657. On an upright phone there are no signs: check the tags (`tests/e2e/hall-phone.spec.ts`).
- A picture is never cut past its farthest lamp (`REACH` in `layout.ts`): a room’s own lamps must reach no farther. Where it then falls short of the screen, that edge fades into the place’s ground color.
- A title fits one line and a note two. Both show on every screen. A locked sign wears a padlock, and a press shows its note.
- The frame's bars cover the top and the bottom of the screen: `clearArea(width)` says how much. Test that every sign box and lamp is between them. The next step’s `line` is never cut, so keep it to about 80 characters; the chapter’s name takes a second line when it is long, and a press shows it with its story.
- Cut-outs (`Cutout`, `core/hall/`) go in a room’s `laid`, so that the room and the shelf’s small pictures both show them; `children` holds the rest, which only the room shows.
- Focus (#1194, `core/ui/screenFocus.ts`): each station is a `section.lesson` with an `aria-label`, and its title, where it has one, is its first `h2`. `RoadGuide` moves the focus there as it opens.
- The frame has its own way back to the square, and opens the rank's and the story's panels itself (without a `story`, the panel is the chapter's name). `story` is a function, given `true` when the chapter's opening comes late and goes above today's line. With `storyId` (`{ subject, id }`), an `id` such as `2:intro` or `2:outro` opens the story by itself, once per player and device (#1009); the parts in between get another ending, such as `2:3`, which opens `2:intro` if that was never seen (`core/hall/storySeen.ts`). The part before the colon names the chapter and must not change as content is added. For their first 400 ms a click, tap, Enter or Space on Close does nothing, against a double press; Escape works at once.
- **Places are pictures, never painted by the app** ([ADR 0071](../decisions/0071-the-city-in-pictures.md)): a script in `art/` draws them. The app still draws only people, pets and small things as SVG.
- **The finale’s picture** is drawn by a script in `art/` and listed in `places.json`, its lit part as a cut-out. The finale’s screen shows it with `FinalePicture` (`core/places/`, the cut-out’s name as `light`) and `core/city/finale.css`, and it ends on a door into the daily loop. Screenshot every screen, painted or drawn, at 320 pixels and on desktop, and look at it.

## 8. Ranks, ledger, compass

- **Ranks:** `ranks.json`, plus `<id>/ranks.ts` for the standing (what counts toward each rank). The `RankUp` card sends `rank-<id>`.
- **Ledger:** `ledger` in `SubjectInfo`, returning rows and a trend line (docs/game/ledger.md), with a capstone line that shows the distance to the finale.
- **Admin Test tab:** the optional `testRoad` in `SubjectInfo` (#859) gives its steps, a serialized `seed(n)` and the highest `?level=` of each door. Without it, the subject is left out of the Test tab and of Unlock everything.
- **Compass:** `road` in `SubjectInfo`. The platform only asks for it; it never reads a road itself.

## 9. Before the PR

The usual checks ([CI](CI.md#locally)), and `tests/e2e/accessibility.spec.ts` with the new screens added to its list (`SCREENS` and `VIEWS` in `tests/e2e/screens.ts`), and each new screen given its line in the table at the bottom of that file, which the full check’s sweep reads. GitHub leaves `tests/e2e/accessibility.spec.ts` out on a pull request into `dev`, so run it yourself. Each hall gets an e2e spec for its first chapter, using `signedIn(page, …, state)` from `tests/e2e/fake-supabase.ts`.

## Known gaps: where `src/core/` still names the two halls

A third hall can't be added without touching the platform yet. These are the places, found while writing this kit (2026-11-17). Building the first new hall starts by fixing them, in one ADR, so that a fourth needs none of it:

| Where | What is fixed to two halls | The fix |
|---|---|---|
| `src/core/subject.ts` | `HALL_BUILDINGS = ['tower', 'caravanserai']` | Buildings by plot: the square's empty plots become `plot-1`, `plot-2`, and a subject claims one |
| `src/core/city/layout.ts` | `PlaceId` and `PLACE_PATHS` list the two halls by name | Derive a hall's place and path from its subject (`/<id>`) |
| `art/scene.py`, `src/assets/places/` | The square is one picture, the two halls drawn into it and the plots empty ([ADR 0071](../decisions/0071-the-city-in-pictures.md)); each building's outline, sign, path and lights are in `places.json` | Model the building in `art/`, on its plot, and redraw the square ([art/README](../../art/README.md)) |
| `src/core/city/City.tsx` | A special case for `caravanserai` (the Arabic name on its sign) | Take the sign's second line from the subject |
| `src/core/App.tsx` | `place === 'tower' \|\| place === 'caravanserai'` (no sound bed in halls) | Ask whether the place has a resident subject |

A new hall is new city art, so the fix has its own screenshots at every width, and stays inside the square's speed budgets (`tests/e2e/load-budget.spec.ts`, `city-speed.spec.ts`).
