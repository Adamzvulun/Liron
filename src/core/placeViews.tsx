// The house, the market and the notice board: views loaded when you go there, not with the
// square (#137). App.tsx loads this file lazily.
import { HallBackdrop } from './city/HallBackdrop.tsx';
import { HOUSE_STAGE, paintHouse } from './city/paintHouse.ts';
import { StationPicture } from './places/StationPicture.tsx';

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
export { ArenaHall as Arena } from './fellowship/Arena.tsx';
export { TogetherQuest } from './fellowship/TogetherQuest.tsx';
export { WeeklyLeague } from './fellowship/WeeklyLeague.tsx';

export function HouseBackdrop() {
  return <HallBackdrop id="house" {...HOUSE_STAGE} paint={paintHouse} />;
}

export function BoardBackdrop() {
  return <StationPicture place="notices" plain />;
}

export function MarketBackdrop() {
  return <StationPicture place="market" plain />;
}

export function ArenaBackdrop() {
  return <StationPicture place="arena" plain />;
}
