import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ContextMenu from './ContextMenu.jsx';
import SaveIndicator from './SaveIndicator.jsx';
import { IS_WEB } from '../lib/platform.js';

export const VIEWS = [
  { key: 'board', label: 'Board' },
  { key: 'next' }, // named per library: you play a game but watch a film
  { key: 'stats', label: 'Stats' },
  { key: 'compare', label: 'Compare' },
  { key: 'awards', label: 'Awards' },
];

/** The width mobile.css takes over at. */
const PHONE = '(max-width: 720px)';

/** Named after what it reads. The website can only reach Steam. */
function importLabel(config) {
  if (config.key !== 'games') return 'Import watch history';
  return IS_WEB ? 'Import Steam library' : 'Import Steam, PlayStation or Xbox library';
}

/**
 * The strip that sits above every top-level screen: which library you are in,
 * the view switcher, and the actions that apply everywhere.
 */
export default function TopStrip({
  config,
  view,
  onViewChange,
  saveState,
  importing,
  onAdd,
  onSearchAdd,
  onImport,
  nextCount = 0,
}) {
  const stripRef = useRef(null);
  const addRef = useRef(null);
  const tabsRef = useRef(null);
  const [addMenu, setAddMenu] = useState(null);
  const closeAddMenu = useCallback(() => setAddMenu(null), []);

  // The filter bar parks itself directly under this strip, and the strip's
  // height depends on the window width and the library - so it is measured.
  useLayoutEffect(() => {
    const node = stripRef.current;
    if (!node) return undefined;
    const publish = () =>
      document.documentElement.style.setProperty('--strip-height', `${node.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // All five fit on an ordinary phone; with large text they scroll, and the
  // open one must not be the one that is off the edge.
  useEffect(() => {
    const tabs = tabsRef.current;
    const tab = tabs?.querySelector('.is-active');
    if (tab) tabs.scrollLeft = tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2;
  }, [view, config.key]);

  function openAddMenu() {
    if (addMenu) {
      closeAddMenu();
      return;
    }
    const box = addRef.current.getBoundingClientRect();
    const items = [
      { key: 'search', label: `Add ${config.item}`, onSelect: onSearchAdd },
      { key: 'import', label: importLabel(config), onSelect: onImport },
    ];
    // Making a title out of your own pictures is a job for the computer they are on.
    if (!matchMedia(PHONE).matches) {
      items.push({ key: 'file', label: 'Add from image file', onSelect: onAdd });
    }
    setAddMenu({ x: box.right, y: box.bottom + 6, items });
  }

  function handleKeyDown(event) {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (delta === 0) return;
    event.preventDefault();
    const index = VIEWS.findIndex((item) => item.key === view);
    onViewChange(VIEWS[(index + delta + VIEWS.length) % VIEWS.length].key);
  }

  return (
    <header className="strip" ref={stripRef}>
      <div className="strip__heading">
        <h1>{config.title}</h1>
      </div>

      <div className="tabs" ref={tabsRef} role="tablist" aria-label="View" onKeyDown={handleKeyDown}>
        {VIEWS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={view === item.key}
            tabIndex={view === item.key ? 0 : -1}
            className={`tab${view === item.key ? ' is-active' : ''}`}
            onClick={() => onViewChange(item.key)}
          >
            <TabIcon view={item.key} />
            {item.label ?? config.next.label}
            {item.key === 'next' && nextCount > 0 ? <span className="tab__count">{nextCount}</span> : null}
          </button>
        ))}
      </div>

      <div className="strip__actions">
        <SaveIndicator state={saveState} />
        <button
          ref={addRef}
          type="button"
          className="btn btn--primary"
          aria-haspopup="menu"
          aria-expanded={addMenu !== null}
          disabled={importing}
          onClick={openAddMenu}
        >
          {importing ? 'Importing...' : '+ Add'}
        </button>
      </div>
      {addMenu ? <ContextMenu {...addMenu} anchor={addRef} onClose={closeAddMenu} /> : null}
    </header>
  );
}

function TabIcon({ view }) {
  if (view === 'board') return <GridIcon />;
  if (view === 'next') return <NextIcon />;
  if (view === 'stats') return <ChartIcon />;
  if (view === 'compare') return <CompareIcon />;
  return <TrophyTabIcon />;
}

function TrophyTabIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.6 2.2h6.8v4a3.4 3.4 0 0 1-6.8 0v-4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M4.6 3.4H2.8v1.2a2.2 2.2 0 0 0 2 2.19M11.4 3.4h1.8v1.2a2.2 2.2 0 0 1-2 2.19" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M8 9.6v2.4M5.6 13.8h4.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 3.2v9.6L10 8 3 3.2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12.8 3.2v9.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9" y="2" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="2" y="9" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9" y="9" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 13.5V9m5 4.5V3m5 10.5V6.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function CompareIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.8" y="3" width="5.2" height="10" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9" y="3" width="5.2" height="10" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
