import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import {
  maxPollDelayMs,
  pollIntervalMs,
  pollWhile,
  pollingOptions,
  refreshRetryDelay,
} from './polling';

const running = (data: string) => data === 'running';
const interval = pollWhile(running);

function state(data: string | undefined, status: 'pending' | 'error' | 'success') {
  return { state: { data, status } };
}

it('polls at the normal interval while the last data says work is running', () => {
  expect(interval(state('running', 'success'))).toBe(pollIntervalMs);
  expect(pollWhile(running, 50)(state('running', 'success'))).toBe(50);
});

it('stops when the last data says the work is done', () => {
  expect(interval(state('done', 'success'))).toBe(false);
  expect(interval(state('done', 'error'))).toBe(false);
});

it('keeps polling, at the longest delay, after a refresh failed while work was running', () => {
  expect(interval(state('running', 'error'))).toBe(maxPollDelayMs);
});

it('does not poll after a failed first load: the screen shows the error instead', () => {
  expect(interval(state(undefined, 'error'))).toBe(false);
});

it('waits longer before each retry of a failed refresh', () => {
  expect(refreshRetryDelay(0)).toBe(4000);
  expect(refreshRetryDelay(1)).toBe(8000);
  expect(refreshRetryDelay(10)).toBe(maxPollDelayMs);
});

it('retries a failed refresh twice, so a problem shows after three failures in a row', () => {
  const cache = new QueryClient();
  const key = ['thing'];
  const { retry } = pollingOptions(cache, key, running);
  cache.setQueryData(key, 'running');
  expect(retry(0)).toBe(true);
  expect(retry(1)).toBe(true);
  expect(retry(2)).toBe(false);
});

it('does not retry a failed first load', () => {
  const cache = new QueryClient();
  const { retry } = pollingOptions(cache, ['thing'], running);
  expect(retry(0)).toBe(false);
});

it('does not retry a failed refresh when nothing is running', () => {
  const cache = new QueryClient();
  const key = ['thing'];
  const { retry } = pollingOptions(cache, key, running);
  cache.setQueryData(key, 'done');
  expect(retry(0)).toBe(false);
});
