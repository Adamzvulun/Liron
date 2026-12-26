// Imported first by main.tsx. The site's Content-Security-Policy forbids eval (vercel.json,
// security review M3). zod probes for it once with `new Function`, which a strict CSP reports
// as a violation even though zod catches it; `jitless` skips the probe. Validation is the same.
// Set on the global zod reads its settings from, so the first load needn't carry the library (#1611).
// The object is changed, not replaced: zod may already hold it.
const zod = globalThis as { __zod_globalConfig?: { jitless?: boolean } };
(zod.__zod_globalConfig ??= {}).jitless = true;
