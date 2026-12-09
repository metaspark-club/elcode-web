import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import {
  inProgress,
  isRevisionConflict,
  useCaptionEdit,
  type PostCaptions,
} from '../../api/captions';
import type { Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import { useUnsavedWarning } from '../../components/UnsavedChanges/UnsavedChanges';
import type { CaptionDraft } from './captionDraft';
import { CaptionRewritePanel } from './CaptionRewrite';
import { captionLimit } from './captionText';
import { KeptFacts } from './KeptFacts';
import styles from './Content.module.css';
import { queryKeys } from '../../api/queryKeys';

/** The current caption: its text, saving, approval, the facts it keeps and rewriting a part. */
export function CaptionEditor({
  post,
  captions,
  draft,
  busy,
  writesDisabled,
}: {
  post: Post;
  captions: PostCaptions;
  draft: CaptionDraft;
  /** A caption write is being sent. */
  busy: boolean;
  writesDisabled: boolean;
}) {
  const id = useId();
  const client = useApiClient();
  const cache = useQueryClient();
  const brand = useCurrentBrand();
  const edit = useCaptionEdit(client, brand.id, post.id);
  const captionField = useRef<HTMLTextAreaElement>(null);
  const { caption, generation, rewrite, brief_revision: briefRevision } = captions;
  const { text, changed } = draft;
  // Saving again, even unchanged, ties the caption to the current brief so it can be approved.
  const outdated = caption !== null && caption.brief_revision !== briefRevision;
  const revision = caption?.revision ?? 0;
  const tooLong = text.length > captionLimit;
  const canSave = (changed || outdated) && text.trim() !== '' && !tooLong && !writesDisabled;
  useUnsavedWarning(
    edit.isPending && edit.variables.kind === 'save'
      ? 'Your caption is still saving. If you leave now, it may still be saved.'
      : changed
        ? 'Your changes to this caption aren’t saved.'
        : null,
  );

  function save() {
    const sent = { expected_revision: draft.base, text: text.trim() };
    edit.mutate(
      { kind: 'save', body: sent },
      {
        onSuccess: draft.discard,
        onError: (error) => {
          if (isRevisionConflict(error)) draft.keepAfterConflict(sent.text, sent.expected_revision);
        },
      },
    );
  }

  function approve() {
    edit.mutate(
      { kind: 'approve', body: { expected_revision: revision } },
      {
        onSuccess: draft.discard,
        onError: (error) => {
          if (error.code === 'CLAIM_NOT_ELIGIBLE')
            void cache.invalidateQueries({ queryKey: queryKeys.facts(brand.id) });
        },
      },
    );
  }

  const formError = edit.error
    ? isRevisionConflict(edit.error)
      ? changed && edit.variables.kind === 'save'
        ? 'The saved caption changed. Your text is kept. Review it before saving again.'
        : 'The saved caption changed. Review the latest caption and try again.'
      : edit.error.message
    : null;

  return (
    <section className={styles.card} aria-labelledby={id + '-editor'}>
      <div className={styles.actions}>
        <h2 id={id + '-editor'}>Current caption</h2>
        {caption ? (
          <span className={styles.badge} data-complete={caption.approved}>
            {caption.approved ? 'Approved' : 'Approval pending'}
          </span>
        ) : null}
      </div>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) save();
        }}
      >
        {outdated ? (
          <p className={styles.note}>
            The brief changed since this caption was saved. Check it, then save it again before
            approving.
          </p>
        ) : null}
        <div className={styles.field}>
          <label htmlFor={id + '-caption'}>Caption text</label>
          <textarea
            ref={captionField}
            id={id + '-caption'}
            className={styles.captionText}
            aria-describedby={
              tooLong ? `${id}-caption-hint ${id}-caption-error` : id + '-caption-hint'
            }
            aria-invalid={tooLong || undefined}
            value={text}
            maxLength={captionLimit}
            rows={6}
            disabled={busy}
            onChange={(event) => {
              draft.edit(event.currentTarget.value);
              edit.reset();
            }}
          />
          <p className={styles.hint} id={id + '-caption-hint'}>
            {text.length} / {captionLimit} characters. Saving changes cancels caption approval.
          </p>
          {tooLong ? (
            <p id={id + '-caption-error'} role="alert" className={styles.fieldError}>
              Shorten the caption to {captionLimit} characters before saving.
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button type="submit" disabled={!canSave}>
            Save caption
          </Button>
          <Button
            variant="primary"
            disabled={
              writesDisabled ||
              inProgress(generation) ||
              changed ||
              outdated ||
              !caption ||
              caption.approved
            }
            onClick={approve}
          >
            Approve caption
          </Button>
          {changed ? <p className={styles.muted}>You have unsaved caption changes.</p> : null}
        </div>
        {formError ? (
          <p className={styles.notice} role="alert">
            {formError}
          </p>
        ) : null}
      </form>
      {caption ? <KeptFacts factIds={caption.fact_ids} /> : null}
      {caption ? (
        <CaptionRewritePanel
          postId={post.id}
          caption={caption}
          rewrite={rewrite}
          disabled={writesDisabled}
          blockedReason={
            changed ? 'Save or undo your caption changes before rewriting part of it.' : null
          }
          readSelection={() => {
            const field = captionField.current;
            if (!field) return '';
            return field.value.slice(field.selectionStart, field.selectionEnd);
          }}
          onApplied={draft.discard}
        />
      ) : null}
    </section>
  );
}
