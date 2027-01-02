import { describe, expect, it, vi } from 'vitest';
import dice from '../../../content/core/dice.json' with { type: 'json' };
import { subjects } from '../../subjects/index.ts';
import { FRIEND_SPOTS } from '../city/layout.ts';
import { ROOM } from '../home/layout.ts';
import { fill, NUMBERS } from './numbers.ts';
import { blank, partPicture, pictureOf } from './pictures.ts';
import { GUIDEBOOK } from './words.ts';

// The Guidebook (the-guide.md §3.5, R14–R17; #412).
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).length;
const page = (id: string) => {
  const found = GUIDEBOOK.chapters.find((c) => c.id === id);
  if (!found) throw new Error(`No page ${id}`);
  return found;
};
/** Everything a page says, in reading order. */
const whole = (id: string) => {
  const { lede, parts = [], facts = [] } = page(id);
  return [lede, ...parts.flatMap((p) => [p.title, p.text]), ...facts].join(' ');
};

describe('the Guidebook', () => {
  it('has a page for every place on the square and the Arena', () => {
    for (const place of ['board', 'market', 'house', 'arena'] as const) {
      expect(GUIDEBOOK.chapters.some((c) => c.place === place)).toBe(true);
    }
  });

  it('has a picture for every page of the city and every guild with a building (#976)', () => {
    const city = GUIDEBOOK.chapters.filter((c) => c.group === 'city').map((c) => c.id);
    const halls = subjects.flatMap((s) => (s.building ? [s.building] : []));
    expect(city).toContain('way');
    expect(halls).not.toHaveLength(0);
    const without = [...city, ...halls].filter((name) => !pictureOf(name));
    expect(without).toEqual([]);
  });

  it('has a picture for each of the house’s four pieces (#976)', () => {
    const named = (page('house').parts ?? []).flatMap((p) => (p.picture ? [p.picture] : []));
    expect(named).toHaveLength(4);
    expect(named.filter((name) => !partPicture(name))).toEqual([]);
  });

  it('explains every number in the top bar', () => {
    expect(whole('xp')).toMatch(/XP/);
    expect(whole('gold')).toMatch(/Gold/);
    expect(whole('gold')).toMatch(/[Gg]ems/);
    expect(whole('streak')).toMatch(/streak/);
    expect(whole('goal')).toMatch(/daily goal|each day/);
  });

  it('gives every guild with a hall a chapter of its own', () => {
    for (const s of subjects.filter((s) => s.building)) expect(s.guidebook).toBeDefined();
  });

  it('stands a clear picture in for a failed one once, even if that fails too (#977)', () => {
    let src = 'gone.avif';
    const set = vi.fn((to: string) => (src = to));
    const img = {
      get src() {
        return src;
      },
      set src(to: string) {
        set(to);
      },
    };
    blank({ currentTarget: img });
    blank({ currentTarget: img });
    expect(set).toHaveBeenCalledTimes(1);
    expect(src).toMatch(/^data:image/);
  });

  // A hall's own list of signs (hall/rooms.ts) against the cards in its guide.json.
  it('puts every station of each guild’s hall on the guild’s page (#977)', async () => {
    // No card of their own: a trial explains itself, and songs have their own page.
    const elsewhere = ['gate', 'trial', 'singer'];
    for (const s of subjects) {
      if (!s.building) continue;
      const { HOME } = (await import(`../../subjects/${s.id}/hall/rooms.ts`)) as {
        HOME: Record<string, string>;
      };
      const { cardFor } = (await import(`../../subjects/${s.id}/guide.ts`)) as {
        cardFor: (view: string) => { title: string } | null;
      };
      const shown = (await s.guidebook?.())?.stations.map((st) => st.title) ?? [];
      for (const sign of new Set(Object.values(HOME))) {
        if (elsewhere.includes(sign)) continue;
        const doors = Object.keys(HOME).filter((door) => HOME[door] === sign);
        const title = doors.map((door) => cardFor(door)?.title).find(Boolean);
        expect(shown, `${s.id}: ${sign}`).toContain(title);
      }
    }
  });

  it('opens every page with one or two sentences, and keeps each fact to one', () => {
    for (const c of GUIDEBOOK.chapters) {
      expect(['city', 'earn', 'know']).toContain(c.group);
      expect(c.lede).toBeDefined();
      expect(sentences(c.lede)).toBeLessThanOrEqual(2);
      for (const fact of c.facts ?? []) expect(sentences(fact)).toBe(1);
    }
  });

  it('writes curly quotes and a one-character … all over every page', () => {
    for (const c of GUIDEBOOK.chapters)
      expect(`${c.title} ${whole(c.id)}`).not.toMatch(/["']|\.\.\./);
  });

  it('fills every page’s numbers from the code', () => {
    for (const c of GUIDEBOOK.chapters) expect(fill(whole(c.id))).not.toMatch(/[{}]/);
  });

  it('quotes the numbers as the code sets them', () => {
    expect(fill(whole('streak'))).toContain(`costs ${NUMBERS.shieldPrice} gold`);
    expect(NUMBERS.shieldPrice).toBeGreaterThan(0);
    expect(fill(whole('market'))).toContain(`from ${NUMBERS.cheapestWare} gold`);
    expect(fill(whole('gold'))).toContain(`${NUMBERS.roofPrice} gems`);
  });

  it('has a page for the dice table, with the table’s own numbers (#1964)', () => {
    expect(GUIDEBOOK.chapters.map((c) => c.id)).toContain('dice');
    const table = dice.items[0]?.data as { rounds: number; down: number; stakes: number[] };
    const text = fill(whole('dice'));
    expect(text).toContain(
      `${table.stakes.slice(0, -1).join(', ')} or ${table.stakes.at(-1)} gold`,
    );
    expect(text).toContain(`${table.rounds} rounds a day`);
    expect(text).toContain(`more than ${table.down} gold`);
    expect(text).toContain('Never real money.');
  });

  it('names each company on the songs page, each in its own part (#974)', () => {
    const titles = page('songs').parts?.map((p) => p.title) ?? [];
    for (const company of [/LRCLIB/, /Google/, /Anthropic/, /Groq/, /YouTube/])
      expect(titles).toContainEqual(expect.stringMatching(company));
  });

  it('says only what is sent and what is deleted (#974)', () => {
    // LRCLIB is asked by title (api/song.ts); shared songs keep a player’s fixes without a name.
    expect(whole('songs')).not.toMatch(/length/);
    expect(whole('leaving')).toMatch(/stay in the shared songs without your name/);
    expect(whole('leaving')).toMatch(/any request to join the testing made with your email/);
  });

  it('says how many friends the square has room for', () => {
    expect(fill(whole('fellowship'))).toContain(`Up to ${FRIEND_SPOTS.length} friends stand`);
  });

  it('covers the home: walking, its four pieces, decorating, the caps and visits (#445)', () => {
    const text = fill(whole('house'));
    for (const said of [/tap the floor/, /cupboard/, /desk/, /shelf/, /letterbox/, /Decorate/])
      expect(text).toMatch(said);
    expect(text).toContain(`up to ${ROOM.caps.floor} pieces on the floor and ${ROOM.caps.wall}`);
    expect(text).toMatch(/Friends can visit/);
  });

  it('refuses a number it doesn’t know', () => {
    expect(() => fill('It costs {nothing} gold.')).toThrow(/\{nothing\}/);
  });

  it('opens each guild’s chapter with its hall and lists its stations', async () => {
    for (const s of subjects) {
      if (!s.guidebook) continue;
      const chapter = await s.guidebook();
      // The room at a page's foot is sized from the place, before the chapter comes (#977).
      expect(chapter.title).toBe(`The ${s.place}`);
      expect(chapter.stations.length).toBeGreaterThan(0);
      for (const st of chapter.stations) expect(st.text).not.toBe('');
    }
  });
});
