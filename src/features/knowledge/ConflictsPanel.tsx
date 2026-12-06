import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useConflicts, useDecideConflict, type FactConflict } from '../../api/knowledge';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { useFocusAfterClose } from '../../components/Dialog/useFocusAfterClose';
import { KnowledgeCheck } from './KnowledgeCheck';
import styles from './Knowledge.module.css';

const statusLabels = { open: 'Open', resolved: 'Resolved', dismissed: 'Dismissed' } as const;
type Decision = 'one' | 'multiple' | 'dismiss';

function ConflictDecision({
  brandId,
  conflict,
  mode,
  onClose,
  onDone,
  onReload,
}: {
  brandId: string;
  conflict: FactConflict;
  mode: Decision;
  onClose: () => void;
  onDone: (message: string) => void;
  onReload: () => Promise<void>;
}) {
  const mutation = useDecideConflict(useApiClient(), brandId);
  const [one, setOne] = useState('');
  const [multiple, setMultiple] = useState(() => conflict.statements.map(({ id }) => id));
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState('');
  const [reloadError, setReloadError] = useState('');
  const [reloading, setReloading] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const stale = mutation.error?.status === 409;
  const busy = mutation.isPending || reloading;
  useEffect(() => {
    if (stale) reloadButton.current?.focus();
  }, [stale]);
  const keepMultiple =
    conflict.statements.length === 2 ? 'Keep both with a note' : 'Keep multiple with a note';
  const title =
    mode === 'one' ? 'Keep one statement' : mode === 'multiple' ? keepMultiple : 'Dismiss conflict';

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || stale) return;
    const kept_statement_ids = mode === 'one' ? [one] : multiple;
    const message =
      mode === 'one' && !one
        ? 'Choose the statement to keep.'
        : mode === 'multiple' && multiple.length < 2
          ? 'Choose at least two statements to keep.'
          : mode === 'multiple' &&
              (!note.trim() || note.includes('\0') || /[\uD800-\uDFFF]/u.test(note))
            ? 'Enter a note explaining why these statements should be kept.'
            : '';
    setInvalid(message);
    if (message) {
      form.current
        ?.querySelector<HTMLElement>(message.startsWith('Enter') ? 'textarea' : 'input')
        ?.focus();
      return;
    }
    mutation.mutate(
      {
        conflict,
        resolution:
          mode === 'dismiss'
            ? undefined
            : {
                kept_statement_ids,
                ...(mode === 'multiple' ? { note: note.trim() } : {}),
              },
      },
      {
        onSuccess: () => {
          onDone(mode === 'dismiss' ? 'Conflict dismissed.' : 'Conflict resolved.');
        },
      },
    );
  }

  async function reload() {
    setReloading(true);
    setReloadError('');
    try {
      await onReload();
    } catch (error) {
      setReloadError(error instanceof Error ? error.message : 'Try again.');
    } finally {
      setReloading(false);
    }
  }

  return (
    <Dialog open title={title} onClose={onClose} dismissDisabled={busy}>
      <form ref={form} className={styles.form} onSubmit={submit} noValidate>
        <p>{conflict.topic}</p>
        {mode === 'dismiss' ? (
          <p>Close this conflict without choosing statements to keep.</p>
        ) : (
          <fieldset
            className={styles.choices}
            disabled={busy || stale}
            aria-describedby={invalid.startsWith('Choose') ? `${id}-error` : undefined}
          >
            <legend>{mode === 'one' ? 'Statement to keep' : 'Statements to keep'}</legend>
            {conflict.statements.map((statement) => (
              <label key={statement.id} className={styles.choice}>
                <input
                  type={mode === 'one' ? 'radio' : 'checkbox'}
                  name={`${id}-statement`}
                  checked={mode === 'one' ? one === statement.id : multiple.includes(statement.id)}
                  onChange={(event) => {
                    setInvalid('');
                    if (mode === 'one') setOne(statement.id);
                    else {
                      const checked = event.currentTarget.checked;
                      setMultiple((previous) =>
                        checked
                          ? [...previous, statement.id]
                          : previous.filter((value) => value !== statement.id),
                      );
                    }
                  }}
                />
                <span>
                  {statement.text}
                  <span className={styles.meta}>{statement.source}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {mode === 'multiple' ? (
          <div className={styles.field}>
            <label htmlFor={`${id}-note`}>Resolution note</label>
            <textarea
              id={`${id}-note`}
              required
              value={note}
              disabled={busy || stale}
              aria-invalid={invalid.startsWith('Enter') || undefined}
              aria-describedby={invalid.startsWith('Enter') ? `${id}-error` : undefined}
              onChange={(event) => {
                setNote(event.currentTarget.value);
                setInvalid('');
              }}
            />
          </div>
        ) : null}
        {invalid ? (
          <p id={`${id}-error`} role="alert" className={styles.error}>
            {invalid}
          </p>
        ) : null}
        {mutation.error ? (
          <div className={styles.error}>
            <p role="alert">
              {stale
                ? 'This conflict changed while you were reviewing it. Reload it to see the latest decision.'
                : mutation.error.message}
            </p>
            {stale ? (
              <Button ref={reloadButton} disabled={busy} onClick={() => void reload()}>
                Reload conflicts
              </Button>
            ) : null}
            {reloadError ? <p role="alert">Couldn’t reload conflicts. {reloadError}</p> : null}
          </div>
        ) : null}
        <div className={styles.actions}>
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || stale}>
            {busy ? 'Working…' : mode === 'dismiss' ? 'Dismiss conflict' : 'Save resolution'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ConflictsPanel({ brandId }: { brandId: string }) {
  const query = useConflicts(useApiClient(), brandId);
  const [decision, setDecision] = useState<{ conflict: FactConflict; mode: Decision } | null>(null);
  const [notice, setNotice] = useState('');
  const focusAfterClose = useFocusAfterClose(decision !== null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const items = query.data
    ?.slice()
    .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'));

  function close(message?: string) {
    setDecision(null);
    if (message) setNotice(message);
    focusAfterClose(() =>
      message || !trigger.current?.isConnected ? heading.current : trigger.current,
    );
  }

  return (
    <section aria-labelledby={id} className={styles.panel}>
      <header className={styles.header}>
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>
            Conflicts
          </h2>
          <p>Review statements that may contradict each other across your brand’s sources.</p>
        </div>
        <KnowledgeCheck brandId={brandId} kind="conflicts" />
      </header>
      <p role="status" className={notice ? styles.message : 'visually-hidden'}>
        {notice}
      </p>
      {query.isPending ? (
        <p role="status" className={styles.message}>
          Loading conflicts…
        </p>
      ) : null}
      {query.isError ? (
        <div className={styles.message}>
          <p role="alert" className={styles.error}>
            Couldn’t load conflicts. {query.error.message}
          </p>
          <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}
      {items && !items.some((item) => item.status === 'open') ? (
        <p className={styles.message}>
          No open conflicts. Use Check for conflicts to look for disagreements in related
          statements.
        </p>
      ) : null}
      {items?.length ? (
        <ul className={styles.list}>
          {items.map((conflict) => (
            <li key={conflict.id} className={styles.row}>
              <span className={styles.badge} data-status={conflict.status}>
                {statusLabels[conflict.status]}
              </span>
              <h3 id={`conflict-${conflict.id}`}>{conflict.topic}</h3>
              <p>{conflict.explanation}</p>
              <ul className={styles.statements}>
                {conflict.statements.map((statement) => (
                  <li key={statement.id} className={styles.statement}>
                    {statement.text}
                    <span className={styles.meta}>
                      {statement.source}
                      {statement.date ? (
                        <>
                          {' '}
                          · <time dateTime={statement.date}>{statement.date}</time>
                        </>
                      ) : null}
                    </span>
                    {conflict.resolution?.kept_statement_ids.includes(statement.id) ? (
                      <strong className={styles.meta}>Kept</strong>
                    ) : null}
                  </li>
                ))}
              </ul>
              {conflict.resolution?.note ? <p>{conflict.resolution.note}</p> : null}
              {conflict.status === 'open' ? (
                <div className={styles.actions}>
                  {(
                    [
                      ['one', 'Keep one'],
                      [
                        'multiple',
                        conflict.statements.length === 2
                          ? 'Keep both with a note'
                          : 'Keep multiple with a note',
                      ],
                      ['dismiss', 'Dismiss'],
                    ] as const
                  ).map(([mode, label]) => (
                    <Button
                      key={mode}
                      aria-describedby={`conflict-${conflict.id}`}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        setNotice('');
                        setDecision({ conflict, mode });
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {decision ? (
        <ConflictDecision
          brandId={brandId}
          {...decision}
          onClose={() => {
            close();
          }}
          onDone={close}
          onReload={async () => {
            await query.refetch({ throwOnError: true });
            close('Conflicts refreshed. Review the latest version.');
          }}
        />
      ) : null}
    </section>
  );
}
