import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useAsset, type SourceFile } from '../../api/assets';
import {
  useEvidence,
  useSourcePassages,
  type EvidenceItem,
  type EvidenceStatus,
} from '../../api/ingestion';
import { Button } from '../../components/Button/Button';
import { useFocusAfterClose } from '../../components/Dialog/useFocusAfterClose';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { factTypes, optionValue, supportLevels } from '../facts/facts';
import { EvidenceDialog, type ReviewAction } from './EvidenceDialog';
import styles from './Ingestion.module.css';

const statuses = {
  proposed: 'Proposed',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
} satisfies Record<EvidenceStatus, string>;

const types = {
  ...factTypes,
  quotation: 'Quotation',
  slogan: 'Slogan',
} satisfies Record<EvidenceItem['type'], string>;

const sensitivity = {
  public: 'Public',
  internal: 'Internal',
  unknown: 'Unknown',
} satisfies Record<EvidenceItem['sensitivity'], string>;

const confidenceFormat = new Intl.NumberFormat('en', { style: 'percent' });

function describeSource(item: EvidenceItem, file?: SourceFile) {
  const { page, page_end: pageEnd, heading_path: headings } = item.location;
  const location =
    page === null
      ? null
      : pageEnd && pageEnd !== page
        ? `Pages ${String(page)}–${String(pageEnd)}`
        : `Page ${String(page)}`;
  return [
    file?.name ?? 'Source file',
    `Version ${String(item.source_revision)}`,
    location,
    headings.join(' / '),
    `Passage P${String(item.passage)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function Passage({ brandId, item }: { brandId: string; item: EvidenceItem }) {
  const passages = useSourcePassages(useApiClient(), brandId, item);
  const passage = passages.data?.find(({ id }) => id === item.passage_id);
  if (passages.isPending) return <p role="status">Loading passage…</p>;
  if (passages.isError) {
    return (
      <div className={styles.actions}>
        <p role="alert">Couldn’t load the source passage.</p>
        <Button disabled={passages.isFetching} onClick={() => void passages.refetch()}>
          Retry passage
        </Button>
      </div>
    );
  }
  return passage ? (
    <p className={styles.passage}>{passage.text}</p>
  ) : (
    <p className={styles.meta}>The full passage is unavailable for this finding.</p>
  );
}

function EvidenceRow({
  brandId,
  item,
  file,
  library,
  historical,
  archived,
  onReview,
}: {
  brandId: string;
  item: EvidenceItem;
  file: SourceFile | undefined;
  library: string;
  historical: boolean;
  archived: boolean;
  onReview: (action: ReviewAction, item: EvidenceItem, trigger: HTMLButtonElement) => void;
}) {
  const id = useId();
  const archivedNote = `${id}-archived`;
  const actionDescription = archived ? `${id} ${archivedNote}` : id;
  const [showPassage, setShowPassage] = useState(false);
  const factType = optionValue(factTypes, item.type);
  const libraryParams = new URLSearchParams({ asset: item.file_id });
  if (archived) libraryParams.set('collection', 'archived');
  return (
    <li className={styles.evidenceRow}>
      <div className={styles.finding}>
        <span className={styles.badge} data-status={item.status}>
          {statuses[item.status]}
        </span>
        {archived ? <span className={styles.badge}>Archived source</span> : null}
        <h3 id={id}>{item.statement}</h3>
        <figure className={styles.quote}>
          <blockquote>{item.quote}</blockquote>
          <figcaption className={styles.meta}>{describeSource(item, file)}</figcaption>
        </figure>
        <p className={styles.meta}>
          {types[item.type]} · {supportLevels[item.support_level]} support · Sensitivity:{' '}
          {sensitivity[item.sensitivity]}
          {' · '}AI confidence: {confidenceFormat.format(item.confidence)}
        </p>
        {!factType && item.status === 'proposed' ? (
          <p className={styles.meta}>
            Quotations and slogans can be reviewed here as source material.
          </p>
        ) : null}
        <details
          className={styles.sourcePassage}
          onToggle={(event) => {
            setShowPassage(event.currentTarget.open);
          }}
        >
          <summary>View source passage</summary>
          {showPassage ? <Passage brandId={brandId} item={item} /> : null}
        </details>
      </div>
      <div className={styles.actions}>
        {(!historical || archived) && item.status === 'proposed' ? (
          <>
            {factType ? (
              <>
                <Button
                  aria-describedby={actionDescription}
                  disabled={archived}
                  variant="primary"
                  onClick={(event) => {
                    onReview('confirm', item, event.currentTarget);
                  }}
                >
                  Confirm
                </Button>
                <Button
                  aria-describedby={actionDescription}
                  disabled={archived}
                  onClick={(event) => {
                    onReview('correct', item, event.currentTarget);
                  }}
                >
                  Correct
                </Button>
              </>
            ) : null}
            {archived ? null : (
              <Button
                aria-describedby={id}
                onClick={(event) => {
                  onReview('reject', item, event.currentTarget);
                }}
              >
                Reject
              </Button>
            )}
          </>
        ) : null}
        {!historical && !archived && item.status === 'rejected' ? (
          <Button
            aria-describedby={id}
            onClick={(event) => {
              onReview('reopen', item, event.currentTarget);
            }}
          >
            Reopen
          </Button>
        ) : null}
        {archived ? (
          <p id={archivedNote} className={styles.meta}>
            Evidence from archived sources is read-only.
          </p>
        ) : null}
        <Link aria-describedby={id} to={{ pathname: library, search: libraryParams.toString() }}>
          Open file in library
        </Link>
      </div>
    </li>
  );
}

export function EvidenceReview({
  brandId,
  fileId,
  version,
  files,
  library,
}: {
  brandId: string;
  fileId: string;
  version: string | null;
  files: SourceFile[];
  library: string;
}) {
  const client = useApiClient();
  const { hash } = useLocation();
  const versionNumber = Number(version);
  const pinned = Boolean(fileId && version !== null);
  const validVersion =
    Number.isSafeInteger(versionNumber) && versionNumber > 0 && String(versionNumber) === version;
  const [archivedDuringReview, setArchivedDuringReview] = useState<string[]>([]);
  const selected = useAsset(client, brandId, fileId, pinned && validVersion);
  const source = selected.data?.file ?? files.find(({ id }) => id === fileId);
  const latest = pinned ? selected.data?.file.current_revision : source?.current_revision;
  const archiveHistory = source?.archived === true || archivedDuringReview.includes(fileId);
  const historicalVersion =
    pinned && validVersion && latest !== undefined && latest !== versionNumber
      ? versionNumber
      : null;
  const ready = !pinned || (validVersion && latest !== undefined);
  const sources = new Map(files.map((file) => [file.id, file]));
  if (selected.data) sources.set(fileId, selected.data.file);

  const [filter, setFilter] = useState<EvidenceStatus>();
  const status = filter ?? (historicalVersion === null ? 'proposed' : 'confirmed');
  const evidence = useEvidence(
    client,
    brandId,
    fileId,
    archiveHistory
      ? { status: 'archived', version: pinned ? versionNumber : (latest ?? null) }
      : { status, version: historicalVersion },
    ready,
  );
  const [decision, setDecision] = useState<{ action: ReviewAction; item: EvidenceItem }>();
  const focusAfterClose = useFocusAfterClose(decision !== undefined);
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const rows = evidence.data?.pages
    .flatMap((page) => page.items)
    .filter(
      (item) =>
        (!pinned || item.source_revision === versionNumber) &&
        (archiveHistory || status !== 'proposed' || !isArchived(item)),
    );

  function isArchived(item: EvidenceItem) {
    return (
      item.archived ||
      sources.get(item.file_id)?.archived === true ||
      archivedDuringReview.includes(item.file_id)
    );
  }

  useEffect(() => {
    if (hash === '#evidence-review' && ready) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [hash, ready]);

  function close(restoreTrigger = true) {
    setDecision(undefined);
    focusAfterClose(() => {
      const target = trigger.current;
      return restoreTrigger && target?.isConnected ? target : heading.current;
    });
  }

  async function reloadDecision() {
    if (!decision) return;
    if (pinned) {
      const latestSource = await selected.refetch({ throwOnError: true });
      if (latestSource.data?.file.current_revision !== versionNumber) {
        setNotice(
          'This file has a newer version. Choose Open current version to review its findings.',
        );
        close(false);
        return;
      }
    }
    const { data } = await evidence.refetch({ throwOnError: true });
    const updated = data?.pages
      .flatMap((page) => page.items)
      .find(({ id }) => id === decision.item.id);
    if (updated && updated.revision !== decision.item.revision) {
      setDecision({ ...decision, item: updated });
      return;
    }
    setNotice(
      updated
        ? 'Evidence reloaded. Open the finding again to review it.'
        : 'This finding is no longer in this review list.',
    );
    close(Boolean(updated));
  }

  return (
    <section id="evidence-review" className={styles.panel} aria-labelledby={id}>
      <header className={styles.header}>
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>
            Evidence review
          </h2>
          <p>Check findings against their source before adding them to Facts &amp; permissions.</p>
        </div>
      </header>
      {archiveHistory ? (
        <div className={styles.filters}>
          <p>Archived source history</p>
        </div>
      ) : (
        <div className={styles.filters}>
          <label className={styles.filter}>
            Evidence status
            <select
              value={status}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (optionValue(statuses, value)) setFilter(value);
                setNotice('');
              }}
            >
              {Object.entries(statuses).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {historicalVersion !== null ? (
            <p className={styles.meta}>Decisions from this earlier version are read-only.</p>
          ) : !fileId && files.some((file) => file.archived) ? (
            <p className={styles.meta}>
              Choose an archived file in Source context to see its evidence history.
            </p>
          ) : null}
        </div>
      )}
      {pinned && !validVersion ? (
        <p className={styles.error} role="alert">
          This source version is invalid.
        </p>
      ) : null}
      {(ready && evidence.isPending) || (pinned && validVersion && selected.isPending) ? (
        <p className={styles.message} role="status">
          Loading evidence…
        </p>
      ) : null}
      {evidence.isError ? (
        <div className={styles.error}>
          <p role="alert">
            {evidence.isFetchNextPageError
              ? 'Couldn’t load more evidence.'
              : 'Couldn’t load evidence.'}{' '}
            {evidence.error.message}
          </p>
          <Button
            disabled={evidence.isFetching}
            onClick={() => {
              if (evidence.isFetchNextPageError) void evidence.fetchNextPage();
              else void evidence.refetch();
            }}
          >
            Retry evidence
          </Button>
        </div>
      ) : null}
      {rows?.length ? (
        <ul className={styles.list}>
          {rows.map((item) => (
            <EvidenceRow
              key={item.id}
              brandId={brandId}
              item={item}
              file={sources.get(item.file_id)}
              library={library}
              historical={historicalVersion !== null}
              archived={archiveHistory || isArchived(item)}
              onReview={(action, item, button) => {
                trigger.current = button;
                setNotice('');
                setDecision({ action, item });
              }}
            />
          ))}
        </ul>
      ) : rows ? (
        <div className={styles.empty}>
          <EmptyState
            title={
              archiveHistory
                ? 'No evidence in this version'
                : `No ${statuses[status].toLowerCase()} evidence`
            }
            headingLevel={3}
          >
            {archiveHistory
              ? 'Earlier versions are available in the Asset library.'
              : status === 'proposed'
                ? 'New findings appear here when processing finishes.'
                : 'Choose a different status to see other findings.'}
          </EmptyState>
        </div>
      ) : null}
      {evidence.hasNextPage && !evidence.isFetchNextPageError ? (
        <div className={styles.message}>
          <Button disabled={evidence.isFetching} onClick={() => void evidence.fetchNextPage()}>
            {evidence.isFetchingNextPage ? 'Loading more…' : 'Load more evidence'}
          </Button>
        </div>
      ) : null}
      <p className={notice ? styles.message : 'visually-hidden'} role="status">
        {notice}
      </p>
      {decision ? (
        <EvidenceDialog
          key={`${decision.item.id}:${String(decision.item.revision)}`}
          brandId={brandId}
          action={decision.action}
          item={decision.item}
          archived={isArchived(decision.item)}
          locator={describeSource(decision.item, sources.get(decision.item.file_id))}
          onClose={() => {
            close();
          }}
          onSaved={(message) => {
            setNotice(message);
            close(false);
          }}
          onReload={reloadDecision}
          onArchived={() => {
            setArchivedDuringReview((previous) => [...previous, decision.item.file_id]);
          }}
        />
      ) : null}
    </section>
  );
}
