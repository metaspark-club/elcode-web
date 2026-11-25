import type { ApiOperation } from '../../api/operations';

export type CheckTone = 'neutral' | 'confirmed' | 'review' | 'conflict';
export interface CheckStatus {
  label: string;
  tone: CheckTone;
  detail: string | null;
}

export function describeOperation(operation: ApiOperation): CheckStatus {
  switch (operation.state) {
    case 'queued':
      return { label: 'Queued', tone: 'neutral', detail: 'Waiting for the worker to pick it up.' };
    case 'running':
      return { label: 'Running', tone: 'neutral', detail: 'The AI service is working on it.' };
    case 'succeeded':
      if (operation.proposal?.state === 'stale')
        return {
          label: 'Stale',
          tone: 'review',
          detail: 'The result is out of date: the brand changed while it ran.',
        };
      return {
        label: 'Succeeded',
        tone: 'confirmed',
        detail:
          operation.proposal && 'message' in operation.proposal.output
            ? `Echoed: “${operation.proposal.output.message}”`
            : 'No result was returned.',
      };
    case 'failed':
      return {
        label: 'Failed',
        tone: 'conflict',
        detail: operation.failure?.reason ?? 'The operation failed.',
      };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral', detail: 'The operation was cancelled.' };
  }
}
