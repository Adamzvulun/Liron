// A person on the corner view's floor, you or a friend, around the middle of their ground.
import { Avatar } from '../../avatar/Avatar.tsx';
import type { Look } from '../../avatar/looks.ts';
import { AVATAR_BOX } from '../../avatar/paint.ts';
import { SIT_DROP } from './use.ts';
import { FIGURE, type Pose } from './walk.ts';

export function Figure({
  look,
  facing,
  sit,
  onDrawn,
}: {
  look: Look;
  facing: Pick<Pose, 'side' | 'flip'>;
  sit: boolean;
  onDrawn?: (look: Look) => void;
}) {
  // No sitting pose from behind (avatar/figure.ts): the body comes down as far, and the legs,
  // which the seat hides, aren't drawn (`data-behind`).
  const drop = sit && facing.side === 'back' ? SIT_DROP : 0;
  return (
    <g
      transform={`translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE + drop})`}
    >
      <Avatar
        look={look}
        {...facing}
        shadow={false}
        pet={false}
        sit={sit}
        onDrawn={onDrawn}
        width={AVATAR_BOX.width * FIGURE}
        height={(AVATAR_BOX.height + 10) * FIGURE}
      />
    </g>
  );
}
