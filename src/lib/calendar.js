/** Date arithmetic for the date picker. Dates are 'YYYY-MM-DD' strings, as stored. */
const pad = (n, width = 2) => String(n).padStart(width, '0');
export const toIso = (year, month, day) => `${pad(year, 4)}-${pad(month + 1)}-${pad(day)}`;
export const parseIso = (iso) => {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month: month - 1, day };
};
const fromUtc = (date) => toIso(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

export function todayIso(now = new Date()) {
  return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(iso, days) {
  const { year, month, day } = parseIso(iso);
  return fromUtc(new Date(Date.UTC(year, month, day + days)));
}

/** The same day in another month, or that month's last day when it is shorter. */
export function addMonths(iso, months) {
  const { year, month, day } = parseIso(iso);
  const lastDay = new Date(Date.UTC(year, month + months + 1, 0)).getUTCDate();
  return fromUtc(new Date(Date.UTC(year, month + months, Math.min(day, lastDay))));
}

/** Six weeks from a Sunday, so the panel never changes height between months. */
export function monthDays(iso) {
  const { year, month } = parseIso(iso);
  const first = toIso(year, month, 1);
  const weekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return Array.from({ length: 42 }, (_, index) => {
    const day = addDays(first, index - weekday);
    return { iso: day, day: parseIso(day).day, outside: parseIso(day).month !== month };
  });
}
