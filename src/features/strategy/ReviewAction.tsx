import { useLayoutEffect, useState, type JSX } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '../../api/ApiProvider';
import {
  useReviewStrategySection,
  useStrategyPackage,
  type StrategyAnswer,
  type StrategyQuestion,
  type StrategySection,
} from '../../api/strategy';
import { Button } from '../../components/Button/Button';
import { firstUnfinishedQuestion, sectionRevisions } from './review';
import styles from './ReviewAction.module.css';
import { queryKeys } from '../../api/queryKeys';

export function ReviewAction({
  brandId,
  section,
  saved,
  dirty,
}: {
  brandId: string;
  section: StrategySection;
  saved: ReadonlyMap<string, StrategyAnswer>;
  dirty: boolean;
}): JSX.Element {
  const client = useApiClient();
  const cache = useQueryClient();
  const pkg = useStrategyPackage(client, brandId);
  const mutation = useReviewStrategySection(client, brandId);
  const [alert, setAlert] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState<StrategyQuestion | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!unfinished) return;
    const block = document.getElementById(`question-${unfinished.id}`);
    const control =
      block?.querySelector<HTMLElement>(
        'input:not(:disabled), textarea:not(:disabled), select:not(:disabled)',
      ) ??
      block?.querySelector<HTMLElement>('button:not(:disabled)') ??
      block;
    control?.scrollIntoView({ block: 'center' });
    control?.focus();
  }, [unfinished]);
  const status = pkg.data?.sections.find((s) => s.section_id === section.id)?.status;
  const reviewed = status === 'reviewed' || status === 'reviewed_with_gaps';
  function review() {
    setAlert(null);
    setMessage(null);
    setUnfinished(undefined);
    mutation.mutate(
      { sectionId: section.id, answer_revisions: sectionRevisions(section, saved) },
      {
        onSuccess: (result) => {
          setMessage(
            result.status === 'reviewed_with_gaps'
              ? 'Section reviewed with gaps.'
              : 'Section reviewed.',
          );
        },
        onError: (error) => {
          if (error.status === 409 && error.code === 'SECTION_NOT_READY') {
            const question = firstUnfinishedQuestion(section, saved);
            if (question) setUnfinished(question);
            else {
              setAlert('Some questions still need an answer or Decide later.');
              void cache.refetchQueries({ queryKey: queryKeys.strategyAnswers(brandId) });
            }
          } else if (error.status === 409 && error.code === 'REVISION_CONFLICT') {
            void cache.invalidateQueries({ queryKey: queryKeys.strategyAnswers(brandId) });
            void cache.invalidateQueries({ queryKey: queryKeys.strategyPackage(brandId) });
            setAlert(
              'This section changed since you opened it. Check the answers and review again.',
            );
          } else setAlert(`Couldn’t mark the section reviewed: ${error.message}`);
        },
      },
    );
  }
  return (
    <>
      {pkg.isError ? (
        <>
          <p>Couldn’t load the review status.</p>
          <Button
            onClick={() => {
              void pkg.refetch();
            }}
          >
            Try again
          </Button>
        </>
      ) : (
        <Button
          variant="primary"
          disabled={pkg.isPending || pkg.isFetching || reviewed || dirty || mutation.isPending}
          aria-describedby={dirty && !reviewed ? 'section-review-note' : undefined}
          onClick={review}
        >
          {mutation.isPending
            ? 'Marking reviewed…'
            : status === 'reviewed'
              ? 'Section reviewed'
              : status === 'reviewed_with_gaps'
                ? 'Reviewed with gaps'
                : 'Mark section reviewed'}
        </Button>
      )}
      {dirty && !reviewed && !pkg.isError ? (
        <p id="section-review-note" className={styles.message}>
          Save your changes before marking the section reviewed.
        </p>
      ) : null}
      {alert || unfinished ? (
        <div role="alert" id="section-review-alert" className={styles.error}>
          {unfinished ? (
            <>
              Answer or defer “<a href={`#question-${unfinished.id}`}>{unfinished.prompt}</a>”
              before marking the section reviewed.
            </>
          ) : (
            alert
          )}
        </div>
      ) : null}
      <div role="status" className={styles.message}>
        {reviewed ? message : null}
      </div>
    </>
  );
}
