import type { SourceFile, SourceRevision } from '../api/assets';
import type { Fact } from '../api/facts';
import type { EvidenceItem, ProcessingFile } from '../api/ingestion';

export const brandId = '019a8f00-0000-7000-8000-000000000001';
const timestamp = '2026-11-24T00:00:00Z';

export const sourceFile: SourceFile = {
  id: '019a8f00-0000-7000-8000-000000000082',
  brand_id: brandId,
  name: 'Membership handbook.pdf',
  kind: 'document',
  archived: false,
  current_revision: 2,
  created_at: timestamp,
  updated_at: timestamp,
};

export const sourceRevision: SourceRevision = {
  id: '019a8f00-0000-7000-8000-000000000092',
  file_id: sourceFile.id,
  revision: 2,
  original_filename: sourceFile.name,
  mime_type: 'application/pdf',
  size_bytes: 3048,
  sha256: 'a'.repeat(64),
  processing_state: 'stored',
  replacement_text: null,
  created_at: timestamp,
  updated_at: timestamp,
};

export const evidenceItem: EvidenceItem = {
  id: '019a8f00-0000-7000-8000-000000000071',
  status: 'proposed',
  passage_id: '019a8f00-0000-7000-8000-000000000072',
  passage: 2,
  location: {
    page: 3,
    page_end: null,
    heading_path: ['Membership', 'Guest visits'],
    paragraph: 1,
    table: null,
  },
  statement: 'Every membership includes one guest pass.',
  quote: 'All memberships include one complimentary guest pass per year.',
  type: 'offer',
  support_level: 'documented',
  condition: null,
  valid_from: null,
  valid_to: null,
  entities: [],
  field_hints: [],
  sensitivity: 'public',
  confidence: 0.94,
  file_id: sourceFile.id,
  source_revision_id: sourceRevision.id,
  source_revision: sourceRevision.revision,
  revision: 1,
  reviewed_by: null,
  reviewed_at: null,
  default_public_use: 'internal',
  archived: false,
};

export const evidenceFact: Fact = {
  id: '019a8f00-0000-7000-8000-000000000073',
  brand_id: brandId,
  evidence_id: evidenceItem.id,
  needs_recheck: false,
  statement: evidenceItem.statement,
  type: 'offer',
  source: {
    source_revision_id: sourceRevision.id,
    passage_label: 'P2',
    page: 3,
    heading: 'Membership / Guest visits',
    quote: evidenceItem.quote,
  },
  status: 'confirmed',
  public_use: 'yes',
  condition: null,
  valid_from: null,
  valid_to: null,
  support_level: 'documented',
  linked_fields: [],
  revision: 1,
  created_at: timestamp,
  updated_at: timestamp,
  eligible_now: true,
  in_conflict: false,
};

export const processingFile: ProcessingFile = {
  file_id: sourceFile.id,
  file_name: sourceFile.name,
  revision: sourceRevision.revision,
  state: 'analysing',
  step: 'extract_evidence',
  error_reason: null,
  page_count: null,
  text_coverage: null,
  warning: null,
};
