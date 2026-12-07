import { useId, useState, type ReactNode } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import {
  inProgress,
  isRevisionConflict,
  useCaptionEdit,
  useGenerationAction,
  type PostCaptions,
} from '../../api/captions';
import type { Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import { useUnsavedWarning } from '../../components/UnsavedChanges/UnsavedChanges';
import { missingSentence } from './BriefStatus';
import type { CaptionDraft } from './captionDraft';
import {
  CandidateCard,
  CaptionList,
  ReplaceEditsDialog,
  TextField,
  type Replacement,
} from './CaptionGenerationParts';
import { candidateText, captionLimit } from './captionText';
import styles from './Content.module.css';

/** Writing caption options: status, stop, the AI's question, new options and the candidates. */
export function CaptionGeneration({
  headingId,
  post,
  captions,
  draft,
  busy,
  writesDisabled,
  notice,
}: {
  headingId: string;
  post: Post;
  captions: PostCaptions;
  draft: CaptionDraft;
  /** A caption write is being sent. */
  busy: boolean;
  writesDisabled: boolean;
  /** Shown with the status, such as a refresh problem. */
  notice: ReactNode;
}) {
  const id = useId();
  const client = useApiClient();
  const brand = useCurrentBrand();
  const generation = useGenerationAction(client, brand.id, post.id);
  const candidateSave = useCaptionEdit(client, brand.id, post.id);
  const [instructions, setInstructions] = useState('');
  const [answer, setAnswer] = useState('');
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  const { generation: run, caption, brief_revision: briefRevision } = captions;
  const result = run?.result;
  const writing = inProgress(run);
  const failed = run?.state === 'failed' || run?.state === 'cancelled';
  const revision = caption?.revision ?? 0;
  const canWrite = post.brief.complete && !writing;
  useUnsavedWarning(
    candidateSave.isPending
      ? 'Your caption is still saving. If you leave now, it may still be saved.'
      : null,
  );

  function replace(next: Replacement) {
    setReplacement(null);
    if (next.kind === 'generate') {
      const direction = next.instructions.trim();
      const body = {
        expected_brief_revision: post.brief.revision,
        ...(direction ? { instructions: direction } : {}),
      };
      generation.mutate(
        { kind: 'generate', body },
        {
          onSuccess: () => {
            draft.discard();
            setAnswer('');
          },
        },
      );
    } else if (next.text.length > captionLimit) {
      // Too long to save as it is: open it for editing. Saved after editing, it keeps the previous facts.
      candidateSave.reset();
      draft.open(next.text);
    } else {
      const candidate = { operation_id: next.operationId, candidate_id: next.candidateId };
      candidateSave.mutate(
        { kind: 'save', body: { expected_revision: revision, text: next.text, candidate } },
        {
          onSuccess: draft.discard,
          onError: (error) => {
            if (isRevisionConflict(error)) draft.keepAfterConflict(next.text, revision);
          },
        },
      );
    }
  }

  function requestReplacement(next: Replacement) {
    if (draft.changed) setReplacement(next);
    else replace(next);
  }

  // `||`: an empty failure from the API gets the default sentence too.
  const failureMessage =
    run?.failure ||
    (run?.state === 'cancelled' ? 'Caption writing was stopped.' : 'Caption writing failed.');
  const generationError = generation.error
    ? isRevisionConflict(generation.error)
      ? generation.variables.kind === 'generate'
        ? 'The saved brief changed. Review the current brief before writing captions again.'
        : 'The saved caption changed. Review the latest caption and try again.'
      : generation.error.message
    : null;
  const candidateError = candidateSave.error
    ? isRevisionConflict(candidateSave.error)
      ? 'The saved caption changed. Your text is kept. Review it before saving again.'
      : candidateSave.error.message
    : null;

  return (
    <>
      <div className={styles.card}>
        <h2 id={headingId}>Caption review</h2>
        <div className={styles.status}>
          {!post.brief.complete ? (
            <p className={styles.note}>
              The saved brief still needs {missingSentence(post.brief)} before you can write
              captions.
            </p>
          ) : null}
          {notice}
          {run && run.brief_revision !== briefRevision ? (
            <p className={styles.note}>The brief changed since these options were requested.</p>
          ) : null}
          {writing || (generation.isPending && generation.variables.kind === 'generate') ? (
            <div className={styles.actions}>
              <p className={styles.muted} role="status">
                Writing captions. This can take a few minutes.
              </p>
              {writing ? (
                <Button
                  disabled={writesDisabled}
                  onClick={() => {
                    generation.mutate({ kind: 'cancel' });
                  }}
                >
                  Stop
                </Button>
              ) : null}
            </div>
          ) : null}
          {run?.state === 'failed' ? (
            <p className={styles.notice} role="alert">
              {failureMessage}
            </p>
          ) : null}
          {run?.state === 'cancelled' ? <p className={styles.note}>{failureMessage}</p> : null}
          {generationError ? (
            <p className={styles.notice} role="alert">
              {generationError}
            </p>
          ) : null}
          {result?.question && canWrite ? (
            <form
              className={styles.captionForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (!answer.trim()) return;
                requestReplacement({ kind: 'generate', instructions: answer });
              }}
            >
              <TextField
                id={id + '-answer'}
                label={result.question}
                hint="The AI asked this before writing. Your answer is used to write new options."
                value={answer}
                rows={2}
                disabled={busy}
                onChange={setAnswer}
              />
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
          {run?.state === 'succeeded' && !result?.candidates.length ? (
            <p>
              {run.failure ||
                'No caption options were returned. Add any relevant details and try again.'}
            </p>
          ) : null}
          {result?.warnings.length ? (
            <CaptionList title="Warnings" items={result.warnings} />
          ) : null}
          {canWrite && run ? (
            <form
              className={styles.captionForm}
              onSubmit={(event) => {
                event.preventDefault();
                requestReplacement({ kind: 'generate', instructions });
              }}
            >
              <TextField
                id={id + '-instructions'}
                label="What should change? (optional)"
                hint="Writing new options cancels an existing caption approval."
                value={instructions}
                rows={3}
                disabled={busy}
                onChange={setInstructions}
              />
              <div className={styles.actions}>
                <Button variant="primary" type="submit" disabled={writesDisabled}>
                  {failed ? 'Try again' : 'Write new options'}
                </Button>
              </div>
            </form>
          ) : canWrite ? (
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
          ) : null}
          {candidateError ? (
            <p className={styles.notice} role="alert">
              {candidateError}
            </p>
          ) : null}
        </div>
      </div>

      {run && result?.candidates.length ? (
        <div className={styles.candidates}>
          {result.candidates.map((candidate) => (
            <CandidateCard
              key={candidate.id}
              candidate={candidate}
              disabled={writesDisabled}
              onUse={() => {
                requestReplacement({
                  kind: 'candidate',
                  text: candidateText(candidate),
                  operationId: run.operation_id,
                  candidateId: candidate.id,
                });
              }}
            />
          ))}
        </div>
      ) : null}

      {replacement ? (
        <ReplaceEditsDialog
          replacement={replacement}
          disabled={writesDisabled || (replacement.kind === 'generate' && writing)}
          onKeep={() => {
            setReplacement(null);
          }}
          onReplace={() => {
            replace(replacement);
          }}
        />
      ) : null}
    </>
  );
}
