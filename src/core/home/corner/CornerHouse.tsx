// Your own house in the corner view, with the friends who come by (#1026, the-home.md §17).
import type { ComponentProps } from 'react';
import { companyLine, useCompany, type Company, type LiveApi } from '../live.ts';
import { CornerRoom } from './CornerRoom.tsx';

export function CornerHouse({
  live,
  company,
  ...room
}: ComponentProps<typeof CornerRoom> & {
  live?: LiveApi;
  company?: Company;
}) {
  const [guests, move] = useCompany(live, company, true);
  return (
    <CornerRoom
      {...room}
      friends={guests.filter((g) => g.room === 'home')}
      onMove={move}
      whoIsHome={companyLine(guests, 'home')}
    />
  );
}
