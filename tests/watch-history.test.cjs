const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { parseCsv, readZip, readWatchFile, createWatchImporter } = require('../electron/watch-history');

/** A small real ZIP: local headers, deflated or stored data, central directory. */
function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  files.forEach(([name, text], index) => {
    const raw = Buffer.from(text, 'utf8');
    const method = index % 2 ? 0 : 8;
    const data = method ? zlib.deflateRawSync(raw) : raw;
    const label = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(label.length, 26);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(method, 10);
    row.writeUInt32LE(data.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(label.length, 28); row.writeUInt32LE(offset, 42);
    locals.push(local, label, data); central.push(row, label);
    offset += 30 + label.length + data.length;
  });
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
const read = (name, text) => readWatchFile(name, Buffer.isBuffer(text) ? text : Buffer.from(text, 'utf8'));
const brief = (titles) => titles.map(({ kind, title, count }) => [kind, title, count]);

test('CSV fields keep their commas, quotes and line breaks', () => {
  assert.deepEqual(parseCsv('\uFEFFTitle,Date\r\n"Love, Death & Robots","1/2/26"\n"Say ""hi""\nthere",x\n\n'), [
    ['Title', 'Date'], ['Love, Death & Robots', '1/2/26'], ['Say "hi"\nthere', 'x'],
  ]);
});

test('Netflix episodes become one show each and movies with colons stay whole', () => {
  const { source, titles } = read('NetflixViewingHistory.csv', [
    'Title,Date',
    '"Dark: Season 1: Secrets","1/1/26"', '"Dark: Season 2: Ghosts","1/2/26"',
    '"Money Heist: Part 1: Episode 1","1/2/26"', '"The Queen\'s Gambit: Limited Series: Openings","1/2/26"',
    '"Stranger Things: Stranger Things 4: Chapter One: The Hellfire Club","1/3/26"',
    '"Kill Bill: Vol. 2","1/4/26"', '"Mission: Impossible - Fallout","1/5/26"', '"Inception","1/6/26"',
    '"Demon Slayer: Mugen Train Arc: One","1/6/26"', '"Demon Slayer: Mugen Train Arc: Two","1/6/26"', '"Demon Slayer: Mugen Train Arc: Three","1/6/26"',
  ].join('\n'));
  assert.equal(source, 'Netflix');
  assert.deepEqual(brief(titles), [
    ['show', 'Dark', 2], ['show', 'Money Heist', 1], ['show', 'The Queen\'s Gambit', 1],
    ['show', 'Stranger Things: Stranger Things 4', 1],
    [null, 'Kill Bill: Vol. 2', 1], [null, 'Mission: Impossible - Fallout', 1], [null, 'Inception', 1],
    ['show', 'Demon Slayer: Mugen Train Arc', 3],
  ]);
  assert.deepEqual(titles[3].fallbacks, ['Stranger Things']);
  assert.deepEqual(titles.at(-1).fallbacks, ['Demon Slayer']);
});

test('the long Netflix export leaves out trailers', () => {
  const { titles } = read('ViewingActivity.csv', 'Profile Name,Start Time,Duration,Attributes,Title,Supplemental Video Type\nJ,x,1,,Inception,\nJ,x,1,,Dark: Season 1 (Trailer),TRAILER\n');
  assert.deepEqual(brief(titles), [[null, 'Inception', 1]]);
});

test('Simkl backups skip what was only saved for later, and anime films are movies', () => {
  const data = {
    movies: [
      { status: 'completed', movie: { title: 'The Godfather', year: 1972, ids: { tmdb: '238' } } },
      { status: 'plantowatch', movie: { title: 'Later', year: 2020, ids: {} } },
    ],
    shows: [{ status: 'watching', show: { title: 'Severance', year: 2022, ids: { tmdb: 95396 } } }],
    anime: [
      { status: 'completed', anime_type: 'tv', show: { title: 'Frieren', year: 2023, ids: { simkl: 1 } } },
      { status: 'completed', anime_type: 'movie', show: { title: 'Your Name', year: 2016, ids: {} } },
    ],
  };
  const { source, titles } = read('backup.zip', zip([['SimklBackup.json', JSON.stringify(data)], ['readme.txt', 'hello']]));
  assert.equal(source, 'Simkl');
  assert.deepEqual(titles.map(({ kind, title, year, tmdb }) => [kind, title, year, tmdb]), [
    ['movie', 'The Godfather', 1972, '238'], ['show', 'Severance', 2022, '95396'], ['show', 'Frieren', 2023, null], ['movie', 'Your Name', 2016, null],
  ]);
});

test('Trakt and Letterboxd exports only use what was watched', () => {
  const film = (title, tmdb) => ({ movie: { title, year: 2010, ids: { tmdb } } });
  const trakt = read('t.zip', zip([
    ['watched/watched-movies.json', JSON.stringify([film('Inception', 27205)])],
    ['watched/history-1.json', JSON.stringify([{ type: 'episode', show: { title: 'Dark', year: 2017, ids: { tmdb: 70523 } } }, film('Inception', 27205)])],
    ['lists/lists-watchlist.json', JSON.stringify([film('Not Seen', 5)])], ['ratings/ratings-movies.json', JSON.stringify([film('Rated', 6)])],
  ]));
  assert.equal(trakt.source, 'Trakt');
  assert.deepEqual(brief(trakt.titles), [['movie', 'Inception', 2], ['show', 'Dark', 1]]);
  const head = 'Date,Name,Year,Letterboxd URI\n';
  const boxd = read('l.zip', zip([['watched.csv', `${head}2026-01-01,Parasite,2019,https://boxd.it/a\n`], ['watchlist.csv', `${head}2026-01-01,Unseen,2020,https://boxd.it/b\n`], ['deleted/watched.csv', `${head}2026-01-01,Gone,2020,https://boxd.it/c\n`]]));
  assert.equal(boxd.source, 'Letterboxd');
  assert.deepEqual(boxd.titles.map(({ kind, title, year }) => [kind, title, year]), [['movie', 'Parasite', 2019]]);
});

test('a plain list works, and useless or damaged files say so', () => {
  assert.deepEqual(brief(read('mine.txt', 'Loki\r\n\r\nWALL-E\nloki\n').titles), [[null, 'Loki', 2], [null, 'WALL-E', 1]]);
  assert.deepEqual(read('mine.csv', 'Title,Year,Type\nLoki,2021,TV show\n').titles[0], { kind: 'show', title: 'Loki', year: 2021, tmdb: null, date: null, count: 1 });
  assert.throws(() => read('x.csv', 'a,b\n1,2\n'), /No titles/);
  assert.throws(() => read('x.json', '{ broken'), /No titles/);
  assert.throws(() => read('x.zip', zip([['photo.json', '{}']])), /No watched/);
  assert.throws(() => read('x.zip', zip([['watched.csv', 'Name\nA\n']]).subarray(0, 60)), /damaged/);
  assert.equal(readZip(zip([['a.csv', 'x'], ['b.csv', 'y']]), (name) => name === 'b.csv')[0].text, 'y');
});

test('imports only accept titles that were matched, and one failure does not lose the rest', async () => {
  const importer = createWatchImporter({
    find: async ({ title }) => {
      if (title === 'Down') throw new Error('offline');
      return title === 'Nope' ? null : { library: 'movies', provider: 'tmdb', remoteId: title, title, imageUrl: 'https://x/y.jpg' };
    },
    detail: async (library, id) => { if (id === 'B') throw new Error('gone'); return { remoteId: id, title: id, hours: 2, imageUrl: 'https://x/y.jpg', provider: 'tmdb' }; },
    download: async () => 'cover.jpg',
  });
  const { sessionId, titles } = importer.preview('l.txt', Buffer.from('A\nB\nNope\nDown'));
  const results = await importer.match(sessionId, titles.map((title) => title.key));
  assert.deepEqual(results.map(({ match, error }) => [match?.title ?? null, error]), [['A', undefined], ['B', undefined], [null, undefined], [null, 'offline']]);
  const entries = await importer.importBatch(sessionId, ['0', '1']);
  assert.deepEqual(entries.map(({ key, title, hours, file, library }) => [key, title, hours, file, library]), [['0', 'A', 2, 'cover.jpg', 'movies'], ['1', 'B', undefined, 'cover.jpg', 'movies']]);
  await assert.rejects(importer.importBatch(sessionId, ['2']), /not in this import/);
  await assert.rejects(importer.importBatch('nope', ['0']), /expired/);
});

test('the first watch date comes through, and an ambiguous one is left out', () => {
  const dates = (text) => read('n.csv', `Title,Date\n${text}`).titles.map((entry) => entry.date);
  assert.deepEqual(dates('"Dark: Season 1: A","25/3/26"\n"Dark: Season 1: B","4/3/26"\n"Inception","1/12/2025"'), ['2026-03-04', '2025-12-01']);
  assert.deepEqual(dates('"Inception","3/25/26"\n"Parasite","4/3/26"'), ['2026-03-25', '2026-04-03']);
  assert.deepEqual(dates('"Inception","3/4/26"'), [null]);
  assert.deepEqual(dates('"Inception","2026-03-04"\n"Parasite","31/31/26"'), ['2026-03-04', null]);
  const simkl = { movies: [{ status: 'completed', last_watched_at: '1970-01-01T00:00:01Z', movie: { title: 'A' } }, { status: 'completed', last_watched_at: '2026-05-06T20:00:00Z', movie: { title: 'B' } }] };
  assert.deepEqual(read('s.json', JSON.stringify(simkl)).titles.map((entry) => entry.date), [null, '2026-05-06']);
});
