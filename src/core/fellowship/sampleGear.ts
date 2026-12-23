// The keeper's sample gear, achievements and titles (#1216): with the samples on, every piece can
// be tried on and every title picked. What is tried on stays in this browser; only what the
// account really has is ever saved. The player's store is wrapped here (samples.ts says when).

import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { DYES, GEAR, type DyeId, type Look, type SlotId } from '../avatar/looks.ts';
import type { ProgressStore } from '../progress/store.ts';
import { triedKey, type SamplesOn } from './samples.ts';

/** What the keeper is trying on: only what isn't really theirs. */
interface Tried {
  gear: Look['gear'];
  dye?: DyeId;
  title?: string;
}

const STARTERS = new Set(GEAR.filter((g) => g.starter).map((g) => g.id));
const EARNABLE = [...GEAR.filter((g) => !g.starter), ...DYES].map((x) => x.id);

function read(account: string): Tried {
  try {
    const kept = JSON.parse(localStorage.getItem(triedKey(account)) ?? 'null') as Tried | null;
    return { ...kept, gear: { ...kept?.gear } };
  } catch (e) {
    console.warn('samples: what was tried on couldn’t be read', e);
    return { gear: {} };
  }
}

export function sampleStore(
  real: ProgressStore,
  on: () => Promise<SamplesOn | null>,
): ProgressStore {
  // Every sample this page has shown: a save names none of them, even after they're taken away.
  // A title leaves the list once it's earned. A page is for one account (auth/pageAccount.ts).
  const shown = new Set<string>();
  const shownTitles = new Set<string>();
  const keep = (account: string, more: Partial<Tried>) =>
    localStorage.setItem(triedKey(account), JSON.stringify({ ...read(account), ...more }));

  return {
    ...real,
    async profile() {
      const profile = await real.profile();
      const who = await on();
      if (!who) return profile;
      const owned = new Set(profile.owned);
      const samples = EARNABLE.filter((id) => !owned.has(id));
      samples.forEach((id) => shown.add(id));
      const tried = read(who.account);
      const gear = { ...profile.avatar.gear };
      for (const [slot, id] of Object.entries(tried.gear) as [SlotId, string][])
        if (samples.includes(id) && GEAR.some((g) => g.id === id && g.slot === slot))
          gear[slot] = id;
      const dye = tried.dye && samples.includes(tried.dye) ? tried.dye : profile.avatar.dye;
      const title = ACHIEVEMENTS.some((a) => a.title === tried.title) ? tried.title : undefined;
      if (title) shownTitles.add(title);
      return {
        ...profile,
        avatar: { ...profile.avatar, gear, ...(dye && { dye }) },
        title: title ?? profile.title,
        sample: { gear: samples, titles: [...shownTitles] },
      };
    },

    /**
     * A slot (or the dye) wearing a sample is saved as the account has it now; everything else
     * is saved as chosen.
     */
    async setAvatar(look) {
      const who = await on();
      const ids = [...Object.values(look.gear), look.dye];
      if (!who && !ids.some((id) => id && shown.has(id))) return real.setAvatar(look);
      const now = await real.profile();
      const owned = new Set(now.owned);
      const isSample = (id?: string) => !!id && !STARTERS.has(id) && !owned.has(id);
      const gear = { ...look.gear };
      const tried: Tried['gear'] = {};
      for (const [slot, id] of Object.entries(look.gear) as [SlotId, string | undefined][]) {
        if (!isSample(id)) continue;
        tried[slot] = id;
        gear[slot] = now.avatar.gear[slot];
      }
      const sampleDye = isSample(look.dye);
      await real.setAvatar({ ...look, gear, dye: sampleDye ? now.avatar.dye : look.dye });
      if (who) keep(who.account, { gear: tried, dye: sampleDye ? look.dye : undefined });
    },

    async achievements() {
      const mine = await real.achievements();
      const earned = new Set(mine.achievements.filter((a) => a.earnedAt).map((a) => a.id));
      ACHIEVEMENTS.forEach((a) => a.title && earned.has(a.id) && shownTitles.delete(a.title));
      const who = await on();
      if (!who) return mine;
      const status = new Map(mine.achievements.map((a) => [a.id, a]));
      const titles = new Set<string>();
      const achievements = ACHIEVEMENTS.map((a) => {
        const s = status.get(a.id);
        if (s?.earnedAt) return s;
        if (a.title) titles.add(a.title);
        const target = s?.target ?? a.condition.n;
        return { id: a.id, progress: target, target, earnedAt: who.since, sample: true };
      });
      titles.forEach((t) => shownTitles.add(t));
      const tried = read(who.account).title;
      // Earned since it was tried on: the account's own title shows again.
      if (tried && !titles.has(tried)) keep(who.account, { title: undefined });
      return { ...mine, achievements, title: tried && titles.has(tried) ? tried : mine.title };
    },

    async setTitle(title) {
      const who = await on();
      // A sample is kept here, never sent. The server refuses any other unearned title.
      if (title && shownTitles.has(title)) {
        if (!who) throw new Error('The samples were taken away.');
        keep(who.account, { title });
        return;
      }
      await real.setTitle(title);
      if (who) keep(who.account, { title: undefined });
    },
  };
}
