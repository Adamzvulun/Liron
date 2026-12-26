# 0060 — A landing page in front of the city

- **Status:** Accepted (2026-11-29). Adam answered the research's twelve questions (HANDOFF 210), and his `/away` was the go to build. Details he didn't spell out are Claude's choices: `/welcome/` as the address, the redirect, the form's field limits, the daily cap and the abuse checks.
- **Date:** 2026-11-29
- **Research:** [landing-page-2026-11-29.md](../research/landing-page-2026-11-29.md) §4, §7–§9
- **Epic:** [#573](https://github.com/Adamzvulun/Liron/issues/573)

## Context

A signed-out visitor lands on the login screen over a picture of the gate. Nothing tells a newcomer what Waymark is. Adam wants a real landing page that sells the hub (a learning hub that *currently* has Arabic and Morse), with no technicalities, a button to sign in, a "Join the private testing" form and Vercel's free analytics.

Four things need deciding: how the page is built, how it sits in front of the app, where the form's data goes, and how analytics loads under our CSP.

## Options

**How the page is built** (research §4):

| | A React route in the app | A second Vite entry, static HTML | A prerender plugin |
|---|---|---|---|
| **First paint** | Slowest: the app bundle and a session check first | Fastest: HTML, one CSS file, images | Fast, then React hydrates |
| **Its own title and link card** | No, one `index.html` for all | Yes | Yes |
| **CSP** | Unchanged | Unchanged | Hydration scripts can break `script-src 'self'` |
| **Cost** | No dependency | No dependency, one config entry | A new dependency |

**How it sits in front of the app.** Who is signed in is known only in the browser (Supabase keeps the session in local storage), so Vercel can't choose for us.
- **(1)** The page lives at `/welcome/`; the app sends a signed-out visitor on `/` there with `location.replace`. Login gets its own route, `/login`. Existing links (`/`, `/join#…`) keep working.
- **(2)** The page takes `/` and the app moves to `/app`. Every saved link and bookmark breaks.

**Where the form's data goes:**
- **(a)** A table in our Supabase, written only by a server function.
- **(b)** A form service (Formspree and the like): another vendor holding people's emails, and a CSP change.
- **(c)** A `mailto:` link: puts Adam's address in public HTML.

## Decision

**A second Vite entry, `welcome/index.html`**, listed under `build.rolldownOptions.input` (Vite 8). It's plain HTML and CSS with no React and no Supabase. It uses the app's fonts and colors, and has its own title, description and Open Graph tags (`%SITE%` as in `index.html`).

**In front of the app: option (1).**
- Signed out on `/`: the app replaces the address with `/welcome/`, unless the address has a hash (a reset link's answer), which needs the gate. Vercel serves real files before rewrites, so `dist/welcome/index.html` is served despite the catch-all. 16.5 checks this on a preview deploy, with and without the trailing slash.
- `/login` shows today's gate (`LoginScreen` in front of the gate). The page's **Sign in** button goes there. Signed in on `/login`, the app goes to `/`.
- `/join#code` is unchanged. Signed in, `/` stays the city. Signed-in players can still reach the page from a link in the Guidebook.
- *Claude's choice:* the cost is that the app's JS loads before the redirect on a signed-out `/`. 16.5 measures it. If it's slow, a tiny inline check is not allowed (CSP), so the fix would be a small first script of our own.

**The form: option (a).**
- A table `testing_requests`: a name (up to 80 characters), an email address (up to 254, unique, stored lowercase), an optional "what would you like to learn?" (up to 300), the consent time and the creation time. No IP address is stored.
- Row-level security is on, with no policies, so no player can read or write it. Only `api/testing.ts` writes, with the server's secret key, in the pattern of `api/join.ts`. Adam reads the rows in Supabase's Table Editor. *Amended by [0066](0066-the-admin-dashboard.md): the dashboard's Requests tab reads them.*
- Against abuse, with no CAPTCHA service: a hidden honeypot field, the body capped at 2 kB, input validated, the consent box required, and a table-wide cap of 50 new rows a day, checked in the database. A repeat email gets the same thank-you as a new one, so the form can't be used to check whether someone has signed up.
- Kept only to invite people. A row is deleted on request, or once the person is invited or turned down (Adam does this in the Table Editor). *Amended by [0066](0066-the-admin-dashboard.md): Accept and Decline on the dashboard's Requests tab delete the row. So does deleting an account with that email (#1166).* The page says so in one line beside the button.
- No emails are sent, to Adam or to the person. That would need an email service: a separate question.

**Analytics: Vercel Web Analytics, on the landing page only**, with no npm package. It's one deferred script tag, `/_vercel/insights/script.js`, served from our own origin, so the CSP doesn't change. The snippet's inline `window.va` queue stub is left out, since the page never calls `va()` and page views are counted without it. The app gets no analytics unless Adam asks. 16.5 checks on a preview deploy that the script is served ahead of the rewrite.

**Still `noindex`** (Adam: not yet). Lifting it later means exempting `/welcome/` in `vercel.json`'s header rule.

## Consequences

- No new dependency and no CSP change. One Vite entry, one folder, one function, one migration and one table.
- New personal data: names and emails of people who aren't players. The page's privacy section and the form say what is kept and when it's deleted, and the database tests that list tables include `testing_requests`.
- `RUNNING.md` says where the sign-ups are, and how to delete them.
- Signing out, and the goodbye page after deleting an account, send the browser to `/`, so they now end on the landing page instead of the gate. That's intended: a signed-out visitor sees the page and its **Sign in** button.
- The daily cap is table-wide, so a bot that gets past the honeypot could use up a day's 50 places and turn real people away until the next day. The page then says to try again tomorrow. If that happens, the fix is a per-address limit, which would mean storing IP addresses: a new decision.
- The login screen moves to `/login`. The e2e tests that start signed out go through it.
- Undo: remove the redirect and `/login` goes back to `/`. The page and the table can stay or go on their own.

**2026-12-10:** the first script is built (#748): `public/first.js`, a classic script in `index.html`'s head, sends a signed-out visit to `/` to `/welcome/` before the bundle runs (the browser may still start fetching it ahead). `App.tsx`'s redirect stays as the fallback.

**2026-12-22:** the sign-in screens left the startup script (#991). On any other page a signed-out visit opens, `public/first.js` fetches them beside the app, so the form comes at nearly the same moment (1.79 s against 1.78 on a slowed phone); the build writes their file names on the script's tag (`vite.config.ts`).

**2026-12-25:** the build serves the first script under a hashed name in `/assets`, so a later visit already has it (#137). The dev server serves `public/first.js` as it is. For a signed-in visit to `/` it also asks for the square’s picture beside the app: the file the screen will show, by the rules `src/core/places/sources.ts` gives both.
