// A friend who climbs where your copy of their house has no stairs is said once (#1387).
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { STARTER } from '../home/layout.ts';
import { FriendHouse } from './FriendHouse.tsx';

const at = vi.hoisted(() => ({ states: [] as unknown[], room: 'home', news: vi.fn(() => []) }));
vi.mock('react', async (real) => {
  const react = await real<typeof import('react')>();
  return {
    ...react,
    useState: (first: unknown) =>
      at.states.length ? [at.states.shift(), () => {}] : react.useState(first),
  };
});
vi.mock('../home/corner/useNews.ts', () => ({ useNews: at.news }));
vi.mock('../home/live.ts', async (real) => ({
  ...(await real<object>()),
  useGathering: () => [
    [{ id: 'b', name: 'Basma', room: at.room, at: [2, 2], seat: null }],
    () => {},
  ],
}));
vi.mock('../home/corner/CornerRoom.tsx', () => ({ CornerRoom: () => null }));

const card = { id: 'b', name: 'Basma', look: { build: 'average', gear: {} } };
/** What is told of Basma, while you are downstairs and they are in `room`. */
const told = (room: 'home' | 'roof', roof: typeof STARTER | null) => {
  at.room = room;
  at.states = [{ card, layout: STARTER, roof }, 'home', 0];
  renderToStaticMarkup(<FriendHouse id="b" source={{} as never} look={card.look as never} />);
  return (at.news.mock.lastCall as unknown as [unknown])[0];
};

it('keeps one floor for a friend when there are no stairs to name', () => {
  const home = told('home', null);
  expect(told('roof', null)).toEqual(home);
});

it('still tells of a climb where there are stairs', () => {
  expect(told('roof', STARTER)).toMatchObject([
    { room: 'roof', words: 'Basma is home, up on the roof now.' },
  ]);
});
