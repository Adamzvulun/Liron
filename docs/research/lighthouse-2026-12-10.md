# Lighthouse baseline, 2026-12-10 (#708)

**Why:** "measure before optimizing": #137 ("Site still feels too slow: find out why and fix it") had no recorded baseline (#708). Adam OK'd running Lighthouse on the live site (2026-12-10).

**How:** Lighthouse 13.6.0 (`npx -y lighthouse@13.6.0`), the session's Chromium, headless. The default mobile preset (simulated slow 4G and a 4× slower CPU) and `--preset=desktop`, three runs each, against `https://waymarrk.com` (the address people type). The median of the three is recorded. One more mobile run went straight to `https://www.waymarrk.com/welcome/`.

The dev site sits behind Vercel's login, so the live site (v1.16.0) was measured.

## Results (median of 3)

| | Performance | Accessibility | Best practices | SEO | First paint | Largest paint | Blocking time | Layout shift |
|---|---|---|---|---|---|---|---|---|
| Mobile, from `waymarrk.com` | 86 | 100 | 100 | 58 | 2.8 s | 3.6 s | 38 ms | 0 |
| Desktop, from `waymarrk.com` | 95 | 100 | 100 | 58 | 1.0 s | 1.3 s | 0 ms | 0.025 |
| Mobile, straight to `/welcome/` (1 run) | 98 | | | | 0.8 s | 1.2 s | | |

**SEO 58 is on purpose.** The two SEO audits that fail are `is-crawlable` ("Page is blocked from indexing") and `robots-txt`. Both pages say `noindex`, and so does the `X-Robots-Tag` header (ADR 0060: "Still `noindex`", Adam: not yet). Lighthouse also reports `robots.txt` as invalid. That's because there is no `robots.txt`: the rewrite serves the app's HTML. With `noindex` in place it changes nothing.

## The top fixes

1. **The redirects: 2.9 s of the 3.6 s on a phone** (0.7 s on desktop). Lighthouse saw two hops:
   - **`waymarrk.com` → `www.waymarrk.com`** (about 0.9 s): Vercel's domain setting, a 308 (checked with `curl -sI`). It goes away when people get the `www` address, or if Adam makes the bare domain the main one in Vercel → Domains. That's his call; nothing in the code does this.
   - **`www.waymarrk.com/` → `/welcome/`** (about 2.0 s): the app's bundle loads, checks for a session, and only then sends a signed-out visitor to the landing page. ADR 0060 named this cost and its fix: "a small first script of our own" that runs before the bundle. That fix is #748.
2. **Images** (about 60 KiB to save, about 0.3 s of the largest paint on a phone): Lighthouse suggests smaller or better-compressed versions of the viewer's pictures. It's small next to the redirect, so it waits until it's measured again after the redirect fix.
3. No other audit fails: blocking time is under 40 ms, layout shift is near 0, and accessibility and best practices score 100 on both.

## The city

The signed-in square isn't measured here: Lighthouse can't sign in. Its speed budget is already checked on every PR by `tests/e2e/load-budget.spec.ts` (drawn, clickable and back from a hall, on a phone) and `tests/e2e/city-speed.spec.ts` (frame times), with the numbers in `docs/process/CI.md`. One of them, the load budget's `@timing` test, is a known intermittent (#544).
