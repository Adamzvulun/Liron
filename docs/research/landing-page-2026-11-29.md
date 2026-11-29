# A landing page for Waymark: research

- **Date:** 2026-11-29. Research only, no code. Nothing is decided; Adam decides (the questions at the end). Epic: #573.
- **What was checked.**
  - **In the repo:** `vercel.json`, `vite.config.ts`, `index.html`, ADRs 0005, 0016, 0025 and 0052, `grounds.md`, the vision.
  - **Fetched:** the Anki home page, Vite's multi-page docs, Vercel's Web Analytics pricing and privacy pages, and Vercel's `vercel.json` rewrites reference.
  - **Confirmed in the repo:**
    - Vite is 8.3.8, so the build input goes under `build.rolldownOptions`.
    - `@axe-core/playwright` is installed.
  - **Not fetched:** duolingo.com returned an empty, script-rendered page. Clozemaster, LingQ and Memrise were not opened, so their notes are marked *(recalled)*. Look again before copying anything.

## 0. What the repo already says

| Fact | Where | Why it matters |
|---|---|---|
| `noindex, nofollow` on every response (a header) and in a robots meta tag | `vercel.json`, `index.html` | The whole site is hidden from search today. A landing page keeps or lifts that. |
| CSP: `script-src 'self' https://www.youtube.com; style-src 'self'; img-src 'self' data: blob: …; font-src 'self' data:` | `vercel.json` | No inline style or script. No third-party fonts or analytics hosts. |
| One rewrite: every non-`/api/` path goes to `/index.html` | `vercel.json` | A second HTML file is still served, because Vercel checks the filesystem first (section 4). |
| An OG card (1200×630, "a city gate at dusk") and a `%SITE%` transform for absolute URLs | `index.html`, `vite.config.ts` | Link previews already work. A second page gets the same transform. |
| Signed out, `/` is the gate scene with the login. `/join#code` is the invite. Signed in, `/` is the square | `src/core/App.tsx` (`AuthGate`) | The gate is a landing page in effect: pretty, but it says nothing about what Waymark is. |
| No blue backgrounds; four CSS-painted grounds (wood, stone, earth, cobble) | `docs/design/grounds.md` | The page stands on the same grounds. |
| A regular website, no PWA; don't over-engineer | ADR 0005, CLAUDE.md | Rules out heavy solutions. |
| `theme-color` is `#1E2636`, a navy | `index.html` | It goes against the no-blue rule. A separate small fix (#579). |

## 1. Audience and purpose

Waymark is invite-only (ADRs 0016 and 0052), personal and free. The page isn't a funnel: nobody can sign up from it, because an account comes only from a one-use link.

| Visitor | Wants to know | Best action |
|---|---|---|
| A friend with an invite link | What is this? Is it safe? | The link goes to `/join`; the page is the "what is this?" read, before or after. |
| A friend without a link yet | Is it for me? How do I get in? | "Ask the person who told you." |
| A curious visitor from the public repo | What does it do? Can I build my own? | Read the story, read the code. They can't join. |
| Adam | A front door he's proud of | Sign in. |

**Purpose:** make the first minute clear and warm, and tell why it exists. Conversion isn't the goal.

**Calls to action,** one primary:
1. **Sign in**, which goes to `/`.
2. "Have an invite? Open your link." This is text, not a button, because the link itself is the door.
3. "Want one? Ask the person who told you about Waymark." No form and no waitlist, because a waitlist collects addresses (section 5).

## 2. Content and sections

### 2.1 Real examples

| Site | Does well | Borrow or skip |
|---|---|---|
| **Anki** (fetched) | The headline "Remembering is easier with Anki", five advantages, "Basic concepts" (decks, reviews) and the open-source note. It explains scheduling in plain words. | Borrow the plain method paragraph and the open-source note. Skip the downloads. |
| **Duolingo** (recalled) | One promise, one big button, a mascot, game feature cards, a "science" section. | Borrow the guide as mascot (Nour), one clear button and a short "why it works" with sources. Skip store badges and leagues. |
| **Clozemaster** (recalled) | Shows its method, words in sentence context, with a live example. | Borrow: one real Arabic sentence. |
| **LingQ** (recalled) | Leads with the method and the founder's voice. | Borrow the maker's voice. Skip pricing. |
| **Memrise** (recalled) | Clips of real speakers make it feel like talking to people. | Borrow the idea of "regulars you talk with". We have no video. |
| **Indie and personal game sites** (a general pattern) | Screenshots first, a maker's note, a plain footer. | Borrow the maker's note and screenshots. No fake social proof. |

### 2.2 What fits a small personal project

- **Fits:** the hero, the value, how it works, the features by hall, the method and its evidence, screenshots, the story, an FAQ, privacy, a footer.
- **Doesn't fit:** testimonials, logos, pricing, press, a newsletter, a cookie banner. A cookie banner is only needed if the page sets cookies, which it doesn't have to.

### 2.3 Method and evidence

Two findings, cited from memory. **Check them before quoting numbers.**
- Spaced practice beats massed practice: Cepeda, Pashler, Vul, Wixted and Rohrer, "Distributed practice in verbal recall tasks", *Psychological Bulletin*, 2006.
- Retrieval practice beats re-reading: Karpicke and Roediger, "The critical importance of retrieval for learning", *Science*, 2008.

**Say what Waymark does:** "it brings a word back just before you’d forget it". Link the papers under "Why this works", and don't claim fluency.

**Also say:**
- sentences and songs give context;
- the Morse is taught by the Koch method;
- the Hebrew bridge;
- the regulars are simulated by AI.

## 3. Design

- **Layout and type:**
  - On a phone, one column, 16 px body minimum, and 48–72 px between sections, with full-bleed hero art.
  - From about 900 px, a two-column hero and three-column features.
  - No horizontal scroll at 320 px (WCAG 1.4.10).
  - Fonts are self-hosted (`font-src 'self'`): reuse the app's fonts and tokens, and its Arabic face for samples.
  - Lines of 60–75 characters.
- **Carrying the painted look:** the grounds as section backgrounds, so scrolling the page is walking through the city:
  - wood for the page;
  - earth behind the Arabic section;
  - stone behind Morse;
  - cobble for the footer.

  They're CSS gradients, so there's nothing to download. Text stands on parchment cards or a scrim, never straight on the painting.

| | A static image made at build (WebP or AVIF from `render.js`) | The live painter on the page |
|---|---|---|
| First paint and LCP | Best: one `<img>` with width, height and `fetchpriority="high"`, and no JS | Worse: the painter is about 17 KB gzip and about 5,300 SVG elements (ADR 0025), and LCP waits on the script |
| Kept current | A frozen frame, remade at build as `scripts/og-image.ts` does | Always current |

**Recommendation:** a static hero image made at build time (the LCP element). A live painted strip lower down only if Adam wants it.

- **Motion:** at most a slow lamp flicker or a gentle parallax, in CSS, stopped under `prefers-reduced-motion`. No sound plays by itself.
- **Accessibility (WCAG 2.2 AA):**
  - Contrast: 4.5:1 for text, 3:1 for large text, control edges and focus rings.
  - Focus is visible, and never hidden behind a sticky header (2.4.11). So no sticky header, or add `scroll-padding-top`.
  - Targets at least 24×24 px (2.5.8); aim for 44.
  - One `<h1>`, ordered `<h2>`s, landmarks, and a skip link.
  - Alt text on images, and `alt=""` on decoration.
  - `<html lang="en">`, and each Arabic sample with `lang="ar" dir="rtl"`, its transliteration and an English gloss.
  - No flashing. Descriptive link names.
  - Tested with the installed `@axe-core/playwright`.

## 4. How to build it here

**(a) A React route inside the app.**
- **First paint:** the worst. The whole app bundle and a Supabase session check come first.
- **Meta:** every URL serves the same `index.html`, so there's one title and one card for everything.
- **Cost:** zero dependencies and the least work, but the page carries the app's weight.

**(b) A second Vite entry (multi-page), `welcome/index.html`.**
- **How:** Vite lists each HTML file as an entry in the build input map, and the dev server just serves `/welcome/` (https://vite.dev/guide/build.html#multi-page-app). On this repo's Vite 8.3.8 the map goes under `build.rolldownOptions.input`.
- **First paint:** the best: plain HTML, one small CSS file and an `<img>`. No React, no Supabase.
- **Meta:** its own `<title>`, description and OG tags, and `%SITE%` works in any HTML that Vite processes.
- **CSP:** fits unchanged. A same-origin `.css` and `<img>` meet `style-src 'self'` and `img-src 'self'`.
- **Rewrites:** safe per Vercel’s docs, not yet tested on a preview deploy. Vercel’s `vercel.json` reference says "precedence is given to the filesystem prior to rewrites being applied" (https://vercel.com/docs/project-configuration/vercel-json, rewrites section). So `dist/welcome/index.html` is served despite the catch-all. Check `/welcome` without the slash on a preview deploy.
- **Signed-in players** aren't pushed through it: `/` stays the app. They reach it from a link in the Guidebook and Settings, and the gate gets "What is Waymark?".
- **Cost:** one config entry and one folder. No dependency, but a short ADR records the choice.

**(c) A prerender or SSG plugin** (vike, vite-react-ssg or similar).
- **Gains:** a good first paint and per-route meta.
- **Costs:** React still hydrates, and hydration scripts or inline data can break `script-src 'self'`. It's a new dependency (an ADR) for one page.
- **Verdict:** over-engineering here.

**Recommendation: (b).** It gives the fastest first paint for the least code, its own meta and OG tags, no dependency and no CSP change, and the app stays untouched.

## 5. Measurement and privacy

**Does it need analytics?** For a circle of friends, no. The privacy stance is part of the pitch. **Default: none.**

If Adam wants counts anyway:
- **Vercel Web Analytics** (https://vercel.com/docs/analytics/limits-and-pricing and /privacy-policy):
  - **Cost:** free on Hobby, 50,000 events a month. Hobby can't buy more; collection pauses after a 3-day grace period.
  - **Privacy:** no third-party cookies. A visitor is identified by a hash that is discarded after 24 hours. It stores the URL, referrer, country, OS, browser and device type.
  - **Needs:** the `@vercel/analytics` package, which is a dependency, so it needs an ADR.
  - **CSP:** its script should be served from our own origin, but that isn't tested.
- **Others** (Plausible, Umami, GoatCounter, Cloudflare; recalled): they cost money, or need another host and a CSP change.
- **With no tracker at all:** Vercel's request logs and GitHub's traffic page.

**Flags for Adam:**
- Any analytics sends visit data out.
- A custom domain costs money every year (price not checked).
- A mailto link would put Adam’s email address in public HTML.
- A waitlist would hold friends' email addresses.
- The analytics package is a dependency.

## 6. SEO basics

- **Today:** the whole site is `noindex, nofollow`.
- **Should the landing page be indexed?** Indexing brings strangers who can't join. The gain is that a friend could search for "Waymark". **Default:** stay unindexed and share the link directly. If Adam wants it findable, the header rule in `vercel.json` must exempt `/welcome/`, and the meta tag goes from that page only.
- **Link previews:** chat apps read Open Graph tags, and `noindex` is for search engines. Not verified: test by pasting the link into WhatsApp.
- **The tags:**
  - a title of 50–60 characters, for example "Waymark: learn Arabic and Morse code in a painted city" (54);
  - a description of 150–160 characters;
  - the OG tags with an absolute image (1200×630, with alt) and `twitter:card=summary_large_image`;
  - a canonical link.
  - No `robots.txt` Disallow while the page uses `noindex`: a Disallow would stop crawlers reading the tag.

## Proposals: what the page could contain

1. **Hero: the square at dusk.** A painted still, the lanterns lit, Nour at the side. "A city where you learn Arabic and Morse." A **Sign in** button, and a quiet line: "Have an invite? Open your link."
2. **Three lines of promise:**
   - Learn a little each day.
   - The city remembers what you’re about to forget.
   - Friends walk it with you.
3. **The two halls,** a card each on its own ground:
   - **The Caravanserai (earth):** the script, 3,390 words in 113 chapters, regulars to sit and talk with, songs.
   - **The Signal Tower (stone):** Koch lessons for 41 characters, sending with a key, the ranks.
4. **One real Arabic sample:** a word, large, with its transliteration, its gloss and a sentence.
5. **How a day goes,** in four panels: walk to a hall, learn a few things, review what’s due, collect XP and gold and keep the streak.
6. **How the learning works:**
   - spaced repetition in two sentences;
   - testing beats re-reading;
   - the Hebrew bridge;
   - the two papers.

   No miracle claims.
7. **Why I built this,** in Adam's words, 6–10 lines.
8. **The city under the hood:** XP, gold, streaks, friends, the Fellowship, houses to decorate and visit, the songs.
9. **A privacy promise:**
   - invite-only;
   - what’s stored;
   - no ads and no trackers;
   - take your data and leave;
   - the regulars are AI, and what goes to Gemini, Claude and Groq.
10. **How to get in,** in three steps: a player sends you a link, you pick an email and a password, you walk in already friends with them (one use, 7 days, ADR 0052).
11. **FAQ:**
    - Is it free?
    - Can anyone join?
    - Is my data safe?
    - What do I need?
    - Does it work offline? (No; it's a website, ADR 0005.)
    - Who made it?
    - Can I read the code? (Yes.)
12. **A footer on cobblestones:** the repo, credits and licenses, the version, Sign in.

## Open questions for Adam (options, then the default)

1. **Who is it for first?**
   - (a) friends with a link
   - (b) visitors from the public repo
   - (c) both

   Default: (c), friend first.
2. **Where does it live?**
   - (a) `/welcome/`, linked from the gate
   - (b) it replaces the signed-out `/`
   - (c) a section of the gate

   Default: (a).
3. **How is it built?**
   - (a) a route in the app
   - (b) a second Vite entry
   - (c) a prerender plugin

   Default: (b).
4. **Indexed by search engines?**
   - (a) no
   - (b) yes, the landing page only

   Default: (a).
5. **A way to ask for an invite?**
   - (a) none: "ask whoever told you"
   - (b) a mailto link to Adam (puts his email address in public HTML)
   - (c) a form (collects addresses)

   Default: (a).
6. **Analytics?**
   - (a) none
   - (b) Vercel Web Analytics (free, a dependency and an ADR)
   - (c) another tool

   Default: (a).
7. **Hero art?**
   - (a) a still made at build
   - (b) the live painted scene
   - (c) the gate scene

   Default: (a) now, (b) later.
8. **The story:** do you write the "why I built this" note, or shall I draft it from the vision for you to edit? A photo? Default: I draft and you edit, with no photo.
9. **Look and voice:** the app's own fonts and tokens, or something more editorial? Show Nour? Default: the app's own, with Nour.
10. **How loud on privacy?**
    - (a) a short section
    - (b) a full `/privacy` page
    - (c) both

    Default: (a), with the AI caveat said plainly.
11. **Numbers (3,390 words, 41 characters, 275 steps):**
    - (a) exact
    - (b) rounded words

    They go stale. Default: (b).
12. **A custom domain?**
    - (a) not now
    - (b) yes, with the page (a yearly cost; price not checked)

    Default: (a).

## Sources

- https://apps.ankiweb.net/ (fetched)
- https://vite.dev/guide/build.html#multi-page-app (fetched)
- https://vercel.com/docs/project-configuration/vercel-json, the rewrites section (fetched)
- https://vercel.com/docs/analytics/limits-and-pricing (fetched)
- https://vercel.com/docs/analytics/privacy-policy (fetched)
- https://www.w3.org/TR/WCAG22/ (from knowledge)
- Cepeda et al. 2006 and Karpicke and Roediger 2008 (from memory, not fetched)
