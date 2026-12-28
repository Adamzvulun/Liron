import { useEffect, useSyncExternalStore } from 'react';
import { onResult, paidLine, watchPaid } from './paidContracts.ts';

const line = () => paidLine();

/** On a round’s result: the daily contract its save paid. Put it under the buttons. */
export function ContractPaid() {
  const words = useSyncExternalStore(watchPaid, line, line);
  useEffect(onResult, []);
  // There before its words, so a screen reader says them as they come.
  return (
    <p className={words ? undefined : 'visually-hidden'} role="status">
      {words}
    </p>
  );
}
