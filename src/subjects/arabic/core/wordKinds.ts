// What kind of word each one is (#1855): a number, a verb, a sentence…, from
// content/arabic/word-kinds.json, so that wrong answers can be of the right one's kind.
// Only deck and Maknuune ids: the deck stays private.
import * as z from 'zod/mini';
import pack from '../../../../content/arabic/word-kinds.json' with { type: 'json' };
import twinPack from '../../../../content/arabic/word-twins.json' with { type: 'json' };

const Kind = z.object({ name: z.string(), words: z.array(z.string()) });

/** Each word's kind, by deck id or `mak:<id>`. */
export const WORD_KINDS: ReadonlyMap<string, string> = new Map(
  pack.items.flatMap((i) => {
    const kind = Kind.parse(i.data);
    return kind.words.map((w) => [w, kind.name] as const);
  }),
);

const twins = new Map<string, Set<string>>();
for (const item of twinPack.items)
  for (const line of z.array(z.string()).parse(item.data.lines)) {
    const ids = line.split(' ');
    for (const id of ids) {
      const others = twins.get(id) ?? new Set<string>();
      for (const other of ids) if (other !== id) others.add(other);
      twins.set(id, others);
    }
  }

/** By id, the words that mean nearly the same (content/arabic/word-twins.json): never side by side. */
export const WORD_TWINS: ReadonlyMap<string, ReadonlySet<string>> = twins;
