import { useId } from 'react';
import type { CaptionCandidate } from '../../api/captions';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { formatHashtag, instructionsLimit } from './captionText';
import styles from './Content.module.css';

/** What replaces the caption text: new options being written, or a candidate. */
export type Replacement =
  | { kind: 'generate'; instructions: string }
  | { kind: 'candidate'; text: string; operationId: string; candidateId: string };

export function TextField({
  id,
  label,
  hint,
  value,
  rows,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  rows: number;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        aria-describedby={id + '-hint'}
        value={value}
        maxLength={instructionsLimit}
        rows={rows}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
      <p className={styles.hint} id={id + '-hint'}>
        {hint}
      </p>
    </div>
  );
}

export function ReplaceEditsDialog({
  replacement,
  disabled,
  onKeep,
  onReplace,
}: {
  replacement: Replacement;
  disabled: boolean;
  onKeep: () => void;
  onReplace: () => void;
}) {
  const generate = replacement.kind === 'generate';
  return (
    <Dialog open title="Discard unsaved caption edits?" onClose={onKeep}>
      <p>
        {generate
          ? 'Writing new options will discard your unsaved caption edits.'
          : 'Using this option will replace your unsaved caption edits.'}
      </p>
      <div className={styles.dialogActions}>
        <Button onClick={onKeep}>Keep editing</Button>
        <Button variant="primary" disabled={disabled} onClick={onReplace}>
          {generate ? 'Discard and write' : 'Discard and use caption'}
        </Button>
      </div>
    </Dialog>
  );
}

export function CaptionList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul className={styles.missingList}>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function CandidateCard({
  candidate,
  disabled,
  onUse,
}: {
  candidate: CaptionCandidate;
  disabled: boolean;
  onUse: () => void;
}) {
  const id = useId();
  return (
    <article className={[styles.card, styles.candidate].join(' ')} aria-labelledby={id}>
      <header className={styles.actions}>
        <h3 id={id}>{candidate.title}</h3>
        {candidate.recommended ? (
          <span className={styles.badge} data-complete="true">
            Recommended
          </span>
        ) : null}
        {candidate.voice_score !== null ? (
          <p className={styles.hint}>Voice score {candidate.voice_score}</p>
        ) : null}
      </header>
      <p className={styles.candidateCopy}>{candidate.caption}</p>
      {candidate.hashtags.length ? (
        <p className={styles.muted}>{candidate.hashtags.map(formatHashtag).join(' ')}</p>
      ) : null}
      {candidate.claims.length ? (
        <div>
          <h4>Claims</h4>
          <ul className={styles.missingList}>
            {candidate.claims.map((claim, index) => (
              <li key={index}>
                {claim.text}
                <p className={styles.hint}>{claim.support || 'No supporting fact'}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={styles.candidateAction}>
        <Button disabled={disabled} onClick={onUse}>
          Use this caption
        </Button>
      </div>
    </article>
  );
}
