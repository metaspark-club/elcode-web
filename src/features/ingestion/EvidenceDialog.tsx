import { useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import type { ApiRequestError } from '../../api/client';
import { useReviewEvidence, type EvidenceItem } from '../../api/ingestion';
import { isConditionDecisionRequired, isSourceArchived } from '../../api/reviewCompatibility';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { factTypes, optionValue, publicUses, supportFor, supportLevels } from '../facts/facts';
import styles from '../facts/FactDialog.module.css';
import reviewStyles from './Ingestion.module.css';

export type ReviewAction = 'confirm' | 'correct' | 'reject' | 'reopen';

const titles = {
  confirm: 'Confirm evidence',
  correct: 'Correct evidence',
  reject: 'Reject evidence',
  reopen: 'Reopen evidence',
} satisfies Record<ReviewAction, string>;

const conditionDecisionMessage = 'Choose whether to keep or dismiss the detected condition.';

function formText(values: FormData, field: string) {
  const value = values.get(field);
  return typeof value === 'string' ? value : '';
}

function usableText(value: string) {
  return value !== '' && !value.includes('\u0000') && !/[\uD800-\uDFFF]/u.test(value);
}

export function EvidenceDialog({
  brandId,
  action,
  item,
  archived,
  locator,
  onClose,
  onSaved,
  onReload,
  onArchived,
}: {
  brandId: string;
  action: ReviewAction;
  item: EvidenceItem;
  archived: boolean;
  locator: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onReload: () => Promise<void>;
  onArchived: () => void;
}) {
  const client = useApiClient();
  const review = useReviewEvidence(client, brandId);
  const confirm = action === 'confirm' || action === 'correct';
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [type, setType] = useState(() => (optionValue(factTypes, item.type) ? item.type : 'proof'));
  const [support, setSupport] = useState(item.support_level);
  const [publicUse, setPublicUse] = useState('');
  const [condition, setCondition] = useState(item.condition ?? '');
  const [dismissedCondition, setDismissedCondition] = useState(false);
  const [serverRequiresDecision, setServerRequiresDecision] = useState(false);
  const [validation, setValidation] = useState<{ field: string; message: string }>();
  const [reloading, setReloading] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  const sourceArchived = archived || isSourceArchived(review.error);
  const conflict = review.error?.status === 409 && !sourceArchived;
  const needsDecision = Boolean(item.condition) || serverRequiresDecision;
  const showDecision = publicUse === 'yes' && needsDecision;
  const busy = review.isPending || reloading;

  useLayoutEffect(() => {
    if (confirm) {
      const control = form.current?.elements.namedItem('statement');
      if (control instanceof HTMLElement) control.focus();
    }
  }, [confirm]);

  useLayoutEffect(() => {
    if (conflict && !reloading) reloadButton.current?.focus();
  }, [conflict, reloading]);

  useLayoutEffect(() => {
    if (sourceArchived && !busy) cancelButton.current?.focus();
    if (isConditionDecisionRequired(review.error) && !busy) {
      const control = keepButton.current ?? form.current?.elements.namedItem('publicUse');
      if (control instanceof HTMLElement) control.focus();
    }
  }, [sourceArchived, busy, review.error]);

  function invalid(field: string, message: string) {
    setValidation({ field, message });
    const control = form.current?.elements.namedItem(field);
    if (control instanceof HTMLElement) control.focus();
  }

  function reviewFailed(error: ApiRequestError) {
    if (isSourceArchived(error)) onArchived();
    if (isConditionDecisionRequired(error)) {
      setServerRequiresDecision(true);
      setDismissedCondition(false);
      setValidation({
        field: publicUse === 'yes' ? 'conditionDecision' : 'publicUse',
        message: conditionDecisionMessage,
      });
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict || sourceArchived) return;
    if (!confirm) {
      review.mutate(
        { kind: action, item },
        {
          onSuccess: () => {
            onSaved(action === 'reject' ? 'Evidence rejected.' : 'Evidence reopened for review.');
          },
          onError: reviewFailed,
        },
      );
      return;
    }
    if (!optionValue(factTypes, item.type)) return;
    const values = new FormData(event.currentTarget);
    const statement = formText(values, 'statement').trim();
    const from = formText(values, 'from');
    const until = formText(values, 'until');
    if (!usableText(statement)) {
      invalid('statement', 'Enter a fact statement.');
      return;
    }
    if (!optionValue(publicUses, publicUse)) {
      invalid('publicUse', 'Choose how this fact may be used publicly.');
      return;
    }
    if (showDecision && !dismissedCondition) {
      setValidation({ field: 'conditionDecision', message: conditionDecisionMessage });
      keepButton.current?.focus();
      return;
    }
    if (publicUse === 'conditional' && !usableText(condition.trim())) {
      invalid('condition', 'Enter a condition for public use.');
      return;
    }
    for (const [field, value] of [
      ['from', from],
      ['until', until],
    ] as const) {
      const control = event.currentTarget.elements.namedItem(field);
      if (
        (control instanceof HTMLInputElement && control.validity.badInput) ||
        (value && !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))
      ) {
        invalid(field, 'Enter a valid date.');
        return;
      }
    }
    if (from && until && from > until) {
      invalid('until', 'Valid until must be on or after valid from.');
      return;
    }
    setValidation(undefined);
    const conditionDecision = showDecision
      ? 'dismiss'
      : publicUse === 'conditional' && needsDecision
        ? 'keep'
        : undefined;
    review.mutate(
      {
        kind: 'confirm',
        item,
        body: {
          expected_revision: item.revision,
          statement,
          type,
          support_level: supportFor(type, support),
          public_use: publicUse,
          condition:
            publicUse === 'conditional'
              ? condition.trim()
              : publicUse === 'yes'
                ? null
                : item.condition,
          ...(conditionDecision ? { condition_decision: conditionDecision } : {}),
          valid_from: from || null,
          valid_to: until || null,
        },
      },
      {
        onSuccess: () => {
          onSaved('Evidence confirmed and added to Facts & permissions.');
        },
        onError: reviewFailed,
      },
    );
  }

  async function reload() {
    setReloading(true);
    setReloadFailed(false);
    try {
      await onReload();
    } catch {
      setReloadFailed(true);
    } finally {
      setReloading(false);
    }
  }

  function fieldProps(field: string) {
    return {
      id: `${id}-${field}`,
      name: field,
      'aria-invalid': validation?.field === field || undefined,
      'aria-describedby': validation?.field === field ? `${id}-error` : undefined,
    };
  }

  function errorFor(field: string) {
    return validation?.field === field ? (
      <p className={styles.fieldError} id={`${id}-error`} role="alert">
        {validation.message}
      </p>
    ) : null;
  }

  return (
    <Dialog open title={titles[action]} onClose={onClose} dismissDisabled={busy}>
      <figure className={reviewStyles.quote}>
        <blockquote>{item.quote}</blockquote>
        <figcaption className={reviewStyles.meta}>
          {locator}
          {item.condition ? (
            <span className={reviewStyles.detectedCondition}>
              <strong>AI-detected condition</strong>
              <span>{item.condition}</span>
            </span>
          ) : null}
        </figcaption>
      </figure>
      {sourceArchived ? (
        <p className={styles.notice} role="alert">
          The source file was archived. Its evidence is read-only.
        </p>
      ) : null}
      {conflict ? (
        <div className={styles.notice}>
          <p role="alert">
            This evidence changed. Reload to discard your edits and review the latest evidence.
          </p>
          <Button ref={reloadButton} disabled={busy} onClick={() => void reload()}>
            {reloading ? 'Reloading…' : 'Reload evidence'}
          </Button>
          {reloadFailed ? <p role="alert">Couldn’t reload evidence. Try again.</p> : null}
        </div>
      ) : null}
      <form
        ref={form}
        onSubmit={submit}
        onChange={() => {
          setValidation(undefined);
        }}
        noValidate
      >
        {confirm ? (
          <fieldset className={styles.fields} disabled={busy || conflict || sourceArchived}>
            <legend className="visually-hidden">Reviewed fact</legend>
            <div className={styles.field}>
              <label htmlFor={`${id}-statement`}>Statement</label>
              <textarea {...fieldProps('statement')} required defaultValue={item.statement} />
              {errorFor('statement')}
            </div>
            <div className={styles.field}>
              <label htmlFor={`${id}-type`}>Type</label>
              <select
                {...fieldProps('type')}
                value={type}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (optionValue(factTypes, value)) setType(value);
                }}
              >
                {Object.entries(factTypes).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor={`${id}-support`}>Support level</label>
              <select
                {...fieldProps('support')}
                value={supportFor(type, support)}
                disabled={type === 'claim_of_belief'}
                aria-describedby={type === 'claim_of_belief' ? `${id}-belief` : undefined}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (optionValue(supportLevels, value)) setSupport(value);
                }}
              >
                {Object.entries(supportLevels).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
              {type === 'claim_of_belief' ? (
                <p className={styles.hint} id={`${id}-belief`}>
                  Beliefs use aspirational support.
                </p>
              ) : null}
            </div>
            <div className={styles.field}>
              <label htmlFor={`${id}-publicUse`}>Public use</label>
              <select
                {...fieldProps('publicUse')}
                required
                value={publicUse}
                aria-describedby={
                  validation?.field === 'publicUse' ? `${id}-error` : `${id}-public-use-hint`
                }
                onChange={(event) => {
                  setPublicUse(event.currentTarget.value);
                  setDismissedCondition(false);
                }}
              >
                <option value="" disabled>
                  Choose public use
                </option>
                {Object.entries(publicUses).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
              {errorFor('publicUse')}
              <p className={styles.hint} id={`${id}-public-use-hint`}>
                Choose Internal only for sensitive findings.
              </p>
            </div>
            {showDecision ? (
              <div
                className={styles.field}
                role="group"
                aria-label="Detected condition decision"
                aria-describedby={
                  validation?.field === 'conditionDecision' ? `${id}-error` : undefined
                }
              >
                {validation?.field === 'conditionDecision' ? null : (
                  <p className={styles.hint}>{conditionDecisionMessage}</p>
                )}
                <div className={reviewStyles.actions}>
                  <Button
                    ref={keepButton}
                    onClick={() => {
                      setPublicUse('conditional');
                      setDismissedCondition(false);
                      setValidation(undefined);
                      requestAnimationFrame(() => {
                        const control = form.current?.elements.namedItem('condition');
                        if (control instanceof HTMLElement) control.focus();
                      });
                    }}
                  >
                    Keep condition
                  </Button>
                  <Button
                    aria-pressed={dismissedCondition}
                    variant={dismissedCondition ? 'secondary' : 'outline'}
                    onClick={() => {
                      setDismissedCondition(true);
                      setValidation(undefined);
                    }}
                  >
                    Dismiss as not applicable
                  </Button>
                </div>
                {errorFor('conditionDecision')}
              </div>
            ) : null}
            {publicUse === 'conditional' ? (
              <div className={styles.field}>
                <label htmlFor={`${id}-condition`}>Condition for public use</label>
                <textarea
                  {...fieldProps('condition')}
                  required
                  value={condition}
                  onChange={(event) => {
                    setCondition(event.currentTarget.value);
                  }}
                />
                {errorFor('condition')}
              </div>
            ) : null}
            <div className={styles.dates}>
              <div className={styles.field}>
                <label htmlFor={`${id}-from`}>Valid from (optional)</label>
                <input {...fieldProps('from')} type="date" defaultValue={item.valid_from ?? ''} />
                {errorFor('from')}
              </div>
              <div className={styles.field}>
                <label htmlFor={`${id}-until`}>Valid until (optional)</label>
                <input {...fieldProps('until')} type="date" defaultValue={item.valid_to ?? ''} />
                {errorFor('until')}
              </div>
            </div>
          </fieldset>
        ) : (
          <div className={reviewStyles.breakText}>
            <p>
              <strong>{item.statement}</strong>
            </p>
            <p className={reviewStyles.meta}>
              {action === 'reject'
                ? 'This finding will move to Rejected.'
                : 'This finding will return to Proposed.'}
            </p>
          </div>
        )}
        {review.error &&
        !conflict &&
        !sourceArchived &&
        !isConditionDecisionRequired(review.error) ? (
          <p className={styles.notice} role="alert">
            {review.error.message}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button ref={cancelButton} disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || conflict || sourceArchived}>
            {review.isPending
              ? 'Saving…'
              : confirm
                ? 'Confirm fact'
                : action === 'reject'
                  ? 'Reject'
                  : 'Reopen'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
