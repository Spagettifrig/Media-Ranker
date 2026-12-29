/**
 * What the scores say about the person who gave them. Every line here needs
 * enough items behind it to mean something, so a thin library simply shows
 * fewer lines instead of drawing conclusions from one game.
 */
const MIN_GROUP = 3;
const MIN_RATED = 8;

const mean = (values) => (values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null);
const scoreOf = (item) => item.overallScore;

function groups(items, tags, field) {
  return tags
    .map((tag) => ({ label: tag.label, items: items.filter((item) => (item[field] ?? []).includes(tag.key)) }))
    .filter((group) => group.items.length >= MIN_GROUP)
    .map((group) => ({ label: group.label, count: group.items.length, average: Math.round(mean(group.items.map(scoreOf))) }))
    .sort((a, b) => b.average - a.average || b.count - a.count);
}

function categoryMean(items, key) {
  return mean(items.filter((item) => !(item.disabledCategories ?? []).includes(key)).map((item) => item.categoryScores[key]));
}

/** Lengths people actually sort games, films and shows into. */
const LENGTHS = {
  games: [[0, 5, 'Under 5 hours'], [5, 15, '5 to 15 hours'], [15, 40, '15 to 40 hours'], [40, Infinity, 'Over 40 hours']],
  movies: [[0, 1.6, 'Under 1h 35m'], [1.6, 2.1, 'Around 2 hours'], [2.1, Infinity, 'Over 2 hours']],
  series: [[0, 10, 'Under 10 hours'], [10, 30, '10 to 30 hours'], [30, Infinity, 'Over 30 hours']],
};

/** @returns null, or { genres, lift, strict, length, players } - each part null when there is too little to go on. */
export function tasteOf(all, config) {
  const items = all.filter((item) => !item.unrated);
  if (items.length < MIN_RATED) return null;

  const genres = groups(items, config.genres, 'genres');

  // Which category separates the favourites from everything else.
  const sorted = [...items].sort((a, b) => scoreOf(b) - scoreOf(a));
  const top = sorted.slice(0, Math.max(3, Math.round(items.length / 4)));
  const rest = sorted.slice(top.length);
  const gaps = config.categories
    .map((category) => {
      const high = categoryMean(top, category.key);
      const low = categoryMean(rest, category.key);
      return high === null || low === null ? null : { label: category.label, gap: Math.round(high - low) };
    })
    .filter(Boolean)
    .sort((a, b) => b.gap - a.gap);

  const averages = config.categories
    .map((category) => ({ label: category.label, average: categoryMean(items, category.key) }))
    .filter((entry) => entry.average !== null)
    .map((entry) => ({ ...entry, average: Math.round(entry.average) }))
    .sort((a, b) => a.average - b.average);

  const lengths = (LENGTHS[config.key] ?? LENGTHS.games)
    .map(([from, to, label]) => ({ label, items: items.filter((item) => item.hoursPlayed > 0 && item.hoursPlayed >= from && item.hoursPlayed < to) }))
    .filter((group) => group.items.length >= MIN_GROUP)
    .map((group) => ({ label: group.label, count: group.items.length, average: Math.round(mean(group.items.map(scoreOf))) }))
    .sort((a, b) => b.average - a.average);

  // Solo against shared only says something where the two do not overlap.
  const solo = items.filter((item) => item.modes?.includes('singleplayer') && !item.modes.includes('multiplayer'));
  const shared = items.filter((item) => item.modes?.includes('multiplayer') && !item.modes.includes('singleplayer'));

  return {
    favourites: genres.slice(0, 3),
    leastFavourite: genres.length > 3 ? genres.at(-1) : null,
    lift: gaps.length > 1 && gaps[0].gap > 0 ? { ...gaps[0], count: top.length } : null,
    strict: averages.length > 1 && averages[0].average < averages.at(-1).average ? { low: averages[0], high: averages.at(-1) } : null,
    length: lengths.length > 1 ? lengths[0] : null,
    players: config.key === 'games' && solo.length >= MIN_GROUP && shared.length >= MIN_GROUP
      ? { solo: Math.round(mean(solo.map(scoreOf))), shared: Math.round(mean(shared.map(scoreOf))) }
      : null,
  };
}
