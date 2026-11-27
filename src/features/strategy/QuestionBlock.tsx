import { useEffect, useRef, useState, type JSX } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import {
  useSaveStrategyAnswer,
  type AnswerValue,
  type StrategyAnswer,
  type StrategyQuestion,
} from '../../api/strategy';
import {
  useAcceptSuggestion,
  useDismissSuggestion,
  type StrategySuggestion,
} from '../../api/strategyAi';
import { Button } from '../../components/Button/Button';
import { AnswerAnalysis } from './AnswerAnalysis';
import {
  cleanValue,
  hasContent,
  hasValue,
  hexError,
  initialValue,
  valuesEqual,
} from './answerValue';
import { FieldControl, type FieldContext } from './FieldControl';
import { assetSaveError } from './assetChoices';
import { PerGroupList } from './PerGroupList';
import { displayState, displayStateLabels } from './progress';
import { StateBadge } from './StateBadge';
import { SuggestionCard } from './SuggestionCard';
import styles from './QuestionBlock.module.css';

export function QuestionBlock({
  brandId,
  brandSlug,
  question,
  answer,
  suggestions,
  context,
  onDirtyChange,
  reloadAnswer,
}: {
  brandId: string;
  brandSlug: string;
  question: StrategyQuestion;
  answer: StrategyAnswer;
  suggestions: StrategySuggestion[];
  context: FieldContext;
  onDirtyChange: (questionId: string, dirty: boolean) => void;
  reloadAnswer: () => Promise<StrategyAnswer | undefined>;
}): JSX.Element {
  const client = useApiClient();
  const mutation = useSaveStrategyAnswer(client, brandId);
  const accept = useAcceptSuggestion(client, brandId);
  const dismiss = useDismissSuggestion(client, brandId);
  const [draft, setDraft] = useState(() => initialValue(question, answer.value));
  const [baseline, setBaseline] = useState(draft);
  const [seenRevision, setSeenRevision] = useState(answer.revision);
  const [pendingDecideLater, setPendingDecideLater] = useState<boolean | null>(null);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(false);
  const [guidanceId, setGuidanceId] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const lastEdit = useRef<AnswerValue | null>(null);
  const dirty = !valuesEqual(cleanValue(question, draft), cleanValue(question, baseline));
  if (seenRevision !== answer.revision) {
    setSeenRevision(answer.revision);
    setGuidanceId(null);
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
    lastEdit.current = next;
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
    setGuidanceId(null);
    setConflict(false);
    setError(null);
  }
  function applySaved(saved: StrategyAnswer, editWhenSent: AnswerValue | null) {
    const newerDraft = lastEdit.current !== editWhenSent ? lastEdit.current : null;
    reset(saved, newerDraft ?? undefined);
    setSavedAt(newerDraft === null);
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
  const guidance = suggestions.find(
    (suggestion) =>
      suggestion.id === guidanceId &&
      !suggestion.stale &&
      suggestion.answer_revision === answer.revision,
  );
  const guidanceField = guidance
    ? (question.fields.find((field) => field.key === guidance.field_key) ??
      (question.fields.length === 1 ? question.fields[0] : undefined))
    : undefined;
  const busy = mutation.isPending || accept.isPending || dismiss.isPending;

  function save(decideLater: boolean, expectedRevision = answer.revision) {
    const message = hexError(question, draft);
    if (message) {
      setError(message);
      section.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
      return;
    }
    if (context.assets?.archived) {
      const message = assetSaveError(
        question,
        cleanValue(question, draft),
        context.assets.archived,
      );
      if (message) {
        setError(message);
        section.current?.querySelector<HTMLSelectElement>('select[aria-invalid="true"]')?.focus();
        return;
      }
    }
    setPendingDecideLater(decideLater);
    const editWhenSent = lastEdit.current;
    const value = cleanValue(question, draft);
    const suggestionId =
      !decideLater &&
      expectedRevision === answer.revision &&
      guidanceField &&
      hasValue(guidanceField, value[guidanceField.key])
        ? guidance?.id
        : undefined;
    mutation.mutate(
      {
        questionId: question.id,
        expected_revision: expectedRevision,
        decide_later: decideLater,
        value,
        ...(suggestionId ? { suggestion_id: suggestionId } : {}),
      },
      {
        onSuccess: (saved) => {
          applySaved(saved, editWhenSent);
        },
        onError: (reason) => {
          if (
            suggestionId &&
            reason instanceof ApiRequestError &&
            ['SUGGESTION_STALE', 'SUGGESTION_CLOSED', 'NOT_FOUND'].includes(reason.code ?? '')
          ) {
            setGuidanceId(null);
            setError(
              'This proposal is no longer available. Your changes are still here. Press Save to keep them.',
            );
          } else {
            failed(reason);
          }
        },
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
  function focusEditor(fieldKey?: string) {
    const target = Array.from(fields.current?.children ?? []).find(
      (field) => field.getAttribute('data-field-key') === fieldKey,
    );
    const input = (target ?? fields.current)?.querySelector<HTMLElement>(
      'input:enabled, textarea:enabled, select:enabled, button:enabled',
    );
    (input ?? fields.current)?.focus();
  }
  function restoreProposalFocus(suggestionId: string) {
    const active = document.activeElement;
    if (
      active === document.body ||
      active?.closest('[data-suggestion]')?.getAttribute('data-suggestion') === suggestionId
    ) {
      section.current?.focus({ preventScroll: true });
    }
  }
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
      <div className={styles.editorRow} data-has-proposals={suggestions.length > 0}>
        <div
          ref={fields}
          className={styles.fields}
          tabIndex={-1}
          role={guidance ? 'group' : undefined}
          aria-labelledby={guidance ? headingId : undefined}
          aria-describedby={guidance ? `proposal-${guidance.id}-guidance` : undefined}
        >
          {guidance ? (
            <div className={styles.guidance} id={`proposal-${guidance.id}-guidance`}>
              <p>
                <strong>AI proposal for this field</strong>
              </p>
              <p>{guidance.text}</p>
              <p>Use this as guidance while filling in the fields, then press Save.</p>
            </div>
          ) : null}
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
              <div key={field.key} data-field-key={field.key}>
                <FieldControl
                  field={field}
                  value={draft[field.key]}
                  onChange={(next) => {
                    changed({ ...draft, [field.key]: next });
                  }}
                  context={context}
                  idPrefix={`question-${question.id}`}
                />
              </div>
            ))
          )}
        </div>
        {suggestions.length ? (
          <div className={styles.proposals}>
            {suggestions.map((suggestion) => {
              const field = question.fields.find((field) => field.key === suggestion.field_key);
              const acceptError =
                accept.variables?.suggestionId === suggestion.id &&
                accept.error instanceof ApiRequestError
                  ? accept.error
                  : null;
              const dismissError = dismiss.variables === suggestion.id ? dismiss.error : null;
              const stale =
                suggestion.stale ||
                suggestion.answer_revision !== answer.revision ||
                (answer.state !== 'empty' && answer.state !== 'suggested') ||
                acceptError?.code === 'SUGGESTION_STALE' ||
                acceptError?.code === 'REVISION_CONFLICT' ||
                (field !== undefined && hasValue(field, answer.value[field.key]));
              const editOnly =
                field?.kind !== 'text' ||
                field.format !== 'plain' ||
                suggestion.text.length > field.max_length ||
                acceptError?.code === 'EDIT_REQUIRED';
              return (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  label={question.fields.length > 1 ? field?.label : undefined}
                  brandSlug={brandSlug}
                  stale={stale}
                  editOnly={editOnly}
                  editing={!stale && guidanceId === suggestion.id}
                  busy={busy || conflict}
                  dirty={dirty}
                  evidenceConflict={acceptError?.code === 'REVIEW_EVIDENCE_FIRST'}
                  error={
                    dismissError?.message ??
                    (acceptError &&
                    !stale &&
                    !['REVIEW_EVIDENCE_FIRST', 'EDIT_REQUIRED'].includes(acceptError.code ?? '')
                      ? acceptError.message
                      : undefined)
                  }
                  onAccept={() => {
                    const editWhenSent = lastEdit.current;
                    accept.mutate(
                      { suggestionId: suggestion.id, revision: answer.revision },
                      {
                        onSuccess: (saved) => {
                          applySaved(saved, editWhenSent);
                          restoreProposalFocus(suggestion.id);
                        },
                        onError: () => {
                          restoreProposalFocus(suggestion.id);
                        },
                      },
                    );
                  }}
                  onEdit={() => {
                    setGuidanceId(suggestion.id);
                    requestAnimationFrame(() => {
                      focusEditor(field?.key);
                    });
                  }}
                  onDismiss={() => {
                    dismiss.mutate(suggestion.id, {
                      onSuccess: () => {
                        if (guidanceId === suggestion.id) setGuidanceId(null);
                        restoreProposalFocus(suggestion.id);
                      },
                    });
                  }}
                />
              );
            })}
          </div>
        ) : null}
      </div>
      {error ? (
        <div role="alert" id={errorId} className={styles.error}>
          <p>{error}</p>
          {conflict ? (
            <div className={styles.actions}>
              <Button
                disabled={busy}
                onClick={() => {
                  void resolve(false);
                }}
              >
                Use the saved version
              </Button>
              <Button
                disabled={busy}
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
          disabled={!dirty || busy || conflict}
          onClick={() => {
            save(false);
          }}
        >
          {mutation.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button
          disabled={busy || conflict}
          onClick={() => {
            save(answer.state !== 'decide_later');
          }}
        >
          {answer.state === 'decide_later' ? 'Answer this now' : 'Decide later'}
        </Button>
      </div>
      {answer.revision > 0 && hasContent(question, answer.value) ? (
        <AnswerAnalysis key={answer.revision} brandId={brandId} answer={answer} />
      ) : null}
    </section>
  );
}
