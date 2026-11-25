import type { FactConflict, FollowUpQuestion } from '../api/knowledge';
import type { components } from '../api/schema.gen';

export const knowledgeBrand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-24T09:00:00Z',
};

export const knowledgeBase = `/brands/${knowledgeBrand.id}`;
const stamp = knowledgeBrand.created_at;

export const openingHoursConflict: FactConflict = {
  id: '019a8f00-0000-7000-8000-000000000051',
  operation_id: '019a8f00-0000-7000-8000-000000000052',
  brand_id: knowledgeBrand.id,
  topic: 'Weekday opening hours',
  explanation: 'The brochure and the website give different opening times.',
  severity: 'material',
  suggested_question: 'What time does the front desk open on weekdays?',
  status: 'open',
  revision: 2,
  resolution: null,
  statements: [
    {
      id: '019a8f00-0000-7000-8000-000000000053',
      kind: 'fact',
      text: 'The front desk opens at 06:00 on weekdays.',
      source: 'Membership brochure.pdf · v2 · Page 3',
      date: '2026-10-01',
    },
    {
      id: '019a8f00-0000-7000-8000-000000000054',
      kind: 'evidence',
      text: 'The front desk opens at 07:00 on weekdays.',
      source: 'Website notes · v1 · Passage P2',
      date: null,
    },
  ],
  decided_by: null,
  decided_at: null,
  created_at: stamp,
  updated_at: stamp,
};

export const brandNameFollowUp: FollowUpQuestion = {
  id: '019a8f00-0000-7000-8000-000000000055',
  question_id: 'B1',
  field_keys: ['p.name.display'],
  text: 'What name should appear on customer-facing materials?',
  status: 'open',
  revision: 3,
  answer_revision: null,
  created_at: stamp,
  updated_at: stamp,
};

export const trainingPhotoProposal: components['schemas']['ingestion-describe-photo-output'] = {
  description: 'Two teammates warm up on a sunlit outdoor court.',
  subjects: ['Two teammates', 'Basketball court'],
  setting: 'Outdoor training court',
  mood: ['Energetic', 'Focused'],
  occasions: ['Team practice'],
  dominant_colours: ['#415D50'],
  text_in_image: null,
  people: { count: 2, faces_visible: true, minors_possible: false },
  quality: { sharp: true, resolution_ok: true, issues: [] },
  suggested_uses: [
    { pillar: 'Training culture', use: 'gallery', reason: 'Shows the team preparing together.' },
  ],
  tags: ['teamwork', 'warm-up'],
  brand_fit_notes: 'Fits training culture.',
  review_flags: ['consent_needed'],
};
