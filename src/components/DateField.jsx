import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addDays, addMonths, monthDays, parseIso, toIso, todayIso } from '../lib/calendar.js';
import { formatDate } from '../lib/stats.js';

const EDGE_GAP_PX = 8;
const GAP_PX = 6;
const YEARS_SHOWN = 12;
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * A date with the app's own calendar, in place of the browser's popup, which
 * takes no styling. Pressing the title goes to years, then months, because
 * a first playthrough is often decades back.
 *
 * `value` is 'YYYY-MM-DD' or ''.
 */
export default function DateField({ value, onChange, label }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`date-field${value ? '' : ' is-empty'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${value ? formatDate(value) : 'not set'}`}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{value ? formatDate(value) : 'Pick a date'}</span>
        <CalendarIcon />
      </button>
      {open ? (
        <Calendar
          value={value}
          label={label}
          triggerRef={triggerRef}
          onClose={close}
          onPick={(next) => {
            onChange(next);
            close();
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </>
  );
}

function Calendar({ value, label, triggerRef, onClose, onPick }) {
  const ref = useRef(null);
  const today = todayIso();
  const [cursor, setCursor] = useState(value || today);
  const [mode, setMode] = useState('days');
  const [pos, setPos] = useState(null);
  const { year, month } = parseIso(cursor);
  const firstYear = Math.floor(year / YEARS_SHOWN) * YEARS_SHOWN;

  useLayoutEffect(() => {
    const anchor = triggerRef.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = ref.current;
    const left = Math.max(EDGE_GAP_PX, Math.min(anchor.left, window.innerWidth - width - EDGE_GAP_PX));
    const below = anchor.bottom + GAP_PX;
    const fits = below + height <= window.innerHeight - EDGE_GAP_PX;
    const top = fits ? below : Math.max(EDGE_GAP_PX, Math.min(anchor.top - GAP_PX - height, window.innerHeight - height - EDGE_GAP_PX));
    setPos({ left, top });
  }, [triggerRef]);

  // Only once it is placed: something still hidden refuses the focus, and its
  // keys would go to the page behind.
  const placed = pos !== null;
  useEffect(() => {
    if (placed) ref.current.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    function onPointerDown(event) {
      if (!ref.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) onClose();
    }
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onClose);
    document.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onClose);
      document.removeEventListener('scroll', onClose, true);
    };
  }, [onClose, triggerRef]);

  /** Years stop at 1 and 9999: a date is stored with exactly four digits of year. */
  function move(next) {
    const target = parseIso(next).year;
    if (target >= 1 && target <= 9999) setCursor(next);
  }

  const page = (direction) =>
    move(addMonths(cursor, direction * (mode === 'days' ? 1 : mode === 'months' ? 12 : 12 * YEARS_SHOWN)));

  function onKeyDown(event) {
    // The detail page behind this uses the same keys for scoring.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      page(event.key === 'PageUp' ? -1 : 1);
      return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (mode !== 'days') return;
    if (step) {
      event.preventDefault();
      move(addDays(cursor, step));
    } else if (event.key === 'Enter' && event.target === ref.current) {
      event.preventDefault();
      onPick(cursor);
    }
  }

  const title = mode === 'days' ? `${MONTH_NAMES[month]} ${year}` : mode === 'months' ? String(year) : `${firstYear} – ${firstYear + YEARS_SHOWN - 1}`;

  return createPortal(
    <div
      ref={ref}
      className="cal"
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={pos ?? { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={onKeyDown}
    >
      <div className="cal__head">
        <button type="button" className="cal__nav" onClick={() => page(-1)} aria-label="Previous"><Chevron d="m10 3.5-4.5 4.5 4.5 4.5" /></button>
        <button type="button" className="cal__title" onClick={() => setMode(mode === 'days' ? 'years' : 'days')} aria-live="polite">
          {title}
        </button>
        <button type="button" className="cal__nav" onClick={() => page(1)} aria-label="Next"><Chevron d="m6 3.5 4.5 4.5L6 12.5" /></button>
      </div>

      {mode === 'days' ? (
        <div className="cal__days">
          {WEEKDAYS.map((day) => <span key={day} className="cal__weekday">{day}</span>)}
          {monthDays(cursor).map(({ iso, day, outside }) => (
            <button
              key={iso}
              type="button"
              tabIndex={-1}
              className={`cal__day${outside ? ' is-outside' : ''}${iso === today ? ' is-today' : ''}${iso === value ? ' is-on' : ''}${iso === cursor ? ' is-cursor' : ''}`}
              aria-label={formatDate(iso)}
              aria-pressed={iso === value}
              onClick={() => onPick(iso)}
            >
              {day}
            </button>
          ))}
        </div>
      ) : (
        <div className="cal__cells">
          {mode === 'years'
            ? Array.from({ length: YEARS_SHOWN }, (_, index) => firstYear + index).filter((entry) => entry >= 1 && entry <= 9999).map((entry) => (
              <button key={entry} type="button" className={`cal__cell${entry === year ? ' is-on' : ''}`} onClick={() => { move(addMonths(cursor, (entry - year) * 12)); setMode('months'); }}>{entry}</button>
            ))
            : MONTHS.map((entry, index) => (
              <button key={entry} type="button" className={`cal__cell${index === month ? ' is-on' : ''}`} onClick={() => { move(addMonths(toIso(year, month, 1), index - month)); setMode('days'); }}>{entry}</button>
            ))}
        </div>
      )}

      <div className="cal__foot">
        <button type="button" onClick={() => onPick('')} disabled={!value}>Clear</button>
        <button type="button" onClick={() => onPick(today)}>Today</button>
      </div>
    </div>,
    document.body,
  );
}

function Chevron({ d }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3.2" width="12" height="10.8" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 6.6h12M5.2 1.8v2.6M10.8 1.8v2.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
