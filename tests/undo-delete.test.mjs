import assert from 'node:assert/strict';
import test from 'node:test';
import { createItem, withRanks } from '../src/lib/model.js';
import { orphanedImages, restoreItems, takeItems } from '../src/lib/undo-delete.js';

const make = (title, extra = {}) => ({ ...createItem('games', { title, mainImage: `${title}.png`, ...extra }), id: title });
const titles = (list) => list.map((item) => item.title);

test('undo puts a bulk delete back exactly where it was', () => {
  const list = withRanks(['a', 'b', 'c', 'd', 'e'].map((t) => make(t)));
  const { next, removed } = takeItems(list, ['d', 'a', 'b']);
  assert.deepEqual(titles(next), ['c', 'e']);
  assert.deepEqual(next.map((item) => item.rank), [1, 2]);
  assert.deepEqual(restoreItems(next, removed), list);
});

test('undo keeps changes made to the board in the meantime', () => {
  const list = withRanks(['a', 'b', 'c'].map((t) => make(t)));
  const { next, removed } = takeItems(list, ['b']);
  const later = withRanks([...next, make('new')]);
  assert.deepEqual(titles(restoreItems(later, removed)), ['a', 'b', 'c', 'new']);
  assert.deepEqual(titles(restoreItems([], removed)), ['b']);
});

test('undo never duplicates an item that is already back', () => {
  const list = withRanks([make('a'), make('b')]);
  const { removed } = takeItems(list, ['b']);
  assert.deepEqual(titles(restoreItems(list, removed)), ['a', 'b']);
});

test('only images nothing else uses are cleaned up', () => {
  const list = [make('a', { galleryImages: ['shared.png', 'mine.png'] }), make('b', { galleryImages: ['shared.png'] })];
  const { next, removed } = takeItems(list, ['a']);
  assert.deepEqual(orphanedImages(removed, { games: next, movies: [] }), ['a.png', 'mine.png']);
});

test('an unrated item comes back unrated', () => {
  const list = withRanks([make('a'), make('u', { unrated: true })]);
  const { next, removed } = takeItems(list, ['u']);
  const back = restoreItems(next, removed);
  assert.equal(back[1].unrated, true);
  assert.equal(back[1].rank, 0);
});
