import test from 'node:test';
import assert from 'node:assert/strict';
import { COVER_ASPECT_VERSION, DEFAULT_COVER_ASPECT, savedCoverAspect } from '../src/lib/settings.js';

test('the old default shape moves to portrait once, a chosen one stays', () => {
  assert.equal(DEFAULT_COVER_ASPECT, '3 / 4');
  assert.equal(savedCoverAspect({ coverAspect: '5 / 4' }), '3 / 4');
  assert.equal(savedCoverAspect({ coverAspect: '1 / 1' }), '1 / 1');
  assert.equal(savedCoverAspect({ coverAspect: '5 / 4', coverAspectVersion: COVER_ASPECT_VERSION }), '5 / 4');
  assert.equal(savedCoverAspect({}), '3 / 4');
});
