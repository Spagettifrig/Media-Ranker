'use strict';

/**
 * Movies and shows from a watch-history file the user downloaded themselves:
 * Netflix (CSV), Simkl and Trakt (JSON in a ZIP), Letterboxd (CSV in a ZIP), or
 * any list with a title column. No streaming service offers other apps a way in,
 * so nothing here signs in anywhere - it only ever reads the file that was picked.
 */

const { randomUUID } = require('node:crypto');
const zlib = require('node:zlib');

const MAX_FILE = 64 * 1024 * 1024;
const MAX_UNPACKED = 256 * 1024 * 1024;
const MAX_TITLES = 5000;
const MATCH_BATCH = 20;
const IMPORT_BATCH = 10;
const SESSION_LIFE = 3 * 60 * 60 * 1000;

const clean = (value) => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 300);
const yearOf = (value) => { const year = Number(value); return Number.isInteger(year) && year > 1870 && year < 2200 ? year : null; };
const idOf = (value) => (/^[1-9]\d{0,9}$/.test(String(value ?? '')) ? String(value) : null);

/* ---- file formats ---------------------------------------------------- */

/** RFC 4180 rows: quoted fields, doubled quotes, line breaks inside quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

/** The files inside a ZIP that `wanted(name)` accepts, as { name, text }. */
function readZip(buffer, wanted) {
  const damaged = () => new Error('That ZIP file is damaged. Download it again.');
  let end = -1;
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 65557); at -= 1) {
    if (buffer.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  }
  if (end < 0) throw damaged();
  const files = [];
  let budget = MAX_UNPACKED;
  try {
    let at = buffer.readUInt32LE(end + 16);
    for (let n = buffer.readUInt16LE(end + 10); n > 0; n -= 1) {
      if (buffer.readUInt32LE(at) !== 0x02014b50) throw damaged();
      const method = buffer.readUInt16LE(at + 10);
      const packed = buffer.readUInt32LE(at + 20);
      const nameLength = buffer.readUInt16LE(at + 28);
      const local = buffer.readUInt32LE(at + 42);
      const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
      at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
      if (name.endsWith('/') || !wanted(name)) continue;
      const from = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(from, from + packed);
      const out = method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: budget });
      budget -= out.length;
      if (budget <= 0) throw damaged();
      files.push({ name, text: out.toString('utf8') });
    }
  } catch { throw damaged(); }
  return files;
}

/* ---- dates ------------------------------------------------------------- */

const two = (n) => String(n).padStart(2, '0');
function isoDate(year, month, day) {
  const full = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(full, month - 1, day));
  const real = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  // Trackers write 1970 for "watched, no idea when".
  return real && full >= 1990 && full <= 2200 ? `${full}-${two(month)}-${two(day)}` : null;
}

/**
 * Reads one file's dates. "3/4/26" is April or March depending on where the
 * account lives, and only the file as a whole can say which: some date in it
 * has a number over 12. If none does, no date beats a wrong one.
 */
function dateReader(values) {
  const parts = (value) => /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\s*$/.exec(value ?? '')?.slice(1).map(Number);
  let dayFirst = false;
  let monthFirst = false;
  for (const value of values) {
    const [a, b] = parts(value) ?? [];
    if (a > 12) dayFirst = true;
    if (b > 12) monthFirst = true;
  }
  return (value) => {
    const iso = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
    if (iso) return isoDate(...iso.slice(1).map(Number));
    const found = parts(value);
    if (!found || dayFirst === monthFirst) return null;
    const [a, b, year] = found;
    return dayFirst ? isoDate(year, b, a) : isoDate(year, a, b);
  };
}

/* ---- what was watched -------------------------------------------------- *
 * Every reader yields { kind, title, year?, tmdb?, fallbacks? }, where kind is
 * 'movie', 'show' or null when the file does not say which.
 * ----------------------------------------------------------------------- */

/** ": Season 2", ": Part 1", ": Limited Series" and friends mark where a show's own name ends. */
const SEASON = /: (?:the )?(?:(?:complete )?(?:season|series|part|volume|vol\.?|book|chapter|collection|cour|arc|stage|staffel|temporada|saison|stagione|seizoen)\s+(?:\d+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b|limited series|miniseries|mini-series|specials?\b)/i;

/**
 * Netflix writes "Show: Season 1: Episode" and "Movie" in the same column, and
 * movies have colons of their own. A season marker settles it; otherwise a name
 * is offered as a show only as a fallback, after the whole title has been tried
 * as a movie.
 */
function readNetflixTitles(titles) {
  const prefixes = new Map();
  for (const title of new Set(titles)) {
    const first = title.split(': ')[0];
    prefixes.set(first, (prefixes.get(first) ?? 0) + 1);
  }
  return titles.map((title) => {
    const parts = title.split(': ');
    const season = SEASON.exec(title);
    // "Kill Bill: Vol. 2" is a movie; a season marker on a show is followed by an episode name.
    if (season && title.slice(season.index + season[0].length).includes(': ')) {
      // "Stranger Things: Stranger Things 4: Chapter One: ..." still has a season name in front.
      const names = title.slice(0, season.index).split(': ');
      return { kind: 'show', title: names.join(': '), fallbacks: names.slice(1).map((_, n) => names.slice(0, names.length - 1 - n).join(': ')) };
    }
    if (parts.length === 1) return { kind: null, title };
    const shows = [];
    for (let n = parts.length - 1; n >= 1; n -= 1) shows.push(parts.slice(0, n).join(': '));
    // Three parts and several different rows under one name: episodes with a named season.
    if (parts.length >= 3 && prefixes.get(parts[0]) >= 3) return { kind: 'show', title: shows[0], fallbacks: shows.slice(1) };
    return { kind: null, title, fallbacks: shows };
  });
}

function readCsv(text) {
  const [head, ...rows] = parseCsv(text);
  if (!head) return null;
  const names = head.map((cell) => cell.trim().toLowerCase());
  const column = (...options) => options.map((name) => names.indexOf(name)).find((at) => at >= 0) ?? -1;
  const title = column('title', 'name', 'show name', 'movie name');
  if (title < 0) return null;
  const year = column('year', 'release year');
  const type = column('type', 'title type', 'media type');
  const tmdb = column('tmdb', 'tmdbid', 'tmdb id', 'tmdb_id');
  const status = column('status', 'watchlist');
  const extra = column('supplemental video type');
  const date = column('date', 'watched date', 'start time', 'last watched');
  const readDate = dateReader(rows.map((row) => row[date]));
  const letterboxd = column('letterboxd uri') >= 0;
  const kept = rows.filter((row) => clean(row[title])
    && !(extra >= 0 && clean(row[extra])) // trailers and hooks in Netflix's full data export
    && !/plan ?to ?watch/i.test(row[status] ?? ''));
  // Only Netflix has titles that need taking apart: exactly a title and a date, or its long export.
  if (extra >= 0 || (names.length === 2 && column('date') >= 0)) {
    const titles = readNetflixTitles(kept.map((row) => clean(row[title])));
    return { source: 'Netflix', titles: titles.map((entry, at) => ({ ...entry, date: readDate(kept[at][date]) })) };
  }
  const kindOf = (value) => (/movie|film/i.test(value) ? 'movie' : /tv|show|series|anime|episode/i.test(value) ? 'show' : null);
  return {
    source: letterboxd ? 'Letterboxd' : 'your list',
    titles: kept.map((row) => ({
      kind: letterboxd ? 'movie' : kindOf(row[type] ?? ''), title: clean(row[title]), year: yearOf(row[year]), tmdb: idOf(row[tmdb]), date: readDate(row[date]),
    })),
  };
}

/** Simkl: { movies: [], shows: [], anime: [] }. Trakt: an array of { movie } / { show, episode }. */
function readJson(data) {
  const titles = [];
  const readDate = dateReader([]);
  const add = (kind, media, when) => {
    if (clean(media?.title)) titles.push({ kind, title: clean(media.title), year: yearOf(media.year), tmdb: idOf(media.ids?.tmdb), date: readDate(when) });
  };
  if (Array.isArray(data)) {
    for (const row of data) {
      const when = row?.watched_at ?? row?.last_watched_at;
      if (row?.movie) add('movie', row.movie, when);
      else if (row?.show) add('show', row.show, when);
    }
    return { source: 'Trakt', titles };
  }
  for (const list of ['movies', 'shows', 'anime']) {
    for (const row of Array.isArray(data?.[list]) ? data[list] : []) {
      if (/plan ?to ?watch/i.test(row?.status ?? '')) continue; // saved for later, not watched
      const film = list === 'movies' || (list === 'anime' && row?.anime_type === 'movie');
      add(film ? 'movie' : 'show', row?.movie ?? row?.show ?? row?.anime, row?.last_watched_at);
    }
  }
  return { source: 'Simkl', titles };
}

/** Inside a ZIP only watched titles count - never the watchlist, ratings, lists or deleted entries. */
function wantedInZip(name) {
  const file = name.toLowerCase().split('/').at(-1);
  if (/(^|\/)(deleted|orphaned|lists?|likes)\//i.test(name) || /watchlist|hidden/.test(file)) return false;
  return /^(watched|history|simkl|netflixviewinghistory|viewingactivity)[^/]*\.(json|csv)$/.test(file);
}

/** One row per movie or show, with how many rows of the file it stands for and the earliest date among them. */
function group(titles) {
  const found = new Map();
  for (const entry of titles) {
    const key = entry.tmdb && entry.kind ? `${entry.kind}#${entry.tmdb}` : `${entry.kind}|${entry.title.toLowerCase()}|${entry.year ?? ''}`;
    const known = found.get(key);
    if (known) {
      known.count += 1;
      if (entry.date && (!known.date || entry.date < known.date)) known.date = entry.date;
    } else found.set(key, { ...entry, count: 1 });
  }
  return [...found.values()];
}

function readWatchFile(name, buffer) {
  if (buffer.length > MAX_FILE) throw new Error('That file is too big to be a watch history.');
  const readText = (file, text) => {
    if (/^\s*[[{]/.test(text.replace(/^\uFEFF/, ''))) {
      try { return readJson(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { return null; }
    }
    if (/\.txt$/i.test(file)) {
      return { source: 'your list', titles: text.replace(/^\uFEFF/, '').split(/\r?\n/).map(clean).filter(Boolean).map((title) => ({ kind: null, title })) };
    }
    return readCsv(text);
  };
  const zipped = buffer.length > 4 && buffer.readUInt32LE(0) === 0x04034b50;
  const files = zipped ? readZip(buffer, wantedInZip) : [{ name, text: buffer.toString('utf8') }];
  const read = files.map((file) => readText(file.name, file.text)).filter(Boolean);
  const titles = group(read.flatMap((result) => result.titles));
  if (!titles.length) {
    throw new Error(zipped
      ? 'No watched movies or shows in that ZIP. Check it is the export from the steps above.'
      : 'No titles in that file. Check it is the file from the steps above.');
  }
  return { source: read.find((result) => result.titles.length).source, titles: titles.slice(0, MAX_TITLES), cut: Math.max(0, titles.length - MAX_TITLES) };
}

/* ---- matching and importing ------------------------------------------- */

/** Runs a few at a time, keeping order. */
async function inTurn(values, size, task) {
  const out = [];
  for (let i = 0; i < values.length; i += size) out.push(...await Promise.all(values.slice(i, i + size).map(task)));
  return out;
}

/**
 * Same contract as the Steam and console importers: the window works with keys
 * from one real read, and an import only accepts titles that read matched.
 */
function createWatchImporter({ find, detail, download }) {
  const sessions = new Map();
  const open = (id) => {
    const current = sessions.get(id);
    if (current && Date.now() - current.created < SESSION_LIFE) return current;
    sessions.delete(id);
    throw new Error('This import expired. Choose the file again.');
  };
  const pick = (keys, size, map) => {
    if (!Array.isArray(keys) || keys.length > size) throw new Error('Import batch is too large.');
    return [...new Set(keys.map(String))].map((key) => {
      if (!map.has(key)) throw new Error('That title is not in this import. Choose the file again.');
      return [key, map.get(key)];
    });
  };
  return {
    preview(name, buffer) {
      const { source, titles, cut } = readWatchFile(name, buffer);
      const sessionId = randomUUID();
      while (sessions.size >= 2) sessions.delete(sessions.keys().next().value);
      const entries = new Map(titles.map((title, index) => [String(index), title]));
      sessions.set(sessionId, { created: Date.now(), entries, matches: new Map() });
      return { sessionId, source, cut, titles: [...entries].map(([key, { title, count, date }]) => ({ key, title, count, date: date ?? null })) };
    },
    /** [{ key, match }] - match is null when nothing fits, and `error` is set when the lookup itself failed. */
    async match(sessionId, keys) {
      const current = open(sessionId);
      return inTurn(pick(keys, MATCH_BATCH, current.entries), 4, async ([key, entry]) => {
        try {
          const match = await find(entry);
          if (match) current.matches.set(key, match);
          return { key, match };
        } catch (error) { return { key, match: null, error: error.message }; }
      });
    },
    async importBatch(sessionId, keys) {
      const current = open(sessionId);
      return inTurn(pick(keys, IMPORT_BATCH, current.matches), 3, async ([key, match]) => {
        // Search results carry no running time. Losing it is no reason to lose the title.
        const full = await detail(match.library, match.remoteId).catch(() => null);
        const entry = { ...match, ...full, library: match.library, provider: match.provider };
        return { ...entry, key, file: entry.imageUrl ? await download(entry.imageUrl).catch(() => null) : null };
      });
    },
  };
}

module.exports = { parseCsv, readZip, readWatchFile, createWatchImporter };
