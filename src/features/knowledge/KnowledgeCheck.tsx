import {
  skipToken,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { factsKey } from '../../api/facts';
import {
  conflictsKey,
  followUpsKey,
  nextActionKey,
  startKnowledgeCheck,
} from '../../api/knowledge';
import { isFinished, useOperation } from '../../api/operations';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import styles from './Knowledge.module.css';

export function KnowledgeCheck({
  brandId,
  kind,
}: {
  brandId: string;
  kind: 'conflicts' | 'questions';
}) {
  const client = useApiClient();
  const cache = useQueryClient();
  const triggerKey = ['brands', brandId, 'knowledge-check', kind] as const;
  const check = useQuery<Awaited<ReturnType<typeof startKnowledgeCheck>> | null>({
    queryKey: triggerKey,
    queryFn: skipToken,
  });
  const start = useMutation({
    mutationKey: triggerKey,
    mutationFn: () => startKnowledgeCheck(client, brandId, kind),
    onMutate: () => {
      cache.setQueryData(triggerKey, null);
    },
    onSuccess: (result) => {
      cache.setQueryData(triggerKey, result);
    },
  });
  const starting = useIsMutating({ mutationKey: triggerKey, exact: true }) > 0;
  const operation = useOperation(client, brandId, check.data?.operation_id ?? null);
  const result = operation.data;
  const waiting = Boolean(check.data?.operation_id && (!result || !isFinished(result)));
  const pending = starting || (waiting && !operation.isLoadingError);
  const stale = result?.proposal?.state === 'stale';
  const success = result?.state === 'succeeded' && !stale;

  useEffect(() => {
    if (!success) return;
    if (kind === 'conflicts') {
      void cache.invalidateQueries({ queryKey: conflictsKey(brandId) });
      void cache.invalidateQueries({ queryKey: factsKey(brandId) });
    } else {
      void cache.invalidateQueries({ queryKey: followUpsKey(brandId) });
      void cache.invalidateQueries({ queryKey: nextActionKey(brandId) });
    }
  }, [brandId, cache, kind, result?.id, success]);

  return (
    <div>
      <Button
        disabled={pending || operation.isLoadingError}
        onClick={() => {
          start.mutate();
        }}
      >
        {kind === 'conflicts' ? 'Check for conflicts' : 'Suggest questions'}
      </Button>
      {pending ? (
        <p role="status">
          {kind === 'conflicts' ? 'Checking for conflicts…' : 'Suggesting questions…'}
        </p>
      ) : null}
      {check.data?.operation_id === null ? (
        <p role="status">There aren’t enough related statements to check yet.</p>
      ) : null}
      {success && !starting ? (
        <p role="status">
          {kind === 'conflicts' ? 'Conflict check complete.' : 'Question suggestions checked.'}
        </p>
      ) : null}
      {stale ? (
        <p role="alert" className={styles.error}>
          The brand changed during this check. Run it again to use the latest information.
        </p>
      ) : null}
      {start.error ? (
        <p role="alert" className={styles.error}>
          {start.error.message}
        </p>
      ) : null}
      {result && (result.state === 'failed' || result.state === 'cancelled') ? (
        <p role="alert" className={styles.error}>
          {kind === 'conflicts'
            ? 'The conflict check did not finish.'
            : 'The question check did not finish.'}{' '}
          Try again.
        </p>
      ) : null}
      {operation.isRefetchError ? (
        <RefreshNotice
          subject="the check status"
          error={operation.error}
          checking={operation.isFetching}
          polling={waiting}
          onRetry={() => void operation.refetch()}
        />
      ) : null}
      {operation.isLoadingError ? (
        <>
          <p role="alert" className={styles.error}>
            Couldn’t load the check status. {operation.error.message}
          </p>
          <Button disabled={operation.isFetching} onClick={() => void operation.refetch()}>
            Retry status
          </Button>
        </>
      ) : null}
    </div>
  );
}
