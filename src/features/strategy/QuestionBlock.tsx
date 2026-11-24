import { useEffect, useRef, useState, type JSX } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import {
  useSaveStrategyAnswer,
  type AnswerValue,
  type StrategyAnswer,
  type StrategyQuestion,
} from '../../api/strategy';
import { Button } from '../../components/Button/Button';
import { cleanValue, hexError, initialValue, valuesEqual } from './answerValue';
import { FieldControl, type FieldContext } from './FieldControl';
import { PerGroupList } from './PerGroupList';
import { displayState, displayStateLabels } from './progress';
import { StateBadge } from './StateBadge';
import styles from './QuestionBlock.module.css';

export function QuestionBlock({
  brandId,
  question,
  answer,
  context,
  onDirtyChange,
  reloadAnswer,
}: {
  brandId: string;
  question: StrategyQuestion;
  answer: StrategyAnswer;
  context: FieldContext;
  onDirtyChange: (questionId: string, dirty: boolean) => void;
  reloadAnswer: () => Promise<StrategyAnswer | undefined>;
}): JSX.Element {
  const mutation = useSaveStrategyAnswer(useApiClient(), brandId);
  const [draft, setDraft] = useState(() => initialValue(question, answer.value));
  const [baseline, setBaseline] = useState(draft);
  const [seenRevision, setSeenRevision] = useState(answer.revision);
  const [pendingDecideLater, setPendingDecideLater] = useState<boolean | null>(null);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(false);
  const section = useRef<HTMLElement>(null);
  const latestDraft = useRef(draft);
  useEffect(() => {
    latestDraft.current = draft;
  }, [draft]);
  const dirty = !valuesEqual(cleanValue(question, draft), cleanValue(question, baseline));
  if (seenRevision !== answer.revision) {
    setSeenRevision(answer.revision);
    if (!dirty) {
      const next = initialValue(question, answer.value);
      setDraft(next);
      setBaseline(next);
    }
  }
  useEffect(() => {
    onDirtyChange(question.id, dirty);
  }, [dirty, onDirtyChange, question.id]);
  useEffect(
    () => () => {
      onDirtyChange(question.id, false);
    },
    [onDirtyChange, question.id],
  );
  function changed(next: typeof draft) {
    setDraft(next);
    setSavedAt(false);
    if (!conflict) setError(null);
  }
  /** Adopts a saved answer; a draft typed after the save was sent stays in place, unsaved. */
  function reset(saved: StrategyAnswer, keepDraft?: AnswerValue) {
    const next = initialValue(question, saved.value);
    setDraft(keepDraft ?? next);
    setBaseline(next);
    setSeenRevision(saved.revision);
    setConflict(false);
    setError(null);
  }
  function failed(reason: unknown) {
    if (
      reason instanceof ApiRequestError &&
      reason.status === 409 &&
      reason.code === 'REVISION_CONFLICT'
    ) {
      setConflict(true);
      setError('This answer changed somewhere else after you opened it. Your text is still here.');
    } else {
      setError(`Couldn’t save: ${reason instanceof Error ? reason.message : 'Unknown error'}`);
    }
  }
  function save(decideLater: boolean, expectedRevision = answer.revision) {
    const message = hexError(question, draft);
    if (message) {
      setError(message);
      section.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
      return;
    }
    setPendingDecideLater(decideLater);
    const sent = draft;
    mutation.mutate(
      {
        questionId: question.id,
        expected_revision: expectedRevision,
        decide_later: decideLater,
        value: cleanValue(question, sent),
      },
      {
        onSuccess: (saved) => {
          const typedSince = latestDraft.current !== sent;
          reset(saved, typedSince ? latestDraft.current : undefined);
          setSavedAt(!typedSince);
        },
        onError: failed,
      },
    );
  }
  async function resolve(keep: boolean) {
    try {
      const fresh = await reloadAnswer();
      if (!fresh) throw new Error('The saved answer is unavailable.');
      if (keep) save(pendingDecideLater ?? false, fresh.revision);
      else reset(fresh);
    } catch (reason) {
      failed(reason);
    }
  }
  const state = displayState(question, answer);
  const headingId = `question-${question.id}-title`;
  const errorId = `question-${question.id}-error`;
  return (
    <section
      ref={section}
      tabIndex={-1}
      id={`question-${question.id}`}
      aria-labelledby={headingId}
      aria-describedby={error ? errorId : undefined}
      className={styles.question}
    >
      <div className={styles.heading}>
        <h3 id={headingId}>{question.prompt}</h3>
        <StateBadge state={state} label={displayStateLabels[state]} />
      </div>
      {question.help ? <p className={styles.help}>{question.help}</p> : null}
      <div className={styles.fields}>
        {question.per_group ? (
          <PerGroupList
            question={question}
            value={draft}
            onChange={changed}
            context={context}
            idPrefix={`question-${question.id}`}
          />
        ) : (
          question.fields.map((field) => (
            <FieldControl
              key={field.key}
              field={field}
              value={draft[field.key]}
              onChange={(next) => {
                changed({ ...draft, [field.key]: next });
              }}
              context={context}
              idPrefix={`question-${question.id}`}
            />
          ))
        )}
      </div>
      {error ? (
        <div role="alert" id={errorId} className={styles.error}>
          <p>{error}</p>
          {conflict ? (
            <div className={styles.actions}>
              <Button
                disabled={mutation.isPending}
                onClick={() => {
                  void resolve(false);
                }}
              >
                Use the saved version
              </Button>
              <Button
                disabled={mutation.isPending}
                onClick={() => {
                  void resolve(true);
                }}
              >
                Keep my version
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className={styles.actions}>
        <div className={styles.saveStatus} role="status">
          {dirty ? 'Unsaved changes' : savedAt ? 'Saved' : ''}
        </div>
        <Button
          variant="primary"
          disabled={!dirty || mutation.isPending || conflict}
          onClick={() => {
            save(false);
          }}
        >
          {mutation.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button
          disabled={mutation.isPending || conflict}
          onClick={() => {
            save(answer.state !== 'decide_later');
          }}
        >
          {answer.state === 'decide_later' ? 'Answer this now' : 'Decide later'}
        </Button>
      </div>
    </section>
  );
}
