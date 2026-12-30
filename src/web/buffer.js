/**
 * The few Buffer methods electron/watch-history.js reads a file with, on top of
 * a plain Uint8Array. `subarray` keeps the class, so slices still have them.
 */
export class WebBuffer extends Uint8Array {
  readUInt16LE(at) { return this.#view(at, 2).getUint16(0, true); }

  readUInt32LE(at) { return this.#view(at, 4).getUint32(0, true); }

  /** Only 'utf8' is ever asked for. */
  toString(_encoding, start = 0, end = this.length) {
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(this.subarray(start, end));
  }

  /** Throws a RangeError past the end, as Node's Buffer does. */
  #view(at, size) {
    if (at < 0 || at + size > this.length) throw new RangeError('Out of range.');
    return new DataView(this.buffer, this.byteOffset + at, size);
  }
}
