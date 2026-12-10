import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import type { ApiRequestError } from '../../api/client';
import { startKnowledgeCheck } from '../../api/knowledge';
import { isFinished, useOperation } from '../../api/operations';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import styles from './Knowledge.module.css';
import { queryKeys } from '../../api/queryKeys';

type StartedCheck = Awaited<ReturnType<typeof startKnowledgeCheck>>;

export function KnowledgeCheck({
  brandId,
  kind,
}: {
  brandId: string;
  kind: 'conflicts' | 'questions';
}) {
  const client = useApiClient();
  const cache = useQueryClient();
  const mutationKey = queryKeys.knowledgeCheck(brandId, kind);
  const start = useMutation<StartedCheck, ApiRequestError>({
    mutationKey,
    mutationFn: () => startKnowledgeCheck(client, brandId, kind),
  });
  // The latest start is kept in the mutation cache, so it survives leaving and reopening the
  // screen (as strategy suggestions do).
  const latest = useMutationState({
    filters: { mutationKey, exact: true },
    select: (mutation) =>
      mutation.state as { status: string; data?: StartedCheck; error: ApiRequestError | null },
  }).at(-1);
  const starting = latest?.status === 'pending';
  const check = latest?.status === 'success' ? latest.data : undefined;
  const operation = useOperation(client, brandId, check?.operation_id ?? null);
  const result = operation.data;
  const waiting = Boolean(check?.operation_id && (!result || !isFinished(result)));
  const pending = starting || (waiting && !operation.isLoadingError);
  const stale = result?.proposal?.state === 'stale';
  const success = result?.state === 'succeeded' && !stale;

  useEffect(() => {
    if (!success) return;
    if (kind === 'conflicts') {
      void cache.invalidateQueries({ queryKey: queryKeys.conflicts(brandId) });
      void cache.invalidateQueries({ queryKey: queryKeys.facts(brandId) });
    } else {
      void cache.invalidateQueries({ queryKey: queryKeys.followUps(brandId) });
      void cache.invalidateQueries({ queryKey: queryKeys.nextAction(brandId) });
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
      {check?.operation_id === null ? (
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
      {latest?.status === 'error' && latest.error ? (
        <p role="alert" className={styles.error}>
          {latest.error.message}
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
