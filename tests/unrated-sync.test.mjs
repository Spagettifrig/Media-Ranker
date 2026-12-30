import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createItem, withRanks } from '../src/lib/model.js';
import { mergeUnrated, signature, syncedFrom, unratedChanges, unratedPayload } from '../src/lib/unrated-sync.js';

const at = (minute) => `2026-12-29T10:${String(minute).padStart(2, '0')}:00.000Z`;
const make = (id, minute, extra = {}) => ({
  ...createItem('games', { title: id, provider: 'igdb', providerId: `9${id.charCodeAt(0)}`, unrated: true }),
  id, addedAt: at(0), updatedAt: at(minute), ...extra,
});
const row = (item, extra = {}) => ({ id: item.id, libraryKey: 'games', item: JSON.parse(JSON.stringify(unratedPayload(item))), deletedAt: null, ...extra });
const ids = (items) => items.map((item) => item.id);

test('a backlog arrives on an empty device in its own order, and settles', () => {
  const list = withRanks([make('c', 1, { planned: true }), make('a', 1, { planned: true }), make('b', 1)]);
  const rows = list.map((item) => row(item)).reverse();
  const { items } = mergeUnrated('games', [], rows);
  assert.deepEqual(ids(items.filter((item) => item.planned)), ['c', 'a']);
  assert.equal(items.every((item) => item.unrated && item.overallScore === null), true);
  assert.deepEqual(unratedChanges({ games: items }, syncedFrom(rows)), { push: [], remove: [] });
});

test('the newer edit wins and this device keeps its picture', () => {
  const local = make('a', 5, { mainImage: 'mine.jpg', hoursPlayed: 1 });
  const newer = mergeUnrated('games', [local], [row(make('a', 9, { hoursPlayed: 7 }), { file: 'theirs.jpg' })]).items[0];
  assert.equal(newer.hoursPlayed, 7);
  assert.equal(newer.mainImage, 'mine.jpg');
  assert.equal(mergeUnrated('games', [local], [row(make('a', 2, { hoursPlayed: 7 }))]).items[0].hoursPlayed, 1);
});

test('a removal carries over, unless the title was touched since or has a rating', () => {
  const gone = row(make('a', 1), { deletedAt: at(5), item: {} });
  assert.deepEqual(ids(mergeUnrated('games', [make('a', 1)], [gone]).dropped), ['a']);
  assert.deepEqual(ids(mergeUnrated('games', [make('a', 8)], [gone]).items), ['a']);
  assert.deepEqual(ids(mergeUnrated('games', [make('a', 1, { unrated: false })], [gone]).items), ['a']);
});

test('rating a title neither removes its row nor lets the old row undo the rating', () => {
  const before = make('a', 1);
  const rated = { ...before, unrated: false, overallScore: 80, updatedAt: at(6) };
  assert.deepEqual(unratedChanges({ games: [rated] }, syncedFrom([row(before)])), { push: [], remove: [] });
  assert.equal(mergeUnrated('games', [rated], [row(before)]).items[0].unrated, false);
  assert.deepEqual(unratedChanges({ games: [] }, syncedFrom([row(before)])).remove, ['a']);
});

test('the same title added on two devices ends up once on both', () => {
  const one = make('a', 1, { providerId: '7' });
  const two = make('b', 2, { providerId: '7' });
  const onTwo = mergeUnrated('games', [two], [row(one)]).items;
  const onOne = mergeUnrated('games', [one], [row(two)]).items;
  assert.deepEqual([ids(onOne), ids(onTwo)], [['a'], ['a']]);
  assert.deepEqual(unratedChanges({ games: onOne }, syncedFrom([row(one), row(two)])).remove, ['b']);
  // Already rated here: the unrated copy goes, the rating stays.
  const rated = { ...two, unrated: false };
  assert.deepEqual(ids(mergeUnrated('games', [rated], [row(one)]).items), ['b']);
});

test('titles from your own photos stay here, and other libraries are left alone', () => {
  const photo = make('a', 1, { provider: null, providerId: null });
  assert.deepEqual(unratedChanges({ games: [photo] }, new Map()).push, []);
  assert.deepEqual(mergeUnrated('movies', [], [row(make('b', 1))]).items, []);
  assert.equal(signature(make('c', 1, { mainImage: 'x.jpg' })), signature(make('c', 1)));
});
