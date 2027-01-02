import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { LockIcon } from '../player/icons.tsx';
import { Button } from '../ui/Button.tsx';
import { CloseGuardContext } from '../ui/closeGuard.ts';
import { Panel } from '../ui/Panel.tsx';
import { LATE_AFTER_MS } from '../ui/PlaceWait.tsx';
import { useMedia } from '../useMedia.ts';
import { Avatar } from './Avatar.tsx';
import {
  BEARDS,
  BUILDS,
  DYES,
  FACES,
  GEAR,
  HAIR_COLOURS,
  HAIRS,
  SCARVES,
  SKINS,
  SLOTS,
  canWear,
  lookKey,
  type DyeId,
  type Look,
  type SlotId,
} from './looks.ts';
import { lookSave, setLookLost } from './lostLook.ts';
import { shapes, shapesOf, useShapes, useTryAgain } from './shapes.ts';
import './wardrobe.css';

type Part = 'build' | 'skin' | 'face' | 'hair' | 'hairColour' | 'beard';

/** The line under the buttons, brought into sight when it says something. */
const inSight = (line: HTMLElement | null) => {
  if (line?.textContent) line.scrollIntoView({ block: 'nearest' });
};

/**
 * The customiser in Your House (#29): a mirror with a live preview, the look's options, and
 * the gear slots. Gear you don't own yet says how it's earned. Nothing is saved until "Save my
 * look".
 */
export function Wardrobe({
  look: saved,
  owned: ownedIds = [],
  samples = [],
  name,
  onSave,
}: {
  look: Look;
  /** Ids of the items the player owns (ADR 0033). */
  owned?: readonly string[];
  /** Ids the keeper may try on without owning them (#1216): marked, and never saved. */
  samples?: readonly string[];
  name: string;
  onSave: (look: Look) => Promise<boolean>;
}) {
  const [look, setLook] = useState(saved);
  const owned = new Set([...ownedIds, ...samples]);
  const isSample = (id?: string) => !!id && samples.includes(id) && !ownedIds.includes(id);
  const wearsSample = [...Object.values(look.gear), look.dye].some(isSample);
  // 'leaving': told once that closing drops the look.
  const [status, setStatus] = useState<'idle' | 'saving' | 'late' | 'saved' | 'failed' | 'leaving'>(
    'idle',
  );
  // A piece that is no longer yours to wear (the samples were taken away while this was open)
  // goes back to what is saved. Other choices stay, and so does the focus on them.
  const stale = (id: string | undefined, kept?: string) =>
    !!id && id !== kept && !owned.has(id) && !GEAR.some((g) => g.starter && g.id === id);
  if (stale(look.dye, saved.dye) || SLOTS.some((s) => stale(look.gear[s.id], saved.gear[s.id]))) {
    const gear = { ...look.gear };
    for (const { id } of SLOTS) if (stale(gear[id], saved.gear[id])) gear[id] = saved.gear[id];
    setLook({ ...look, gear, dye: stale(look.dye, saved.dye) ? saved.dye : look.dye });
    setStatus('idle');
  }
  // Compared by content: a reloaded look lists its gear in another order (review, 2026-11-19).
  const changed = lookKey(look) !== lookKey(saved);
  // The look being worn now: a save that answers after another change doesn't say "Saved".
  const current = useRef(look);
  // Turning the phone changes what scrolls (wardrobe.css, the same query), which loses the place:
  // the tile or “still to find” last chosen or focused is brought back.
  const last = useRef<Element>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const keep = (e: SyntheticEvent) => {
    const tile = (e.target as Element).closest('label, summary');
    if (tile) last.current = tile;
  };
  const tall = useMedia('(max-width: 760px) and (min-height: 34em)');
  useEffect(() => {
    // Braces: what it returns would be taken for the effect’s cleanup.
    last.current?.scrollIntoView({ block: 'center' });
    // A line that is up wins the place.
    inSight(line.current);
  }, [tall]);
  const choose = (next: Look) => {
    current.current = next;
    setLook(next);
    setStatus('idle');
  };
  const pick = (part: Part, value: string) => choose({ ...look, [part]: value });
  const dyeWith = (dye?: DyeId) => {
    choose({ ...look, dye });
  };
  const wear = (slot: SlotId, item?: string) =>
    choose({ ...look, gear: { ...look.gear, [slot]: item } });
  // Closing with a look that isn’t saved says so first, and the next press closes. One within
  // half a second is the second tap of a double tap (#1398).
  const closingRef = useContext(CloseGuardContext);
  const asked = useRef(0);
  useEffect(() => {
    if (!closingRef) return;
    closingRef.current = (at) => {
      if (!changed) return true;
      // Each press starts the half second again, so quick taps never add up to leaving.
      const soon = at - asked.current < 500;
      asked.current = at;
      if (status === 'leaving') return !soon;
      setStatus('leaving');
      return false;
    };
    return () => {
      closingRef.current = null;
    };
  });
  // Whatever the line answers with comes into sight: with large text it starts under the fold.
  useEffect(() => inSight(line.current), [status]);
  // A piece whose file didn’t come is said, not silently left off the mirror (#1418). The line goes
  // as it comes, at a try of the player’s or one of `useShapes`’s own.
  const needs = shapesOf(look);
  useShapes(needs);
  const lost = shapes.missing(needs);
  useEffect(() => inSight(line.current), [lost]);
  // And stays in sight when the phone turns or the window is resized. By width alone: a phone's
  // own bars change the height while you scroll, which mustn't pull you back.
  // shortcut: a window made only shorter can still hide the line; follow height too if it’s met.
  useEffect(() => {
    let width = window.innerWidth;
    const resized = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      inSight(line.current);
    };
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  // Still open? Back here, what was told of a lost save is over.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    setLookLost(false);
    return () => {
      here.current = false;
    };
  }, []);
  const whole = useRef<HTMLDivElement>(null);
  const [trying, retry] = useTryAgain(needs);
  // How far everything around the choices was scrolled when the keyboard came to “Try again”, or
  // last pressed it: it tells whether you scrolled meanwhile.
  const from = useRef<[Element, number][]>([]);
  const mark = () => {
    from.current = [];
    for (let el = whole.current?.querySelector('input:checked') ?? null; el; el = el.parentElement)
      from.current.push([el, el.scrollTop]);
  };
  // The button goes with the line, whatever brought the piece. A keyboard on it goes to Save, or
  // with nothing to save to the first choice under it; a mouse or a finger had no place to lose.
  // Read here, before React takes the button out, and moved once the rest of the screen is drawn.
  const leaving = useCallback((button: HTMLButtonElement) => {
    return () => {
      if (!button.matches(':focus-visible')) return;
      const root = whole.current;
      queueMicrotask(() => {
        const next = root?.querySelector<HTMLElement>(
          '.wardrobe__actions button:first-child:enabled:not([aria-disabled]), input:checked',
        );
        next?.focus({ preventScroll: true });
        // The line going can pull the very bottom up by itself: that isn’t yours.
        // (A fieldset can report less height than it shows.)
        const stayed = from.current.every(
          ([el, top]) =>
            Math.abs(el.scrollTop - Math.min(top, Math.max(0, el.scrollHeight - el.clientHeight))) <
            2,
        );
        // The choice itself, not its tile: its scroll-margin clears the mirror (wardrobe.css).
        // A frame on, when nothing moves any more.
        if (stayed && next) requestAnimationFrame(() => next.scrollIntoView({ block: 'nearest' }));
      });
    };
  }, []);
  const presses = useRef(0);
  const save = async () => {
    // Also set here: a look changed because samples went away wasn't chosen through `choose`.
    const sent = (current.current = look);
    setStatus('saving');
    const tell = lookSave();
    // Only the newest press is answered for: an older save that fails late says nothing (#1411).
    const press = ++presses.current;
    const newest = () => presses.current === press && current.current === sent;
    // No answer yet: say so, and let Save be pressed again (#1418).
    const late = setTimeout(() => newest() && setStatus('late'), LATE_AFTER_MS);
    const ok = await onSave(sent);
    clearTimeout(late);
    // A later save that lands clears what an earlier one said.
    tell(!ok && !here.current);
    if (newest()) setStatus(ok ? 'saved' : 'failed');
  };

  return (
    <div className="wardrobe" ref={whole}>
      <div className="wardrobe__side">
        <div className="wardrobe__mirror">
          <div className="wardrobe__room" aria-hidden="true" />
          <Avatar look={look} className="wardrobe__figure" />
          <p className="wardrobe__name">{name || 'Traveler'}</p>
        </div>

        <div className="wardrobe__actions">
          <Button
            busy={status === 'saving'}
            disabled={!changed && status !== 'late' && status !== 'failed'}
            onClick={() => void save()}
          >
            {status === 'saving' ? 'Saving…' : 'Save my look'}
          </Button>
          <Button kind="plain" disabled={!changed} onClick={() => choose(saved)}>
            Undo changes
          </Button>
          <p ref={line} className="wardrobe__status" role="status">
            {lost &&
              (trying
                ? 'Trying again… '
                : 'Part of this look couldn’t be loaded, so the mirror doesn’t show it. Check your connection. ')}
            {status === 'leaving' &&
              changed &&
              'Your new look isn’t saved. Press Save my look to keep it, or go back again to leave without it.'}
            {status === 'saved' &&
              (wearsSample
                ? 'Saved. Samples aren’t sent, so friends don’t see them.'
                : 'Saved. The city sees your new look.')}
            {status === 'late' && 'No answer came. Your new look may still have been saved.'}
            {status === 'failed' && 'Couldn’t save your look. Try again.'}
          </p>
          {lost && (
            <Button
              ref={leaving}
              kind="plain"
              busy={trying}
              // A frame on: focusing can scroll after it is told.
              onFocus={() => requestAnimationFrame(mark)}
              onClick={() => {
                mark();
                void retry();
              }}
            >
              Try again
            </Button>
          )}
        </div>
      </div>

      <div className="wardrobe__options" onFocus={keep} onClick={keep}>
        <Panel title="Look">
          <Choice label="Build">
            {BUILDS.map((b) => (
              <Option
                key={b.id}
                group="build"
                checked={look.build === b.id}
                onChange={() => pick('build', b.id)}
                label={b.label}
              >
                <Avatar
                  look={{ ...look, build: b.id, gear: {} }}
                  shadow={false}
                  width={52}
                  height={84}
                />
              </Option>
            ))}
          </Choice>
          <Choice label="Skin">
            {SKINS.map((s) => (
              <Option
                key={s.id}
                group="skin"
                checked={look.skin === s.id}
                onChange={() => pick('skin', s.id)}
                label={s.label}
                swatch
              >
                <span
                  className="wardrobe__swatch"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, ${s.light}, ${s.mid} 60%, ${s.dark})`,
                  }}
                />
              </Option>
            ))}
          </Choice>
          <Choice label="Face">
            {FACES.map((f) => (
              <Option
                key={f.id}
                group="face"
                checked={look.face === f.id}
                onChange={() => pick('face', f.id)}
                label={f.label}
              >
                <Avatar look={{ ...look, face: f.id }} view="portrait" width={56} height={56} />
              </Option>
            ))}
          </Choice>
          <Choice label="Hair">
            {HAIRS.map((h) => (
              <Option
                key={h.id}
                group="hair"
                checked={look.hair === h.id}
                onChange={() => pick('hair', h.id)}
                label={h.label}
              >
                <Avatar
                  look={{ ...look, hair: h.id, gear: { ...look.gear, head: undefined } }}
                  view="portrait"
                  width={56}
                  height={56}
                />
              </Option>
            ))}
          </Choice>
          <Choice label="Hair color">
            {HAIR_COLOURS.map((c) => (
              <Option
                key={c.id}
                group="hairColour"
                checked={look.hairColour === c.id}
                onChange={() => pick('hairColour', c.id)}
                label={c.label}
                swatch
              >
                <span
                  className="wardrobe__swatch"
                  style={{ background: `linear-gradient(160deg, ${c.light}, ${c.dark})` }}
                />
              </Option>
            ))}
          </Choice>
          <Choice label="Beard">
            {BEARDS.map((b) => (
              <Option
                key={b.id}
                group="beard"
                checked={look.beard === b.id}
                onChange={() => pick('beard', b.id)}
                label={b.label}
              >
                <Avatar look={{ ...look, beard: b.id }} view="portrait" width={56} height={56} />
              </Option>
            ))}
          </Choice>
          <Choice label="Headscarf">
            <Option
              group="scarf"
              checked={!look.scarf}
              onChange={() => choose({ ...look, scarf: undefined })}
              label="None"
            >
              <Avatar look={{ ...look, scarf: undefined }} view="portrait" width={56} height={56} />
            </Option>
            {SCARVES.map((c) => (
              <Option
                key={c.id}
                group="scarf"
                checked={look.scarf === c.id}
                onChange={() => choose({ ...look, scarf: c.id })}
                label={c.label}
              >
                <Avatar look={{ ...look, scarf: c.id }} view="portrait" width={56} height={56} />
              </Option>
            ))}
          </Choice>
        </Panel>
        <Panel title="Gear">
          {samples.length > 0 && (
            <p className="wardrobe__hint">
              Gear and dyes marked “Sample” aren’t yours yet. What you try on stays on this device,
              and friends see only your own.
            </p>
          )}
          {SLOTS.map((slot) => {
            const items = GEAR.filter((g) => g.slot === slot.id);
            return (
              <Choice key={slot.id} label={slot.label}>
                <Option
                  group={`gear-${slot.id}`}
                  checked={!look.gear[slot.id]}
                  onChange={() => wear(slot.id)}
                  label={slot.id === 'pet' ? 'None' : 'Plain'}
                  wide
                />
                {items
                  .filter((item) => canWear(item, owned))
                  .map((item) => (
                    <Option
                      key={item.id}
                      group={`gear-${slot.id}`}
                      checked={look.gear[slot.id] === item.id}
                      onChange={() => wear(slot.id, item.id)}
                      label={item.name}
                      sample={isSample(item.id)}
                      wide
                    />
                  ))}
                <ToFind
                  items={items
                    .filter((item) => !canWear(item, owned))
                    .map((item) => ({ id: item.id, name: item.name, earn: item.earn ?? '' }))}
                />
              </Choice>
            );
          })}
          <Choice label="Tunic dye">
            <Option
              group="dye"
              checked={!look.dye}
              onChange={() => dyeWith()}
              label="Teal (undyed)"
              swatch
            >
              <span className="wardrobe__swatch wardrobe__swatch--teal" />
            </Option>
            {DYES.filter((d) => owned.has(d.id)).map((d) => (
              <Option
                key={d.id}
                group="dye"
                checked={look.dye === d.id}
                onChange={() => dyeWith(d.id)}
                label={d.label}
                sample={isSample(d.id)}
                swatch
              >
                <span
                  className="wardrobe__swatch"
                  style={{ background: `linear-gradient(160deg, ${d.light}, ${d.dark})` }}
                />
              </Option>
            ))}
            <ToFind
              items={DYES.filter((d) => !owned.has(d.id)).map((d) => ({
                id: d.id,
                name: d.label,
                earn: 'From chests and the Market',
              }))}
            />
          </Choice>
        </Panel>
      </div>
    </div>
  );
}

/**
 * The pieces of a slot you don't own yet, folded away under one line ("3 still to find") so the
 * wardrobe stays short; opened, each says how it's earned (report §4bk).
 */
function ToFind({ items }: { items: readonly { id: string; name: string; earn: string }[] }) {
  if (!items.length) return null;
  return (
    <details className="wardrobe__tofind">
      <summary>
        <LockIcon className="wardrobe__lock" />
        {items.length} still to find
      </summary>
      <div className="wardrobe__lockedgrid">
        {items.map((item) => (
          <Locked key={item.id} name={item.name} earn={item.earn} />
        ))}
      </div>
    </details>
  );
}

/** Something the player doesn't own yet, and how it's earned. */
function Locked({ name, earn }: { name: string; earn: string }) {
  return (
    <div className="wardrobe__locked">
      <span>
        <strong>{name}</strong>
        <span className="visually-hidden"> (locked)</span>
        <span className="wardrobe__earn">{earn}</span>
      </span>
    </div>
  );
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="wardrobe__choice">
      <legend>{label}</legend>
      <div className="wardrobe__row">{children}</div>
    </fieldset>
  );
}

function Option({
  group,
  checked,
  onChange,
  label,
  swatch,
  wide,
  sample,
  children,
}: {
  group: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  swatch?: boolean;
  wide?: boolean;
  sample?: boolean;
  children?: ReactNode;
}) {
  const cls = [
    'wardrobe__option',
    swatch && 'wardrobe__option--swatch',
    wide && 'wardrobe__option--wide',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <label className={cls} title={label}>
      <input type="radio" name={group} checked={checked} onChange={onChange} />
      {children}
      <span className={swatch ? 'visually-hidden' : 'wardrobe__label'}>{label}</span>
      {sample && <span className="wardrobe__sample">Sample</span>}
    </label>
  );
}
