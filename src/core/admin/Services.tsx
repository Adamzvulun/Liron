import { useEffect, useState } from 'react';
import { serviceLines, type Services, type ServicesSource } from '../services.ts';

/** Which of the site's AI services have a key (#316): the keeper can act on it, a player can't (#969). */
export function ServicesView({ data }: { data: Services | null | 'error' }) {
  return (
    // Usage's box above, so the two headings match.
    <section className="admin-usage" aria-labelledby="admin-services-h">
      <h2 id="admin-services-h">Services</h2>
      {data === null ? (
        <p role="status">Checking services…</p>
      ) : data === 'error' ? (
        <p role="alert">Couldn’t check the services. Try again later.</p>
      ) : (
        <ul className="admin-services">
          {serviceLines(data).map((s) => (
            <li key={s.name}>
              {s.name}: {s.ready ? 'ready' : 'not set up on this site'}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ServicesPanel({ source }: { source?: ServicesSource }) {
  const [data, setData] = useState<Services | null | 'error'>(source ? null : 'error');
  useEffect(() => {
    let live = true;
    void source?.().then((s) => live && setData(s ?? 'error'));
    return () => {
      live = false;
    };
  }, [source]);
  return <ServicesView data={data} />;
}
