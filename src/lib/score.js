/**
 * The single source of truth for the score colour scale.
 * Used by the board badges and by every slider in the detail view, so a
 * given number always looks the same everywhere in the app.
 */
export const SCORE_BANDS = [
  { min: 90, max: 100, name: 'Dark green', color: '#157F3C', ink: '#EAF7EE' },
  { min: 80, max: 89, name: 'Green', color: '#2FB457', ink: '#07220F' },
  { min: 70, max: 79, name: 'Yellow', color: '#E4C10A', ink: '#241E00' },
  { min: 60, max: 69, name: 'Amber', color: '#F0A020', ink: '#2A1700' },
  { min: 50, max: 59, name: 'Orange', color: '#EE7420', ink: '#2A1000' },
  { min: 40, max: 49, name: 'Red', color: '#E23B3B', ink: '#2A0505' },
  { min: 30, max: 39, name: 'Dark red', color: '#992020', ink: '#FBE9E9' },
  { min: 20, max: 29, name: 'Purple', color: '#7C3AED', ink: '#F2ECFE' },
  { min: 0, max: 19, name: 'Black', color: '#0B0B0D', ink: '#E8EAED' },
];

/**
 * A perfect score is its own band, not the top of "Dark green" - it is what a
 * gold trophy looks like on a slider. Kept out of SCORE_BANDS itself so the
 * 90-100 bucket in the Stats distribution chart still reads as one band; only
 * scoreBand() special-cases the exact value.
 */
export const GOLD_BAND = { min: 100, max: 100, name: 'Gold', color: '#E8B84B', ink: '#FFFFFF' };

/**
 * Stops for the metallic gold used by badges, sliders and the image export at
 * 100 - a flat swatch of GOLD_BAND.color reads as plain yellow. Dark enough
 * through the middle that the white number stays legible.
 */
export const GOLD_STOPS = [
  [0, '#FBE7A1'],
  [0.28, '#E2B144'],
  [0.5, '#B07F18'],
  [0.72, '#E9BE52'],
  [1, '#8C640F'],
];

export const MIN_SCORE = 1;
export const MAX_SCORE = 100;

export function clampScore(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return MIN_SCORE;
  return Math.min(MAX_SCORE, Math.max(MIN_SCORE, n));
}

/** A perfect score - the one case a slider or badge renders gold. */
export function isGoldScore(value) {
  return clampScore(value) === MAX_SCORE;
}

/** Returns the band descriptor { color, ink, name } for a score. */
export function scoreBand(value) {
  const n = clampScore(value);
  if (n === MAX_SCORE) return GOLD_BAND;
  return SCORE_BANDS.find((band) => n >= band.min && n <= band.max) ?? SCORE_BANDS[SCORE_BANDS.length - 1];
}

/**
 * The same band, as a colour that can be *read* on the app's surfaces.
 *
 * The fills are picked to sit behind a number (badge) or fill a bar. As text
 * or a small dot on a panel some of them vanish: black and dark red on the
 * dark themes, yellow and amber on the light one. Each theme therefore
 * carries its own legible version of every band - see `--score-text-*` in
 * styles.css.
 */
export function scoreTextColor(value) {
  return `var(--score-text-${scoreBand(value).name.toLowerCase().replace(' ', '-')})`;
}

/** Convenience: just the fill colour for a score. */
export function scoreColor(value) {
  return scoreBand(value).color;
}

/**
 * Overall score is the average of a library's categories, minus whichever
 * ones don't apply to this item (e.g. no "story" in a puzzle game). The
 * category list is passed in because each library scores different things
 * (see `lib/media.js`).
 */
export function computeOverall(categoryScores, categories, disabledKeys = []) {
  if (!categories || categories.length === 0) return MIN_SCORE;
  const disabled = disabledKeys instanceof Set ? disabledKeys : new Set(disabledKeys);
  const active = categories.filter((cat) => !disabled.has(cat.key));
  if (active.length === 0) return MIN_SCORE;
  const total = active.reduce((sum, cat) => sum + clampScore(categoryScores?.[cat.key]), 0);
  return clampScore(total / active.length);
}

/** 1 -> "1st", 2 -> "2nd", 13 -> "13th", 22 -> "22nd" */
export function ordinal(position) {
  const n = Math.max(1, Math.round(Number(position) || 1));
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
