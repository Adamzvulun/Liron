/** One row of admin_players(). */
export type Player = {
  id: string;
  name: string;
  email: string;
  created_at: string;
  last_day: string | null;
  level: number;
  gold: number;
  gems: number;
  banned: boolean;
};

/** Players whose name or email holds `query` (case-insensitive, trimmed); empty query keeps all. */
export function searchPlayers(players: readonly Player[], query: string): Player[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...players];
  return players.filter((p) => `${p.name}\n${p.email}`.toLowerCase().includes(q));
}

export const NAMES: Record<string, string> = { morse: 'Morse road', arabic: 'Arabic road' };
