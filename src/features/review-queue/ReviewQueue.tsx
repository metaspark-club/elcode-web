import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { assetsKey, type SourceFile } from '../../api/assets';
import { factsKey } from '../../api/facts';
import { nextActionKey } from '../../api/knowledge';
import {
  reviewQueueKey,
  sourceUsageKey,
  useReviewQueue,
  useSourceUsage,
  type ReviewQueueFile,
  type SourceUsage,
  type UsageDecision,
} from '../../api/sourceUsage';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { materialTypes } from '../assets/assetFiles';
import { ReviewUsageDialog } from './ReviewUsageDialog';
import styles from './ReviewQueue.module.css';

export type ReviewTarget = { file: SourceFile; version: number; aiPeoplePresent?: boolean | null };
type ReviewRow = ReviewTarget & { usage: UsageDecision | null };

export function PendingReviewQueue({ brandId }: { brandId: string }) {
  const queue = useReviewQueue(useApiClient(), brandId);
  const rows = queue.data?.flatMap((file): ReviewRow[] =>
    file.current_revision === null
      ? []
      : [
          {
            file,
            version: file.current_revision,
            usage: null,
            aiPeoplePresent: file.ai_people_present,
          },
        ],
  );
  return (
    <ReviewQueue
      brandId={brandId}
      rows={rows}
      error={queue.error?.message}
      retry={() => void queue.refetch()}
      fetching={queue.isFetching}
    />
  );
}

export function CurrentSourceDecisions({
  brandId,
  target,
}: {
  brandId: string;
  target: ReviewTarget;
}) {
  const { file, version } = target;
  const usage = useSourceUsage(useApiClient(), brandId, file.id, version);
  return (
    <ReviewQueue
      brandId={brandId}
      scoped
      rows={
        usage.data
          ? [{ ...target, usage: usage.data.usage, aiPeoplePresent: usage.data.ai_people_present }]
          : undefined
      }
      error={usage.error?.message}
      retry={() => void usage.refetch()}
      fetching={usage.isFetching}
    />
  );
}

function ReviewQueue({
  brandId,
  rows,
  scoped = false,
  error,
  retry,
  fetching,
}: {
  brandId: string;
  rows: ReviewRow[] | undefined;
  scoped?: boolean;
  error: string | undefined;
  retry: () => void;
  fetching: boolean;
}) {
  const cache = useQueryClient();
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusPageAfterClose = useRef(false);
  const title = scoped ? 'Source decisions' : 'File usage to review';

  useLayoutEffect(() => {
    const button = trigger.current;
    if (target || !button) return;
    trigger.current = null;
    const pageTitle = heading.current?.closest('main')?.querySelector('h1');
    const destination = focusPageAfterClose.current
      ? (pageTitle ?? heading.current)
      : button.isConnected
        ? button
        : heading.current;
    destination?.focus({ preventScroll: true });
  }, [target]);

  function close(focusPage = false) {
    focusPageAfterClose.current = focusPage;
    setTarget(null);
  }

  async function recorded(saved: UsageDecision) {
    const queue = reviewQueueKey(brandId);
    const usage = sourceUsageKey(brandId, saved.file_id, saved.source_revision);
    await Promise.all([
      cache.cancelQueries({ queryKey: queue }),
      cache.cancelQueries({ queryKey: usage }),
    ]);
    cache.setQueryData<ReviewQueueFile[]>(queue, (current) =>
      current?.filter(
        (file) => file.id !== saved.file_id || file.current_revision !== saved.source_revision,
      ),
    );
    cache.setQueryData<SourceUsage>(usage, (previous) => ({
      usage: saved,
      ai_people_present: previous ? previous.ai_people_present : (target?.aiPeoplePresent ?? null),
    }));
    void cache.invalidateQueries({ queryKey: usage });
    void cache.invalidateQueries({ queryKey: nextActionKey(brandId) });
    void cache.invalidateQueries({ queryKey: queue });
    void cache.invalidateQueries({ queryKey: [...assetsKey(brandId), saved.file_id] });
    // The file's facts may change whether they can be used in posts (D-31).
    void cache.invalidateQueries({ queryKey: factsKey(brandId) });
    setNotice('Usage decision saved.');
    close(true);
  }

  function sourceChanged(file: SourceFile) {
    void cache.invalidateQueries({ queryKey: assetsKey(brandId) });
    void cache.invalidateQueries({ queryKey: reviewQueueKey(brandId) });
    // The file's facts may change whether they can be used in posts (D-31).
    void cache.invalidateQueries({ queryKey: factsKey(brandId) });
    setNotice(
      file.archived
        ? 'This source was archived. Open it in the Asset library to manage it.'
        : 'The current version changed. Review the latest version.',
    );
    close(true);
  }

  return (
    <section className={styles.panel} aria-label={title}>
      <header className={styles.panelHeader}>
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <p>Review permissions and record what to reuse or avoid for each file.</p>
        </div>
        {rows && !error ? (
          <span className={styles.count} role="status">
            {rows.length} {rows.length === 1 ? 'source' : 'sources'}
          </span>
        ) : null}
      </header>
      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <div className={styles.failure}>
          <p role="alert">
            Couldn’t load {scoped ? 'source decisions' : 'the review queue'}. {error}
          </p>
          <Button disabled={fetching} onClick={retry}>
            Try again
          </Button>
        </div>
      ) : rows === undefined ? (
        <p className={styles.message} role="status">
          {scoped ? 'Loading source decisions…' : 'Loading review queue…'}
        </p>
      ) : rows.length ? (
        <ul className={styles.list}>
          {rows.map(({ file, version, usage, aiPeoplePresent }) => (
            <li className={styles.row} key={file.id}>
              <div>
                <h3>{file.name}</h3>
                <p className={styles.meta}>
                  {materialTypes[file.kind]} / Current version {version}
                </p>
              </div>
              <div className={styles.rowActions}>
                <span className={styles.badge} data-recorded={Boolean(usage)}>
                  {usage ? 'Decision recorded' : 'Needs your review'}
                </span>
                <Button
                  aria-label={`Review usage for ${file.name}`}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setNotice('');
                    setTarget({ file, version, aiPeoplePresent });
                  }}
                >
                  Review usage
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.empty}>
          <EmptyState title="No files need usage review" headingLevel={3}>
            Facts have their own tab. Open Evidence &amp; facts to review them.
          </EmptyState>
        </div>
      )}
      {target ? (
        <ReviewUsageDialog
          brandId={brandId}
          target={target}
          onClose={close}
          onSaved={recorded}
          onSourceChanged={sourceChanged}
        />
      ) : null}
    </section>
  );
}
