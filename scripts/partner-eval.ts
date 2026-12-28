// The AI partner's eval set (E15, ADR 0004, 0036, 0037, 0077): fixed asks sent through the real
// function to Groq, with the browser's own checks applied. Run by hand, never in CI (it calls
// Groq and uses its free quota, which the live site shares: 100 requests a day):
//
//   GROQ_API_KEY=… node scripts/partner-eval.ts
//
// A line passes when the browser's check kept it (cleanNews or cleanReply) and it came within the
// room's 6 s; else the room would fall back to its script. Exits 1 below PASS_RATE.
// Only our own content is sent: the operators' stories and made-up learner lines.
import pack from '../content/morse/operators.json' with { type: 'json' };
import { handle, type Env } from '../api/partner.ts';
import { cleanNews, cleanReply } from '../src/subjects/morse/qso/chatter.ts';

const PASS_RATE = 0.8;
/** REPLY_WAIT_MS in src/subjects/morse/qso/RadioRoom.tsx. */
const WAIT_MS = 6000;
const PACE_MS = 5000;
const ME = { name: 'ADAM', place: 'HAIFA' };

/** Made-up lines a learner might key: plain news, garbled reads and noise. */
const HEARD = ['NEW JOB AT THE PORT', 'MY DOG IS SICK', 'TTT', 'NEW EIT TEI ANTENA', 'EXAM TMW'];

// The function reads each operator's story from content/ by id (report §4bd).
const ops = pack.items
  .filter((i) => !('terse' in i.data && i.data.terse))
  .map((i) => i.id.replace(/^operator:/, ''));

const asks = [
  ...ops.map((operator) => ({
    kind: 'radio-news',
    operator,
    learner: { ...ME, contacts: 0 },
    past: [],
  })),
  ...ops.slice(0, 2).map((operator) => ({
    kind: 'radio-news',
    operator,
    learner: { ...ME, contacts: 3 },
    past: ['NEW ANTENNA IN THE GARDEN'],
    told: ['MY DOG IS SICK'],
  })),
  ...HEARD.map((heard, i) => ({
    kind: 'radio-reply',
    operator: ops[i % ops.length],
    learner: { ...ME, contacts: 1 },
    past: [],
    heard,
  })),
];

let requests = 0;
let tokens = 0;
/** Requests Groq answered with a `usage`: the ones `tokens` is the sum of. */
let counted = 0;

/** Answers the claim like Supabase with replies left, passes the rest on and counts Groq's use. */
const fetchFn: typeof fetch = async (url, init) => {
  if (String(url).includes('/rpc/claim_partner_reply')) return Response.json(39);
  requests++;
  const res = await fetch(url, init);
  if (!res.ok) console.log(`Groq answered ${res.status}`);
  const body = (await res
    .clone()
    .json()
    .catch(() => null)) as { usage?: { total_tokens?: number } } | null;
  if (body?.usage?.total_tokens) {
    tokens += body.usage.total_tokens;
    counted++;
  }
  return res;
};

const env: Env = {
  VITE_SUPABASE_URL: 'https://eval.invalid',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'eval',
  GROQ_API_KEY: process.env.GROQ_API_KEY,
};
if (!env.GROQ_API_KEY) {
  console.log('No GROQ_API_KEY: nothing asked.');
  process.exit(1);
}

let passed = 0;
let second = 0;
let slowest = 0;
for (const ask of asks) {
  const request = new Request('https://eval.invalid/api/partner', {
    method: 'POST',
    headers: { Authorization: 'Bearer eval', 'Content-Type': 'application/json' },
    body: JSON.stringify(ask),
  });
  // Spread out, so Groq's limit per minute doesn't answer for the model.
  await new Promise((r) => setTimeout(r, PACE_MS));
  const before = requests;
  const t = performance.now();
  const res = await handle(request, env, fetchFn);
  const ms = Math.round(performance.now() - t);
  slowest = Math.max(slowest, ms);
  if (requests - before > 1) second++;
  const body = (await res.json()) as { text?: string; error?: string };
  const kept =
    body.text && ms <= WAIT_MS
      ? ask.kind === 'radio-reply'
        ? cleanReply(body.text, ME.name)
        : cleanNews(body.text, ME.name)
      : null;
  if (kept) passed++;
  const said = 'heard' in ask ? `${ask.heard} → ` : '';
  console.log(`${ask.kind} ${ms} ms | ${said}${body.text ?? body.error} | ${kept ?? '✗'}`);
}
const rate = passed / asks.length;
console.log(
  `\n${passed} of ${asks.length} kept (${Math.round(rate * 100)}%), slowest ${slowest} ms`,
);
console.log(
  `${requests} requests to Groq, ${second} second asks, ${tokens} tokens ` +
    `(${Math.round(tokens / Math.max(counted, 1))} a request, ${Math.round(tokens / asks.length)} a line)`,
);
process.exit(rate >= PASS_RATE ? 0 : 1);
