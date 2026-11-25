import type { ApiRequestError } from './client';
import type { components, operations } from './schema.gen';

// FIX-03 fields are optional until the OpenAPI description has been regenerated.
export type EvidenceItem = components['schemas']['api-evidence-item'] & { archived?: boolean };
export type Fact = components['schemas']['api-fact'] & { source_restricted?: boolean };
export type ConfirmEvidence =
  operations['confirmEvidence']['requestBody']['content']['application/json'] & {
    condition_decision?: 'keep' | 'dismiss';
  };

export function isSourceArchived(error: ApiRequestError | null) {
  return error?.status === 409 && error.code === 'SOURCE_ARCHIVED';
}

export function isConditionDecisionRequired(error: ApiRequestError | null) {
  return error?.status === 400 && error.code === 'CONDITION_DECISION_REQUIRED';
}
