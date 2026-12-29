import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, monthDays, todayIso } from '../src/lib/calendar.js';

test('days and months step across year ends and leap days', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-01-15', -1), '2025-12-15');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
});

test('a month fills six weeks starting on a Sunday', () => {
  const days = monthDays('2026-12-29');
  assert.equal(days.length, 42);
  assert.equal(days[0].iso, '2026-11-29');
  assert.equal(days.filter((day) => !day.outside).length, 31);
  assert.equal(days.find((day) => !day.outside).iso, '2026-12-01');
});

test('today is the local date', () => {
  assert.equal(todayIso(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
