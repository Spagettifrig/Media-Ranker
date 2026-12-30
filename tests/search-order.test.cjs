const test = require('node:test');
const assert = require('node:assert/strict');
const { rank } = require('../electron/catalog.js');

const order = (query, rows) =>
  rank(query, rows.map(([title, popularity]) => ({ title, popularity }))).map((result) => result.title);

test('a famous title passes an unheard-of one that is called exactly what was typed', () => {
  assert.equal(
    order('zelda', [['Zelda', 0], ['Zelda Mini', 0], ['The Legend of Zelda: Ocarina of Time', 2204]])[0],
    'The Legend of Zelda: Ocarina of Time',
  );
});

test('a known exact title stays first', () => {
  assert.equal(order('hades', [['Hades II', 900], ['Hades', 1500]])[0], 'Hades');
  assert.equal(order('god of war', [['God of War Ragnarök', 1243], ['God of War', 3723]])[0], 'God of War');
});

test('being famous does not help a title that only resembles the query', () => {
  assert.equal(order('inside', [['Insane', 5000], ['Inside', 0]])[0], 'Inside');
});
