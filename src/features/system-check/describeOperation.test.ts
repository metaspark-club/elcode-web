import { expect, it } from 'vitest';
import type { ApiOperation } from '../../api/operations';
import { describeOperation } from './describeOperation';

const base: ApiOperation = {
  id: '019a8f00-0000-7000-8000-000000000002',
  type: 'system.echo',
  state: 'queued',
  failure: null,
  proposal: null,
  created_at: '2026-11-21T00:00:00Z',
  updated_at: '2026-11-21T00:00:00Z',
  finished_at: null,
};
const proposal: NonNullable<ApiOperation['proposal']> = {
  id: '019a8f00-0000-7000-8000-000000000003',
  state: 'available',
  output: { message: 'hello' },
  provenance: { model: 'mock', prompt_version: '1', pipeline_version: '1' },
};

it('describes queued', () => {
  expect(describeOperation(base)).toEqual({
    label: 'Queued',
    tone: 'neutral',
    detail: 'Waiting for the worker to pick it up.',
  });
});
it('describes running', () => {
  expect(describeOperation({ ...base, state: 'running' })).toEqual({
    label: 'Running',
    tone: 'neutral',
    detail: 'The AI service is working on it.',
  });
});
it('describes a stale proposal', () => {
  expect(
    describeOperation({ ...base, state: 'succeeded', proposal: { ...proposal, state: 'stale' } }),
  ).toEqual({
    label: 'Stale',
    tone: 'review',
    detail: 'The result is out of date: the brand changed while it ran.',
  });
});
it.each(['available', 'applied', 'rejected'] as const)(
  'describes succeeded with a %s proposal',
  (state) => {
    expect(
      describeOperation({ ...base, state: 'succeeded', proposal: { ...proposal, state } }),
    ).toEqual({ label: 'Succeeded', tone: 'confirmed', detail: 'Echoed: “hello”' });
  },
);
it('describes succeeded without a proposal', () => {
  expect(describeOperation({ ...base, state: 'succeeded' })).toEqual({
    label: 'Succeeded',
    tone: 'confirmed',
    detail: 'No result was returned.',
  });
});
it('describes failed with a reason', () => {
  expect(
    describeOperation({
      ...base,
      state: 'failed',
      failure: { code: 'ai_failed', reason: 'The AI service could not complete this request.' },
    }),
  ).toEqual({
    label: 'Failed',
    tone: 'conflict',
    detail: 'The AI service could not complete this request.',
  });
});
it('describes failed without a reason', () => {
  expect(describeOperation({ ...base, state: 'failed' })).toEqual({
    label: 'Failed',
    tone: 'conflict',
    detail: 'The operation failed.',
  });
});
it('describes cancelled', () => {
  expect(describeOperation({ ...base, state: 'cancelled' })).toEqual({
    label: 'Cancelled',
    tone: 'neutral',
    detail: 'The operation was cancelled.',
  });
});
