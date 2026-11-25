import { Link } from 'react-router';
import type { StrategySuggestion } from '../../api/strategyAi';
import { evidencePath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import styles from './StrategyAi.module.css';

export function SuggestionCard({
  suggestion,
  label,
  brandSlug,
  stale,
  editOnly,
  editing,
  busy,
  dirty,
  evidenceConflict,
  error,
  onAccept,
  onEdit,
  onDismiss,
}: {
  suggestion: StrategySuggestion;
  label?: string;
  brandSlug: string;
  stale: boolean;
  editOnly: boolean;
  editing: boolean;
  busy: boolean;
  dirty: boolean;
  evidenceConflict: boolean;
  error?: string;
  onAccept: () => void;
  onEdit: () => void;
  onDismiss: () => void;
}) {
  const hasUnreviewed = suggestion.sources.some((source) => source.review_status === 'proposed');
  const needsReview = evidenceConflict || hasUnreviewed;
  const titleId = `proposal-${suggestion.id}`;
  return (
    <section className={styles.proposal} aria-labelledby={titleId} data-suggestion={suggestion.id}>
      <h4 className={styles.proposalHeading} id={titleId}>
        <Icon name="spark" />
        {label ? `AI proposal · ${label}` : 'AI proposal'}
      </h4>
      {stale ? (
        <p className={styles.stale}>
          <strong>Out of date.</strong> The answer or its evidence has changed.
        </p>
      ) : null}
      {!editing ? <p className={styles.proposalText}>{suggestion.text}</p> : null}
      {suggestion.sources.length ? (
        <>
          <h5>Cited evidence</h5>
          <ul className={styles.citations}>
            {suggestion.sources.map((source) => {
              const confirmed = source.review_status === 'confirmed';
              return (
                <li key={`${source.kind}:${source.evidence_id}:${source.source_revision_id}`}>
                  <blockquote>{source.quote}</blockquote>
                  <div className={styles.citationSource}>
                    <span>
                      {source.file_name} · v{source.revision}
                    </span>
                    <span className={styles.reviewStatus} data-confirmed={confirmed}>
                      {confirmed ? 'Confirmed' : 'Not yet reviewed'}
                    </span>
                  </div>
                  {!confirmed || (evidenceConflict && !hasUnreviewed) ? (
                    <Link
                      to={evidencePath(brandSlug, source.file_id, source.revision)}
                      aria-label={`Review evidence in Intelligence from ${source.file_name}, version ${String(source.revision)}`}
                    >
                      Review in Intelligence
                    </Link>
                  ) : (
                    <Link to={evidencePath(brandSlug, source.file_id, source.revision)}>
                      View source in Intelligence
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {!stale && !editOnly && needsReview ? (
        <p role={evidenceConflict ? 'status' : undefined}>
          Review the cited evidence in Intelligence before accepting this proposal.
        </p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className={styles.proposalActions}>
        {!stale && !editOnly && !needsReview && !editing ? (
          <Button variant="secondary" disabled={busy || dirty} onClick={onAccept}>
            Accept
          </Button>
        ) : null}
        {!stale && !editing ? (
          <Button variant={editOnly ? 'secondary' : 'outline'} disabled={busy} onClick={onEdit}>
            {editOnly ? 'Open editor' : 'Edit and save'}
          </Button>
        ) : null}
        <Button disabled={busy} onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </section>
  );
}
