import { expect, it } from 'vitest';
import { pollUntil } from './polling';

const interval = pollUntil((data: string) => data === 'done');
it('returns the interval while not done', () => {
  expect(interval({ state: { data: undefined, status: 'pending' } })).toBe(2000);
  expect(interval({ state: { data: 'running', status: 'success' } })).toBe(2000);
  expect(pollUntil(() => false, 50)({ state: { data: undefined, status: 'pending' } })).toBe(50);
});
it('returns false when done', () => {
  expect(interval({ state: { data: 'done', status: 'success' } })).toBe(false);
});
it('returns false on error', () => {
  expect(interval({ state: { data: 'running', status: 'error' } })).toBe(false);
  expect(interval({ state: { data: undefined, status: 'error' } })).toBe(false);
});
