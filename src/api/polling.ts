import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/** How often a screen checks work that is still running (D-16). */
export const pollIntervalMs = 2000;
/** The longest wait between checks while refreshes keep failing (D-42). */
export const maxPollDelayMs = 30_000;
/** A failed refresh is retried this many times before the screen shows a problem (D-42). */
const refreshRetries = 2;

type PollState<T> = {
  state: { data: T | undefined; status: 'pending' | 'error' | 'success' };
};

/**
 * A `refetchInterval` that keeps polling while the last data loaded says work is running.
 * A failed refresh doesn't stop it: the query keeps its data and polls again at the longest delay.
 * A failed first load has nothing to follow, so the screen shows the error instead.
 */
export function pollWhile<T>(
  isRunning: (data: T) => boolean,
  intervalMs = pollIntervalMs,
): (query: PollState<T>) => number | false {
  return ({ state }) => {
    if (state.data === undefined || !isRunning(state.data)) return false;
    return state.status === 'error' ? maxPollDelayMs : intervalMs;
  };
}

/** The wait before retry `failureCount` (0-based) of a failed refresh: 4 s, 8 s, … up to 30 s. */
export function refreshRetryDelay(failureCount: number): number {
  return Math.min(pollIntervalMs * 2 ** (failureCount + 1), maxPollDelayMs);
}

/**
 * Query options for anything the web app follows by polling (D-16, D-42): poll while the last
 * data says work is running, retry a failed refresh twice with a growing delay so a single dropped
 * request shows nothing, and keep polling after that. Only refreshes of running work are retried:
 * a failed first load, or a refresh when nothing is running, fails at once.
 * Screens show a refresh problem with `isRefetchError` and a failed first load with `isLoadingError`.
 */
export function pollingOptions<T>(
  cache: QueryClient,
  queryKey: QueryKey,
  isRunning: (data: T) => boolean,
  intervalMs = pollIntervalMs,
) {
  return {
    refetchInterval: pollWhile(isRunning, intervalMs),
    refetchIntervalInBackground: false,
    retry: (failureCount: number) => {
      const data = cache.getQueryData<T>(queryKey);
      return failureCount < refreshRetries && data !== undefined && isRunning(data);
    },
    retryDelay: refreshRetryDelay,
  } as const;
}

/** Whether `deadline` (epoch ms) has passed, re-rendering at that moment. */
export function useDeadlinePassed(deadline: number | undefined): boolean {
  const [passed, setPassed] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === undefined) return;
    const timer = setTimeout(
      () => {
        setPassed(deadline);
      },
      Math.max(0, deadline - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [deadline]);
  return deadline !== undefined && passed === deadline;
}
