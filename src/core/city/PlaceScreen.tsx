import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { SubjectInfo } from '../subject.ts';
import { useTitle } from '../useTitle.ts';
import { guardTap } from '../player/useDialogFocus.ts';
import { stoodIn } from '../messages/lastPlace.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import { BackLink } from '../ui/BackLink.tsx';
import { PLAQUES, type PlaceId } from './layout.ts';

/** What each place stands on (docs/design/grounds.md). */
const GROUND: Record<PlaceId | 'arena', string> = {
  arena: 'earth',
  tower: 'stone',
  caravanserai: 'earth',
  market: 'cobble',
  board: 'wood',
  house: 'wood',
};

type Step = { to: string; onBack: () => void };
const StepContext = createContext<(step: Step | null) => void>(() => {});

/**
 * Inside a place, a room of its own (a hall's station) leads back to the place, so while it is
 * open this stands where the way to the square was: one way back at a time (#996).
 * `onBack` keeps its identity between renders.
 */
export function StepBack({ to, onBack }: Step) {
  const setStep = useContext(StepContext);
  useLayoutEffect(() => {
    setStep({ to, onBack });
    return () => setStep(null);
  }, [setStep, to, onBack]);
  return null;
}

/**
 * A place's screen. Until halls and houses get their own content (E5, E6, E8, E10), it says
 * what will be there. Focus moves to the title, so screen readers announce the new screen.
 */
export function PlaceScreen({
  place,
  resident,
  children,
  wide,
  title: named,
  back = { href: '/', to: 'Back to the square' },
}: {
  /** A building on the square, or the Arena beyond it (task 3.4). */
  place: PlaceId | 'arena';
  resident?: SubjectInfo;
  /** What the place shows. */
  children: ReactNode;
  /** Room for a two-column screen, like the wardrobe in Your House. */
  wide?: boolean;
  /** A name other than the place's own, e.g. a friend's house (task 3.2). */
  title?: string;
  /** One step up, when that isn't the square. */
  back?: { href: string; to: string };
}) {
  const [step, setStep] = useState<Step | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const own = resident?.place ?? (place === 'arena' ? 'The Arena' : PLAQUES[place].title);
  const name = named ?? own;
  // Only a friend's house is named otherwise.
  useEffect(() => stoodIn(named ? 'A friend’s house' : own), [named, own]);
  useEffect(() => title.current?.focus(), [place, named]);
  useTitle(name);
  return (
    <main
      className={`place-screen${wide ? ' place-screen--wide' : ''}`}
      data-ground={GROUND[place]}
      data-place={place}
      // A hall's sounds are its lessons: no clicks over them (task 4.6).
      data-sound={resident ? 'quiet' : undefined}
      style={{ borderTopColor: resident?.guildColor }}
    >
      {step ? (
        <BackLink
          onClick={() => {
            step.onBack();
            // It is no link: its double tap’s second finds the way to the square there (#1194).
            guardTap();
          }}
        >
          ← {step.to}
        </BackLink>
      ) : (
        <BackLink href={back.href}>← {back.to}</BackLink>
      )}
      <MessageIcon />
      <h1 className="place-screen__title" tabIndex={-1} ref={title}>
        {name}
      </h1>
      {resident && <p className="place-screen__tagline">{resident.tagline}</p>}
      <StepContext value={setStep}>{children}</StepContext>
    </main>
  );
}
