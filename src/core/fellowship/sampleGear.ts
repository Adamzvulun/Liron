// The keeper's sample gear, achievements and titles (#1216), furniture and roof (#1249): with the
// samples on, everything can be tried and every title picked. What is tried stays in this browser;
// only what the account really has is ever saved. The player's store is wrapped here;
// samples.ts loads this file and says when.

import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { DYES, GEAR, type DyeId, type Look, type SlotId } from '../avatar/looks.ts';
import { COLS, ROWS } from '../home/corner/grid.ts';
import type { Layout, Placed, RoomId } from '../home/layout.ts';
import type { ProgressStore } from '../progress/store.ts';
import { sampleRoofs, triedKey, type SamplesOn } from './samples.ts';

/** What the keeper is trying: what isn't really theirs, and what stands on a sample roof. */
interface Tried {
  gear: Look['gear'];
  dye?: DyeId;
  title?: string;
  rooms?: Partial<Record<RoomId, Extras>>;
}

/**
 * What a room has in this browser beside what the server has: its samples, and on a sample roof
 * every piece. Kept apart from the real room, so a change made elsewhere isn't covered by it.
 */
interface Extras {
  pieces: Placed[];
  wallpaper?: string;
  floor?: string;
}

/** The home's rules, loaded only when they're needed (as progress/store.ts does). */
const rules = () => import('../home/layout.ts');

/** How long the keeper's save may take before it counts as failed: the client sets no limit. */
export const SAVE_LIMIT_MS = 20_000;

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
  let sampled = false; // whether this page has shown the samples at all
  let unbought = false; // whether the roof, as last read, was a sample one
  const keep = (account: string, more: Partial<Tried>) =>
    localStorage.setItem(triedKey(account), JSON.stringify({ ...read(account), ...more }));

  /** `keep` beside what the server has saved: a full storage mustn't say the save failed. */
  const keepBeside = (account: string, more: Partial<Tried>) => {
    try {
      keep(account, more);
    } catch (e) {
      console.warn('samples: not kept', e);
    }
  };

  // Once samples have shown, rooms are saved one at a time, so a slow network ends with the last
  // one. Until a save has answered, its room is what is read back.
  let queue: Promise<unknown> = Promise.resolve();
  const saving = new Map<RoomId, { layout: Layout; who: Promise<SamplesOn | null> }>();

  /** The real room with this browser's extras in it, where they still fit. */
  async function withExtras(real_: Layout, extras: Extras, where: RoomId, away: Set<string>) {
    const home = await rules();
    const defs = new Map([...home.STARTER_PIECES, ...home.FURNITURE_PIECES].map((d) => [d.id, d]));
    // The floor as the server has it, house or roof (ADR 0069): the biggest either view places on.
    const room = { ...(where === 'roof' ? home.ROOF : home.ROOM), cols: COLS, rows: ROWS };
    let out = real_;
    for (const part of ['wallpaper', 'floor'] as const) {
      const style = extras[part];
      if (home.STYLES.some((s) => s.part === part && s.style === style))
        out = { ...out, [part]: style };
    }
    for (const piece of Array.isArray(extras.pieces) ? extras.pieces : []) {
      const next = home.parseLayout({ ...out, pieces: [...out.pieces, piece] });
      if (!next) continue;
      const styles = { wallpapers: [next.wallpaper], floors: [next.floor] };
      const no = home.checkLayout(next, defs, room, styles, away);
      // The real room may have changed on another device since: what no longer fits stays out.
      if (!no || no.why === 'cut-off' || no.why === 'panel-missing') out = next;
    }
    return out;
  }

  async function save(
    layout: Layout,
    where: RoomId,
    asked: Promise<SamplesOn | null>,
    late: () => boolean,
  ) {
    const who = await asked;
    const named = [
      ...layout.pieces.map((p) => p.id),
      `wallpaper-${layout.wallpaper}`,
      `floor-${layout.floor}`,
    ];
    if (!who && !named.some((id) => shown.has(id))) return real.saveHome(layout, where);
    const home = await rules();
    const owned = new Set((await real.profile()).owned);
    const forSale = new Set([...home.FURNITURE_PIECES, ...home.STYLES].map((x) => x.id));
    const isSample = (id: string) => forSale.has(id) && !owned.has(id);
    const raw = await real.home(where);
    // Still on, and the same samples: taken away meanwhile, nothing of theirs is kept again.
    const keepRoom = async (extras: Extras) => {
      if (who && (await on())?.since === who.since && !late())
        keep(who.account, { rooms: { ...read(who.account).rooms, [where]: extras } });
    };
    if (where === 'roof' && raw === null) {
      // A sample roof is only ever kept here.
      if (!(await on())) throw new Error('The samples were taken away.');
      return keepRoom({ pieces: layout.pieces });
    }
    const now = home.parseLayout(raw) ?? (where === 'roof' ? home.ROOF_STARTER : home.STARTER);
    const sent = { ...layout, pieces: layout.pieces.filter((p) => !isSample(p.id)) };
    const extras: Extras = { pieces: layout.pieces.filter((p) => isSample(p.id)) };
    for (const part of ['wallpaper', 'floor'] as const)
      if (isSample(`${part}-${layout[part]}`)) {
        extras[part] = layout[part];
        sent[part] = now[part];
      }
    if (late()) return; // given up on: a newer save may be in already
    await real.saveHome(sent, where);
    // The server has the room: a full storage loses the samples, not the save.
    await keepRoom(extras).catch((e: unknown) => console.warn('samples: not kept', e));
  }

  /** `save`, failed once it has taken too long, so it can't hold the next one for good. */
  function inTime(layout: Layout, where: RoomId, who: Promise<SamplesOn | null>) {
    let late = false;
    return new Promise<void>((done, fail) => {
      const timer = setTimeout(() => {
        late = true;
        fail(new Error('Saving took too long.'));
      }, SAVE_LIMIT_MS);
      save(layout, where, who, () => late)
        .then(done, fail)
        .finally(() => clearTimeout(timer));
    });
  }

  return {
    ...real,
    async profile() {
      const profile = await real.profile();
      const who = await on();
      if (!who) return profile;
      sampled = true;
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
      const { FURNITURE_PIECES, STYLES } = await rules();
      const home = [...FURNITURE_PIECES, ...STYLES].map((x) => x.id).filter((id) => !owned.has(id));
      home.forEach((id) => shown.add(id));
      return {
        ...profile,
        avatar: { ...profile.avatar, gear, ...(dye && { dye }) },
        title: title ?? profile.title,
        sample: { gear: samples, titles: [...shownTitles], home },
      };
    },

    async home(where = 'home') {
      const who = await on();
      if (!who) return real.home(where);
      const waiting = saving.get(where);
      // A sample roof says so in the answer itself, so it is never shown without its mark.
      const marked = <T>(room: T) => {
        if (where === 'roof' && unbought) sampleRoofs.add(room as object);
        return room;
      };
      if (waiting && (await waiting.who)?.since === who.since)
        return marked(structuredClone(waiting.layout));
      const raw = await real.home(where);
      if (where === 'roof') unbought = raw === null;
      const sampleRoof = where === 'roof' && raw === null;
      const extras = read(who.account).rooms?.[where];
      if (!sampleRoof && !extras) return raw;
      const home = await rules();
      const base = sampleRoof ? structuredClone(home.ROOF_STARTER) : home.parseLayout(raw);
      if (!base || !extras) return marked(base ?? raw);
      // A piece stands in one room at a time.
      const other = home.parseLayout(await real.home(where === 'roof' ? 'home' : 'roof'));
      const away = new Set(other?.pieces.map((p) => p.id));
      return marked(await withExtras(base, extras, where, away));
    },

    saveHome(layout, where = 'home') {
      // A page that never showed a sample saves as if there were none.
      if (!sampled) return real.saveHome(layout, where);
      const mine = { layout: structuredClone(layout), who: on() };
      saving.set(where, mine);
      const done = queue
        .then(() => inTime(mine.layout, where, mine.who))
        .finally(() => {
          if (saving.get(where) === mine) saving.delete(where);
        });
      queue = done.catch(() => {}); // the caller has the error; the next save still goes
      return done;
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
      if (who) keepBeside(who.account, { gear: tried, dye: sampleDye ? look.dye : undefined });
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
      if (tried && !titles.has(tried)) keepBeside(who.account, { title: undefined });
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
      if (who) keepBeside(who.account, { title: undefined });
    },
  };
}
