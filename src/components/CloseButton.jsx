/** The × in the corner of every sheet. */
export default function CloseButton({ onClick, disabled = false, label = 'Close' }) {
  return (
    <button type="button" className="close-x" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );
}
