# Landing page UI/UX: research and a new direction

- **Date:** 2026-11-29. Research only. Epic #573. Follows [landing-page-2026-11-29.md](landing-page-2026-11-29.md) and [ADR 0060](../decisions/0060-a-landing-page.md).
- **Trigger:** Adam's four complaints on the first build, verbatim:
  - "i dont like that the background is just plain. think outside the box about how we can replace it with something better";
  - "i dont like that the page is just one long scroll";
  - "add an actual FAQ";
  - "looks ok for first try but hints of ai slop".
- **Who wrote it:** the `researcher` agent; the orchestrator saved it. The words are in a sibling doc, [humanizing-the-words-2026-11-29.md](humanizing-the-words-2026-11-29.md).
- **Evidence tags:**
  - **[F]:** the page was fetched and read;
  - **[S]:** a search snippet only;
  - **[R]:** recalled, not checked;
  - **[I]:** an inference, with no source.

## 0. What's wrong with the page today

- **The background is a stack of stripes.** Eight bands alternate wood, stone, earth and cobble: a color behind a card, not a place. The painted city, Waymark's one distinctive asset, appears only as a small Nour in a doorway.
- **One template, repeated.** A heading, then a row of cream cards, eight times. Sections 2, 3 and 4 have three, three and four equal cards.
- **The copy has tells.** "A city, not a list of lessons." "A handful, never a wall." These are "not X, Y" slogans, and the headline has a mission-statement shape. "Better with friends" and "Together" say the same thing twice. The FAQ's first answer is "Yes."
- **The FAQ is a `<dl>`.** Its five items are all open, so it reads as filler, not help.
- **Length:** 4,195 px at 1,280 wide is four to five desktop screens, and much more on a phone.

None of this is a flaw in the stack. It's a design problem, so no new dependency is needed.

## 1. What the evidence says about landing pages

| Finding | Source | Tag | For us |
|---|---|---|---|
| **Above the fold:** 57% of viewing time is above the fold (2018), 74% in the first two screens and 81% in the first three. "People will scroll if they have a reason to do it." | [NN/g, Scrolling and Attention](https://www.nngroup.com/articles/scrolling-and-attention/) | F | Neither "everything above the fold" nor "nobody scrolls" is true. Put the message and the one action in screen one, add a cue that more follows, and keep about three screens of real content. |
| **Scanning:** F-pattern scanning is the default without strong cues. Lead with the key points, and start headings with the informative words. "Shorter pages give readers fewer places to lose the important information." | [NN/g, F-shaped pattern](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/) | F | Headings should carry the meaning ("Two halls are open"), not just "The halls". Fold "Together" into the halls section. |
| **Trust** comes from design quality, upfront disclosure, current and complete content, and links to the wider web. Show the real service and the people behind it. | [NN/g, Trustworthy design](https://www.nngroup.com/articles/trustworthy-design/) | F | We have no testimonials, so the real product, Adam's real note, the open code and plain data answers have to carry the trust. |
| **Numbers:** don't invent them. "Delete any figure you can't source." | [Capital and Compute](https://capitalandcompute.net/blog/fix-ai-slop-design/) | F (a practitioner blog) | No fake counts or ratings. Real, rounded numbers only. |
| **Form length:** the field count matters more than the step count. Checkout forms average 11.3 fields. | [Baymard](https://baymard.com/blog/checkout-flow-average-form-fields) | S (about checkout) | Two required fields and one optional is already lean. Keep it. |
| **Optional fields:** mark them "(optional)", don't use asterisks, and keep hints to one line. | [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/) | F | We already do this. |
| **Speed:** LCP is good at 2.5 s or less, and the time includes redirects. | [web.dev LCP](https://web.dev/articles/lcp) | F | The redirect from `/` already costs time, so the scene must be light and painted after first paint. |
| **Moving content** that starts by itself and lasts over five seconds needs a pause (2.2.2, A). Decorative parallax should stop under the reduced-motion setting (2.3.3). | [WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html), [2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) | F | Ambient loops run five seconds or less. Parallax is off under reduced motion. |

**When there's no social proof [I]:** don't fake it. Use instead:
- Adam's real note;
- a real view of the app, with a caption;
- "Built for a few people, in private testing";
- the public code link;
- the real number of halls.

**One primary button [I]:** **Join the private testing**. Sign in becomes a quiet text link in the top corner. Today both have the same weight.

## 2. Alternatives to one long scroll

| Option | Evidence | Verdict |
|---|---|---|
| A short scroll of three or four distinct scenes, not eight identical bands | NN/g: people scroll with a reason, and 81% of time is in the first three screens (F) | **The recommended base.** |
| A one-screen hero whose sections are doors: a street scene, with each building linking to a section | [NN/g, progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) (F): a small first view with labeled paths | **Recommended as the hero.** The key message stays in the hero. |
| Tabs or steps | [NN/g, accordions](https://www.nngroup.com/articles/accordions-on-desktop/) (F): hiding works only when people need some of the content, not most | Skip for the story. |
| A horizontal "walk through the city" that takes over the scroll | [NN/g, Scrolljacking 101](https://www.nngroup.com/articles/scrolljacking-101/) (F): it disoriented most users, and it's worse on mobile | **Don't hijack the wheel or swipe.** A native, scrollable strip with buttons is the only safe form. |
| Scroll-snapped scenes | Recalled: `mandatory` can trap people in tall sections and fight zoom [R] | `proximity` only, tested at 320 px and 200% zoom. |
| A choose-your-path entry | No evidence found | Low priority: at most a one-line row of links. |
| Separate short pages | One-thing-per-page is for forms [I] | Only for the FAQ, if Adam wants one. |

**An honest note on the complaint:** the evidence doesn't say long pages do worse. It says people scroll when the page gives them a reason. The cure for "one long scroll" is a shorter, varied page whose first screen is a place to explore, not removing the scroll.

**Reduced motion:** put motion inside `@media (prefers-reduced-motion: no-preference)`, so browsers that don't support the query also stay still ([web.dev](https://web.dev/articles/prefers-reduced-motion), F). A change of state, such as a lantern turning on, can stay as an instant switch.

## 3. Backgrounds: outside the box

**CSP facts for every option:**
- No inline `<style>` and no `style=""` attributes. External CSS and SVG presentation attributes are fine.
- A `<style>` block inside an inline SVG counts as inline style, so avoid it.
- An SVG loaded through `<img>` can't be restyled by the page. A scene that changes state must be inline SVG, or built by a small JS file.
- Switching a class is the simple, safe way to change state.

| # | Idea | Weight | Verdict |
|---|---|---|---|
| A | **A fixed painted street behind the whole page.** As you scroll, the sky goes from dusk to night and the lanterns light up, section by section. It's one inline SVG, plus a few class switches from an `IntersectionObserver`. | SVG 20–60 kB if drawn with simple shapes (under about 500 nodes), and under 2 kB of JS. Animate only opacity and transform [I]. | **Recommended.** It isn't parallax, so NN/g's warnings don't apply. |
| B | **Each section is a place on that street:** the hero is the street, the halls are two doorways with signs, the empty plot is a fenced lot, the FAQ is Nour's window, and the form is the notice board. | Mostly layout, plus a few painted facades. | **Recommended with A.** It replaces the repeated card template, which is the real fix for the slop. |
| C | **Layered parallax** on the hero only (sky, far roofs, near wall). | 30–120 kB. Browser support for `animation-timeline: scroll()` isn't verified. | Optional, if A feels flat. Background layers only ([NN/g, parallax](https://www.nngroup.com/articles/parallax-usability/), F). |
| D | **Painted live with the app's own painter** (ADR 0025). | Heavy for a landing page, and the LCP would wait on script. | Skip for the hero. Maybe later as a "peek at the real square" strip. |
| E | **A walkable 3D or canvas city.** | Large, and invisible to screen readers. | No: over-engineering, and an accessibility risk. |
| F | **Small ambient motion:** a lantern glow, drifting dust, a cat on a roof. | A few kB of CSS. | Yes, one or two, under reduced-motion rules, stopping within five seconds. |

**Real sites:** none could be checked visually, because the fetch tool returns text only. Candidates for Adam to look at:
- [NASA: Prospect](https://www.awwwards.com/sites/nasa-prospect), a parallax Site of the Day in 2013, possibly gone;
- [Parallax City Header, HACK MANILA 2024](https://www.awwwards.com/inspiration/parallax-city-header-hack-manila-2024);
- [Firewatch](https://www.firewatchgame.com/), with a layered illustrated hero (seen only as a snippet);
- [Bruno Simon](https://bruno-simon.com/), a drivable world, which shows both the style and the accessibility risk.

## 4. A real FAQ

- **Pattern:** native `<details>`/`<summary>`, with several open at once (no `name` attribute), an "Expand all" button, and every answer open when printed.
  - NN/g says FAQs suit accordions, because people need only some of the answers ([accordions](https://www.nngroup.com/articles/accordions-on-desktop/), F).
  - `<details>` has worked in every major browser since 2020 and works from the keyboard ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/details), F).
- **Size:** 6–8 specific questions [I]; copy.md draft 2 has nine, one more, because Adam asked for a real FAQ and each answers a distinct worry. Never answer with one word.
- **The questions** are inferred, not from user research [I]. Ask two real friends what they'd ask.
- **Structured data:** skip. Google no longer shows FAQ rich results ([Google](https://developers.google.com/search/docs/appearance/structured-data/faqpage), F), and the page is `noindex` anyway.
- **Not verified:** how find-in-page treats a closed `<details>`. Test it.

## 5. "AI slop" tells, and the fixes

The sources are practitioner guides, so treat them as consensus, not measurement:
- [Capital and Compute](https://capitalandcompute.net/blog/fix-ai-slop-design/) (F);
- [925 Studios](https://www.925studios.co/blog/ai-slop-design-tells) (S);
- [Superdesign](https://superdesign.dev/blog/why-ai-design-looks-generic) (S).

| Tell | On our page? | Fix |
|---|---|---|
| A default typeface | No | Keep the app's own fonts. |
| A purple-to-blue gradient | No | — |
| The stock order: hero, two buttons, **three feature cards** | **Yes** (sections 2, 3 and 4) | Places on the street (B). |
| One card kit everywhere: the same radius and shadow, a card for every idea | **Yes** | Vary the forms: a notice board, a shop sign, a ledger. |
| The same fade on every section | Not yet | One orchestrated moment: the lanterns lighting. |
| "Warm editorial": cream, a serif, terracotta | **Close** | Take the look from the product's own materials: the painted scene. |
| An all-caps eyebrow above the headline | Yes ("WAYMARK") | Drop it. |
| "Not X, Y" slogans, triads | Yes | The rewrite in the humanizing doc. |
| Invented numbers | No | — |

**The strongest fix is specificity [I]:** a real Arabic word with its sound, one Morse letter played on tap (opt-in, never automatic), a line from Nour, a real view of the square.

**Adam's note is the biggest tell.** The draft is Claude's guess. An invented personal note reads as slop and isn't honest. Adam should write it, even if it's three lines.

## 6. Recommendations

S means under a day of builder time, M about a day, L more.

| # | Recommendation | Priority | Size |
|---|---|---|---|
| 1 | One fixed painted street scene that goes from dusk to night as sections enter (A) | High | M |
| 2 | Sections as places on the street, with no repeated card rows (B) | High | M–L |
| 3 | Cut the length: fold "Together" into the halls, make "How a day goes" one strip, aim for about three desktop screens | High | S |
| 4 | A real FAQ: 6–8 questions, `<details>`, Expand all, opened when printed | High | S |
| 5 | Hero: one primary button, Sign in as a quiet link, a scroll cue, Nour large with alt text | High | S |
| 6 | Adam writes his own note | High | S (Adam's time) |
| 7 | Motion rules: reduced motion respected, no hijacked scroll, no `mandatory` snap, loops of five seconds or less | High | S |
| 8 | The copy rewrite (the humanizing doc), with specific examples | Medium | S |
| 9 | Hero parallax (C), if the scene feels flat | Low | S–M |
| 10 | "Have an invite? Open your link." under the hero | Low | S |
| 11 | A separate FAQ page | Low | S |
| 12 | Test with two real friends on a phone | Medium | S (their time) |

Nothing here needs money or a new dependency.

**Measured 2026-12-10 (#700): the "peek at the real square" strip.** The painter (`src/core/city/painter.js`), bundled alone with esbuild 0.28.2 (`--bundle --minify --format=esm`, gzip at its default level), is **13.0 KB gzipped**; ADR 0025's 17 KB (2026-11-03) didn't record its method, so the two figures aren't compared here. The landing page ships **2.1 KB** of gzipped script today (`dist/assets/welcome-*.js`), so the strip would add about 6×. Drawing it took 57 ms (245 ms with the CPU slowed 4×) for about 5,300 elements when measured on 2026-11-03, before ADR 0025's amendment; not re-measured. The viewer's first tab already shows the real square, as `city.webp` (83 KB). No weight budget for the landing page is written down (ADR 0025 has none), so this is Adam's call. Claude's provisional call while he was away: not built, since it repeats a picture the page has, at a cost to the front door's speed.

## 7. Recommended direction

**The layout: "the street".**
- **The first screen** is a painted street at dusk with:
  - Nour at the side;
  - a one-line promise;
  - **Join the private testing** as the only button;
  - Sign in as a quiet link.
- **The sections are places on the street:**
  - the Caravanserai's and the Signal Tower's doorways;
  - an empty lot for the next hall;
  - a notice board for the form;
  - Nour's window for the FAQ;
  - Adam's note on a door.
- **Below it,** a short native scroll of three or four distinct scenes.

**The background:** one fixed inline-SVG street that moves from dusk to night and lights its lanterns section by section, by class switches only, plus at most one ambient detail.

**Why:**
- It answers the plain background with the city's own look.
- It answers the long scroll without hijacking it.
- It removes the card template at the root.
- It costs no money and adds no dependency, and it works under the CSP and reduced motion.

**For Adam to decide:**
- about three screens that still scroll;
- writing the note himself;
- the FAQ on the page, or a separate page.

## Sources

Fetched:
- https://www.nngroup.com/articles/scrolling-and-attention/
- https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/
- https://www.nngroup.com/articles/trustworthy-design/
- https://www.nngroup.com/articles/progressive-disclosure/
- https://www.nngroup.com/articles/accordions-on-desktop/
- https://www.nngroup.com/articles/scrolljacking-101/
- https://www.nngroup.com/articles/parallax-usability/
- https://design-system.service.gov.uk/patterns/question-pages/
- https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html
- https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
- https://web.dev/articles/prefers-reduced-motion
- https://web.dev/articles/lcp
- https://developer.mozilla.org/en-US/docs/Web/HTML/Element/details
- https://developers.google.com/search/docs/appearance/structured-data/faqpage
- https://capitalandcompute.net/blog/fix-ai-slop-design/
- https://www.awwwards.com/sites/nasa-prospect
- https://www.awwwards.com/inspiration/parallax-city-header-hack-manila-2024
- https://www.firewatchgame.com/
- https://bruno-simon.com/

Snippets only:
- https://baymard.com/blog/checkout-flow-average-form-fields
- https://www.925studios.co/blog/ai-slop-design-tells
- https://superdesign.dev/blog/why-ai-design-looks-generic
