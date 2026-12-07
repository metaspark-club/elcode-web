import { fixtures } from '@elcode-org/contracts';
import type { DesignDocument } from './model';

export function testDocument(): DesignDocument {
  const fixture = fixtures['design-document']?.valid['editor-format-2'];
  if (!fixture) throw new Error('Missing format-2 contract fixture');
  return structuredClone(fixture) as DesignDocument;
}
