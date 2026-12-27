// The wallpaper and floor pickers of Decorate (§7, #443).
import { STYLES, type Layout } from './layout.ts';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A style's name for its picker: the plain room's own, or the one it is sold under. */
const styleName = (part: 'wallpaper' | 'floor', style: string) =>
  cap(
    STYLES.find((s) => s.part === part && s.style === style)?.name ??
      (part === 'wallpaper' ? 'plain plaster' : 'plain planks'),
  );

export function StylePickers({
  styles,
  draft,
  onPick,
  samples = [],
  waits,
}: {
  /** The keeper's samples among the choices: item ids, to mark them. */
  samples?: readonly string[];
  styles: { wallpapers: string[]; floors: string[] };
  draft: Layout;
  onPick: (part: 'wallpaper' | 'floor', style: string) => void;
  /** While the room is being saved. */
  waits?: boolean;
}) {
  if (styles.wallpapers.length < 2 && styles.floors.length < 2) return null;
  return (
    <div className="decorate__styles">
      {(['wallpaper', 'floor'] as const).map((part) => {
        const list = part === 'wallpaper' ? styles.wallpapers : styles.floors;
        if (list.length < 2) return null;
        return (
          <label key={part} className="decorate__style">
            {part === 'wallpaper' ? 'Wallpaper' : 'Floor'}
            <select
              value={draft[part]}
              disabled={waits}
              onChange={(e) => onPick(part, e.target.value)}
            >
              {list.map((style) => (
                <option key={style} value={style}>
                  {styleName(part, style)}
                  {samples.includes(`${part}-${style}`) && ' (Sample)'}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}
