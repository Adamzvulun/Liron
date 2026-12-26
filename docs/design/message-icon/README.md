# The message icon (#1555)

One small speech bubble at the top right of every signed-in screen, across from the way back. It opens the message form over what the player is doing. The picture: [contact sheet](contact-sheet.webp). The CSS it was drawn with: [icon-and-form.css](icon-and-form.css).

**Why in the row and not fixed over the page:** fixed, it covered a word or a button on 60 of the 114 screens where that could be compared. In the row it covered nothing: 126 screens and states, at eleven sizes, 320 px to 1280 px, sideways and at 200% text. The cost: on a long page it scrolls away with the way back.

- **Button:** `<Button kind="plain" className="message-icon">`, 48 px wide (44 in a hall on a phone), named "Report a problem or send an idea".
- **Drawing:** `<svg viewBox="0 0 24 24" fill="none" stroke="#f6e7c4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12h-8.5L7 20.5V16H4zM8 8.3h8M8 11.9h5"/></svg>`, 26 px.
- **Places and lessons:** in `PlaceScreen`, right after `BackLink`. On their own: Settings, Guidebook, What's new, and Lost in `App.tsx`.
- **Square:** first in `Hud`'s `Tools`, as `.hud__gear`; the gear keeps its corner.
- **Halls:** last in `HallFrame`'s `.hall-frame__slot`.
- **House, roof, a friend's house:** in `CornerRoom`, top right; "Decorate" and "In this room" make room for it. `CornerDecorate`: last in `.deco__head`. The house's windows (`panels.tsx`): top right of the sheet.
- **No icon:** the first page's window, and Nour's card sideways, which hides the gear too. Short windows cover it until closed.

## The form
"What is it?" · "Your message" and its count · "Please leave out passwords and other people's private details." · "Sent with your name, where you are (**Signal Tower, chapter 1, The First Two Sounds**), the version, and your browser and window size. Nothing you typed or recorded in the lesson goes along. Only Adam, who runs Waymark, reads it." · Send, Close. After sending: "Sent. Adam will read it, and any answer appears in Settings."

## Watch for
- **Keyboard:** phones lay it over a fixed window. Set `--above` and `--below` from `visualViewport` (not while pinch-zoomed), then scroll the field into view.
- **Mounting:** once, last in `App`, outside the places: `PlaceScreen` isolates its layers, and `useDialogFocus` takes the last `aria-modal` for the top one.
- **Focus:** `useDialogFocus`'s ref goes on the dialog, not the text box.
- **Lesson keys:** Lesson, Rush, WordDrill, Recognition and SendDrill listen on `window`; typing in the form must not answer the lesson.
- **Styles:** `.settings__form` and `.settings__field` load only with Settings.
- **`place`** is cut at 60 characters in the database; the longest road title found makes 59.
- **Not checked:** a real phone and its keyboard, Safari, the crash page, live chat, a song under way.
