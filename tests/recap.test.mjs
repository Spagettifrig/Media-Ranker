import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap, isUnlocked, quoteFrom, recapSeason, recapYears, undated } from '../src/lib/recap.js';
import { createItem, neverScored, normalizeItem, withRanks } from '../src/lib/model.js';
import { tasteOf } from '../src/lib/taste.js';
import { libraryConfig } from '../src/lib/media.js';

function game(title, score, extra = {}) {
  const item = createItem('games', { title, genres: ['adventure'], modes: ['singleplayer'], ...extra, unrated: score === null });
  if (score === null) return item;
  return { ...item, overallScore: score, categoryScores: { gameplay: score, music: score, feel: score, art: score, story: score, ...extra.scores } };
}
const libraries = (games, rest = {}) => ({ games: withRanks(games), movies: [], series: [], ...rest });

test('a recap opens on 31 December and stays in front through January', () => {
  assert.equal(isUnlocked(2026, new Date(2026, 11, 30, 23, 59)), false);
  assert.equal(isUnlocked(2026, new Date(2026, 11, 31)), true);
  assert.equal(recapSeason(new Date(2026, 11, 30, 23, 59)), null);
  assert.equal(recapSeason(new Date(2026, 11, 31)), 2026);
  assert.equal(recapSeason(new Date(2027, 0, 31, 12)), 2026);
  assert.equal(recapSeason(new Date(2027, 1, 1)), null);
});

test('the shelf lists years with enough in them, and the current one while it is locked', () => {
  const lib = libraries([
    ...['a', 'b', 'c'].map((t) => game(t, 70, { firstPlayed: '2025-02-01' })), game('d', 70, { firstPlayed: '2024-02-01' }),
    game('e', 70, { firstPlayed: '2026-02-01' }), game('f', 70), { ...game('g', null, { firstPlayed: '2026-02-01' }), planned: true },
  ]);
  assert.deepEqual(recapYears(lib, new Date(2026, 11, 26)), [{ year: 2026, count: 1, unlocked: false }, { year: 2025, count: 3, unlocked: true }]);
  assert.deepEqual(undated(lib).map(({ item }) => item.title), ['f']);
});

test('a year too thin to tell gives nothing', () => {
  assert.equal(buildRecap(libraries([game('a', 70, { firstPlayed: '2026-01-01' })]), 2026), null);
});

test('numbers count what was first played that year, scored or not, and scores only what was scored', () => {
  const r = buildRecap(libraries([
    game('Old best', 95, { firstPlayed: '2025-01-01', hoursPlayed: 500 }),
    game('Best', 90, { firstPlayed: '2026-06-01', hoursPlayed: 10, releaseYear: 2026 }),
    game('Tied, lower on the board', 80, { firstPlayed: '2026-06-03', hoursPlayed: 2, releaseYear: 2020 }),
    game('Long', 60, { firstPlayed: '2026-01-05', hoursPlayed: 40, releaseYear: 2014 }),
    game('Unscored', null, { firstPlayed: '2026-12-01', hoursPlayed: 8 }),
    { ...game('Planned', null, { firstPlayed: '2026-12-02' }), planned: true },
  ]), 2026);
  assert.equal(r.items.length, 4);
  assert.equal(r.unscored, 1);
  assert.equal(r.hours, 60);
  assert.equal(r.longest.title, 'Long');
  assert.deepEqual([r.first.title, r.last.title], ['Long', 'Unscored']);
  assert.deepEqual([r.busiest.month, r.busiest.items.length, r.peaks.length, r.quiet], [5, 2, 1, 9]);
  assert.deepEqual(r.top.map((item) => item.title), ['Best', 'Tied, lower on the board', 'Long']);
  assert.deepEqual([r.landed.place, r.landed.of, r.landed.above.title], [2, 4, 'Old best']);
  assert.equal(r.average, 77);
  assert.equal(r.gem.title, 'Tied, lower on the board');
  assert.deepEqual([r.release.average, r.release.oldest.title, r.release.fresh], [2020, 'Long', 1]);
  assert.equal(r.quiz, null);
  assert.deepEqual(r.next.map(({ item }) => item.title), ['Planned']);
  assert.ok(r.type.name && r.type.streak.name !== r.type.name);
});

test('category awards spread out when scores tie, and the quiz always holds the answer', () => {
  const r = buildRecap(libraries(['a', 'b', 'c', 'd', 'e', 'f'].map((t, i) => game(t, 80 - (i > 4 ? 30 : 0), { firstPlayed: '2026-03-01' }))), 2026);
  assert.equal(new Set(r.awards.map((award) => award.item.title)).size, 5);
  assert.equal(r.quiz.length, 4);
  assert.ok(r.quiz.some((item) => item.id === r.top[0].id));
  assert.equal(new Set(r.quiz.map((item) => item.id)).size, 4);
  assert.equal(r.lowest.title, 'f');
});

test('a year of films makes films the story, and an empty genre list breaks nothing', () => {
  const films = ['x', 'y', 'z'].map((title) => createItem('movies', { title, firstPlayed: '2026-04-04', unrated: true }));
  const r = buildRecap(libraries([game('one', 70, { firstPlayed: '2026-01-01' })], { movies: withRanks(films) }), 2026);
  assert.equal(r.main, 'movies');
  assert.deepEqual([r.top.length, r.genres.length, r.quote, r.landed, r.hours], [0, 0, null, null, 0]);
  assert.deepEqual(r.others.map((other) => [other.key, other.best.title]), [['games', 'one']]);
});

test('quotes stop at a sentence, or at a word', () => {
  assert.equal(quoteFrom('Too short'), null);
  assert.equal(quoteFrom('  A note   that fits. '), 'A note that fits.');
  assert.ok(quoteFrom(`${'A sentence that goes on for a good while to be long enough. '.repeat(5)}`).endsWith('enough.'));
  assert.ok(quoteFrom('word '.repeat(80)).endsWith('word…'));
});

test('only untouched fifties count as never scored', () => {
  assert.equal(neverScored(game('a', 50)), true);
  assert.equal(neverScored(game('a', 50, { scores: { art: 51 } })), false);
  assert.equal(neverScored(game('a', null)), false);
  assert.equal(neverScored({ ...game('a', 50), disabledCategories: ['story'] }), false);
  const noted = game('a', 50); noted.descriptions = { ...noted.descriptions, art: 'fine' };
  assert.equal(neverScored(noted), false);
});

test('planned survives a save, but only on something unrated', () => {
  const planned = createItem('games', { title: 'a', unrated: true, planned: true });
  assert.equal(normalizeItem('games', JSON.parse(JSON.stringify(planned)), 0).planned, true);
  assert.equal(normalizeItem('games', { ...planned, unrated: false }, 0).planned, false);
  assert.equal(createItem('games', { title: 'a', planned: true }).planned, false);
});

test('taste needs enough scores, then names what separates the favourites', () => {
  const config = libraryConfig('games');
  assert.equal(tasteOf([game('a', 80)], config), null);
  const list = [
    ...[0, 1, 2, 3].map((i) => game(`m${i}`, 90, { genres: ['mystery'], hoursPlayed: 10, scores: { story: 98 } })),
    ...[0, 1, 2, 3, 4, 5].map((i) => game(`a${i}`, 60, { genres: ['action'], modes: ['multiplayer'], hoursPlayed: 60, scores: { art: 40 } })),
  ];
  const taste = tasteOf(list, config);
  assert.deepEqual(taste.favourites.map((g) => [g.label, g.average]), [['Mystery', 90], ['Action', 60]]);
  assert.equal(taste.lift.label, 'Art');
  assert.equal(taste.strict.low.label, 'Art');
  assert.equal(taste.length.label, '5 to 15 hours');
  assert.deepEqual(taste.players, { solo: 90, shared: 60 });
});
