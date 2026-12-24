// The house, the market and the notice board: views loaded when you go there, not with the
// square (#137). App.tsx loads this file lazily.
import { HallBackdrop } from './city/HallBackdrop.tsx';
import { HOUSE_STAGE, paintHouse } from './city/paintHouse.ts';
import { MARKET_STAGE, paintMarket } from './city/paintMarket.ts';
import { PlacePicture } from './places/PlacePicture.tsx';

export { AchievementWall } from './achievements/AchievementWall.tsx';
export { Wardrobe } from './avatar/Wardrobe.tsx';
export { ChestShelf } from './player/Chests.tsx';
export { Market } from './player/Market.tsx';
export { Ledger } from './player/Ledger.tsx';
export { MilestoneCheck } from './milestone/MilestoneCheck.tsx';
export { Fellowship } from './fellowship/Fellowship.tsx';
export { FriendHouse } from './fellowship/FriendHouse.tsx';
export { CornerHouse } from './home/corner/CornerHouse.tsx';
export { HouseRoom } from './home/HouseRoom.tsx';
export { PartyFeed } from './fellowship/PartyFeed.tsx';
export { Arena } from './fellowship/Arena.tsx';
export { TogetherQuest } from './fellowship/TogetherQuest.tsx';
export { WeeklyLeague } from './fellowship/WeeklyLeague.tsx';

export function HouseBackdrop() {
  return <HallBackdrop id="house" {...HOUSE_STAGE} paint={paintHouse} />;
}

export function MarketBackdrop() {
  return <HallBackdrop id="market" {...MARKET_STAGE} paint={paintMarket} />;
}

// A place's picture, held to the screen while the page scrolls (#1046).
function FixedPicture({ id, place }: { id: string; place: 'arena' | 'notices' }) {
  return (
    <div className="hall-backdrop" aria-hidden="true" data-hall={id}>
      <PlacePicture place={place} />
    </div>
  );
}

export function BoardBackdrop() {
  return <FixedPicture id="board" place="notices" />;
}

export function ArenaBackdrop() {
  return <FixedPicture id="arena" place="arena" />;
}
