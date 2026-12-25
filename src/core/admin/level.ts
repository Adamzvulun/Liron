import type { SubjectApi } from '../subject.ts';
import { isAdmin } from './gate.ts';

/** A saved state moved to a level for one door (each subject has its own). */
export type AtLevel = (state: unknown, door: string, level: number) => unknown;

/** Whether to show the level: the admin check, once and only if a level was asked for; no, an error or 3 s without an answer is false. */
export function adminFor(
  client: Parameters<typeof isAdmin>[0] | null,
  level: number | undefined,
  ms = 3000,
): Promise<boolean> {
  if (level === undefined || !client) return Promise.resolve(false);
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms));
  return Promise.race([isAdmin(client).catch(() => false), timeout]);
}

/** The api whose loadState shows that level, but only once `admin` says yes (an error or no leaves it as saved). */
export function withLevel(
  api: SubjectApi,
  at: AtLevel,
  door: string,
  level: number,
  admin: Promise<boolean>,
): SubjectApi {
  return {
    ...api,
    loadState: async () => {
      const state = await api.loadState();
      return (await admin.catch(() => false)) ? { ...(at(state, door, level) as object) } : state;
    },
  };
}

/** The api a door gets: the plain one unless a level was asked for and the open view is that door. */
export function doorApi(
  api: SubjectApi,
  at: AtLevel,
  door: string | null,
  view: string,
  level: number | undefined,
  admin: Promise<boolean>,
): SubjectApi {
  return level === undefined || door === null || door !== view
    ? api
    : withLevel(api, at, door, level, admin);
}
