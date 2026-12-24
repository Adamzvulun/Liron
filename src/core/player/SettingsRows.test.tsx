import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ActionRow, OpenRow, SwitchRow } from './SettingsRows.tsx';

// Opening and closing are in tests/e2e/settings.spec.ts: there is no DOM here.
describe('Settings’ rows', () => {
  it('an open row starts closed, says so, and is named by its title alone', () => {
    const html = renderToStaticMarkup(
      <OpenRow title="Password" note="Change it">
        the form
      </OpenRow>,
    );
    expect(html).toMatch(/<button[^>]* aria-expanded="false"[^>]*>Password<\/button>/);
    expect(html).not.toContain('the form');
    const [, describedBy] = /aria-describedby="([^"]+)"/.exec(html) ?? [];
    expect(html).toContain(`<small id="${describedBy}"`);
  });

  it('a busy row refuses presses and keeps the keyboard’s place', () => {
    const html = renderToStaticMarkup(<ActionRow title="Download" busy onClick={() => {}} />);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/ disabled/);
  });

  it('a row with a second button keeps it apart, under the row', () => {
    const html = renderToStaticMarkup(
      <ActionRow
        title="Sign out"
        anyway={{ label: 'Sign out anyway', onPress: () => {} }}
        onClick={() => {}}
      />,
    );
    expect(html).toMatch(
      /<\/small>.*<\/div><div class="settings__part"><button[^>]*>Sign out anyway</,
    );
  });

  it('a switch is named by its title and described by its line', () => {
    const html = renderToStaticMarkup(
      <SwitchRow title="Clicks" note="All of them" checked onChange={() => {}} />,
    );
    const [, id] = /for="([^"]+)"/.exec(html) ?? [];
    expect(html).toMatch(new RegExp(`<input id="${id}"[^>]* role="switch"`));
    expect(html).toContain(`aria-describedby="${id}-note"`);
    expect(html).toContain(`<small id="${id}-note"`);
  });
});
