import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { FellowshipSource } from './fellowship.ts';
import { LeaveNote } from './Notes.tsx';
import { SAMPLE_PREFIX } from './samples.ts';
import { leagueRule, noteSaid, wireWaiting } from './sampleWords.ts';

const FRIEND = '22222222-2222-4222-8222-222222222222';
const SAMPLE = `${SAMPLE_PREFIX}000000000001`;

const letterbox = (friend: string) =>
  renderToStaticMarkup(<LeaveNote friend={friend} name="Basma" source={{} as FellowshipSource} />);

// What the screens say about a sample, and that a real friend's words are as they were (#1216).
describe('a sample’s words', () => {
  it('the letterbox says nothing will be sent', () => {
    expect(letterbox(SAMPLE)).toContain('nothing you leave here is sent');
    expect(letterbox(SAMPLE)).not.toContain('They’ll find it');
    expect(letterbox(FRIEND)).toContain('They’ll find it in their letterbox.');
  });

  it('and that nothing was sent', () => {
    expect(noteSaid(SAMPLE, 'Basma', 'sent')).toBe('Basma is only a sample, so nothing was sent.');
    expect(noteSaid(FRIEND, 'Basma', 'sent')).toBe('sent');
  });

  it('the sample league pays no gold', () => {
    const row = { name: 'Basma', xp: 1, me: false };
    expect(leagueRule([{ ...row, id: SAMPLE }])).toBe(
      'It’s only a sample: no gold is paid for it.',
    );
    expect(leagueRule([{ ...row, id: FRIEND }])).toContain('top 3 earn 30 gold');
  });

  it('a sample never opens a line', () => {
    expect(wireWaiting({ id: SAMPLE, name: 'Basma' })).toBe(
      'Basma is only a sample, and a sample never opens a line.',
    );
    expect(wireWaiting({ id: FRIEND, name: 'Basma' })).toBe(
      'Your line is open. Waiting for Basma to open theirs.',
    );
  });
});
