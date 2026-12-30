import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { WebBuffer } from '../src/web/buffer.js';
import { inflateRawSync } from '../src/web/shims/node-zlib.js';

test('the browser buffer reads what Node\'s does', () => {
  const node = Buffer.from('504b0304ffee80c3a9efbbbf41', 'hex');
  const web = new WebBuffer(node);
  assert.equal(web.readUInt32LE(0), node.readUInt32LE(0));
  assert.equal(web.readUInt16LE(5), node.readUInt16LE(5));
  assert.equal(web.toString('utf8', 7), node.toString('utf8', 7));
  // A slice counts from its own start, not the file's.
  assert.equal(web.subarray(4).readUInt16LE(1), node.subarray(4).readUInt16LE(1));
  assert.throws(() => web.readUInt32LE(web.length - 2), RangeError);
});

test('browser unzip matches Node, and refuses too much or too little', () => {
  const text = 'Dark: Season 1: Secrets\n'.repeat(20000);
  const packed = new WebBuffer(zlib.deflateRawSync(Buffer.from(text)));
  assert.equal(inflateRawSync(packed).toString('utf8'), text);
  assert.throws(() => inflateRawSync(packed, { maxOutputLength: 1000 }), RangeError);
  assert.throws(() => inflateRawSync(packed.subarray(0, packed.length - 20)));
});
