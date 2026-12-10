import { expect, it } from 'vitest';
import { formatAddedDate } from './dates';

it('shows the day in the given time zone', () => {
  expect(formatAddedDate('2026-12-09T23:30:00Z', 'UTC')).toBe('Dec 9, 2026');
  expect(formatAddedDate('2026-12-09T23:30:00Z', 'Africa/Cairo')).toBe('Dec 10, 2026');
});
