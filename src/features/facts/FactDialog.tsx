import { useEffect, useId, useLayoutEffect, useRef, useState, type SubmitEvent } from 'react';
import { useBlocker } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useWriteFact, type Fact } from '../../api/facts';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import {
  factSourceLabel,
  factTypes,
  optionValue,
  publicUses,
  supportFor,
  supportLevels,
} from './facts';
import styles from './FactDialog.module.css';

export type FactAction = { kind: 'add' } | { kind: 'edit' | 'confirm'; fact: Fact };

function formValues(action: FactAction) {
  return {
    statement: action.kind === 'add' ? '' : action.fact.statement,
    type: action.kind === 'add' ? 'offer' : action.fact.type,
    support:
      action.kind === 'add' ? 'stated' : supportFor(action.fact.type, action.fact.support_level),
    publicUse: action.kind === 'edit' ? action.fact.public_use : '',
    condition: action.kind === 'edit' ? (action.fact.condition ?? '') : '',
    from: action.kind === 'add' ? '' : (action.fact.valid_from ?? ''),
    until: action.kind === 'add' ? '' : (action.fact.valid_to ?? ''),
  } satisfies { publicUse: Fact['public_use'] | '' } & Record<string, string>;
}

type Values = ReturnType<typeof formValues>;
type Field = keyof Values;

const titles = { add: 'Add fact', edit: 'Edit fact', confirm: 'Confirm fact' } as const;
const retiredMessage = 'This fact was retired elsewhere. Restore it to change it.';
const dateFields = [
  { field: 'from', label: 'Valid from' },
  { field: 'until', label: 'Valid until' },
] as const;

export function FactDialog({
  brandId,
  initialAction,
  onClose,
  onSaved,
  reloadFact,
}: {
  brandId: string;
  initialAction: FactAction;
  onClose: () => void;
  onSaved: (message: string) => void;
  reloadFact: (id: string) => Promise<Fact | undefined>;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const [action, setAction] = useState(initialAction);
  const [values, setValues] = useState(() => formValues(initialAction));
  const [validation, setValidation] = useState<{ field: Field; message: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [discard, setDiscard] = useState(false);
  const client = useApiClient();
  const mutation = useWriteFact(client, brandId);
  const busy = mutation.isPending || reloading;
  const confirm = action.kind === 'confirm';
  const reconfirm = confirm && action.fact.needs_recheck;
  const title = reconfirm ? 'Re-confirm fact' : titles[action.kind];
  const baseline = formValues(action);
  const dirty =
    baseline.statement !== values.statement ||
    baseline.type !== values.type ||
    baseline.support !== values.support ||
    baseline.publicUse !== values.publicUse ||
    baseline.condition !== values.condition ||
    baseline.from !== values.from ||
    baseline.until !== values.until;
  const blocker = useBlocker(dirty || busy);
  const blocked = blocker.state === 'blocked';

  useEffect(() => {
    if (!dirty && !busy) return;
    function preventUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', preventUnload);
    return () => {
      window.removeEventListener('beforeunload', preventUnload);
    };
  }, [dirty, busy]);

  useLayoutEffect(() => {
    const input = form.current?.elements.namedItem(confirm ? 'publicUse' : 'statement');
    if (input instanceof HTMLElement) input.focus();
  }, [action, confirm]);

  useLayoutEffect(() => {
    if (conflict && !reloading) reloadButton.current?.focus();
  }, [conflict, reloading]);

  function update<K extends Field>(field: K, value: Values[K]) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setValidation(null);
  }

  function requestClose() {
    if (busy) return;
    if (dirty) setDiscard(true);
    else onClose();
  }

  function stay() {
    setDiscard(false);
    if (blocker.state === 'blocked') blocker.reset();
  }

  function discardChanges() {
    if (blocker.state === 'blocked') blocker.proceed();
    else onClose();
  }

  function invalid(field: Field, message: string) {
    setValidation({ field, message });
    const control = form.current?.elements.namedItem(field);
    if (control instanceof HTMLElement) control.focus();
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict) return;
    const statement = values.statement.trim();
    const condition = values.publicUse === 'conditional' ? values.condition.trim() : null;
    if (!confirm && (!statement || statement.includes('\u0000'))) {
      invalid('statement', 'Enter a fact statement.');
      return;
    }
    if (action.kind !== 'add' && !values.publicUse) {
      invalid('publicUse', 'Choose how this fact may be used publicly.');
      return;
    }
    if (condition !== null && (!condition || condition.includes('\u0000'))) {
      invalid('condition', 'Enter a condition for public use.');
      return;
    }
    if (!confirm) {
      for (const { field, label } of dateFields) {
        const control = event.currentTarget.elements.namedItem(field);
        const value = values[field];
        if (
          (control instanceof HTMLInputElement && control.validity.badInput) ||
          (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')))
        ) {
          invalid(field, `Enter a valid ${label.toLowerCase()} date.`);
          return;
        }
      }
      if (values.from && values.until && values.from > values.until) {
        invalid('until', 'Valid until must be on or after valid from.');
        return;
      }
    }
    setFailure(null);
    setValidation(null);
    const content = {
      statement,
      type: values.type,
      support_level: supportFor(values.type, values.support),
      valid_from: values.from || null,
      valid_to: values.until || null,
    };
    const callbacks = {
      onSuccess: () => {
        onSaved(
          confirm
            ? reconfirm
              ? 'Fact re-confirmed.'
              : 'Fact confirmed.'
            : action.kind === 'add'
              ? 'Fact added.'
              : 'Fact saved.',
        );
      },
      onError: (error: NonNullable<typeof mutation.error>) => {
        if (action.kind !== 'add' && error.code === 'FACT_RETIRED') void retiredElsewhere();
        else if (action.kind !== 'add' && error.status === 409) setConflict(true);
        else setFailure(error.message);
      },
    };
    if (action.kind === 'add') mutation.mutate({ kind: 'add', body: content }, callbacks);
    else if (values.publicUse) {
      const use = {
        expected_revision: action.fact.revision,
        public_use: values.publicUse,
        condition,
      };
      mutation.mutate(
        action.kind === 'confirm'
          ? {
              kind: 'confirm',
              fact: action.fact,
              use: { public_use: values.publicUse, condition },
            }
          : { kind: 'edit', factId: action.fact.id, body: { ...content, ...use } },
        callbacks,
      );
    }
  }

  /** Someone retired the fact meanwhile: it can't be changed, so refresh and close. */
  async function retiredElsewhere() {
    if (action.kind === 'add') return;
    setReloading(true);
    try {
      await reloadFact(action.fact.id);
    } catch {
      // The ledger shows its own refresh error.
    }
    onSaved(retiredMessage);
  }

  async function reload() {
    if (action.kind === 'add') return;
    setReloading(true);
    setFailure(null);
    try {
      const latest = await reloadFact(action.fact.id);
      if (!latest) {
        setFailure('This fact is no longer available.');
        return;
      }
      if (latest.status === 'retired') {
        onSaved(retiredMessage);
        return;
      }
      if (confirm && latest.status === 'confirmed' && !latest.needs_recheck) {
        onSaved('This fact has already been confirmed.');
        return;
      }
      const next = { kind: action.kind, fact: latest };
      setValues(formValues(next));
      setAction(next);
      setConflict(false);
      setValidation(null);
    } catch {
      setFailure('Couldn’t reload this fact. Try again.');
    } finally {
      setReloading(false);
    }
  }

  function fieldProps(field: Field) {
    return {
      id: `${id}-${field}`,
      name: field,
      'aria-invalid': validation?.field === field ? true : undefined,
      'aria-describedby': validation?.field === field ? `${id}-error` : undefined,
    };
  }

  function fieldError(field: Field) {
    return validation?.field === field ? (
      <p role="alert" id={`${id}-error`} className={styles.fieldError}>
        {validation.message}
      </p>
    ) : null;
  }

  return (
    <>
      <Dialog
        open
        title={title}
        onClose={onClose}
        onDismissRequest={requestClose}
        dismissDisabled={busy}
      >
        {conflict ? (
          <div className={styles.notice}>
            <p role="alert">
              This fact changed since you opened it. Reload to discard your changes and review the
              latest version.
            </p>
            <Button
              ref={reloadButton}
              onClick={() => {
                void reload();
              }}
              disabled={busy}
            >
              {reloading ? 'Reloading…' : 'Reload fact'}
            </Button>
          </div>
        ) : null}
        <form ref={form} onSubmit={submit} noValidate>
          <fieldset className={styles.fields} disabled={busy}>
            <legend className="visually-hidden">{title} details</legend>
            {action.kind === 'add' ? <p>New facts start unconfirmed and internal only.</p> : null}
            {action.kind === 'edit' && action.fact.status === 'unconfirmed' ? (
              <p>Public use takes effect after confirmation.</p>
            ) : null}
            {action.kind === 'confirm' ? (
              <div className={styles.statement}>
                <p>{action.fact.statement}</p>
                {reconfirm ? (
                  <>
                    <p className={styles.hint}>
                      The source changed. Review the statement and choose its public-use permissions
                      again.
                    </p>
                    {action.fact.source === 'user_statement' ? null : (
                      <p className={styles.hint}>
                        {factSourceLabel(action.fact.source)} · <q>{action.fact.source.quote}</q>
                      </p>
                    )}
                  </>
                ) : null}
                <p className={styles.hint}>Choose how this fact may be used.</p>
              </div>
            ) : (
              <>
                <div className={styles.field}>
                  <label htmlFor={`${id}-statement`}>Statement</label>
                  <textarea
                    {...fieldProps('statement')}
                    required
                    value={values.statement}
                    onChange={(event) => {
                      update('statement', event.currentTarget.value);
                    }}
                  />
                  {fieldError('statement')}
                </div>
                <div className={styles.field}>
                  <label htmlFor={`${id}-type`}>Type</label>
                  <select
                    {...fieldProps('type')}
                    value={values.type}
                    onChange={(event) => {
                      const type = event.currentTarget.value;
                      if (optionValue(factTypes, type)) update('type', type);
                    }}
                  >
                    {Object.entries(factTypes).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.field}>
                  <label htmlFor={`${id}-support`}>Support level</label>
                  <select
                    {...fieldProps('support')}
                    value={supportFor(values.type, values.support)}
                    disabled={values.type === 'claim_of_belief'}
                    aria-describedby={
                      values.type === 'claim_of_belief' ? `${id}-belief` : undefined
                    }
                    onChange={(event) => {
                      const support = event.currentTarget.value;
                      if (optionValue(supportLevels, support)) update('support', support);
                    }}
                  >
                    {Object.entries(supportLevels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {values.type === 'claim_of_belief' ? (
                    <p id={`${id}-belief`} className={styles.hint}>
                      Beliefs use aspirational support.
                    </p>
                  ) : null}
                </div>
              </>
            )}
            {action.kind !== 'add' ? (
              <>
                <div className={styles.field}>
                  <label htmlFor={`${id}-publicUse`}>Public use</label>
                  <select
                    {...fieldProps('publicUse')}
                    required
                    value={values.publicUse}
                    onChange={(event) => {
                      const use = event.currentTarget.value;
                      if (optionValue(publicUses, use)) update('publicUse', use);
                    }}
                  >
                    {confirm ? (
                      <option value="" disabled>
                        Choose public use
                      </option>
                    ) : null}
                    {Object.entries(publicUses).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {fieldError('publicUse')}
                </div>
                {values.publicUse === 'conditional' ? (
                  <div className={styles.field}>
                    <label htmlFor={`${id}-condition`}>Condition for public use</label>
                    <textarea
                      {...fieldProps('condition')}
                      required
                      value={values.condition}
                      onChange={(event) => {
                        update('condition', event.currentTarget.value);
                      }}
                    />
                    {fieldError('condition')}
                  </div>
                ) : null}
              </>
            ) : null}
            {!confirm ? (
              <div className={styles.dates}>
                {dateFields.map(({ field, label }) => (
                  <div key={field} className={styles.field}>
                    <label htmlFor={`${id}-${field}`}>{label} (optional)</label>
                    <input
                      {...fieldProps(field)}
                      type="date"
                      value={values[field]}
                      onChange={(event) => {
                        update(field, event.currentTarget.value);
                      }}
                    />
                    {fieldError(field)}
                  </div>
                ))}
              </div>
            ) : null}
          </fieldset>
          {failure ? (
            <p role="alert" className={styles.notice}>
              {failure}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button onClick={requestClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={busy || conflict || (action.kind === 'edit' && !dirty)}
            >
              {mutation.isPending
                ? 'Saving…'
                : confirm
                  ? reconfirm
                    ? 'Re-confirm'
                    : 'Confirm'
                  : action.kind === 'add'
                    ? 'Add fact'
                    : 'Save changes'}
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog open={!busy && (discard || blocked)} title="Discard unsaved changes?" onClose={stay}>
        <p>Your changes to this fact will be lost.</p>
        <div className={styles.actions}>
          <Button variant="primary" onClick={stay}>
            Keep editing
          </Button>
          <Button onClick={discardChanges}>Discard changes</Button>
        </div>
      </Dialog>
    </>
  );
}
