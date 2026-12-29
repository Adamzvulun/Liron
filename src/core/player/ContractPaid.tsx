import { useEffect, useSyncExternalStore } from 'react';
import { onResult, paidLine, watchPaid } from './paidContracts.ts';
import '../road/road.css';

/** On a round’s result: the daily contract its save paid. road.css puts it under the buttons. */
export function ContractPaid() {
  const words = useSyncExternalStore(watchPaid, paidLine, paidLine);
  useEffect(onResult, []);
  // There before its words, so a screen reader says them as they come.
  return (
    <p className={words ? 'contract-paid' : 'visually-hidden'} role="status">
      {words}
    </p>
  );
}
