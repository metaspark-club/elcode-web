import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import type { Blocker } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { getAsset, type SourceFile } from '../../api/assets';
import { ApiRequestError } from '../../api/client';
import {
  getSourceUsage,
  saveSourceUsage,
  useSourceUsage,
  type UsageDecision,
  type UsageWrite,
} from '../../api/sourceUsage';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { useUnsavedChangesGuard } from '../../components/UnsavedChanges/UnsavedChanges';
import { PhotoProposal } from '../assets/PhotoProposal';
import type { ReviewTarget } from './ReviewQueue';
import styles from './ReviewUsageDialog.module.css';

type DialogProps = {
  brandId: string;
  target: ReviewTarget;
  onClose: () => void;
  onSaved: (saved: UsageDecision) => Promise<void>;
  onSourceChanged: (file: SourceFile) => void;
  onUnsavedChange?: (unsaved: boolean) => void;
};

type ReviewFormProps = DialogProps & {
  initialUsage: UsageDecision | null;
  hint: boolean | null;
};

const decisions = {
  use_in_posts: 'Use in posts',
  reference_only: 'Reference only',
  do_not_use: 'Do not use',
} satisfies Record<UsageWrite['decision'], string>;

const noteFields = [
  ['reuse', 'What should we reuse? (optional)'],
  ['avoid', 'What should we avoid? (optional)'],
] as const;

function formValues(usage: UsageDecision | null) {
  return {
    decision: usage?.decision ?? ('' as const),
    rights: usage?.rights_confirmed ?? false,
    presence: usage?.people_present ?? null,
    consent: usage?.people_consent ?? null,
    reuse: usage?.reuse ?? '',
    avoid: usage?.avoid ?? '',
  };
}

type Values = ReturnType<typeof formValues>;
type Field = keyof Values;
type Errors = Partial<Record<Field, string>>;

function validate(
  kind: SourceFile['kind'],
  values: Values,
  aiPeoplePresent: boolean | null,
): Errors {
  const errors: Errors = {};
  if (!values.decision) errors.decision = 'Choose how this file may be used.';
  if (values.decision === 'use_in_posts') {
    if (!values.rights) errors.rights = 'Confirm usage rights before using this file in posts.';
    // The server checks an AI-flagged photo against the latest observation.
    if (aiPeoplePresent !== true || values.presence === false) {
      if (values.consent === 'unknown' || (values.presence === true && values.consent !== 'yes')) {
        errors.consent =
          'Confirm consent to show the people in this file before using it in posts.';
      } else if (kind === 'photo' && values.presence === null && values.consent !== 'yes') {
        errors.presence = 'Indicate whether the photo shows people before using it in posts.';
      }
    }
  }
  for (const [field] of noteFields) {
    const note = values[field];
    if (/[\uD800-\uDFFF]/u.test(note) || note.includes('\0')) {
      errors[field] = 'Remove unsupported characters from this note.';
    }
  }
  return errors;
}

function isCurrent(target: ReviewTarget, file: SourceFile) {
  return !file.archived && target.version === file.current_revision;
}

export function ReviewUsageDialog(props: DialogProps) {
  const { brandId, target, onClose } = props;
  const usage = useSourceUsage(useApiClient(), brandId, target.file.id, target.version);
  if (usage.data) {
    const Form = props.onUnsavedChange ? ReviewUsageForm : GuardedReviewUsageForm;
    return <Form {...props} initialUsage={usage.data.usage} hint={usage.data.ai_people_present} />;
  }
  return (
    <Dialog open title={`Review usage: ${target.file.name}`} onClose={onClose}>
      {usage.error ? (
        <>
          <p role="alert" className={styles.notice}>
            Couldn’t load usage. {usage.error.message}
          </p>
          <Button disabled={usage.isFetching} onClick={() => void usage.refetch()}>
            Try again
          </Button>
        </>
      ) : (
        <p role="status">Loading usage decision…</p>
      )}
    </Dialog>
  );
}

function GuardedReviewUsageForm(props: ReviewFormProps) {
  const [unsaved, setUnsaved] = useState(false);
  const blocker = useUnsavedChangesGuard(unsaved, 'block');
  return <ReviewUsageForm {...props} blocker={blocker} onUnsavedChange={setUnsaved} />;
}

function ReviewUsageForm({
  brandId,
  target,
  initialUsage,
  hint,
  onClose,
  onSaved,
  onSourceChanged,
  onUnsavedChange,
  blocker,
}: ReviewFormProps & { blocker?: Blocker }) {
  const client = useApiClient();
  const id = useId();
  const fields = useRef<HTMLFormElement>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const busyRequest = useRef(false);
  const [savedUsage, setSavedUsage] = useState(initialUsage);
  const [values, setValues] = useState(() => formValues(initialUsage));
  const [consentRefused, setConsentRefused] = useState(false);
  const [reloadedHint, setReloadedHint] = useState<boolean | null>();
  const aiPeoplePresent = consentRefused ? true : reloadedHint === undefined ? hint : reloadedHint;
  const peopleControl = useRef<HTMLSelectElement>(null);
  const [attempted, setAttempted] = useState(false);
  const [failure, setFailure] = useState('');
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState<'save' | 'reload' | null>(null);
  const [discard, setDiscard] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(formValues(savedUsage));
  const unsaved = dirty || busy !== null;
  useEffect(() => {
    onUnsavedChange?.(unsaved);
    return () => onUnsavedChange?.(false);
  }, [onUnsavedChange, unsaved]);
  const confirming = !busy && (discard || blocker?.state === 'blocked');
  const errors = validate(target.file.kind, values, aiPeoplePresent);
  const showPeople =
    target.file.kind === 'photo' ||
    savedUsage?.people_present != null ||
    savedUsage?.people_consent != null;
  const showConsent =
    values.presence !== false &&
    (aiPeoplePresent === true || values.presence === true || values.consent !== null);
  const showConsentBlock =
    consentRefused &&
    values.decision === 'use_in_posts' &&
    values.presence !== false &&
    values.consent !== 'yes';

  useEffect(() => {
    if (confirming) keepButton.current?.focus();
    else if (conflict && !busy) reloadButton.current?.focus();
    else if (consentRefused && !busy) peopleControl.current?.focus();
    else if (!busy) fields.current?.querySelector('select')?.focus({ preventScroll: true });
  }, [confirming, conflict, busy, consentRefused]);

  function requestClose() {
    if (busyRequest.current) return;
    if (confirming) {
      setDiscard(false);
      if (blocker?.state === 'blocked') blocker.reset();
    } else if (dirty) setDiscard(true);
    else onClose();
  }

  function update<K extends Field>(field: K, value: Values[K]) {
    setValues((previous) => ({ ...previous, [field]: value }));
  }

  function fieldProps(field: Field) {
    const invalid = Boolean(errors[field] && (attempted || values.decision === 'use_in_posts'));
    return {
      id: `${id}-${field}`,
      name: field,
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? `${id}-${field}-error` : undefined,
    };
  }

  function fieldError(field: Field) {
    return fieldProps(field)['aria-invalid'] ? (
      <p id={`${id}-${field}-error`} className={styles.fieldError} role="alert">
        {errors[field]}
      </p>
    ) : null;
  }

  async function reload() {
    if (busyRequest.current) return;
    busyRequest.current = true;
    setBusy('reload');
    setFailure('');
    try {
      const { file } = await getAsset(client, brandId, target.file.id);
      if (!isCurrent(target, file)) {
        onSourceChanged(file);
        return;
      }
      const { usage, ai_people_present } = await getSourceUsage(
        client,
        brandId,
        target.file.id,
        target.version,
      );
      setReloadedHint(ai_people_present);
      setConsentRefused(false);
      setSavedUsage(usage);
      setValues(formValues(usage));
      setAttempted(false);
      setConflict(false);
    } catch (error) {
      setFailure(error instanceof ApiRequestError ? error.message : 'Couldn’t reload the source.');
    } finally {
      busyRequest.current = false;
      setBusy(null);
    }
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRequest.current || conflict || showConsentBlock) return;
    setAttempted(true);
    const invalid = Object.keys(errors)[0];
    if (invalid || !values.decision) {
      const control = invalid ? fields.current?.elements.namedItem(invalid) : null;
      if (control instanceof HTMLElement) control.focus();
      return;
    }
    busyRequest.current = true;
    setBusy('save');
    setFailure('');
    try {
      const { file } = await getAsset(client, brandId, target.file.id);
      if (!isCurrent(target, file)) {
        setConflict(true);
        return;
      }
      const saved = await saveSourceUsage(client, brandId, file.id, target.version, {
        expected_revision: savedUsage?.revision ?? null,
        decision: values.decision,
        rights_confirmed: values.rights,
        people_present: values.presence,
        people_consent: values.consent,
        reuse: values.reuse.trim() || null,
        avoid: values.avoid.trim() || null,
      });
      await onSaved(saved);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        if (error.code === 'PEOPLE_CONSENT_REQUIRED') setConsentRefused(true);
        else setConflict(true);
      } else setFailure(error instanceof ApiRequestError ? error.message : 'Couldn’t save usage.');
    } finally {
      busyRequest.current = false;
      setBusy(null);
    }
  }

  return (
    <Dialog
      open
      title={confirming ? 'Discard unsaved changes?' : `Review usage: ${target.file.name}`}
      onClose={onClose}
      onDismissRequest={requestClose}
      dismissDisabled={busy !== null}
    >
      {confirming ? (
        <>
          <p>Your changes to this usage decision will be lost.</p>
          <div className={styles.actions}>
            <Button variant="primary" ref={keepButton} onClick={requestClose}>
              Keep editing
            </Button>
            <Button
              onClick={() => {
                if (blocker?.state === 'blocked') {
                  setDiscard(false);
                  onClose();
                  blocker.proceed();
                } else onClose();
              }}
            >
              Discard changes
            </Button>
          </div>
        </>
      ) : (
        <form ref={fields} noValidate onSubmit={(event) => void submit(event)}>
          <p className={styles.version}>
            This decision applies to current version {target.version}.
          </p>
          {target.file.kind === 'photo' ? (
            <PhotoProposal brandId={brandId} fileId={target.file.id} version={target.version} />
          ) : null}
          {conflict ? (
            <div className={styles.notice}>
              <p role="alert">
                The source or its usage decision changed. Reload the latest details to continue.
                Reloading replaces your unsaved edits.
              </p>
              <Button ref={reloadButton} disabled={busy !== null} onClick={() => void reload()}>
                {busy === 'reload' ? 'Reloading…' : 'Reload latest details'}
              </Button>
            </div>
          ) : null}
          <fieldset className={styles.fields} disabled={busy !== null || conflict}>
            <legend className="visually-hidden">Usage decision and guidance</legend>
            <div className={styles.columns}>
              <div className={styles.field}>
                <label htmlFor={`${id}-decision`}>Usage decision</label>
                <select
                  {...fieldProps('decision')}
                  required
                  value={values.decision}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (
                      value === 'use_in_posts' ||
                      value === 'reference_only' ||
                      value === 'do_not_use'
                    )
                      update('decision', value);
                  }}
                >
                  <option value="" disabled>
                    Choose how to use this file
                  </option>
                  {Object.entries(decisions).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {fieldError('decision')}
              </div>
              <div className={styles.field}>
                <label className={styles.checkbox}>
                  <input
                    {...fieldProps('rights')}
                    type="checkbox"
                    checked={values.rights}
                    onChange={(event) => {
                      update('rights', event.currentTarget.checked);
                    }}
                  />
                  Rights confirmed
                </label>
                {fieldError('rights')}
              </div>
            </div>
            {showPeople ? (
              <div className={styles.columns}>
                <div className={styles.field}>
                  <label htmlFor={`${id}-presence`}>Are people present?</label>
                  <select
                    {...fieldProps('presence')}
                    ref={peopleControl}
                    aria-invalid={showConsentBlock || fieldProps('presence')['aria-invalid']}
                    aria-describedby={
                      [
                        fieldProps('presence')['aria-describedby'],
                        aiPeoplePresent !== null ? `${id}-hint` : '',
                        showConsentBlock ? `${id}-consent-block` : '',
                      ]
                        .filter(Boolean)
                        .join(' ') || undefined
                    }
                    value={values.presence === null ? '' : values.presence ? 'yes' : 'no'}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      const presence = value === '' ? null : value === 'yes';
                      setValues((previous) => ({
                        ...previous,
                        presence,
                        consent: presence ? previous.consent : null,
                      }));
                    }}
                  >
                    <option value="">Not sure</option>
                    <option value="yes">Yes</option>
                    <option value="no">No people present</option>
                  </select>
                  {fieldError('presence')}
                </div>
                {showConsent ? (
                  <div className={styles.field}>
                    <label htmlFor={`${id}-consent`}>Do we have permission to show them?</label>
                    <select
                      {...fieldProps('consent')}
                      aria-invalid={showConsentBlock || fieldProps('consent')['aria-invalid']}
                      aria-describedby={
                        [
                          fieldProps('consent')['aria-describedby'],
                          aiPeoplePresent !== null ? `${id}-hint` : '',
                          showConsentBlock ? `${id}-consent-block` : '',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined
                      }
                      value={values.consent ?? ''}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        if (value === 'yes' || value === 'no' || value === 'unknown')
                          update('consent', value);
                      }}
                    >
                      <option value="" disabled>
                        Choose consent
                      </option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                      <option value="unknown">Don’t know</option>
                    </select>
                    {fieldError('consent')}
                  </div>
                ) : null}
              </div>
            ) : null}
            {aiPeoplePresent !== null ? (
              <p id={`${id}-hint`} className={styles.version}>
                {aiPeoplePresent
                  ? 'AI detected people in this photo. Check the photo before recording consent.'
                  : 'AI did not detect people in this photo. Check the photo before recording your decision.'}
              </p>
            ) : null}
            {showConsentBlock ? (
              <p id={`${id}-consent-block`} className={styles.fieldError} role="alert">
                Confirm consent or record that no people are present before using this photo in
                posts.
              </p>
            ) : null}
            {noteFields.map(([field, label]) => (
              <div key={field} className={styles.field}>
                <label htmlFor={`${id}-${field}`}>{label}</label>
                <textarea
                  {...fieldProps(field)}
                  value={values[field]}
                  onChange={(event) => {
                    update(field, event.currentTarget.value);
                  }}
                />
                {fieldError(field)}
              </div>
            ))}
          </fieldset>
          {failure ? (
            <p role="alert" className={styles.notice}>
              {failure}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button onClick={requestClose} disabled={busy !== null}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={busy !== null || conflict || showConsentBlock}
            >
              {busy === 'save' ? 'Saving…' : 'Save usage decision'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
