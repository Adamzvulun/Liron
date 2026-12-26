import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { check, caseTimeout } from '../../../tests/random.ts';
import {
  BEARDS,
  BUILDS,
  canWear,
  DEFAULT_LOOK,
  DYES,
  FACES,
  GEAR,
  HAIR_COLOURS,
  HAIRS,
  parseLook,
  SCARVES,
  SKINS,
  SLOTS,
} from './looks.ts';

// The reference: the schema and the steps `parseLook` had before it read a look by hand (#1611).
const ids = <T extends readonly { id: string }[]>(list: T) =>
  list.map((o) => o.id) as [T[number]['id'], ...T[number]['id'][]];
const optionalString = z.catch(z.optional(z.string()), undefined);
const schema = z.object({
  build: z.catch(z.enum(ids(BUILDS)), 'average'),
  skin: z.catch(z.enum(ids(SKINS)), 'sand'),
  face: z.catch(z.enum(ids(FACES)), 'cheerful'),
  hair: z.catch(z.enum(ids(HAIRS)), 'crop'),
  hairColour: z.catch(z.enum(ids(HAIR_COLOURS)), 'brown'),
  beard: z.catch(z.enum(ids(BEARDS)), 'none'),
  scarf: z.catch(z.optional(z.enum(ids(SCARVES))), undefined),
  dye: z.catch(z.optional(z.enum(ids(DYES))), undefined),
  gear: z.catch(z.object(Object.fromEntries(SLOTS.map((s) => [s.id, optionalString]))), {}),
});
function bySchema(raw: unknown, owned: ReadonlySet<string>) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length === 0) {
    return DEFAULT_LOOK;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return DEFAULT_LOOK;
  const look = parsed.data;
  const gear: Record<string, unknown> = {};
  for (const [slot, item] of Object.entries(look.gear)) {
    const found = GEAR.find((g) => g.id === item);
    if (found && found.slot === slot && canWear(found, owned)) gear[slot] = item;
  }
  const { dye, ...rest } = look;
  return dye && owned.has(dye) ? { ...rest, gear, dye } : { ...rest, gear };
}

const lists = [BUILDS, SKINS, FACES, HAIRS, HAIR_COLOURS, BEARDS, SCARVES, DYES, GEAR, SLOTS];
const known: string[] = lists.flatMap((list) => list.map((o) => o.id));
const value = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(...known) },
  fc.constantFrom(undefined, null, '', 'toString', '__proto__', 'constructor'),
  // What reads as an id when turned to text, and isn’t one.
  fc.constantFrom(...known).map((id) => [id]),
  fc.anything(),
);
const keys = Object.keys(schema.shape).concat('extra', 'toString', '__proto__');
const record = (names: string[], of: fc.Arbitrary<unknown>) =>
  fc.dictionary(fc.constantFrom(...names), of, { maxKeys: names.length });
/** Gear that is mostly in its own slot, so much of it is worn. */
const worn = fc.record(
  Object.fromEntries(
    SLOTS.map((s) => [
      s.id,
      fc.oneof(fc.constantFrom(...GEAR.filter((g) => g.slot === s.id).map((g) => g.id)), value),
    ]),
  ),
  { requiredKeys: [] },
);
const gear = fc.oneof(worn, record(known, value), fc.array(value), value);
const look = fc
  .tuple(record(keys, value), fc.option(gear, { nil: 'absent' }))
  .map(([fields, g]) => (g === 'absent' ? fields : { ...fields, gear: g }));
// Keys a look only inherits are read too.
const input = fc.oneof(
  { weight: 6, arbitrary: look },
  fc.tuple(look, look).map(([base, own]) => Object.assign(Object.create(base), own) as unknown),
  fc.anything(),
);
const owned = fc.subarray(known).map((list) => new Set(list));

describe('a saved look, whatever is in it', () => {
  it(
    'is read by hand as the schema read it',
    () =>
      check(
        fc.property(input, owned, (raw, has) => {
          // Strict: a key that is there and undefined differs from one that isn’t.
          expect(parseLook(raw, has)).toStrictEqual(bySchema(raw, has));
        }),
        5000,
      ),
    caseTimeout,
  );
});
