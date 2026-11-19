import { useId, type ReactNode } from 'react';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  headingLevel?: 2 | 3;
}

export function EmptyState({ title, children, action, headingLevel = 2 }: EmptyStateProps) {
  const headingId = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <Heading id={headingId} className={headingLevel === 2 ? styles.sectionHeading : undefined}>
        {title}
      </Heading>
      <div className={styles.explanation}>{children}</div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </section>
  );
}
