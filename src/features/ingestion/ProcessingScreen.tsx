import { useId, useRef, useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import {
  isProcessing,
  useChangeProcessing,
  useProcessing,
  type ProcessingFile,
} from '../../api/ingestion';
import { evidencePath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import buttonStyles from '../../components/Button/Button.module.css';
import { Dialog } from '../../components/Dialog/Dialog';
import { useFocusAfterClose } from '../../components/Dialog/useFocusAfterClose';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import formStyles from '../facts/FactDialog.module.css';
import styles from './Ingestion.module.css';

const stateLabels = {
  stored: 'Stored',
  analysing: 'Analysing',
  ready_for_review: 'Ready for review',
  needs_english_text: 'Needs English text',
  needs_replacement_text: 'Needs replacement text',
  failed: 'Failed',
} satisfies Record<ProcessingFile['state'], string>;

const stepLabels = {
  parse_document: 'Read the document',
  screen_passages: 'Screen passages',
  classify_source: 'Classify the source',
  extract_evidence: 'Extract evidence',
  describe_photo: 'Describe the photo',
} satisfies Record<NonNullable<ProcessingFile['step']>, string>;

const stateReasons = {
  stored: 'The original is saved.',
  analysing: 'Analysis is in progress.',
  ready_for_review: 'Analysis is complete. You can review the findings.',
  needs_english_text: 'Paste an English version of the text to continue.',
  needs_replacement_text: 'Readable text is needed to continue.',
  failed: 'Processing could not be completed. Try again.',
} satisfies Record<ProcessingFile['state'], string>;

function PasteTextDialog({
  file,
  brandId,
  reload,
  onClose,
  onSaved,
}: {
  file: ProcessingFile;
  brandId: string;
  reload: () => Promise<void>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useChangeProcessing(useApiClient(), brandId);
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  const conflict = mutation.error?.status === 409;
  const busy = mutation.isPending || reloading;
  const english = file.state === 'needs_english_text';

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict) return;
    const text = value.trim();
    if (
      !text ||
      text.includes('\u0000') ||
      /[\uD800-\uDFFF]/u.test(text) ||
      text.length > 100_000
    ) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    mutation.mutate({ kind: 'paste', file, text }, { onSuccess: onSaved });
  }

  async function reloadProcessing() {
    setReloading(true);
    setReloadFailed(false);
    try {
      await reload();
      onClose();
    } catch {
      setReloadFailed(true);
    } finally {
      setReloading(false);
    }
  }

  return (
    <Dialog
      open
      title={english ? 'Paste English text' : 'Paste replacement text'}
      onClose={onClose}
      dismissDisabled={busy}
    >
      <form onSubmit={submit} noValidate>
        <fieldset className={formStyles.fields} disabled={busy}>
          <legend className="visually-hidden">Text for processing</legend>
          <p className={styles.breakText}>
            <strong>{file.file_name}</strong> · Version {file.revision}
          </p>
          <p className={formStyles.hint}>
            Processing uses the text you paste. The original file stays in the library.
          </p>
          <div className={formStyles.field}>
            <label htmlFor={id}>{english ? 'English text' : 'Replacement text'}</label>
            <textarea
              id={id}
              ref={input}
              required
              maxLength={100_000}
              rows={7}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${id}-error` : undefined}
              value={value}
              onChange={(event) => {
                setValue(event.currentTarget.value);
                setInvalid(false);
              }}
            />
            {invalid ? (
              <p id={`${id}-error`} role="alert" className={formStyles.fieldError}>
                Enter readable text, up to 100,000 characters.
              </p>
            ) : null}
          </div>
        </fieldset>
        {conflict ? (
          <div className={formStyles.notice}>
            <p role="alert">This file changed. Reload processing to see the latest version.</p>
            <Button disabled={busy} onClick={() => void reloadProcessing()}>
              {reloading ? 'Reloading…' : 'Reload processing'}
            </Button>
            {reloadFailed ? <p role="alert">Couldn’t reload processing. Try again.</p> : null}
          </div>
        ) : mutation.error ? (
          <p className={formStyles.notice} role="alert">
            {mutation.error.message}
          </p>
        ) : null}
        <div className={formStyles.actions}>
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || conflict}>
            {mutation.isPending ? 'Saving…' : 'Save and analyse'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ProcessingScreen({
  brandId,
  brandSlug,
  fileId,
  library,
}: {
  brandId: string;
  brandSlug: string;
  fileId: string;
  library: string;
}) {
  const client = useApiClient();
  const processing = useProcessing(client, brandId);
  const retry = useChangeProcessing(client, brandId);
  const rows = processing.data?.filter((file) => !fileId || file.file_id === fileId);
  const active = rows?.filter(isProcessing).length ?? 0;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const pasteTrigger = useRef<HTMLButtonElement>(null);
  const [paste, setPaste] = useState<ProcessingFile>();
  const focusAfterClose = useFocusAfterClose(paste !== undefined);
  const [notice, setNotice] = useState('');
  const conflict = retry.error?.status === 409;

  async function reload() {
    await processing.refetch({ throwOnError: true });
    retry.reset();
  }

  function closePaste() {
    setPaste(undefined);
    focusAfterClose(() => {
      const trigger = pasteTrigger.current;
      return trigger?.isConnected ? trigger : heading.current;
    });
  }

  return (
    <section className={styles.panel} aria-labelledby={id}>
      <header className={styles.header}>
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>
            File processing
          </h2>
          <p>Follow the analysis of the latest stored version of each active file.</p>
        </div>
        {rows?.length ? (
          <span className={styles.count}>
            {rows.length} {rows.length === 1 ? 'file' : 'files'}
            {active ? ` · ${String(active)} in progress` : ''}
          </span>
        ) : null}
      </header>
      {processing.isPending ? (
        <p role="status" className={styles.message}>
          Loading processing…
        </p>
      ) : null}
      {processing.isRefetchError ? (
        <RefreshNotice
          subject="the processing status"
          error={processing.error}
          checking={processing.isFetching}
          polling={processing.data.some(isProcessing)}
          onRetry={() => void processing.refetch()}
        />
      ) : null}
      {processing.isLoadingError || retry.error ? (
        <div className={styles.error}>
          <p role="alert">
            {conflict
              ? 'This file’s processing state changed. Reload processing to see the latest state.'
              : (retry.error?.message ?? 'Couldn’t load processing. Try again.')}
          </p>
          {conflict || processing.isLoadingError ? (
            <Button
              disabled={processing.isFetching}
              onClick={() => void reload().catch(() => undefined)}
            >
              Reload processing
            </Button>
          ) : null}
        </div>
      ) : null}
      {rows?.length ? (
        <ul className={styles.list}>
          {rows.map((file) => {
            const canPaste =
              file.state === 'needs_english_text' || file.state === 'needs_replacement_text';
            const reason =
              file.error_reason ||
              (file.state === 'stored' && file.step
                ? 'Waiting to start analysis.'
                : stateReasons[file.state]);
            return (
              <li key={file.file_id} className={styles.processingRow}>
                <div>
                  <h3>{file.file_name}</h3>
                  <p className={styles.meta}>Version {file.revision}</p>
                </div>
                <div className={styles.details}>
                  <span className={styles.badge} data-status={file.state}>
                    {stateLabels[file.state]}
                  </span>
                  {file.step ? <p className={styles.step}>{stepLabels[file.step]}</p> : null}
                  <p className={styles.meta}>{reason}</p>
                </div>
                <div className={styles.actions}>
                  {file.state === 'ready_for_review' ? (
                    <Link
                      className={[buttonStyles.button, buttonStyles.outline].join(' ')}
                      to={evidencePath(brandSlug, file.file_id, file.revision)}
                    >
                      Review evidence
                    </Link>
                  ) : null}
                  {canPaste ? (
                    <Button
                      onClick={(event) => {
                        pasteTrigger.current = event.currentTarget;
                        setNotice('');
                        setPaste(file);
                      }}
                    >
                      Paste text
                    </Button>
                  ) : null}
                  {file.state === 'failed' ? (
                    <Button
                      disabled={retry.isPending || conflict}
                      onClick={() => {
                        setNotice('');
                        retry.mutate(
                          { kind: 'retry', file },
                          {
                            onSuccess: () => {
                              setNotice('Processing restarted.');
                              heading.current?.focus({ preventScroll: true });
                            },
                          },
                        );
                      }}
                    >
                      {retry.isPending && retry.variables.file.file_id === file.file_id
                        ? 'Retrying…'
                        : 'Retry'}
                    </Button>
                  ) : null}
                  <Link
                    to={{
                      pathname: library,
                      search: new URLSearchParams({ asset: file.file_id }).toString(),
                    }}
                  >
                    Open file in library
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      ) : rows ? (
        <div className={styles.empty}>
          <EmptyState
            title={fileId ? 'No processing for this file' : 'No files to process'}
            headingLevel={3}
          >
            {fileId
              ? 'Processing is listed for active files with a stored version.'
              : 'Add a file or note in the Asset library to get started.'}
          </EmptyState>
        </div>
      ) : null}
      <p className={notice ? styles.message : 'visually-hidden'} role="status">
        {notice}
      </p>
      {paste ? (
        <PasteTextDialog
          file={paste}
          brandId={brandId}
          reload={reload}
          onClose={closePaste}
          onSaved={() => {
            setNotice('Text saved for processing.');
            closePaste();
          }}
        />
      ) : null}
    </section>
  );
}
