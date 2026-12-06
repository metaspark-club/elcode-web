import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import {
  captionsInProgress,
  isRevisionConflict,
  useCaptionAction,
  useCaptions,
  type CaptionAction,
  type CaptionCandidate,
  type PostCaptions,
} from '../../api/captions';
import { factsKey } from '../../api/facts';
import { captionsQueryKey, type Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { missingSentence } from './BriefStatus';
import { CaptionRewritePanel, type RewriteRun } from './CaptionRewrite';
import { KeptFacts } from './KeptFacts';
import styles from './Content.module.css';

const captionLimit = 2200;
const instructionsLimit = 1000;

function formatHashtag(hashtag: string) {
  const trimmed = hashtag.trim();
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

function candidateText(candidate: CaptionCandidate) {
  const existingTags = new Set(
    (candidate.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? []).map((tag) => tag.toLowerCase()),
  );
  const additions = candidate.hashtags.map(formatHashtag).filter((tag) => {
    const key = tag.toLowerCase();
    if (tag === '#' || existingTags.has(key)) return false;
    existingTags.add(key);
    return true;
  });
  return [candidate.caption.trim(), additions.join(' ')].filter(Boolean).join('\n\n');
}

type Replacement =
  | { kind: 'generate'; instructions: string }
  | { kind: 'candidate'; text: string; operationId: string; candidateId: string };

const rewriteKinds = new Set<CaptionAction['kind']>(['rewrite', 'apply', 'cancelRewrite']);

export function Captions({
  post,
  onNavigationWarning,
}: {
  post: Post;
  onNavigationWarning: (warning: string | null) => void;
}) {
  const id = useId();
  const client = useApiClient();
  const cache = useQueryClient();
  const brand = useCurrentBrand();
  const query = useCaptions(client, brand.id, post.id);
  const action = useCaptionAction(client, brand.id, post.id);
  const [edits, setEdits] = useState<{ text: string; base: number } | null>(null);
  const [instructions, setInstructions] = useState('');
  const [answer, setAnswer] = useState('');
  const captionField = useRef<HTMLTextAreaElement>(null);
  const [replacement, setReplacement] = useState<Replacement | null>(null);

  const {
    caption = null,
    generation = null,
    rewrite = null,
    brief_revision: briefRevision,
  } = query.data ?? {};
  const savedText = caption?.text ?? '';
  const text = edits?.text ?? savedText;
  const changed = text !== savedText;
  // Saving again, even unchanged, ties the caption to the current brief so it can be approved.
  const outdated = caption !== null && caption.brief_revision !== briefRevision;
  const revision = caption?.revision ?? 0;
  const result = generation?.result;
  const writing = captionsInProgress(generation);
  const failed = generation?.state === 'failed' || generation?.state === 'cancelled';
  const busy = action.isPending;
  const writesDisabled = busy || query.isError;
  const navigationWarning =
    busy && action.variables.kind === 'save'
      ? 'Your caption is still saving. If you leave now, it may still be saved.'
      : changed
        ? 'Your changes to this caption aren’t saved.'
        : null;
  useEffect(() => {
    onNavigationWarning(navigationWarning);
  }, [navigationWarning, onNavigationWarning]);

  function run(next: CaptionAction, onSuccess?: () => void) {
    action.mutate(next, {
      onSuccess: () => {
        // Only actions that replace the caption text drop unsaved edits.
        if (next.kind === 'save' || next.kind === 'approve' || next.kind === 'apply')
          setEdits(null);
        if (next.kind === 'generate') {
          setEdits(null);
          setAnswer('');
        }
        onSuccess?.();
      },
      onError: (error) => {
        if (next.kind === 'approve' && error.code === 'CLAIM_NOT_ELIGIBLE')
          void cache.invalidateQueries({ queryKey: factsKey(brand.id) });
        if (next.kind !== 'save' || !isRevisionConflict(error)) return;
        const key = captionsQueryKey(brand.id, post.id);
        const current = cache.getQueryData<PostCaptions>(key);
        const refreshed = current && cache.getQueryState(key)?.status === 'success';
        setEdits((previous) => ({
          text: previous?.text ?? next.body.text,
          base: refreshed ? (current.caption?.revision ?? 0) : next.body.expected_revision,
        }));
      },
    });
  }

  function replace(next: Replacement) {
    setReplacement(null);
    if (next.kind === 'generate') {
      const direction = next.instructions.trim();
      run({
        kind: 'generate',
        body: {
          expected_brief_revision: post.brief.revision,
          ...(direction ? { instructions: direction } : {}),
        },
      });
    } else if (next.text.length > captionLimit) {
      // Too long to save as it is: open it for editing. Saved after editing, it keeps the previous facts.
      action.reset();
      setEdits({ text: next.text, base: revision });
    } else {
      run({
        kind: 'save',
        body: {
          expected_revision: revision,
          text: next.text,
          candidate: { operation_id: next.operationId, candidate_id: next.candidateId },
        },
      });
    }
  }

  function requestReplacement(next: Replacement) {
    if (changed) setReplacement(next);
    else replace(next);
  }

  const failureMessage =
    generation?.failure ||
    (generation?.state === 'cancelled'
      ? 'Caption writing was stopped.'
      : 'Caption writing failed.');
  const actionKind = action.error ? action.variables.kind : null;
  const actionError = action.error
    ? isRevisionConflict(action.error)
      ? actionKind === 'generate'
        ? 'The saved brief changed. Review the current brief before writing captions again.'
        : changed && actionKind === 'save'
          ? 'The saved caption changed. Your text is kept. Review it before saving again.'
          : 'The saved caption changed. Review the latest caption and try again.'
      : action.error.message
    : null;
  const captionsError = actionKind === 'generate' || actionKind === 'cancel' ? actionError : null;
  const rewriteError = actionKind && rewriteKinds.has(actionKind) ? actionError : null;
  const formError = actionKind === 'save' || actionKind === 'approve' ? actionError : null;
  const rewriteRun: RewriteRun = {
    request: (body, onSent) => {
      run({ kind: 'rewrite', body: { expected_revision: revision, ...body } }, onSent);
    },
    apply: (rewriteId, option) => {
      run({ kind: 'apply', rewriteId, body: { expected_revision: revision, option } });
    },
    stop: (rewriteId) => {
      run({ kind: 'cancelRewrite', rewriteId });
    },
  };

  return (
    <section className={styles.captionReview} aria-labelledby={id + '-review'}>
      <div className={styles.card}>
        <h2 id={id + '-review'}>Caption review</h2>
        <div className={styles.status}>
          {!post.brief.complete ? (
            <p className={styles.note}>
              The saved brief still needs {missingSentence(post.brief)} before you can write
              captions.
            </p>
          ) : null}
          {query.isPending ? <p role="status">Loading captions…</p> : null}
          {query.error ? (
            <div className={styles.notice} role="alert">
              <p>Couldn’t load captions. {query.error.message}</p>
              <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
                Try again
              </Button>
            </div>
          ) : null}
          {generation && generation.brief_revision !== briefRevision ? (
            <p className={styles.note}>The brief changed since these options were requested.</p>
          ) : null}
          {writing || (busy && action.variables.kind === 'generate') ? (
            <div className={styles.actions}>
              <p className={styles.muted} role="status">
                Writing captions. This can take a few minutes.
              </p>
              {writing ? (
                <Button
                  disabled={writesDisabled}
                  onClick={() => {
                    run({ kind: 'cancel' });
                  }}
                >
                  Stop
                </Button>
              ) : null}
            </div>
          ) : null}
          {generation?.state === 'failed' ? (
            <p className={styles.notice} role="alert">
              {failureMessage}
            </p>
          ) : null}
          {generation?.state === 'cancelled' ? (
            <p className={styles.note}>{failureMessage}</p>
          ) : null}
          {captionsError ? (
            <p className={styles.notice} role="alert">
              {captionsError}
            </p>
          ) : null}
          {result?.question && post.brief.complete && !writing ? (
            <form
              className={styles.captionForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (!answer.trim()) return;
                requestReplacement({ kind: 'generate', instructions: answer });
              }}
            >
              <div className={styles.field}>
                <label htmlFor={id + '-answer'}>{result.question}</label>
                <textarea
                  id={id + '-answer'}
                  aria-describedby={id + '-answer-hint'}
                  value={answer}
                  maxLength={instructionsLimit}
                  rows={2}
                  disabled={busy}
                  onChange={(event) => {
                    setAnswer(event.currentTarget.value);
                  }}
                />
                <p className={styles.hint} id={id + '-answer-hint'}>
                  The AI asked this before writing. Your answer is used to write new options.
                </p>
              </div>
              <div className={styles.actions}>
                <Button type="submit" disabled={writesDisabled || !answer.trim()}>
                  Answer and write options
                </Button>
              </div>
            </form>
          ) : result?.question ? (
            <p>{result.question}</p>
          ) : null}
          {result?.needs_input.length ? (
            <CaptionList title="Input needed" items={result.needs_input} />
          ) : null}
          {generation?.state === 'succeeded' && !result?.candidates.length ? (
            <p>
              {generation.failure ??
                'No caption options were returned. Add any relevant details and try again.'}
            </p>
          ) : null}
          {result?.warnings.length ? (
            <CaptionList title="Warnings" items={result.warnings} />
          ) : null}
          {query.data && post.brief.complete && !writing ? (
            generation ? (
              <form
                className={styles.captionForm}
                onSubmit={(event) => {
                  event.preventDefault();
                  requestReplacement({ kind: 'generate', instructions });
                }}
              >
                <div className={styles.field}>
                  <label htmlFor={id + '-instructions'}>What should change? (optional)</label>
                  <textarea
                    id={id + '-instructions'}
                    aria-describedby={id + '-generation-hint'}
                    value={instructions}
                    maxLength={instructionsLimit}
                    rows={3}
                    disabled={busy}
                    onChange={(event) => {
                      setInstructions(event.currentTarget.value);
                    }}
                  />
                  <p className={styles.hint} id={id + '-generation-hint'}>
                    Writing new options cancels an existing caption approval.
                  </p>
                </div>
                <div className={styles.actions}>
                  <Button variant="primary" type="submit" disabled={writesDisabled}>
                    {failed ? 'Try again' : 'Write new options'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className={styles.actions}>
                <Button
                  variant="primary"
                  disabled={writesDisabled}
                  onClick={() => {
                    requestReplacement({ kind: 'generate', instructions: '' });
                  }}
                >
                  Write captions
                </Button>
                {caption?.approved ? (
                  <p className={styles.hint}>Writing options cancels the caption approval.</p>
                ) : null}
              </div>
            )
          ) : null}
        </div>
      </div>

      {result?.candidates.length ? (
        <div className={styles.candidates}>
          {result.candidates.map((candidate) => (
            <CandidateCard
              key={candidate.id}
              candidate={candidate}
              disabled={writesDisabled}
              onUse={() => {
                if (!generation) return;
                requestReplacement({
                  kind: 'candidate',
                  text: candidateText(candidate),
                  operationId: generation.operation_id,
                  candidateId: candidate.id,
                });
              }}
            />
          ))}
        </div>
      ) : null}

      {query.data ? (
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
              if (
                (!changed && !outdated) ||
                !text.trim() ||
                text.length > captionLimit ||
                writesDisabled
              )
                return;
              run({
                kind: 'save',
                body: { expected_revision: edits?.base ?? revision, text: text.trim() },
              });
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
                  text.length > captionLimit
                    ? `${id}-caption-hint ${id}-caption-error`
                    : id + '-caption-hint'
                }
                aria-invalid={text.length > captionLimit || undefined}
                value={text}
                maxLength={captionLimit}
                rows={6}
                disabled={busy}
                onChange={(event) => {
                  setEdits({ text: event.currentTarget.value, base: edits?.base ?? revision });
                  action.reset();
                }}
              />
              <p className={styles.hint} id={id + '-caption-hint'}>
                {text.length} / {captionLimit} characters. Saving changes cancels caption approval.
              </p>
              {text.length > captionLimit ? (
                <p id={id + '-caption-error'} role="alert" className={styles.fieldError}>
                  Shorten the caption to {captionLimit} characters before saving.
                </p>
              ) : null}
            </div>
            <div className={styles.actions}>
              <Button
                type="submit"
                disabled={
                  writesDisabled ||
                  (!changed && !outdated) ||
                  !text.trim() ||
                  text.length > captionLimit
                }
              >
                Save caption
              </Button>
              <Button
                variant="primary"
                disabled={
                  writesDisabled || writing || changed || outdated || !caption || caption.approved
                }
                onClick={() => {
                  run({ kind: 'approve', body: { expected_revision: revision } });
                }}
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
              caption={caption}
              rewrite={rewrite}
              disabled={writesDisabled}
              blockedReason={
                changed ? 'Save or undo your caption changes before rewriting part of it.' : null
              }
              requestError={action.variables?.kind === 'rewrite' ? rewriteError : null}
              error={action.variables?.kind === 'rewrite' ? null : rewriteError}
              readSelection={() => {
                const field = captionField.current;
                if (!field) return '';
                return field.value.slice(field.selectionStart, field.selectionEnd);
              }}
              onDialogOpen={() => {
                if (action.variables?.kind === 'rewrite') action.reset();
              }}
              run={rewriteRun}
            />
          ) : null}
        </section>
      ) : null}

      {replacement ? (
        <Dialog
          open
          title="Discard unsaved caption edits?"
          onClose={() => {
            setReplacement(null);
          }}
        >
          <p>
            {replacement.kind === 'generate'
              ? 'Writing new options will discard your unsaved caption edits.'
              : 'Using this option will replace your unsaved caption edits.'}
          </p>
          <div className={styles.dialogActions}>
            <Button
              onClick={() => {
                setReplacement(null);
              }}
            >
              Keep editing
            </Button>
            <Button
              variant="primary"
              disabled={writesDisabled || (replacement.kind === 'generate' && writing)}
              onClick={() => {
                replace(replacement);
              }}
            >
              {replacement.kind === 'generate' ? 'Discard and write' : 'Discard and use caption'}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

function CaptionList({ title, items }: { title: string; items: string[] }) {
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

function CandidateCard({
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
