// Pairs in the Caravanserai (#1914): the shared table with Arabic cards.
import { useEffect, useState } from 'react';
import { Pairs } from '../../../core/pairs/Pairs.tsx';
import type { SubjectApi } from '../../../core/subject.ts';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { NoDeck } from '../NoDeck.tsx';
import { arabicPairs, fewLine, samplePair } from './cards.tsx';
import { dealGame } from './deal.ts';
import { loadPairs, type Loaded } from './load.ts';

const INTRO = {
  words:
    'Half the cards play a word, half show one. Turn over two. If they belong together, they stay open.',
  letters:
    'Half the cards play a word, half show a letter. Turn over two. If the word starts with the letter, they stay open.',
};

export function ArabicPairs({ api }: { api: SubjectApi }) {
  const [loaded, setLoaded] = useState<Loaded | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    loadPairs(api).then(
      (l) => live && setLoaded(l),
      (e: unknown) => {
        console.warn('pairs: the cards couldn’t be loaded', e);
        if (live) setLoaded('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [api]);
  return <ArabicTable api={api} loaded={loaded} />;
}

export function ArabicTable({
  api,
  loaded,
}: {
  api: SubjectApi;
  loaded: Loaded | 'failed' | null;
}) {
  if (loaded === 'failed') return <FailedCard>The cards couldn’t be found.</FailedCard>;
  if (!loaded) return <p className="arabic__loading">Lighting the lamps…</p>;
  const { progress, items, first } = loaded;
  if (items.length === 0) return <NoDeck what="words" />;
  const kind = 'kind' in first ? first.kind : first.of;
  // The Caravanserai’s look for the start and result cards (arabic.css).
  return (
    <div className="arabic">
      <Pairs
        intro={INTRO[kind]}
        few={'missing' in first ? fewLine(first) : null}
        sample={samplePair(kind)}
        pick={() => {
          const game = dealGame(progress, items, Math.random);
          return 'kind' in game ? arabicPairs(game, api) : [];
        }}
        finish={(key) => api.finishPairs(key)}
      />
    </div>
  );
}
