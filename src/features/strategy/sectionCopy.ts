export type SectionCategory = 'research' | 'strategic' | 'creative';
export const categoryLabels: Record<SectionCategory, string> = {
  research: 'Research & insights',
  strategic: 'Strategic direction',
  creative: 'Creative direction',
};
export interface SectionCopy {
  number: number | null;
  category: SectionCategory | null;
  description: string;
  guidance: string;
}
export const sectionCopy: Record<string, SectionCopy> = {
  basics: {
    number: null,
    category: null,
    description:
      'Shared information every section builds on: your name, what you do and what you offer.',
    guidance:
      'Write it the way you’d explain it to a new colleague. Short and plain beats complete.',
  },
  s1: {
    number: 1,
    category: 'research',
    description:
      'What your research covers and what it doesn’t: your category, competitors and the limits of what you know.',
    guidance:
      'Name real competitors and alternatives, including doing nothing. Say plainly what you haven’t researched.',
  },
  s2: {
    number: 2,
    category: 'research',
    description: 'Findings, opportunities, risks and gaps.',
    guidance:
      'Separate what you’ve seen from what you believe. A tested observation is worth more than a confident guess.',
  },
  s3: {
    number: 3,
    category: 'strategic',
    description: 'Priority customer groups, their needs, motivations and objections.',
    guidance:
      'Start with the group you most want to win. Use your customers’ own words where you can.',
  },
  s4: {
    number: 4,
    category: 'strategic',
    description: 'Objectives, differentiation, proof and the action you want people to take.',
    guidance:
      'Pick a few measurable goals for the next 90 days. Every proof should be something you can show.',
  },
  s5: {
    number: 5,
    category: 'strategic',
    description: 'Voice, key messages, writing samples and what you never say.',
    guidance: 'Paste real writing you’re proud of. Examples teach tone better than adjectives.',
  },
  s6: {
    number: 6,
    category: 'creative',
    description: 'Mood, logos, colours, fonts, imagery and what to avoid.',
    guidance:
      'Describe how designs should feel, then the hard rules: exact colours, fonts and what must never appear.',
  },
  s7: {
    number: 7,
    category: 'creative',
    description: 'Themes and campaigns tied to the strategy, and where you publish.',
    guidance:
      'Choose a few themes you can keep coming back to, and only the channels you can post on consistently.',
  },
};
export function copyFor(sectionId: string): SectionCopy {
  return Object.hasOwn(sectionCopy, sectionId)
    ? (sectionCopy[sectionId] ?? { number: null, category: null, description: '', guidance: '' })
    : { number: null, category: null, description: '', guidance: '' };
}
