/**
 * App-wide settings (as opposed to per-library data). Kept small and
 * validated on load, since this shape is persisted to disk and read back.
 */

/** The shape game covers and film posters are drawn in, so nothing is cut off. */
export const DEFAULT_COVER_ASPECT = '3 / 4';

/**
 * The shape is written to every saved file whether or not anybody chose it, so
 * a file from before portrait became the default says '5 / 4' without meaning
 * it. Anything saved with this number is a real choice.
 */
export const COVER_ASPECT_VERSION = 2;
const OLD_DEFAULT_COVER_ASPECT = '5 / 4';

/** Curated so an average user finds their box art / poster shape without guessing a raw ratio. */
export const COVER_ASPECT_OPTIONS = [
  { value: '1 / 1', label: 'Square' },
  { value: '3 / 4', label: 'Portrait' },
  { value: '2 / 3', label: 'Poster' },
  { value: '9 / 16', label: 'Tall' },
  { value: '5 / 4', label: 'Standard' },
  { value: '4 / 3', label: 'Classic' },
  { value: '3 / 2', label: 'Photo' },
  { value: '16 / 9', label: 'Widescreen' },
];

const VALID_ASPECTS = new Set(COVER_ASPECT_OPTIONS.map((option) => option.value));

export function normalizeCoverAspect(value) {
  return VALID_ASPECTS.has(value) ? value : DEFAULT_COVER_ASPECT;
}

/** The cover shape to use for a saved settings object. */
export function savedCoverAspect(settings) {
  const value = normalizeCoverAspect(settings?.coverAspect);
  const chosen = (settings?.coverAspectVersion ?? 1) >= COVER_ASPECT_VERSION;
  return !chosen && value === OLD_DEFAULT_COVER_ASPECT ? DEFAULT_COVER_ASPECT : value;
}
