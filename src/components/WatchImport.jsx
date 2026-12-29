import { useEffect, useMemo, useRef, useState } from 'react';
import CloseButton from './CloseButton.jsx';
import { createPortal } from 'react-dom';
import { steamDuplicate } from '../lib/steam-import.js';

const MATCH_BATCH = 20;
const IMPORT_BATCH = 10;
const PAGE = 75;

const SIMKL_EXTENSION = 'https://chromewebstore.google.com/detail/enhancer-for-netflix-crun/dbpjfmehfpcgmlpfnfilcnhbckmecmca';
const TRAKT_EXTENSION = 'https://chromewebstore.google.com/detail/universal-trakt-scrobbler/mbhadeogepkjdjeikcckdkjdjhhkhlid';

/** What to do on each site to get a file. `link` steps open the page in the browser. */
const SOURCES = [
  {
    key: 'netflix',
    name: 'Netflix',
    steps: [
      { text: 'Open Netflix in your browser and sign in.', link: ['Open Netflix account', 'https://www.netflix.com/account'] },
      { text: 'Click Profiles, then your own profile.' },
      { text: 'Click Viewing activity.' },
      { text: 'Scroll to the bottom and click Download all. A file called NetflixViewingHistory.csv is saved.' },
      { text: 'Come back here, click Choose file and pick that file.' },
    ],
    note: 'Netflix lists everything you pressed play on, even for a minute, so untick anything you did not really watch.',
  },
  {
    key: 'crunchyroll',
    name: 'Crunchyroll',
    steps: [
      { text: 'Crunchyroll has no download of its own, so a free Simkl account collects your history. Make one and sign in.', link: ['Open Simkl', 'https://simkl.com/'] },
      { text: 'Add Simkl’s browser extension.', link: ['Open the extension', SIMKL_EXTENSION] },
      { text: 'In the extension, switch on Crunchyroll, then wait for it to finish importing.' },
      { text: 'On Simkl’s backup page, use the free download of the .zip with .json files (free once a month).', link: ['Open Simkl backup', 'https://simkl.com/apps/backup/'] },
      { text: 'Come back here, click Choose file and pick the .zip. You do not need to unzip it.' },
    ],
    note: 'The extension is made by Simkl, not by Game Ranker or Crunchyroll, and some of its reviews say syncing does not always work.',
  },
  {
    key: 'trakt',
    name: 'Prime, HBO Max and more',
    steps: [
      { text: 'These services have no simple download, so a free Trakt account collects your history. Make one and sign in.', link: ['Open Trakt', 'https://trakt.tv/'] },
      { text: 'Add the Universal Trakt Scrobbler browser extension and connect it to Trakt.', link: ['Open the extension', TRAKT_EXTENSION] },
      { text: 'In the extension, open the history sync, choose your service and sync what you watched.' },
      { text: 'On Trakt, open Settings, then Data, and click Export now under Raw Export. Save the .zip when it is ready.', link: ['Open Trakt data', 'https://trakt.tv/settings/data'] },
      { text: 'Come back here, click Choose file and pick the .zip. You do not need to unzip it.' },
    ],
    note: 'The extension is made by other people, and which services it can read changes. Already using Trakt? Start at step 4.',
  },
  {
    key: 'letterboxd',
    name: 'Letterboxd',
    steps: [
      { text: 'Open Letterboxd’s data settings and sign in.', link: ['Open Letterboxd settings', 'https://letterboxd.com/settings/data/'] },
      { text: 'Click Export your data and save the .zip.' },
      { text: 'Come back here, click Choose file and pick the .zip. You do not need to unzip it.' },
    ],
    note: 'Letterboxd is movies only. Your star ratings there are not copied.',
  },
  {
    key: 'list',
    name: 'Your own list',
    steps: [
      { text: 'For Disney+ or anything else: open Notepad and type one movie or show per line.' },
      { text: 'Save it as a .txt file.' },
      { text: 'Come back here, click Choose file and pick it.' },
    ],
    note: 'A spreadsheet saved as .csv works too, as long as one column is called Title. Columns called Year and Type (movie or show) make the matching better.',
  },
];

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export default function WatchImport({ movies, series, onImport, onClose }) {
  const [source, setSource] = useState(SOURCES[0]);
  const [found, setFound] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const alive = useRef(true);
  const stop = useRef(false);
  const busyRef = useRef(false);
  const dialog = useRef(null);

  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement;
    dialog.current?.focus();
    return () => { alive.current = false; stop.current = true; previous?.focus?.(); };
  }, []);

  useEffect(() => {
    const handle = (event) => {
      // Keep app-wide ranking shortcuts out of this modal.
      if (event.key === 'Escape') { event.preventDefault(); if (!busyRef.current) onClose(); }
      if (event.key === 'Tab') {
        const controls = [...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled), summary')]
          .filter((node) => node.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        const at = document.activeElement;
        if (event.shiftKey && (at === first || at === dialog.current)) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && at === last) { event.preventDefault(); first?.focus(); }
      }
      event.stopPropagation();
    };
    const element = dialog.current;
    element.addEventListener('keydown', handle);
    return () => element.removeEventListener('keydown', handle);
  }, [onClose]);

  // A button that disables itself drops the focus, and Escape and Tab with it.
  useEffect(() => {
    const at = document.activeElement;
    if (at?.disabled || !dialog.current?.contains(at)) dialog.current?.focus();
  }, [busy]);

  const duplicateOf = (match) => steamDuplicate(match, match.library === 'movies' ? movies : series);
  const rows = useMemo(() => (found?.rows ?? []).map((row) => ({ ...row, duplicate: duplicateOf(row.match) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [found, movies, series]);
  const filtered = rows.filter((row) => row.match.title.toLowerCase().includes(query.trim().toLowerCase()));
  const selectable = filtered.filter((row) => row.duplicate?.kind !== 'exact');
  const chosen = rows.filter((row) => selected.has(row.key) && row.duplicate?.kind !== 'exact');
  const maxPage = Math.max(0, Math.ceil(filtered.length / PAGE) - 1);
  const currentPage = Math.min(page, maxPage);

  async function run(task) {
    if (busyRef.current) return;
    busyRef.current = true;
    stop.current = false;
    setBusy(true); setError('');
    try { await task(); }
    catch (failure) { if (alive.current) { setError(failure.message); setProgress(''); } }
    finally { busyRef.current = false; if (alive.current) setBusy(false); }
  }

  const chooseFile = () => run(async () => {
    const file = await window.api.pickWatchHistory();
    if (!file || !alive.current) return;
    if (!file.ok) throw new Error(file.error ?? 'Could not read that file.');
    setFound(null); setSelected(new Set()); setQuery(''); setPage(0);

    // Seasons, spellings and episodes can all lead to one show, so rows are kept per catalog entry.
    const byId = new Map();
    const missed = [];
    const failed = [];
    let lastError = '';
    let checked = 0;
    for (; checked < file.titles.length && !stop.current; checked += MATCH_BATCH) {
      const batch = file.titles.slice(checked, checked + MATCH_BATCH);
      setProgress(`Finding ${checked + 1}–${checked + batch.length} of ${plural(file.titles.length, 'title')} from ${file.source}…`);
      const response = await window.api.matchWatched(file.sessionId, batch.map((title) => title.key));
      if (!alive.current) return;
      if (!response?.ok) throw new Error(response?.error ?? 'Could not look up those titles.');
      const names = new Map(batch.map((title) => [title.key, title]));
      for (const { key, match, error: problem } of response.results) {
        const { title, count, date } = names.get(key);
        if (problem) { failed.push(title); lastError = problem; continue; }
        if (!match) { missed.push(title); continue; }
        const id = `${match.library}:${match.remoteId}`;
        const known = byId.get(id);
        if (known) {
          known.count += count;
          if (date && (!known.date || date < known.date)) known.date = date;
        } else byId.set(id, { key, match, count, date });
      }
      // Offline, or the catalog is down: no point asking hundreds more times.
      if (failed.length === batch.length && !byId.size && !missed.length) throw new Error(lastError);
    }
    const list = [...byId.values()].sort((a, b) => a.match.title.localeCompare(b.match.title));
    setFound({
      ...file, rows: list, missed, failed,
      skipped: Math.max(0, file.titles.length - checked) + file.cut,
    });
    setSelected(new Set(list.filter((row) => !duplicateOf(row.match)).map((row) => row.key)));
    setProgress('');
  });

  const importChosen = () => run(async () => {
    const list = chosen;
    let added = 0;
    let coversMissing = 0;
    try {
      for (let i = 0; i < list.length && !stop.current; i += IMPORT_BATCH) {
        setProgress(`Importing ${i + 1}–${Math.min(i + IMPORT_BATCH, list.length)} of ${list.length}…`);
        const response = await window.api.importWatched(found.sessionId, list.slice(i, i + IMPORT_BATCH).map((row) => row.key));
        if (!alive.current) return;
        if (!response?.ok) throw new Error(response?.error ?? 'Import failed.');
        const dates = new Map(list.map((row) => [row.key, row.date]));
        added += onImport(response.entries.map((entry) => ({ ...entry, watched: dates.get(entry.key) ?? '' })));
        coversMissing += response.entries.filter((entry) => !entry.file).length;
        const done = new Set(response.entries.map((entry) => entry.key));
        setSelected((current) => new Set([...current].filter((key) => !done.has(key))));
      }
    } catch (failure) {
      throw new Error(added ? `${failure.message} ${added} were added before this; importing again skips them.` : failure.message);
    }
    setProgress([
      `${plural(added, 'title')} added to Unrated in Movies and Series.`,
      stop.current ? 'Stopped; what was already added is kept.' : '',
      coversMissing ? `${plural(coversMissing, 'cover')} could not be downloaded; you can add artwork on the title’s page.` : '',
    ].filter(Boolean).join(' '));
  });

  const toggle = (key, on) => setSelected((current) => {
    const next = new Set(current);
    if (on) next.add(key); else next.delete(key);
    return next;
  });

  return createPortal(
    <div className="overlay" onPointerDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section ref={dialog} aria-busy={busy} tabIndex={-1} className="sheet steam-import" role="dialog" aria-modal="true" aria-labelledby="watch-title" aria-describedby="watch-description">
        <header className="steam-import__heading">
          <div>
            <h2 id="watch-title">Import your movies and shows</h2>
            <p id="watch-description">Get a file of what you have watched, then pick it here. Movies go to Movies and shows go to Series, all unrated. Nothing you already have is changed.</p>
          </div>
          <CloseButton disabled={busy} onClick={onClose} label="Close import" />
        </header>
        <div className="steam-collection-switch steam-import__platforms" role="group" aria-label="Import from">
          {SOURCES.map((option) => (
            <button key={option.key} className={`btn ${source.key === option.key ? 'btn--primary' : 'btn--ghost'}`}
              aria-pressed={source.key === option.key} disabled={busy} onClick={() => { setSource(option); setFound(null); setProgress(''); setError(''); }}>{option.name}</button>
          ))}
        </div>

        <div className="steam-import__form">
          {/* Once there is a list to check, it needs the room more than the steps do. */}
          {found ? null : <><ol className="watch-import__steps">
            {source.steps.map((step) => (
              <li key={step.text}>
                <span>{step.text}</span>
                {step.link ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => window.api.openExternal(step.link[1])}>{step.link[0]}</button> : null}
              </li>
            ))}
          </ol>
          <p className="steam-import__help">{source.note}</p></>}
          <div className="steam-import__actions">
            <button className={`btn ${found?.rows.length ? 'btn--ghost' : 'btn--primary'}`} disabled={busy} onClick={chooseFile}>{found ? 'Choose another file' : 'Choose file'}</button>
            {busy ? <button className="btn btn--ghost" onClick={() => { stop.current = true; }}>Stop</button> : null}
          </div>
        </div>

        {error ? <p className="steam-import__error" role="alert">{error}</p> : null}
        {progress ? <p role="status" aria-live="polite">{progress}</p> : null}

        {found ? <>
          <p className="steam-import__help">
            Found {plural(rows.filter((row) => row.match.library === 'movies').length, 'movie')} and {plural(rows.filter((row) => row.match.library === 'series').length, 'show')} in the file from {found.source}.
            {found.skipped ? ` ${plural(found.skipped, 'title')} not checked.` : ''} {found.source === 'Netflix' ? 'Untick anything wrong or that you did not really watch, then import.' : 'Untick anything wrong, then import.'}
          </p>
          {rows.length ? <>
            <div className="steam-import__toolbar">
              <input className="steam-import__input" aria-label="Search found titles" placeholder="Find a title…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} />
              <button className="btn btn--ghost" disabled={busy} onClick={() => setSelected((current) => new Set([...current, ...selectable.map((row) => row.key)]))}>Select shown ({selectable.length})</button>
              <button className="btn btn--ghost" disabled={busy} onClick={() => setSelected(new Set())}>Clear selection</button>
            </div>
            <div className="steam-import__list" aria-label="Titles found">
              {filtered.slice(currentPage * PAGE, (currentPage + 1) * PAGE).map((row) => {
                const exact = row.duplicate?.kind === 'exact';
                const show = row.match.library === 'series';
                return (
                  <label className={`steam-import__row${exact ? ' is-duplicate' : ''}`} key={row.key}>
                    <input type="checkbox" disabled={busy || exact} checked={selected.has(row.key) && !exact} onChange={(event) => toggle(row.key, event.target.checked)} />
                    <img className="watch-import__art" src={window.api.catalogImageUrl(row.match.thumbUrl) ?? undefined} alt="" loading="lazy" />
                    <span>
                      <strong>{row.match.title}</strong>
                      <small>{exact ? 'Already in your library, will be skipped' : row.duplicate
                        ? `You already have a ${show ? 'show' : 'movie'} called ${row.duplicate.item.title}. Tick only if this is a different one.`
                        : [show ? 'Show' : 'Movie', row.match.year, show && row.count > 1 ? `${row.count} episodes in the file` : ''].filter(Boolean).join(' · ')}</small>
                    </span>
                  </label>
                );
              })}
              {!filtered.length ? <p>No titles match that search.</p> : null}
            </div>
            {maxPage > 0 ? <div className="steam-import__toolbar">
              <button className="btn btn--ghost" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
              <span>Page {currentPage + 1} of {maxPage + 1}</span>
              <button className="btn btn--ghost" disabled={currentPage === maxPage} onClick={() => setPage(currentPage + 1)}>Next</button>
            </div> : null}
          </> : null}
          {found.failed.length ? <p className="steam-import__error">{plural(found.failed.length, 'title')} could not be looked up because the connection failed. Choose the file again to retry.</p> : null}
          {found.missed.length ? <details className="watch-import__missed">
            <summary>{plural(found.missed.length, 'title')} not recognised</summary>
            <p>Add these yourself with Add Movie or Add Series if you want them.</p>
            <ul>{found.missed.map((title, index) => <li key={`${title}-${index}`}>{title}</li>)}</ul>
          </details> : null}
          {rows.length ? <footer className="steam-import__footer">
            <span>{chosen.length} selected · no ratings assigned</span>
            <button className="btn btn--primary" disabled={busy || !chosen.length} onClick={importChosen}>Import {plural(chosen.length, 'title')}</button>
          </footer> : null}
        </> : null}
      </section>
    </div>, document.body,
  );
}
