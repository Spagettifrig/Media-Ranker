/**
 * The year recap's numbers. Pure: items in, one plain object out, so every
 * claim a scene makes can be tested without drawing it.
 *
 * "This year" means *first played or watched* in it. That is the one date the
 * app knows to be true - when something was added says more about when an
 * import was run.
 */
import { LIBRARIES, genreLabels, libraryConfig } from './media.js';

/** Fewer than this and a recap has nothing to tell. */
export const MIN_ITEMS = 3;

/** The day a year's recap opens. */
const OPENS = { month: 11, day: 31 };

const mean = (values) => (values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null);
const clamp = (n) => Math.max(0, Math.min(1, n));
const yearOf = (item) => (item.firstPlayed ? Number(item.firstPlayed.slice(0, 4)) : null);
const applies = (item, key) => !(item.disabledCategories ?? []).includes(key);
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const byDate = (a, b) => a.firstPlayed.localeCompare(b.firstPlayed) || a.title.localeCompare(b.title);
/** Best first. The board decides between equal scores, because the user already did. */
const byScore = (a, b) => b.overallScore - a.overallScore || a.rank - b.rank;

export function isUnlocked(year, now = new Date()) {
  return now >= new Date(year, OPENS.month, OPENS.day);
}

/** The recap to put in front of someone today: on 31 December and through January, otherwise none. */
export function recapSeason(now = new Date()) {
  if (now.getMonth() === OPENS.month && now.getDate() >= OPENS.day) return now.getFullYear();
  return now.getMonth() === 0 ? now.getFullYear() - 1 : null;
}

const started = (items) => (items ?? []).filter((item) => !item.planned);

/** [{ year, count, unlocked }] for every year with enough in it, newest first. */
export function recapYears(libraries, now = new Date()) {
  const counts = new Map();
  for (const { key } of LIBRARIES) {
    for (const item of started(libraries[key])) {
      const year = yearOf(item);
      if (year && year <= now.getFullYear()) counts.set(year, (counts.get(year) ?? 0) + 1);
    }
  }
  return [...counts]
    .filter(([year, count]) => count >= MIN_ITEMS || year === now.getFullYear())
    .map(([year, count]) => ({ year, count, unlocked: count >= MIN_ITEMS && isUnlocked(year, now) }))
    .sort((a, b) => b.year - a.year);
}

/** Items no recap can count, because nothing says when they were played. */
export function undated(libraries) {
  return LIBRARIES.flatMap(({ key }) => started(libraries[key]).filter((item) => !item.firstPlayed).map((item) => ({ library: key, item })));
}

/* ---- what kind of year was it ----------------------------------------- */
const STORY = new Set(['adventure', 'mystery', 'reading', 'drama', 'romance', 'fantasy', 'documentary', 'history']);
const THRILL = new Set(['action', 'shooter', 'horror', 'war', 'thriller', 'crime', 'roguelike']);
const TINKER = new Set(['puzzle', 'simulation', 'management', 'tabletop', 'tower-defense', 'sci-fi']);

function playerType(items, year, key) {
  const share = (test) => items.filter(test).length / items.length;
  const inAny = (set) => (item) => item.genres.some((genre) => set.has(genre));
  const hours = items.map((item) => item.hoursPlayed).filter((n) => n > 0);
  const ages = items.filter((item) => item.releaseYear).map((item) => Math.max(0, year - item.releaseYear));
  const short = median(hours);
  const average = mean(hours);
  const pct = (n) => `${Math.round(n * 100)}%`;
  const games = key === 'games';
  const noun = libraryConfig(key).items;

  const story = share(inAny(STORY));
  const thrill = share(inAny(THRILL));
  const tinker = share(inAny(TINKER));
  const together = games ? share((item) => item.modes.includes('multiplayer') && !item.modes.includes('singleplayer')) : 0;
  const fresh = ages.length ? ages.filter((age) => age === 0).length / ages.length : 0;
  const age = mean(ages) ?? 0;

  // Scores are only comparable with each other. The offsets keep the common
  // cases (almost everything is an "adventure") from winning every year.
  const types = [
    { key: 'storykeeper', name: 'The Storykeeper', score: story * 0.95, line: 'You go where the story is, and you stay to see how it ends.', proof: `${pct(story)} of your ${noun} were adventures, mysteries or stories` },
    { key: 'thrill', name: 'The Thrill Seeker', score: thrill * 0.9, line: 'Quiet was never the plan. You like your pulse up and your hands full.', proof: `${pct(thrill)} of your ${noun} were action, horror or a fight` },
    { key: 'tinkerer', name: 'The Tinkerer', score: tinker * 1.05, line: 'You take the machine apart to see why it works, then build a better one.', proof: `${pct(tinker)} of your ${noun} were about solving, building or managing something` },
    { key: 'party', name: 'The Ringleader', score: together * 1.5, line: 'It counts for more when somebody else is there to see it.', proof: `${pct(together)} of your games were multiplayer only` },
    { key: 'sampler', name: 'The Explorer', score: games && short !== null ? clamp((items.length - 8) / 12) * clamp((9 - short) / 6) * 1.1 : 0, line: 'One more door, one more world. You would rather see ten places than live in one.', proof: `${items.length} different games, half of them played for ${Math.round(short ?? 0)} hours or less` },
    { key: 'deep', name: 'The Deep Diver', score: games && average !== null ? clamp((average - 14) / 26) * 1.1 : 0, line: 'You do not visit a game. You move in.', proof: `${Math.round(average ?? 0)} hours in each game, on average` },
    { key: 'archivist', name: 'The Archivist', score: clamp((age - 2) / 6), line: 'Release dates are for other people. Good is good, whenever it came out.', proof: `Your ${noun} were ${age.toFixed(1)} years old on average` },
    { key: 'early', name: 'The First in Line', score: fresh * 1.5, line: 'You were there on day one, or close enough to argue about it.', proof: `${pct(fresh)} of your ${noun} came out this year` },
  ].sort((a, b) => b.score - a.score);
  return { ...types[0], streak: types[1], proofs: types.slice(0, 3).map((type) => type.proof) };
}

/* ---- words ------------------------------------------------------------- */
const MAX_QUOTE = 190;

/** The opening of a note, cut at a sentence if one ends in time and at a word if not. */
export function quoteFrom(text) {
  const whole = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (whole.length < 12) return null;
  if (whole.length <= MAX_QUOTE) return whole;
  const cut = whole.slice(0, MAX_QUOTE);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sentence > 50) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

const wordsIn = (item) => Object.values(item.descriptions ?? {}).join(' ').split(/\s+/).filter(Boolean).length;

/** Same quiz every time it is opened, different from year to year. */
function shuffled(values, seed) {
  const out = [...values];
  let state = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function genreCounts(items, config) {
  const counts = new Map();
  for (const item of items) for (const genre of item.genres) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  return [...counts]
    .map(([key, count]) => ({ key, count, label: genreLabels(config, [key])[0] ?? key }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** @returns null when the year is too thin, otherwise everything the scenes need. */
export function buildRecap(libraries, year) {
  const yearly = Object.fromEntries(LIBRARIES.map(({ key }) => [key, started(libraries[key]).filter((item) => yearOf(item) === year).sort(byDate)]));
  const total = LIBRARIES.reduce((sum, { key }) => sum + yearly[key].length, 0);
  if (total < MIN_ITEMS) return null;

  // One library carries the story; the others get a scene of their own.
  const main = LIBRARIES.map(({ key }) => key).sort((a, b) => yearly[b].length - yearly[a].length)[0];
  const config = libraryConfig(main);
  const items = yearly[main];
  const everything = started(libraries[main]);
  const board = everything.filter((item) => !item.unrated).sort((a, b) => a.rank - b.rank);
  const rated = items.filter((item) => !item.unrated).sort(byScore);

  const timed = items.filter((item) => item.hoursPlayed > 0);
  const hours = timed.reduce((sum, item) => sum + item.hoursPlayed, 0);
  const longest = [...timed].sort((a, b) => b.hoursPlayed - a.hoursPlayed)[0] ?? null;

  const months = Array.from({ length: 12 }, (_, month) => ({ month, items: items.filter((item) => Number(item.firstPlayed.slice(5, 7)) === month + 1) }));
  const busiest = months.reduce((best, entry) => (entry.items.length > best.items.length ? entry : best));
  const peaks = months.filter((entry) => entry.items.length === busiest.items.length); // more than one is a tie, and says so
  const quiet = months.filter((entry) => entry.items.length === 0).length;

  const before = everything.filter((item) => yearOf(item) === year - 1);
  const beforeRated = before.filter((item) => !item.unrated);
  const genres = genreCounts(items, config);

  const dated = items.filter((item) => item.releaseYear && item.releaseYear <= year + 1).sort((a, b) => a.releaseYear - b.releaseYear);
  const release = dated.length >= MIN_ITEMS
    ? {
        oldest: dated[0],
        average: Math.round(mean(dated.map((item) => item.releaseYear))),
        age: Math.round(mean(dated.map((item) => Math.max(0, year - item.releaseYear))) * 10) / 10,
        fresh: dated.filter((item) => item.releaseYear === year).length,
        years: [...new Set(dated.map((item) => item.releaseYear))].map((value) => ({ year: value, items: dated.filter((item) => item.releaseYear === value) })),
        counted: dated.length,
      }
    : null;

  /* The year's scores against everything rated outside it. */
  const others = board.filter((item) => yearOf(item) !== year);
  const profile = rated.length >= MIN_ITEMS
    ? config.categories
        .map((category) => {
          const here = mean(rated.filter((item) => applies(item, category.key)).map((item) => item.categoryScores[category.key]));
          const usual = mean(others.filter((item) => applies(item, category.key)).map((item) => item.categoryScores[category.key]));
          return here === null ? null : { key: category.key, label: category.label, value: Math.round(here), usual: usual === null ? null : Math.round(usual) };
        })
        .filter(Boolean)
    : [];
  const strongest = [...profile].sort((a, b) => b.value - a.value)[0] ?? null;

  /* One winner per category, and not the same one five times if it can be helped. */
  const taken = new Set();
  const awards = rated.length >= MIN_ITEMS
    ? config.categories
        .map((category) => {
          const field = rated.filter((item) => applies(item, category.key)).sort((a, b) => b.categoryScores[category.key] - a.categoryScores[category.key] || byScore(a, b));
          if (!field.length) return null;
          const best = field[0].categoryScores[category.key];
          const winner = field.find((item) => item.categoryScores[category.key] === best && !taken.has(item.id)) ?? field[0];
          taken.add(winner.id);
          return { key: category.key, label: category.label, item: winner, score: best };
        })
        .filter(Boolean)
    : [];

  /* Short and great: the best score among the shorter half. */
  const middle = median(timed.map((item) => item.hoursPlayed));
  const gem = rated.filter((item) => item !== rated[0] && item.hoursPlayed > 0 && item.hoursPlayed <= Math.min(middle ?? 0, 12) && item.overallScore >= 70)[0] ?? null;

  const landed = rated.length ? board.indexOf(rated[0]) + 1 : null;
  const wrote = items.reduce((sum, item) => sum + wordsIn(item), 0);
  const quoted = rated.map((item) => ({ item, text: quoteFrom(item.descriptions?.overall) })).find((entry) => entry.text) ?? null;
  const lowest = rated.length >= 5 ? rated.at(-1) : null;

  return {
    year,
    main,
    total,
    items,
    rated,
    unscored: items.length - rated.length,
    hours: Math.round(hours * 10) / 10,
    timed: timed.length,
    longest,
    first: items[0],
    last: items.at(-1),
    months,
    busiest,
    peaks,
    quiet,
    genres,
    lastYear: before.length >= MIN_ITEMS
      ? {
          count: before.length,
          hours: Math.round(before.reduce((sum, item) => sum + (item.hoursPlayed ?? 0), 0)),
          average: beforeRated.length >= MIN_ITEMS ? Math.round(mean(beforeRated.map((item) => item.overallScore))) : null,
          genre: genreCounts(before, config)[0] ?? null,
        }
      : null,
    average: rated.length >= MIN_ITEMS ? Math.round(mean(rated.map((item) => item.overallScore))) : null,
    release,
    profile,
    strongest,
    awards,
    gem,
    lowest: lowest && lowest.overallScore < 60 ? lowest : null,
    top: rated.slice(0, 5),
    quiz: rated.length >= 4 ? shuffled([rated[0], ...shuffled(rated.slice(1, 7), year).slice(0, 3)], year * 7 + rated.length) : null,
    landed: landed && board.length > rated.length ? { place: landed, of: board.length, above: board[landed - 2] ?? null, below: board[landed] ?? null } : null,
    words: wrote,
    quote: quoted,
    type: playerType(items, year, main),
    others: LIBRARIES.filter(({ key }) => key !== main && yearly[key].length > 0).map(({ key }) => {
      const scored = yearly[key].filter((item) => !item.unrated).sort(byScore);
      return { key, items: yearly[key], best: scored[0] ?? null, hours: Math.round(yearly[key].reduce((sum, item) => sum + (item.hoursPlayed ?? 0), 0)) };
    }),
    next: LIBRARIES.flatMap(({ key }) => (libraries[key] ?? []).filter((item) => item.planned).slice(0, 3).map((item) => ({ library: key, item }))).slice(0, 4),
  };
}
