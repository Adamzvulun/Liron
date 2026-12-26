import { STORIES } from './history.ts';
import { SIGNED_OUT, trouble } from './noAnswer.ts';

/** admin_player_settings(). */
export type Settings = { name: string; goal: number; off: string[] };
/** As admin_set_player takes it; `setting` is 'name', 'goal' or a story's id. */
export type Change = { setting: string; value: string };
export type Card = 'name' | 'goal' | 'stories';
export const cardOf = (setting: string): Card =>
  setting === 'name' || setting === 'goal' ? setting : 'stories';
export const MAX_NAME = 40;

/** The player's own name field: trimmed, and runs of spaces made one. */
export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** What a typed value would change, or null when it is what they have already. */
export function changeOf(now: Settings, setting: string, value: string): Change | null {
  if (setting === 'name') {
    const clean = cleanName(value);
    return value === now.name || clean === now.name ? null : { setting, value: clean };
  }
  const had =
    setting === 'goal' ? String(now.goal) : now.off.includes(setting) ? 'off' : ('on' as string);
  return value === had ? null : { setting, value };
}

export const changed = (now: Settings, { setting, value }: Change): Settings =>
  setting === 'name'
    ? { ...now, name: value }
    : setting === 'goal'
      ? { ...now, goal: Number(value) }
      : {
          ...now,
          off: [...now.off.filter((s) => s !== setting), ...(value === 'off' ? [setting] : [])],
        };

export const story = (id: string) => STORIES[id] ?? id;
export function doneText({ setting, value }: Change): string {
  if (setting === 'name') return `Changed their name to ${value ? `“${value}”` : '(no name)'}.`;
  if (setting === 'goal') return `Changed their daily goal to ${value} minutes.`;
  return `Switched ${story(setting)} ${value}.`;
}

export function failText(message: string): string {
  const why = trouble(message);
  if (why === 'signedOut') return `${SIGNED_OUT}, so nothing was changed.`;
  return why === 'noAnswer'
    ? 'No answer. That may have gone through.'
    : 'Couldn’t change that. Try again later.';
}
