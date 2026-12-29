import { allImagesOf, withRanks } from './model.js';

/** How long a deletion can be taken back before its images leave the disk. */
export const UNDO_MS = 10000;

/**
 * Lift items out of a library, remembering where each one sat.
 * Returns { next, removed } - `removed` is what `restoreItems` needs.
 */
export function takeItems(list, ids) {
  const wanted = new Set(ids);
  const removed = [];
  const kept = [];
  list.forEach((item, index) => {
    if (wanted.has(item.id)) removed.push({ item, index });
    else kept.push(item);
  });
  return { next: withRanks(kept), removed };
}

/**
 * Put them back where they were. Lowest position first, so each index means
 * the same thing it did when it was recorded. Anything already back on the
 * list (a cloud pull can beat us to it) is left alone.
 */
export function restoreItems(list, removed) {
  const next = [...list];
  const present = new Set(list.map((item) => item.id));
  for (const { item, index } of [...removed].sort((a, b) => a.index - b.index)) {
    if (present.has(item.id)) continue;
    next.splice(Math.min(index, next.length), 0, item);
  }
  return withRanks(next);
}

/** Image files only the removed items used - safe to unlink once undo is off the table. */
export function orphanedImages(removed, libraries) {
  const inUse = new Set(Object.values(libraries).flat().flatMap(allImagesOf));
  return [...new Set(removed.flatMap(({ item }) => allImagesOf(item)))].filter((file) => !inUse.has(file));
}
