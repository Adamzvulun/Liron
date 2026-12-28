export type Usage = {
  songs_spent_micro: number;
  groq_used: number;
  groq_cap: number;
  speech_at_cap: number;
  speech_cap: number;
  song_at_cap: number;
  song_cap: number;
  testing_requests: number;
  testing_cap: number;
  db_bytes: number;
  db_cap_bytes: number;
};

/** Where api/song.ts's claudeAllowed stops: 80% of the default $10 a month, in millionths of a dollar. The api imports nothing from the app, so Usage.test.tsx pins this to it. */
// The pin assumes SONGS_CLAUDE_MONTHLY_USD is unset (the $10 default).
export const CLAUDE_CAP_MICRO = 8_000_000;

const MB = 1024 * 1024;
const num = (n: number) => n.toLocaleString('en-US');
const usd = (micro: number) => `$${(micro / 1e6).toFixed(2)}`;
const mb = (bytes: number) => `${Math.round(bytes / MB)} MB`;

type Row = { label: string; value: number; cap: number; show: (n: number) => string };

export const rows = (u: Usage): Row[] => [
  {
    label: 'Claude spend this month (Gemini takes over at $8)',
    value: u.songs_spent_micro,
    cap: CLAUDE_CAP_MICRO,
    show: usd,
  },
  {
    label: 'Groq checks in use (Say it and Sing it)',
    value: u.groq_used,
    cap: u.groq_cap,
    show: num,
  },
  {
    label: 'Testing sign-ups, last 24 hours',
    value: u.testing_requests,
    cap: u.testing_cap,
    show: num,
  },
  { label: 'Database size', value: u.db_bytes, cap: u.db_cap_bytes, show: mb },
];

/** How full a limit is: whole percent used (not capped, so 120 reads as 120), and a word that
 *  carries the amber (over 80%) and red (at the cap) so color is never the only signal. */
export function meterState(value: number, cap: number) {
  const pct = cap > 0 ? Math.floor((value * 100) / cap) : 0;
  const level = cap > 0 && value >= cap ? 'full' : cap > 0 && value / cap > 0.8 ? 'warn' : 'ok';
  const word = { ok: '', warn: 'Getting full', full: 'At the limit' }[level];
  return { pct, level, word } as const;
}
