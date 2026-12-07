import { useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import type { StrategyAnswer } from '../../api/strategy';
import { useDeadlinePassed } from '../../api/polling';
import { useAnswerAnalysis } from '../../api/strategyAi';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import styles from './StrategyAi.module.css';

const analysisWaitMs = 60_000;

export function AnswerAnalysis({ brandId, answer }: { brandId: string; answer: StrategyAnswer }) {
  const [pollThrough, setPollThrough] = useState(
    () => (answer.updated_at ? Date.parse(answer.updated_at) : 0) + analysisWaitMs,
  );
  const query = useAnswerAnalysis(
    useApiClient(),
    brandId,
    answer.question_id,
    answer.revision,
    pollThrough,
  );
  const analysis = query.data?.answer_revision === answer.revision ? query.data.analysis : null;
  const claims = analysis?.claims.filter((claim) => claim.needs_evidence) ?? [];
  const gaps = analysis?.gaps ?? [];
  // Checking stops at the end of the window even if the last refreshes failed (D-42).
  const windowClosed = useDeadlinePassed(pollThrough);
  const reviewing =
    query.isPending ||
    (query.data?.answer_revision === answer.revision &&
      !query.isLoadingError &&
      !analysis &&
      (!windowClosed || query.isFetching));
  const titleId = `question-${answer.question_id}-analysis`;

  return (
    <section className={styles.analysis} aria-labelledby={titleId}>
      <h4 id={titleId}>Answer analysis</h4>
      <div aria-live="polite">
        {reviewing ? <p>Checking your saved answer for claims and gaps…</p> : null}
        {analysis && !claims.length && !gaps.length ? (
          <p>No claims or gaps were flagged for this answer.</p>
        ) : null}
        {claims.length ? (
          <>
            <h5>Claims that need evidence</h5>
            <ul>
              {claims.map((claim, index) => (
                <li key={index}>
                  {claim.text}
                  {claim.quote !== claim.text ? <blockquote>{claim.quote}</blockquote> : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {gaps.length ? (
          <>
            <h5>Details to strengthen</h5>
            <ul>
              {gaps.map((gap, index) => (
                <li key={index}>{gap.detail}</li>
              ))}
            </ul>
          </>
        ) : null}
        {!reviewing && !analysis ? (
          <p>
            {query.isLoadingError
              ? 'Couldn’t load answer analysis.'
              : 'Analysis is unavailable for this revision.'}
          </p>
        ) : null}
      </div>
      {reviewing && query.isRefetchError ? (
        <RefreshNotice
          subject="the answer analysis"
          error={query.error}
          checking={query.isFetching}
          polling
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {!reviewing && !analysis ? (
        <Button
          onClick={() => {
            setPollThrough(Date.now() + analysisWaitMs);
            void query.refetch();
          }}
          disabled={query.isFetching}
        >
          Check again
        </Button>
      ) : null}
    </section>
  );
}
