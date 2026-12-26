# Can the database library's unused parts load later? (2026-12-22, #992)

**Answer: yes, and it is worth it.** The startup script goes from 193.7 to 166.6 kB gzipped, 27.1 kB less; the bar was 10. It means listing the library's parts on their own in `package.json`: [ADR 0072](../decisions/0072-the-database-library-in-parts.md), accepted by Adam on 2026-12-23. It is built in two steps: #1062, then #1063.

## Why it all loads today
`createClient` in `@supabase/supabase-js` 2.119.0 builds every part in its constructor: sign-in, data, the live connection and file storage. A bundler can't drop code a constructor calls, and the library has no option to leave a part out. The package itself is a thin class over five packages that are already installed at the same version. The READMEs of three of them (`auth-js`, `postgrest-js`, `storage-js`) show the package used on its own.

## Measured
Three production builds of the same commit (`7a53fe3`), 1 kB = 1000 bytes:

| Build | Startup script | Gzipped |
|---|---|---|
| Today | 657.8 kB | 193.7 kB |
| `auth-js` and `postgrest-js` at startup, the rest when first needed | 559.1 kB | **166.6 kB** |
| `supabase-js` kept, its other parts swapped for empty stand-ins by a build setting | 569.0 kB | 170.1 kB |

- What loads later: the live connection, 16.6 kB, when a wire or a friend's house opens; file storage, 7.1 kB, when a lesson with private recordings opens.
- The third row is the most a build setting could save, because the stand-ins do nothing. Real ones would have to imitate the library's classes and be checked at each update, for a smaller gain.
- The second build was tried in full: `wire.ts`, `liveLink.ts` and `privateContent.ts` used the late parts, and the login, switch-account, invite, wire, visiting-live, hear-it and arabic-words browser tests passed (110, desktop and phone, against the tests' fake server). They start from a session stored under today's name.
- Not measured: the time saved on a phone, and the real servers. #1063 checks a kept sign-in and a recording on the dev site.

## What must stay the same
The session's name, the headers, renewal before a call, the emailed link and the live connection's token are held by `src/core/auth/supabase.test.ts`, which passed unchanged in #1063; auto-refresh and the data client's retries are held by `supabaseParts.test.ts` beside it. Read in the installed source (`supabase-js/src/SupabaseClient.ts`, `lib/fetch.ts`, `lib/constants.ts`):

- **The session's name in the browser:** `sb-<first part of the host>-auth-token`. Another name signs every player out. `src/core/auth/accounts.ts` and `public/first.js` look for it too.
- **Sign-in's options:** `autoRefreshToken`, `persistSession` and `detectSessionInUrl` on, `flowType: 'implicit'` (the invite and reset links in emails need the last two), and the headers `apikey` and `Authorization: Bearer <key>`.
- **Every data and file call:** `apikey`, and `Authorization` with the player's token, read through `auth.getSession()` just before the call, which renews a token that has run out. Signed out, the key stands in for the token.
- **The live connection:** the address with `ws` for `http`, `params.apikey`, the token as a callback, and `setAuth()` again when the token is renewed or the player signs in or out. Without that an open wire is cut off when its token runs out.
- **Defaults:** schema `public`; the data client's own retries, with no timeout. The header `X-Client-Info` only names the library in Supabase's logs, and can go.
- **The type `SupabaseClient`:** 39 files in `src/` named it, tests included. `auth`, `from` and `rpc` of the separate packages fit that type as they are (checked with `tsc`), so a narrow type of our own, `Db` in `src/core/auth/db.ts`, replaces it (#1062).
- **No import of the whole library's code:** one `import { isAuthApiError } from '@supabase/supabase-js'` can bring parts back into the startup script. A lint rule on `src/` stops it (#1063). The package itself stays, as a development dependency: `scripts/content/upload-private.ts`, `scripts/tarab/pack.ts` and `supabase/tests/schema.test.ts` use it, and none of them reaches a player.

## Risks
- About 40 lines of ours replace the library's glue. A change Supabase makes there (how a key is sent, say) becomes ours to follow. The four packages must be updated together, at one version.
- The first lesson with private recordings waits for 7 kB more before its signed links are asked for. Playing after a tap is no different on an iPhone: the links are fetched before it.
- An open tab may ask for a part that a release removed. #990's reload covers the live connection (#1063). File storage doesn't reload, so that no lesson loses its answers. It is asked for again, under a new address where the browser remembers the failure (Chrome before about 159). Safari's error names no file, so if it remembers too (not measured), recordings wait for the next page load.
