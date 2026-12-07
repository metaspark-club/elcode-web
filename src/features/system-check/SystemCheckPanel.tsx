import { useId, useState, type SubmitEvent } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { isFinished, useOperation, useStartEcho } from '../../api/operations';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import { describeOperation, type CheckStatus } from './describeOperation';
import styles from './SystemCheckPanel.module.css';

const scenarios = [
  ['success', 'Success'],
  ['permanent_failure', 'AI failure'],
  ['invalid_output', 'Invalid result'],
  ['fabricated_content', 'Made-up content'],
  ['transient_error', 'Temporary error (recovers)'],
  ['submit_timeout', 'Submit timeout (recovers)'],
  ['slow', 'Slow (runs until the deadline)'],
] as const;

export function SystemCheckPanel() {
  const headingId = useId();
  const messageId = useId();
  const scenarioId = useId();
  const client = useApiClient();
  const { id: brandId } = useCurrentBrand();
  const [operationId, setOperationId] = useState<string | null>(null);
  const start = useStartEcho(client, brandId);
  const operation = useOperation(client, brandId, operationId);
  // A failed first status read stops polling, so it must not keep a new run blocked. A failed
  // refresh keeps the last status and keeps polling (D-42).
  const checking =
    start.isPending ||
    (operationId !== null &&
      !operation.isLoadingError &&
      (!operation.data || !isFinished(operation.data)));
  let status: CheckStatus = {
    label: 'Queued',
    tone: 'neutral',
    detail: 'Waiting for the worker to pick it up.',
  };
  if (start.isPending) status = { label: 'Starting…', tone: 'neutral', detail: null };
  else if (start.isError)
    status = { label: "Couldn't start the check", tone: 'conflict', detail: start.error.message };
  else if (operation.isLoadingError)
    status = {
      label: "Couldn't check the status",
      tone: 'conflict',
      detail: operation.error.message,
    };
  else if (operation.data) status = describeOperation(operation.data);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking) return;
    const data = new FormData(event.currentTarget);
    const message = data.get('message');
    const scenario = scenarios.find(([value]) => value === data.get('scenario'))?.[0] ?? 'success';
    setOperationId(null);
    start.mutate(
      { message: typeof message === 'string' ? message : '', scenario },
      { onSuccess: setOperationId },
    );
  }

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2 id={headingId}>System check</h2>
      <p className={styles.description}>
        Send a test request through the API, worker and AI service, and see what comes back.
      </p>
      <form onSubmit={submit} className={styles.form}>
        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor={messageId}>Message</label>
            <input
              id={messageId}
              name="message"
              defaultValue="Hello from ELCODE"
              required
              maxLength={1000}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor={scenarioId}>Scenario</label>
            <select id={scenarioId} name="scenario" defaultValue="success">
              {scenarios.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Button type="submit" variant="primary" disabled={checking}>
          {checking ? 'Checking…' : 'Run check'}
        </Button>
      </form>
      {/* Always mounted, so screen readers announce the first status too. */}
      <div role="status" className={start.isIdle ? undefined : styles.result}>
        {!start.isIdle ? (
          <>
            <span className={styles.badge} data-tone={status.tone}>
              {status.label}
            </span>
            {status.detail ? <p>{status.detail}</p> : null}
            {operationId ? <p className={styles.operationId}>Operation {operationId}</p> : null}
          </>
        ) : null}
      </div>
      {operation.isRefetchError && !start.isPending ? (
        <RefreshNotice
          subject="the check status"
          error={operation.error}
          checking={operation.isFetching}
          polling={!isFinished(operation.data)}
          onRetry={() => void operation.refetch()}
        />
      ) : null}
      {operation.isLoadingError && !start.isPending && !start.isError ? (
        <Button
          variant="outline"
          className={styles.retry}
          onClick={() => {
            void operation.refetch();
          }}
        >
          Check again
        </Button>
      ) : null}
    </section>
  );
}
