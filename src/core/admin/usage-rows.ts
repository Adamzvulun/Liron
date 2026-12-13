export type Usage = {
  songs_spent_micro: number;
  speech_checks: number;
  speech_at_cap: number;
  speech_cap: number;
  song_checks: number;
  song_at_cap: number;
  song_cap: number;
  testing_requests: number;
  testing_cap: number;
  db_bytes: number;
  db_cap_bytes: number;
};

/** Where api/song.ts's claudeAllowed stops: 80% of the default $10 a month, in millionths of a dollar. The api imports nothing from the app, so Usage.test.tsx pins this to it. */
export const CLAUDE_CAP_MICRO = 8_000_000;

const MB = 1024 * 1024;
const num = (n: number) => n.toLocaleString('en-US');
const usd = (micro: number) => `$${(micro / 1e6).toFixed(2)}`;
const mb = (bytes: number) => `${Math.round(bytes / MB)} MB`;

type Row = { label: string; value: number; cap: number; show: (n: number) => string };

export const rows = (u: Usage): Row[] => [
  {
    label: 'Claude spend this month',
    value: u.songs_spent_micro,
    cap: CLAUDE_CAP_MICRO,
    show: usd,
  },
  { label: 'Say it checks today', value: u.speech_checks, cap: u.speech_cap, show: num },
  { label: 'Sing it checks today', value: u.song_checks, cap: u.song_cap, show: num },
  {
    label: 'Testing sign-ups, last 24 hours',
    value: u.testing_requests,
    cap: u.testing_cap,
    show: num,
  },
  { label: 'Database size', value: u.db_bytes, cap: u.db_cap_bytes, show: mb },
];
