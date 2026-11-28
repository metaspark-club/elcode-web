import { expect, it } from 'vitest';
import { todayIn, timeZoneLabels, customerActionLabels } from './settings';
it.each([
  ['2026-11-24T23:30:00Z', 'Europe/London', '2026-11-24'],
  ['2026-11-24T23:30:00Z', 'Africa/Cairo', '2026-11-25'],
  ['2026-11-24T23:30:00Z', 'Europe/Paris', '2026-11-25'],
  ['2026-07-01T22:30:00Z', 'Europe/London', '2026-07-01'],
  ['2026-07-01T23:30:00Z', 'Europe/London', '2026-07-02'],
  ['2026-11-24T20:59:59Z', 'Asia/Riyadh', '2026-11-24'],
  ['2026-11-24T21:00:00Z', 'Asia/Riyadh', '2026-11-25'],
  ['2026-12-31T23:30:00-02:00', 'Europe/London', '2027-01-01'],
])('todayIn gives the date in the time zone: %s in %s', (date, zone, expected) => {
  expect(todayIn(zone, new Date(date))).toBe(expected);
});
it('labels every time zone and customer action', () => {
  expect(Object.keys(timeZoneLabels)).toHaveLength(11);
  expect(Object.keys(timeZoneLabels)[0]).toBe('Europe/London');
  expect(customerActionLabels.none).toBe('No call to action');
});
