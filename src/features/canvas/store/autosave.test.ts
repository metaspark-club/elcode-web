import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setName } from '../model';
import { testDocument } from '../testDocument';
import { createAutosaveController, type AutosaveOptions, type SaveDocument } from './index';

const initial = testDocument();
const first = setName(initial, 'layer_cta', 'First');
const second = setName(initial, 'layer_cta', 'Second');
const third = setName(initial, 'layer_cta', 'Third');

function setup(options?: Partial<AutosaveOptions>) {
  const save = vi.fn<SaveDocument>((_, revision) => Promise.resolve({ revision: revision + 1 }));
  const schedule = vi.fn((callback: () => void, delay: number) => {
    const timer = setTimeout(callback, delay);
    return () => {
      clearTimeout(timer);
    };
  });
  const controller = createAutosaveController({
    initialRevision: 4,
    save,
    debounceMs: 200,
    schedule,
    ...options,
  });
  const transitions: string[] = [];
  controller.subscribe(() => transitions.push(controller.getSnapshot().status));
  return { controller, save, schedule, transitions };
}

function deferredSave() {
  let resolve!: (result: { revision: number }) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<{ revision: number }>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('debounces until the latest edit and saves with the expected revision', async () => {
  const { controller, save, schedule, transitions } = setup();
  expect(controller.getSnapshot()).toEqual({ status: 'saved', revision: 4 });
  controller.markDirty(first);
  await vi.advanceTimersByTimeAsync(150);
  controller.markDirty(second);
  await vi.advanceTimersByTimeAsync(199);
  expect(save).not.toHaveBeenCalled();
  expect(schedule).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(save.mock.calls).toEqual([[second, 4]]);
  expect(controller.getSnapshot()).toEqual({ status: 'saved', revision: 5 });
  expect(transitions).toEqual(['dirty', 'saving', 'saved']);
});

it.each(['timer', 'flush'] as const)('serializes edits during a save using %s', async (mode) => {
  const { controller, save, transitions } = setup();
  const request = deferredSave();
  save.mockReturnValueOnce(request.promise);
  controller.markDirty(first);
  await vi.advanceTimersByTimeAsync(200);
  expect(controller.getSnapshot()).toEqual({ status: 'saving', revision: 4 });
  controller.markDirty(second);
  controller.markDirty(third);
  const flushed = mode === 'flush' ? controller.flush() : undefined;
  await vi.advanceTimersByTimeAsync(500);
  expect(save.mock.calls).toEqual([[first, 4]]);

  request.resolve({ revision: 12 });
  if (flushed) await flushed;
  else {
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getSnapshot()).toEqual({ status: 'dirty', revision: 12 });
    await vi.advanceTimersByTimeAsync(200);
  }
  expect(save.mock.calls).toEqual([
    [first, 4],
    [third, 12],
  ]);
  expect(controller.getSnapshot()).toEqual({ status: 'saved', revision: 13 });
  expect(transitions).toEqual(['dirty', 'saving', 'dirty', 'saving', 'saved']);
});

it.each([
  { retry: 'change', error: new Error('Network error') },
  { retry: 'flush', error: { status: 409, code: 'DESIGN_NOT_EDITABLE' } },
] as const)('retries a failed save on the next $retry', async ({ retry, error }) => {
  const { controller, save, transitions } = setup();
  save.mockRejectedValueOnce(error);
  controller.markDirty(first);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(controller.getSnapshot()).toEqual({ status: 'error', revision: 4, error });
  expect(save.mock.calls).toEqual([[first, 4]]);
  if (retry === 'change') {
    controller.markDirty(second);
    await vi.advanceTimersByTimeAsync(200);
  } else {
    await expect(controller.flush()).resolves.toEqual({ status: 'saved', revision: 5 });
  }
  expect(save.mock.calls).toEqual([
    [first, 4],
    [retry === 'change' ? second : first, 4],
  ]);
  expect(transitions).toEqual([
    'dirty',
    'saving',
    'error',
    ...(retry === 'change' ? ['dirty'] : []),
    'saving',
    'saved',
  ]);
});

it('retries once for an edit queued during a failed request and retains that edit for flush', async () => {
  const { controller, save } = setup();
  const request = deferredSave();
  const error = new Error('Still offline');
  save.mockReturnValueOnce(request.promise).mockRejectedValueOnce(error);
  controller.markDirty(first);
  await vi.advanceTimersByTimeAsync(200);
  controller.markDirty(second);
  request.reject(new Error('Went offline'));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(save.mock.calls).toEqual([
    [first, 4],
    [second, 4],
  ]);
  expect(controller.getSnapshot()).toEqual({ status: 'error', revision: 4, error });
  await controller.flush();
  expect(save.mock.calls).toEqual([
    [first, 4],
    [second, 4],
    [second, 4],
  ]);
});

it('returns a failed flush to its callers and shares concurrent flush work', async () => {
  const { controller, save } = setup();
  const error = new Error('Save failed');
  save.mockRejectedValueOnce(error);
  controller.markDirty(first);
  const flush = controller.flush();
  expect(controller.flush()).toBe(flush);
  await expect(flush).resolves.toEqual({ status: 'error', revision: 4, error });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(save.mock.calls).toEqual([[first, 4]]);
});

it.each(['reload', 'resolved edit'] as const)(
  'blocks on a conflict until reset with a %s',
  async (resolution) => {
    const { controller, save } = setup();
    const conflict = { status: 409, code: 'REVISION_CONFLICT' };
    save.mockRejectedValueOnce(conflict);
    controller.markDirty(first);
    await vi.advanceTimersByTimeAsync(200);
    expect(controller.getSnapshot()).toEqual({ status: 'conflict', revision: 4, error: conflict });
    controller.markDirty(second);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(controller.flush()).resolves.toMatchObject({ status: 'conflict' });
    expect(save.mock.calls).toEqual([[first, 4]]);
    if (resolution === 'reload') {
      controller.reset(9);
      expect(controller.getSnapshot()).toEqual({ status: 'saved', revision: 9 });
      await controller.flush();
      expect(save).toHaveBeenCalledTimes(1);
      controller.markDirty(third);
    } else {
      controller.reset(9, third);
    }
    await expect(controller.flush()).resolves.toEqual({ status: 'saved', revision: 10 });
    expect(save.mock.calls).toEqual([
      [first, 4],
      [third, 9],
    ]);
  },
);

it.each(['success', 'conflict'] as const)(
  'ignores an old %s after reset and waits for the request to finish',
  async (outcome) => {
    const { controller, save } = setup();
    const request = deferredSave();
    save.mockReturnValueOnce(request.promise);
    controller.markDirty(first);
    await vi.advanceTimersByTimeAsync(200);
    controller.reset(20, second);
    const flushed = controller.flush();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(save.mock.calls).toEqual([[first, 4]]);
    if (outcome === 'success') request.resolve({ revision: 100 });
    else request.reject({ status: 409 });
    await expect(flushed).resolves.toEqual({ status: 'saved', revision: 21 });
    expect(save.mock.calls).toEqual([
      [first, 4],
      [second, 20],
    ]);
  },
);

it('uses the injected conflict classifier and unsubscribes listeners', async () => {
  const { controller, save } = setup({ isConflict: (error) => error === 'stale' });
  const listener = vi.fn();
  const unsubscribe = controller.subscribe(listener);
  unsubscribe();
  save.mockRejectedValueOnce('stale');
  controller.markDirty(first);
  await expect(controller.flush()).resolves.toEqual({
    status: 'conflict',
    revision: 4,
    error: 'stale',
  });
  expect(listener).not.toHaveBeenCalled();
});
