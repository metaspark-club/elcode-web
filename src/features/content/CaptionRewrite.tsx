import { useId, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import {
  hasRewritablePart,
  replaceCaptionPart,
  rewriteInProgress,
  useCaptionRewrite,
  useRewriteRequest,
  type RewriteRole,
} from '../../api/captions';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import styles from './Content.module.css';

const commentLimit = 500;
const roleNames: Record<RewriteRole, string> = {
  hook: 'opening',
  cta: 'call to action',
};

/** Asks for three options for the caption's opening or call to action and applies one. */
export function CaptionRewrite({
  postId,
  revision,
  text,
  disabled,
  onApply,
}: {
  postId: string;
  revision: number;
  text: string;
  disabled: boolean;
  onApply: (text: string) => void;
}) {
  const id = useId();
  const client = useApiClient();
  const brand = useCurrentBrand();
  const [role, setRole] = useState<RewriteRole>('hook');
  const [comment, setComment] = useState('');
  const [started, setStarted] = useState<{ operationId: string; role: RewriteRole } | null>(null);
  const request = useRewriteRequest(client, brand.id, postId);
  const query = useCaptionRewrite(client, brand.id, postId, started?.operationId ?? null);
  const rewrite = started ? query.data : undefined;
  // A failed poll stops polling, so cached "running" data must not keep the panel locked.
  const waiting =
    request.isPending ||
    (!query.isError && ((started !== null && !rewrite) || rewriteInProgress(rewrite)));
  const canRewrite = hasRewritablePart(text, role);
  const stale = rewrite !== undefined && rewrite.caption_revision !== revision;
  const result = rewrite?.state === 'succeeded' && !stale ? rewrite.result : null;
  const message = request.error?.message ?? query.error?.message ?? null;

  return (
    <section className={styles.rewrite} aria-labelledby={id}>
      <h3 id={id}>Rewrite one part</h3>
      <p className={styles.hint}>
        Ask for three options for the saved caption's opening (first paragraph) or call to action
        (last paragraph).
      </p>
      <div className={styles.field}>
        <label htmlFor={id + '-part'}>Part to rewrite</label>
        <select
          id={id + '-part'}
          value={role}
          disabled={disabled || waiting}
          onChange={(event) => {
            setRole(event.currentTarget.value as RewriteRole);
          }}
        >
          <option value="hook">Opening</option>
          <option value="cta">Call to action</option>
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor={id + '-comment'}>What should change? (optional)</label>
        <textarea
          id={id + '-comment'}
          value={comment}
          maxLength={commentLimit}
          rows={2}
          disabled={disabled || waiting}
          onChange={(event) => {
            setComment(event.currentTarget.value);
          }}
        />
      </div>
      {!canRewrite ? (
        <p className={styles.hint}>This caption has no separate {roleNames[role]} paragraph.</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          disabled={disabled || waiting || !canRewrite}
          onClick={() => {
            request.mutate(
              {
                expected_revision: revision,
                field_role: role,
                ...(comment.trim() ? { comment: comment.trim() } : {}),
              },
              {
                onSuccess: (data) => {
                  setStarted({ operationId: data.operation_id, role });
                },
              },
            );
          }}
        >
          {waiting ? 'Writing options…' : `Rewrite ${roleNames[role]}`}
        </Button>
      </div>
      {message ? (
        <p className={styles.notice} role="alert">
          {message}
        </p>
      ) : null}
      {query.isError ? (
        <Button
          onClick={() => {
            void query.refetch();
          }}
        >
          Check again
        </Button>
      ) : null}
      {stale ? (
        <p className={styles.note}>The caption was saved again. Ask for new options.</p>
      ) : null}
      {rewrite && (rewrite.state === 'failed' || rewrite.state === 'cancelled') ? (
        <p className={styles.notice} role="alert">
          {rewrite.failure ?? 'The options could not be written. Try again.'}
        </p>
      ) : null}
      {rewrite?.state === 'succeeded' && !stale && !result ? (
        <p className={styles.notice} role="alert">
          {rewrite.failure ?? 'No options were returned. Try again.'}
        </p>
      ) : null}
      {result && rewrite ? (
        <div>
          <p className={styles.muted}>
            Current {roleNames[rewrite.field_role]}: {rewrite.current_text}
          </p>
          {result.options.length === 0 ? (
            <p className={styles.hint}>No options were returned. Try again.</p>
          ) : (
            <ul className={styles.rewriteOptions}>
              {result.options.map((option, index) => (
                <li key={index} className={styles.card}>
                  <p className={styles.candidateCopy}>{option.text}</p>
                  <p className={styles.hint}>{option.why}</p>
                  <Button
                    disabled={disabled}
                    onClick={() => {
                      onApply(replaceCaptionPart(text, rewrite.field_role, option.text));
                      setStarted(null);
                    }}
                  >
                    Use this {roleNames[rewrite.field_role]}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {result.warnings.length ? (
            <ul className={styles.missingList}>
              {result.warnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
