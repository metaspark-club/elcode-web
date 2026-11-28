import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { todayIn } from '../settings/settings';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useFacts, useWriteFact, type Fact } from '../../api/facts';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { FactDialog, type FactAction } from './FactDialog';
import {
  countsAsPublicProof,
  dateStatus,
  factSourceLabel,
  factStatuses,
  factTypes,
  formatDate,
  formatAddedDate,
  hasRestrictedSource,
  optionValue,
  publicUses,
  supportFor,
  supportLevels,
} from './facts';
import styles from './FactsLedger.module.css';
import { RetireFactDialog } from './RetireFactDialog';

const staleMessage =
  'This fact changed since the ledger loaded. The ledger is now up to date: review it and try again.';
const staleRefreshFailed =
  'This fact changed since the ledger loaded, and the ledger couldn’t be refreshed. Try again.';

function LedgerRow({
  fact,
  today,
  open,
  retire,
  restore,
  restoring,
  restoreBusy,
}: {
  fact: Fact;
  today: string;
  open: (action: FactAction, trigger: HTMLButtonElement) => void;
  retire: (fact: Fact, trigger: HTMLButtonElement) => void;
  restore: (fact: Fact) => void;
  /** This row's fact is being restored. */
  restoring: boolean;
  /** A restore is in flight; only one runs at a time so each result is reported. */
  restoreBusy: boolean;
}) {
  const timeZone = useDisplayTimeZone();
  const validity = dateStatus(fact, today);
  const support = supportFor(fact.type, fact.support_level);
  const statementId = useId();
  return (
    <tr data-status={fact.status}>
      <th scope="row">
        <span id={statementId} className={styles.statement}>
          {fact.statement}
        </span>
        <span className={styles.detail}>{factTypes[fact.type]}</span>
        <span className={styles.detail}>{fact.id}</span>
      </th>
      <td>
        <span className={styles.badge} data-status={fact.status}>
          {factStatuses[fact.status]}
        </span>
        <span className={styles.detail}>{supportLevels[support]}</span>
        {fact.in_conflict ? (
          <span className={styles.badge} data-status="conflict">
            In conflict
          </span>
        ) : null}
        {fact.needs_recheck ? (
          <span className={styles.badge} data-status="date">
            Needs re-check
          </span>
        ) : null}
      </td>
      <td>
        {publicUses[fact.public_use]}
        {fact.public_use === 'conditional' && fact.condition ? (
          <span className={styles.detail}>{fact.condition}</span>
        ) : null}
      </td>
      <td>
        {fact.source === 'user_statement' ? (
          'User statement'
        ) : (
          <>
            Extracted evidence
            <span className={styles.detail}>{factSourceLabel(fact.source)}</span>
            <span className={styles.detail}>
              <q>{fact.source.quote}</q>
            </span>
            {hasRestrictedSource(fact) ? (
              <span className={styles.badge} data-status="date">
                Source restricted
              </span>
            ) : null}
          </>
        )}
        <span className={styles.detail}>
          Added <time dateTime={fact.created_at}>{formatAddedDate(fact.created_at, timeZone)}</time>
        </span>
        {fact.valid_from ? (
          <span className={styles.detail}>
            From <time dateTime={fact.valid_from}>{formatDate(fact.valid_from)}</time>
          </span>
        ) : null}
        {fact.valid_to ? (
          <span className={styles.detail}>
            Until <time dateTime={fact.valid_to}>{formatDate(fact.valid_to)}</time>
          </span>
        ) : null}
        {validity ? (
          <span className={styles.badge} data-status="date">
            {validity}
          </span>
        ) : null}
      </td>
      <td>
        <div className={styles.rowActions}>
          {fact.status === 'retired' ? null : (
            <Button
              aria-describedby={statementId}
              onClick={(event) => {
                open({ kind: 'edit', fact }, event.currentTarget);
              }}
            >
              Edit
            </Button>
          )}
          {fact.status === 'unconfirmed' || (fact.status === 'confirmed' && fact.needs_recheck) ? (
            <Button
              variant="primary"
              aria-describedby={statementId}
              onClick={(event) => {
                open({ kind: 'confirm', fact }, event.currentTarget);
              }}
            >
              {fact.needs_recheck ? 'Re-confirm' : 'Confirm'}
            </Button>
          ) : null}
          {fact.status === 'retired' ? (
            <Button
              aria-describedby={statementId}
              disabled={restoreBusy}
              onClick={() => {
                restore(fact);
              }}
            >
              {restoring ? 'Restoring…' : 'Restore'}
            </Button>
          ) : (
            <Button
              variant="quiet"
              aria-describedby={statementId}
              onClick={(event) => {
                retire(fact, event.currentTarget);
              }}
            >
              Retire
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

export function FactsLedger({ brandId }: { brandId: string }) {
  const client = useApiClient();
  const facts = useFacts(client, brandId);
  const [status, setStatus] = useState<Fact['status'] | ''>('');
  const [action, setAction] = useState<FactAction | null>(null);
  const [retiring, setRetiring] = useState<Fact | null>(null);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const restoration = useWriteFact(client, brandId);
  const restoringId =
    restoration.isPending && restoration.variables.kind === 'restore'
      ? restoration.variables.fact.id
      : null;
  const ledger = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const problemMessage = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const timeZone = useDisplayTimeZone();
  const today = todayIn(timeZone);
  const visible = status ? facts.data?.filter((fact) => fact.status === status) : facts.data;
  const publicCount = facts.data?.filter((fact) => countsAsPublicProof(fact, today)).length ?? 0;

  useLayoutEffect(() => {
    if (action || retiring) return;
    if (problem) {
      // Bring a failed retire or restore into view, wherever the row was.
      returnFocus.current = null;
      problemMessage.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current.focus({ preventScroll: true });
      returnFocus.current = null;
    }
  }, [action, retiring, notice, problem]);

  function open(next: FactAction, trigger: HTMLButtonElement) {
    returnFocus.current = trigger;
    setNotice('');
    setProblem('');
    setAction(next);
  }

  function saved(message: string) {
    returnFocus.current =
      ledger.current?.closest('main')?.querySelector('h1') ?? returnFocus.current;
    setNotice(message);
    setProblem('');
    setAction(null);
    setRetiring(null);
  }

  async function stale() {
    setNotice('');
    setRetiring(null);
    const refreshed = await facts.refetch();
    setProblem(refreshed.isError ? staleRefreshFailed : staleMessage);
  }

  function retire(fact: Fact, trigger: HTMLButtonElement) {
    returnFocus.current = trigger;
    setNotice('');
    setProblem('');
    setRetiring(fact);
  }

  function restore(fact: Fact) {
    setNotice('');
    setProblem('');
    restoration.mutate(
      { kind: 'restore', fact },
      {
        onSuccess: () => {
          saved('Fact restored. It stays unconfirmed until you confirm it again.');
        },
        onError: (error) => {
          if (error.status === 409) void stale();
          else setProblem(`Couldn’t restore this fact. ${error.message}`);
        },
      },
    );
  }

  return (
    <section ref={ledger} aria-labelledby={`${id}-title`} className={styles.ledger}>
      <header className={styles.header}>
        <div>
          <h2 id={`${id}-title`}>Facts &amp; permissions</h2>
          <p>Review what can be claimed in public and which facts need to stay internal.</p>
        </div>
        <Button
          variant="primary"
          onClick={(event) => {
            open({ kind: 'add' }, event.currentTarget);
          }}
        >
          Add fact
        </Button>
      </header>
      <div className={styles.controls}>
        <div className={styles.filter}>
          <label htmlFor={`${id}-status`}>Filter by status</label>
          <select
            id={`${id}-status`}
            value={status}
            disabled={!facts.data?.length}
            onChange={(event) => {
              const value = event.currentTarget.value;
              if (value === '' || optionValue(factStatuses, value)) setStatus(value);
            }}
          >
            <option value="">All statuses</option>
            {Object.entries(factStatuses).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {facts.data ? (
          <div className={styles.count}>
            <p>
              <strong>{publicCount}</strong>{' '}
              {publicCount === 1 ? 'publicly usable fact' : 'publicly usable facts'}
            </p>
            <p className={styles.detail}>
              Counts confirmed facts with eligible sources, valid dates, unconditional public use
              and factual support.
            </p>
          </div>
        ) : null}
      </div>
      <p role="status" className={notice ? styles.loading : 'visually-hidden'}>
        {notice}
      </p>
      {problem ? (
        <p ref={problemMessage} role="alert" tabIndex={-1} className={styles.error}>
          {problem}
        </p>
      ) : null}
      {facts.isPending ? (
        <p className={styles.loading} role="status">
          Loading facts…
        </p>
      ) : null}
      {facts.isError ? (
        <div className={styles.error}>
          <p role="alert">
            {facts.data ? 'Couldn’t refresh facts.' : 'Couldn’t load facts.'} {facts.error.message}
          </p>
          <Button
            disabled={facts.isFetching}
            onClick={() => {
              void facts.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {visible?.length ? (
        <>
          <p className={styles.scrollHint}>Scroll sideways for permissions and review actions.</p>
          <div className={styles.scroll} role="region" aria-label="Facts ledger" tabIndex={0}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Fact / statement</th>
                  <th scope="col">Status / support</th>
                  <th scope="col">Public use</th>
                  <th scope="col">Source / validity</th>
                  <th scope="col">Review</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((fact) => (
                  <LedgerRow
                    key={fact.id}
                    fact={fact}
                    today={today}
                    open={open}
                    retire={retire}
                    restore={restore}
                    restoring={restoringId === fact.id}
                    restoreBusy={restoration.isPending}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : visible ? (
        <div className={styles.empty}>
          {status && facts.data?.length ? (
            <EmptyState
              title="No matching facts"
              headingLevel={3}
              action={
                <Button
                  onClick={() => {
                    setStatus('');
                  }}
                >
                  Clear filter
                </Button>
              }
            >
              Choose another status to see more facts.
            </EmptyState>
          ) : (
            <EmptyState title="No facts yet" headingLevel={3}>
              Add a statement the team can review for public use.
            </EmptyState>
          )}
        </div>
      ) : null}
      {retiring ? (
        <RetireFactDialog
          brandId={brandId}
          fact={retiring}
          onClose={() => {
            setRetiring(null);
          }}
          onRetired={() => {
            saved('Fact retired.');
          }}
          onStale={() => {
            void stale();
          }}
        />
      ) : null}
      {action ? (
        <FactDialog
          brandId={brandId}
          initialAction={action}
          onClose={() => {
            setAction(null);
          }}
          onSaved={saved}
          reloadFact={async (id) =>
            (await facts.refetch({ throwOnError: true })).data?.find((fact) => fact.id === id)
          }
        />
      ) : null}
    </section>
  );
}
