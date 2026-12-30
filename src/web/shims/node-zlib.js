/** electron/watch-history.js only needs inflateRawSync, to read a picked ZIP. */
import { Inflate } from 'fflate';
import { WebBuffer } from '../buffer.js';

export function inflateRawSync(data, { maxOutputLength = Infinity } = {}) {
  const chunks = [];
  let size = 0;
  let finished = false;
  const inflate = new Inflate((chunk, final) => {
    size += chunk.length;
    // Checked as it unpacks, so a ZIP made to explode never gets the chance.
    if (size > maxOutputLength) throw new RangeError('Unpacked data is too big.');
    chunks.push(chunk);
    finished = final;
  });
  for (let at = 0; at < data.length; at += 65536) {
    inflate.push(data.subarray(at, at + 65536), at + 65536 >= data.length);
  }
  if (!finished) throw new Error('Truncated data.');
  const out = new WebBuffer(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
export default { inflateRawSync };
