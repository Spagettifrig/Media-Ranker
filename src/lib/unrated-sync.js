/**
 * Unrated and "play next" titles across devices.
 *
 * Rated titles travel as reviews, which other people can read. These are
 * private, so they have their own table (supabase/unrated.sql) that holds the
 * item as it is. Pure functions: App.jsx does the talking.
 *
 * Only titles with a catalog identity are sent, the same rule reviews have. One
 * made from your own photo has no picture any other device could show.
 */
import { normalizeItem, withRanks } from './model.js';

export const travels = (item) => Boolean(item.unrated && item.provider && item.providerId);

/** The item minus what belongs to this device or follows from it being unrated. */
export function unratedPayload(item) {
  const { mainImage, galleryImages, rank, overallScore, unrated, ...rest } = item;
  return rest;
}

export const signature = (item) => JSON.stringify(unratedPayload(item));

const identity = (item) => (item.provider && item.providerId ? `${item.provider}:${item.providerId}` : null);
const time = (value) => Date.parse(value) || 0;
const byNextPosition = (a, b) =>
  (a.nextPosition ?? Infinity) - (b.nextPosition ?? Infinity) || time(a.addedAt) - time(b.addedAt) || (a.id < b.id ? -1 : 1);

/**
 * Fold the cloud's rows into one library. The newer edit wins, a removal counts
 * unless the title was touched after it, and this device's pictures are kept.
 *
 * Returns { items, dropped }: `dropped` were removed on another device.
 */
export function mergeUnrated(libraryKey, localItems, rows) {
  let items = localItems;
  const dropped = [];
  const replace = (id, next) => { items = items.map((item) => (item.id === id ? next : item)); };

  for (const row of rows.filter((entry) => entry.libraryKey === libraryKey)) {
    const local = items.find((item) => item.id === row.id);
    if (row.deletedAt) {
      if (local && travels(local) && time(row.deletedAt) >= time(local.updatedAt)) {
        dropped.push(local);
        items = items.filter((item) => item !== local);
      }
      continue;
    }
    const cloud = normalizeItem(libraryKey, { ...row.item, id: row.id, unrated: true, mainImage: row.file ?? null });
    if (local) {
      if (time(cloud.updatedAt) > time(local.updatedAt)) {
        replace(local.id, { ...cloud, mainImage: local.mainImage ?? cloud.mainImage, galleryImages: local.galleryImages });
      }
      continue;
    }
    const same = items.find((item) => identity(item) && identity(item) === identity(cloud));
    if (!same) { items = [...items, cloud]; continue; }
    // The same title added separately on two devices. A rating beats no rating;
    // otherwise both devices settle on the lower id, so neither discards the
    // copy the other one kept.
    if (same.unrated && cloud.id < same.id) {
      const newer = time(cloud.updatedAt) > time(same.updatedAt) ? cloud : same;
      replace(same.id, { ...newer, id: cloud.id, mainImage: same.mainImage ?? cloud.mainImage, galleryImages: same.galleryImages });
    }
  }

  const planned = items.filter((item) => item.planned).sort(byNextPosition);
  return { items: withRanks([...items.filter((item) => !item.planned), ...planned]), dropped };
}

/** What the cloud is known to hold: id -> signature. */
export function syncedFrom(rows) {
  return new Map(rows.filter((row) => !row.deletedAt).map((row) => [
    row.id,
    signature(normalizeItem(row.libraryKey, { ...row.item, id: row.id, unrated: true })),
  ]));
}

/**
 * What has to go up for the cloud to match. A title that got its rating is not
 * a removal: its review is newer than the row and wins on every device.
 */
export function unratedChanges(libraries, synced) {
  const push = [];
  const present = new Set();
  for (const [libraryKey, items] of Object.entries(libraries)) {
    for (const item of items) {
      present.add(item.id);
      if (travels(item) && synced.get(item.id) !== signature(item)) push.push({ libraryKey, item });
    }
  }
  return { push, remove: [...synced.keys()].filter((id) => !present.has(id)) };
}
