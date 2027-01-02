import { useEffect, useRef, useState } from 'react';
import { guardTap } from '../player/useDialogFocus.ts';
import { reloadIfStale } from '../staleTab.ts';
import type { MilestoneKit, SubjectApi, SubjectInfo } from '../subject.ts';
import { ANSWERS, STATEMENTS } from './milestone.ts';
import { Button } from '../ui/Button.tsx';
import { moveFocus } from '../ui/screenFocus.ts';
import './milestone.css';

/** What the check needs of a subject: its info, its kit once loaded, and its own api. */
export interface CheckSubject {
  info: SubjectInfo;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each subject has its own state
  api: SubjectApi<any>;
}

/**
 * A step just come to, or its waiting line: it takes the focus, and the check is brought into sight
 * from its title, which so is never half under the way back (#1700).
 */
const arrive = (line: HTMLElement | null) => {
  moveFocus(line);
  line?.closest('.milestone')?.scrollIntoView({ block: 'start' });
};

/** A slow save shows: brought into sight if it isn't, and the focus stays. */
const inSight = (line: HTMLElement | null) => line?.scrollIntoView({ block: 'nearest' });

/**
 * The milestone check (docs/game/milestone-check.md), in Your House beside the ledger: for each
 * guild you've started, six can-do statements, then a short probe. Each guild's row is saved as
 * soon as its probe ends. The probe changes no review or rating.
 */
export function MilestoneCheck({
  subjects,
  onSave,
}: {
  subjects: readonly CheckSubject[];
  /** Saves one guild's check; rejects if it couldn't. */
  onSave: (subject: string, answers: number[], probe: number | null) => Promise<void>;
}) {
  // The guilds being checked, fixed when the check starts: the compass may move meanwhile.
  const [queue, setQueue] = useState<CheckSubject[]>([]);
  const [at, setAt] = useState<number | null>(null);
  // Sticky for the whole run: the guilds whose check couldn't be loaded or saved, and those left early.
  const [unloaded, setUnloaded] = useState<string[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  /** At least one guild's check was saved in this run. */
  const [saved, setSaved] = useState(false);
  const current = at === null ? undefined : queue[at];
  const next = () => {
    // The next step puts other controls under the finger: a double tap’s second presses nothing.
    guardTap();
    if (at !== null && at + 1 < queue.length) return setAt(at + 1);
    setAt(null);
    setDone(true);
  };
  if (subjects.length === 0) return null;
  return (
    <section className="ledger__page milestone" aria-labelledby="milestone-title">
      <h3 id="milestone-title" className="ledger__place">
        The milestone check
      </h3>
      {current ? (
        <Step
          key={current.info.id}
          subject={current}
          onSave={async (answers, probe) => {
            try {
              await onSave(current.info.id, answers, probe);
              setSaved(true);
            } catch {
              setFailed((f) => [...f, current.info.place]);
            }
            next();
          }}
          onSkip={() => {
            setSkipped((f) => [...f, current.info.place]);
            next();
          }}
          onFail={() => {
            setUnloaded((f) => [...f, current.info.place]);
            next();
          }}
        />
      ) : (
        <>
          <p className="ledger__note" ref={done ? arrive : undefined}>
            {done
              ? `Finished.${saved ? ' Any new points are on the ledger above.' : ''}`
              : 'About five minutes, once a month. Say what you can do, then show it. Nothing here changes your reviews or ratings.'}
          </p>
          {failed.length > 0 && (
            <p className="ledger__note" role="alert">
              Couldn’t save: {failed.join(', ')}. Check your connection and take the check again.
            </p>
          )}
          {unloaded.length > 0 && (
            <p className="ledger__note" role="alert">
              Couldn’t load, so not saved: {unloaded.join(', ')}. Check your connection and take the
              check again.
            </p>
          )}
          {skipped.length > 0 && (
            <p className="ledger__note">Left early, so not saved: {skipped.join(', ')}.</p>
          )}
          <p className="ledger__note">
            One check a day for each guild is kept: a second one on the same day isn’t saved.
          </p>
          {/* The first statement comes under the finger: a double tap’s second picks nothing. */}
          <Button
            onClick={() => (
              guardTap(),
              setSaved(false),
              setDone(false),
              setFailed([]),
              setSkipped([]),
              setUnloaded([]),
              setQueue([...subjects]),
              setAt(0)
            )}
          >
            {done ? 'Take it again' : 'Take the check'}
          </Button>
        </>
      )}
    </section>
  );
}

function Step({
  subject,
  onSave,
  onSkip,
  onFail,
}: {
  subject: CheckSubject;
  onSave: (answers: number[], probe: number | null) => Promise<void>;
  onSkip: () => void;
  /** The guild's check or what it asks about couldn't be loaded. */
  onFail: () => void;
}) {
  const [kit, setKit] = useState<MilestoneKit | null>(null);
  const [failed, setFailed] = useState(false);
  const [answers, setAnswers] = useState<(number | undefined)[]>([]);
  const [probing, setProbing] = useState(false);
  // A step ends once: with its score on the way, however slowly, nothing saves or leaves again.
  const over = useRef(false);
  const [saving, setSaving] = useState(false);
  const end = (how: () => void) => {
    if (over.current) return;
    over.current = true;
    how();
  };
  useEffect(() => {
    let live = true;
    void subject.info.milestone?.().then(
      (kit) => live && setKit(kit),
      (e: unknown) => {
        if (!live) return;
        console.warn('The check couldn’t be loaded', e);
        // While the page reloads itself, the waiting line stays.
        if (!reloadIfStale(e)) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [subject]);
  if (failed || (!kit && !subject.info.milestone))
    return (
      <p className="ledger__note" ref={arrive}>
        This guild’s check couldn’t be loaded. <Button onClick={onFail}>Go on</Button>
      </p>
    );
  if (!kit)
    return (
      <p className="ledger__note" role="status" ref={arrive}>
        Opening the check…
      </p>
    );
  if (probing)
    return (
      <>
        <h4 className="milestone__guild" ref={arrive}>
          {subject.info.place}: show it
        </h4>
        <kit.Probe
          api={subject.api}
          busy={saving}
          onSkip={() => end(onSkip)}
          onFail={() => end(onFail)}
          onDone={(percent) =>
            end(() => {
              setSaving(true);
              void onSave(
                answers.map((a) => a ?? 0),
                percent,
              );
            })
          }
        />
        {/* Always there, so a screen reader hears the words come. Below, so no button moves. */}
        <p className="ledger__note" role="status">
          {saving && (
            <span className="milestone__saving" ref={inSight}>
              Saving…
            </span>
          )}
        </p>
      </>
    );
  const ready = answers.filter((a) => a !== undefined).length === STATEMENTS;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        // The probe comes under the finger: a double tap’s second presses nothing.
        guardTap();
        setProbing(true);
      }}
    >
      <h4 className="milestone__guild" ref={arrive}>
        {subject.info.place}: can you?
      </h4>
      {kit.statements.map((text, i) => (
        <fieldset key={text} className="milestone__can">
          <legend>{text}</legend>
          {ANSWERS.map((label, value) => (
            <label key={label} className={answers[i] === value ? 'is-picked' : ''}>
              <input
                type="radio"
                name={`can${i}`}
                checked={answers[i] === value}
                onChange={() => setAnswers((a) => Object.assign([...a], { [i]: value }))}
              />
              {label}
            </label>
          ))}
        </fieldset>
      ))}
      <Button type="submit" disabled={!ready}>
        Next: show it
      </Button>
    </form>
  );
}
