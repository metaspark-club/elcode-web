import type { Brief } from '../../api/posts';
import { missingLabels } from './brief';
import styles from './Content.module.css';

export function missingText(brief: Pick<Brief, 'missing'>): string {
  return brief.missing.map((field) => missingLabels[field].toLowerCase()).join(', ');
}

/** "objective, audience group and pillar". */
export function missingSentence(brief: Pick<Brief, 'missing'>): string {
  const names = brief.missing.map((field) => missingLabels[field].toLowerCase());
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
    : names.join('');
}

/** "Brief complete", or which required fields the saved brief still needs. */
export function BriefStatusBadge({ brief }: { brief: Pick<Brief, 'complete' | 'missing'> }) {
  return (
    <span className={styles.badge} data-complete={brief.complete}>
      {brief.complete ? 'Brief complete' : `Needs ${missingText(brief)}`}
    </span>
  );
}
