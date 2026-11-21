export const pollIntervalMs = 2000;

export function pollUntil<T>(
  isDone: (data: T) => boolean,
  intervalMs = pollIntervalMs,
): (query: {
  state: { data: T | undefined; status: 'pending' | 'error' | 'success' };
}) => number | false {
  return ({ state }) =>
    state.status === 'error' || (state.data !== undefined && isDone(state.data))
      ? false
      : intervalMs;
}
