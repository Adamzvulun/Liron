import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from '../Link.tsx';
import {
  ChallengeError,
  type ChallengeProblem,
  ROUND_NAMES,
  type RoundKind,
  type RoundsApi,
  type ScoredRound,
} from './challenges.ts';
import { Button } from '../ui/Button.tsx';
import './challenges.css';

const PROBLEM: Record<ChallengeProblem, (name: string) => string> = {
  open: (name) => `${name} already has three of your challenges waiting.`,
  'daily-limit': () => 'That’s ten challenges today. More tomorrow.',
  'not-friends': (name) => `${name} isn’t in your Fellowship any more.`,
  sample: (name) => `${name} is only a sample, so nothing was sent.`,
  failed: () => 'That couldn’t be sent. Try again in a moment.',
};

const NEXT: Record<RoundKind, string> = { rush: 'rush', words: 'Codebook round' };

/**
 * Under a round's result (task 3.4, docs/game/challenges.md §4): what became of the challenge
 * the round was for, and "Challenge a friend with this score". Shows nothing when there is
 * neither.
 */
export function ChallengeOffer({ rounds, round }: { rounds: RoundsApi; round: ScoredRound }) {
  const [friends, setFriends] = useState<{ id: string; name: string }[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  // By id: two friends without a name are both "A traveler" (review, 2026-11-19).
  const [sent, setSent] = useState<{ id: string; name: string }[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [recorded, setRecorded] = useState(round.recorded);
  const [tries, setTries] = useState(0);
  const [resending, setResending] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  const { answered, unsent } = recorded;
  const missed = unsent?.why === 'missed';

  // “Send it again” has gone, and the keyboard's place with it: the new line takes it.
  // Before the hall's own catch of a lost focus (screenFocus.ts) sees it, hence a layout effect.
  useLayoutEffect(() => {
    if (tries && !missed && document.activeElement === document.body) line.current?.focus();
  }, [tries, missed]);

  useEffect(() => {
    let live = true;
    rounds.friends().then(
      (f) => live && setFriends(f),
      () => live && setFriends((had) => had ?? []),
    );
    return () => {
      live = false;
    };
    // Read again after each try: a line that was down may have lost this read too.
  }, [rounds, tries]);

  const offer = recorded.scored !== false && friends && friends.length > 0;
  if (!answered && !unsent && !offer) return null;

  const again = () => {
    if (!unsent) return;
    setResending(true);
    void unsent.again().then((next) => {
      setResending(false);
      setRecorded(next);
      setTries((n) => n + 1);
    });
  };

  const send = (f: { id: string; name: string }) => {
    setSending(f.id);
    setProblem(null);
    rounds.send(f.id, round.sessionId).then(
      () => {
        setSending(null);
        setSent((s) => [...s, f]);
      },
      (e: unknown) => {
        setSending(null);
        const p = e instanceof ChallengeError ? e.problem : 'failed';
        setProblem(PROBLEM[p](f.name));
      },
    );
  };

  return (
    <div className="challenge-offer">
      {(answered || unsent) && (
        // A new element for each try, so the same words are read out again.
        <p
          key={tries}
          ref={line}
          tabIndex={-1}
          className={missed ? 'challenge-offer__problem' : 'challenge-offer__answered'}
          role={missed ? 'alert' : 'status'}
        >
          {answered ? (
            <>
              You answered {answered.name}’s challenge: {answered.name} {answered.theirs}, you{' '}
              {round.score}. <Link href="/arena">See it in the Arena</Link>
            </>
          ) : unsent?.why === 'closed' ? (
            <>
              {unsent.name}’s challenge has closed, so your answer wasn’t sent.{' '}
              {/* An earlier round may have answered it. */}
              <Link href="/arena">See it in the Arena</Link>
            </>
          ) : unsent?.why === 'old' ? (
            `This round is too old to send now. ${unsent.name}’s challenge is still open: your next ${NEXT[round.kind]} here answers it.`
          ) : tries ? (
            'It still didn’t get through. Check your connection and try again.'
          ) : (
            `Your answer to ${unsent?.name}’s challenge didn’t get through.`
          )}
        </p>
      )}
      {missed && (
        <Button kind="plain" busy={resending} onClick={again}>
          {resending ? 'Sending…' : 'Send it again'}
        </Button>
      )}
      {offer && (
        <>
          {sent.length > 0 && (
            <p className="challenge-offer__sent" role="status">
              Sent to {sent.map((s) => s.name).join(' and ')}.
            </p>
          )}
          {problem && (
            <p className="challenge-offer__problem" role="alert">
              {problem}
            </p>
          )}
          {picking ? (
            <div className="challenge-offer__friends" role="group" aria-label="Challenge a friend">
              <p className="challenge-offer__ask">
                Who gets {ROUND_NAMES[round.kind]} to beat {round.score}?
              </p>
              {friends.map((f) => (
                <Button
                  key={f.id}
                  kind="plain"
                  disabled={sending !== null || sent.some((s) => s.id === f.id)}
                  onClick={() => send(f)}
                >
                  {sending === f.id ? 'Sending…' : f.name}
                </Button>
              ))}
            </div>
          ) : (
            <Button kind="plain" onClick={() => setPicking(true)}>
              Challenge a friend with this score
            </Button>
          )}
        </>
      )}
    </div>
  );
}
