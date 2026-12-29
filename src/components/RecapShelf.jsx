import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { recapYears, undated } from '../lib/recap.js';
import { libraryConfig } from '../lib/media.js';

const SHOWN = 12;

/** On the Stats page: every year there is a recap for, and what this year's is still missing. */
export function RecapShelf({ libraries, onWatch, onOpenItem }) {
  const years = useMemo(() => recapYears(libraries), [libraries]);
  const missing = useMemo(() => undated(libraries), [libraries]);
  if (years.length === 0) return null;
  const now = new Date().getFullYear();
  return (
    <div className="stats stats--recaps">
      <section className="chart" aria-label="Year recaps">
        <div className="chart__head">
          <h2 className="chart__title">Year recaps</h2>
        </div>
        <div className="recap-years">
          {years.map(({ year, count, unlocked }) => (
            <button key={year} type="button" className="recap-year" disabled={!unlocked} onClick={() => onWatch(year)}>
              <strong>{year}</strong>
              <span>{unlocked ? `Watch · ${count} titles` : year === now ? `Opens 31 December · ${count} so far` : `${count} titles`}</span>
            </button>
          ))}
        </div>
        {missing.length > 0 ? (
          <div className="recap-missing">
            <p>{missing.length === 1 ? 'One title has' : `${missing.length} titles have`} no first played date, so no recap can count {missing.length === 1 ? 'it' : 'them'}. Open one to add it.</p>
            <div>
              {missing.slice(0, SHOWN).map(({ library, item }) => (
                <button key={item.id} type="button" className="chip" title={`${libraryConfig(library).label}: ${item.title}`} onClick={() => onOpenItem(library, item.id)}>{item.title}</button>
              ))}
              {missing.length > SHOWN ? <span>and {missing.length - SHOWN} more</span> : null}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Shown once, the first time the app is open on or after 31 December. */
export function RecapInvite({ recap, onAnswer }) {
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);
  const covers = (recap.top.length >= 3 ? recap.top : recap.items).slice(0, 5);
  return createPortal(
    <div className="overlay" onKeyDown={(event) => { if (event.key === 'Escape') onAnswer(false); event.stopPropagation(); }}>
      <section className="sheet recap-invite" role="dialog" aria-modal="true" aria-labelledby="recap-invite-title">
        <div className="recap-invite__covers" aria-hidden="true">
          {covers.map((item) => (item.mainImage ? <img key={item.id} src={window.api.imageUrl(item.mainImage)} alt="" /> : null))}
        </div>
        <h2 id="recap-invite-title">Your {recap.year} recap is ready</h2>
        <p>{recap.total} titles, one year. Turn your sound on.</p>
        <div className="recap-invite__actions">
          <button ref={first} type="button" className="btn btn--primary btn--lg" onClick={() => onAnswer(true)}>Watch it</button>
          <button type="button" className="btn btn--ghost btn--lg" onClick={() => onAnswer(false)}>Later</button>
        </div>
        <p className="recap-invite__note">You can also find it in the sidebar through January, and on the Stats page after that.</p>
      </section>
    </div>,
    document.body,
  );
}
