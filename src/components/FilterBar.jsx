import { useEffect, useMemo, useRef, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import TagChips from './TagChips.jsx';
import { SORTS, isFiltered, isReorderable } from '../lib/collection.js';
import { EXPORT_FORMATS } from '../lib/export-image.js';
import { useAutoHide } from '../lib/use-auto-hide.js';

/**
 * Search, tag filters, sort order and the image export - everything that
 * changes *what* the board shows without changing the ranking itself.
 */
export default function FilterBar({
  config,
  items = [],
  collections = null,
  filters,
  onChange,
  total,
  shown,
  onExport,
  exporting,
  exportDisabled = false,
  searchRef,
}) {
  const filtered = isFiltered(filters);
  const [open, setOpen] = useState(false);
  // On a phone the search is an icon until it is wanted, when it has to share
  // its row with the ranked/unrated switch.
  const [searching, setSearching] = useState(false);
  const inputRef = useRef(null);
  const barRef = useRef(null);
  const markRef = useRef(null);
  useAutoHide(barRef, markRef);
  const platforms = filters.platforms ?? [];
  const tagCount = filters.genres.length + filters.modes.length + platforms.length;

  // Only what the library actually has: a tag nothing carries can only ever
  // empty the board. Whatever is switched on stays, so it can be switched off.
  const used = useMemo(() => {
    const has = (field) => new Set([...items.flatMap((item) => item[field] ?? []), ...(filters[field] ?? [])]);
    const genres = has('genres');
    const modes = has('modes');
    const consoles = has('platforms');
    return {
      genres: config.genres.filter((tag) => genres.has(tag.key)),
      modes: config.modes.filter((tag) => modes.has(tag.key)),
      platforms: (config.platforms ?? []).filter((tag) => consoles.has(tag.key)),
    };
  }, [items, filters, config]);
  const nothingTagged = used.genres.length + used.modes.length + used.platforms.length === 0;

  function setInput(node) {
    inputRef.current = node;
    if (searchRef) searchRef.current = node;
  }

  function patch(next) {
    onChange({ ...filters, ...next });
  }

  function toggle(field, key) {
    const current = filters[field] ?? [];
    patch({
      [field]: current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    });
  }

  return (
    <>
    <div ref={markRef} aria-hidden="true" />
    <div
      ref={barRef}
      className={[
        'filters',
        open || tagCount > 0 ? 'filters--open' : '',
        collections ? 'filters--switch' : '',
      ].filter(Boolean).join(' ')}
      // Not a class: use-auto-hide.js keeps its own classes on this element.
      data-searching={searching || filters.query ? '' : undefined}
    >
      <div className="filters__row">
        {collections ? (
          <div className="segmented collection-switch" role="group" aria-label="Ranked or unrated">
            {collections.map((entry) => (
              <button
                key={entry.key}
                type="button"
                className={`segmented__item${entry.on ? ' is-on' : ''}`}
                aria-pressed={entry.on}
                onClick={entry.onSelect}
              >
                {entry.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="search">
          <span className="search__icon" aria-hidden="true">
            <SearchIcon />
          </span>
          <input
            ref={setInput}
            type="search"
            className="search__input"
            value={filters.query}
            placeholder={`Search ${config.items}...`}
            aria-label={`Search ${config.items}`}
            onChange={(event) => patch({ query: event.target.value })}
            onFocus={() => setSearching(true)}
            onBlur={() => setSearching(false)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && filters.query) {
                event.stopPropagation();
                patch({ query: '' });
              }
            }}
          />
          {filters.query ? (
            <button
              type="button"
              className="search__clear"
              onClick={() => patch({ query: '' })}
              aria-label="Clear search"
            >
              &times;
            </button>
          ) : null}
        </div>

        <button
          type="button"
          className="btn btn--ghost btn--sm filters__search-toggle"
          aria-label={`Search ${config.items}`}
          onClick={() => {
            // Shown first: a hidden field cannot take the focus, and a phone
            // only opens its keyboard for a focus made during the tap itself.
            barRef.current.dataset.searching = '';
            inputRef.current?.focus();
          }}
        >
          <SearchIcon />
        </button>

        <Dropdown
          label="Sort"
          value={filters.sort}
          options={SORTS.map((sort) => ({ value: sort.key, label: sort.label }))}
          onChange={(sort) => patch({ sort })}
          ariaLabel="Sort order"
        />

        <button
          type="button"
          className={`btn btn--ghost btn--sm filters__toggle${tagCount > 0 ? ' is-on' : ''}${filters.sort !== 'rank' ? ' is-sorted' : ''}`}
          aria-label="Filters"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <FilterIcon />
          <span className="filters__toggle-label">Filters</span>
          {tagCount > 0 ? <span className="btn__badge">{tagCount}</span> : null}
        </button>

        <ExportMenu onExport={onExport} exporting={exporting} disabled={exportDisabled} />
      </div>

      {open || tagCount > 0 ? (
        <div className="filters__panel">
          {nothingTagged ? <p className="filters__status">No tags yet.</p> : null}
          {[
            ['genres', 'Genres', used.genres],
            ['modes', config.modesLabel, used.modes],
            // Narrowing to one console is how you get a per-console ranking:
            // the board renumbers what it shows, so filtering to PS2 gives you
            // your PS2 top ten in the order you already put them in. Several
            // consoles at once ORs rather than ANDs - "PS2 or PC", not the
            // handful of games you happened to own on both.
            ['platforms', config.platformsLabel, used.platforms],
          ].map(([field, label, tags]) => (tags.length > 0 ? (
            <div key={field} className="filters__group">
              <span className="filters__label">{label}</span>
              <TagChips
                tags={tags}
                selected={filters[field] ?? []}
                onToggle={(key) => toggle(field, key)}
                ariaLabel={`Filter by ${label.toLowerCase()}`}
              />
            </div>
          ) : null))}

          {tagCount > 0 ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm filters__clear"
              onClick={() => patch({ genres: [], modes: [], platforms: [] })}
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}

      <p className={`filters__status${filtered ? ' is-filtered' : ''}`}>
        {filtered ? (
          <>
            Showing <strong>{shown}</strong> of {total} {total === 1 ? config.item : config.items}
          </>
        ) : (
          <>
            {total} {total === 1 ? config.item : config.items}
          </>
        )}
        {!isReorderable(filters) && total > 1 ? (
          <span className="filters__note">
            {' '}· reordering is off
          </span>
        ) : null}
      </p>
    </div>
    </>
  );
}

/** Small popover so PNG and JPEG are one click apart. */
function ExportMenu({ onExport, exporting, disabled }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!ref.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div className="export" ref={ref}>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        disabled={exporting || disabled}
        title={disabled ? 'Finish ratings before exporting a ranking' : undefined}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <DownloadIcon />
        {exporting ? 'Exporting...' : 'Export'}
      </button>

      {open ? (
        <div className="export__menu" role="menu">
          {EXPORT_FORMATS.map((format) => (
            <button
              key={format.key}
              type="button"
              role="menuitem"
              className="export__item"
              onClick={() => {
                setOpen(false);
                onExport(format.key);
              }}
            >
              Save as {format.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.6" />
      <path d="m10.6 10.6 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 4h11L9.4 8.6v3.6l-2.8 1.4V8.6L2.5 4Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 2.5v7.5m0 0L5.2 7.2M8 10l2.8-2.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.8 11.5v1.2a.8.8 0 0 0 .8.8h8.8a.8.8 0 0 0 .8-.8v-1.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
