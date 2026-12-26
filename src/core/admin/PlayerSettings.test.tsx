import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { changed, changeOf, doneText, failText, type Settings } from './playerSettings.ts';
import { SettingsView } from './PlayerSettings.tsx';
import { eventText } from './history.ts';

const NOW: Settings = { name: 'Noa', goal: 15, off: [] };
const view = (settings: Settings) =>
  renderToStaticMarkup(
    <SettingsView
      settings={settings}
      draft={null}
      asking={null}
      sending={null}
      result={null}
      onDraft={() => {}}
      onAsk={() => {}}
      onKeep={() => {}}
      onYes={() => {}}
    />,
  );

describe('a player’s settings in the keeper’s room (#1553)', () => {
  it('asks only for a change, with the name cleaned as the player’s own field does', () => {
    expect(changeOf(NOW, 'name', '  Mia    B. ')).toEqual({ setting: 'name', value: 'Mia B.' });
    expect(changeOf(NOW, 'name', '   ')).toEqual({ setting: 'name', value: '' });
    expect(changeOf(NOW, 'name', ' Noa ')).toBeNull();
    expect(changeOf({ ...NOW, name: '' }, 'name', '  ')).toBeNull();
    expect(changeOf({ ...NOW, name: 'a  b' }, 'name', 'a  b')).toBeNull();
    expect(changeOf(NOW, 'goal', '15')).toBeNull();
    expect(changeOf(NOW, 'goal', '20')).toEqual({ setting: 'goal', value: '20' });
    expect(changeOf(NOW, 'morse', 'on')).toBeNull();
    expect(changeOf(NOW, 'morse', 'off')).toEqual({ setting: 'morse', value: 'off' });
  });

  it('shows a saved change before it is read again', () => {
    expect(changed(NOW, { setting: 'name', value: '' }).name).toBe('');
    expect(changed(NOW, { setting: 'goal', value: '20' }).goal).toBe(20);
    expect(changed(NOW, { setting: 'morse', value: 'off' }).off).toEqual(['morse']);
    expect(changed({ ...NOW, off: ['morse'] }, { setting: 'morse', value: 'on' }).off).toEqual([]);
  });

  it('never says an unanswered save failed', () => {
    expect(failText('AbortError')).toBe('No answer. That may have gone through.');
    expect(failText('JWT expired')).toMatch(/nothing was changed/);
    expect(failText('not that one')).toMatch(/^Couldn’t change that/);
  });

  it('says why where trying again can’t help', () => {
    expect(
      failText(
        'new row for relation "profiles" violates check constraint "profiles_display_name_plain"',
      ),
    ).toBe('That name has a character that isn’t allowed.');
    expect(failText("can't target an admin")).toBe('An admin’s settings can’t be changed here.');
  });

  it('says what was done', () => {
    expect(doneText({ setting: 'name', value: '' })).toBe('Changed their name to (no name).');
    expect(doneText({ setting: 'morse', value: 'off' })).toBe('Switched Morse code off.');
  });

  it('shows a goal of their own among the choices, and holds the last story on', () => {
    const html = view({ name: 'Noa', goal: 25, off: ['arabic'] });
    expect(html).toContain('25 minutes a day');
    expect(html).toContain('At least one story stays on.');
    expect(view(NOW)).not.toContain('At least one story stays on.');
  });

  it('words the history, and the name’s change says neither name', () => {
    const said = (what: string, key: string | null) =>
      eventText({ day: '2027-03-04', kind: 'keeper', what, key });
    expect(said('set_name', null)).toBe('You changed their name');
    expect(said('set_goal', '15 → 20')).toBe('You changed their daily goal from 15 to 20 minutes');
    expect(said('set_goal', null)).toBe('You changed their daily goal');
    expect(said('set_stories', 'morse: on → off')).toBe('You switched off Morse code for them');
    expect(said('set_stories', 'arabic: off → on')).toBe('You switched on Arabic for them');
  });
});
