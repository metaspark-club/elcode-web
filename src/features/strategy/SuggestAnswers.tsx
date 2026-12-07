import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import { useGenerateSuggestions } from '../../api/strategyAi';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { assetLibraryPath, brandPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import styles from './StrategyAi.module.css';

export function SuggestAnswers({ sectionId }: { sectionId?: string }) {
  const brand = useCurrentBrand();
  const generation = useGenerateSuggestions(useApiClient(), brand.id);
  const result = generation.result;
  const waiting = result?.progress.some(({ state }) => state === 'waiting');
  const unchecked = result?.progress.some(({ state }) => state === 'unchecked');
  const operations = result?.progress.flatMap((entry) =>
    entry.state === 'finished' ? [entry.operation] : [],
  );
  const proposals = operations?.flatMap((operation) => {
    const proposal = operation.proposal;
    return operation.state === 'succeeded' && proposal?.state === 'available'
      ? [proposal.output]
      : [];
  });
  const hasSuggestions = proposals?.some(
    (output) => 'suggestions' in output && output.suggestions.length > 0,
  );
  const failed = operations?.some((operation) => operation.state !== 'succeeded');
  const stale = operations?.some((operation) => operation.proposal?.state === 'stale');
  const sameScope = result?.sectionId === sectionId;
  const noEvidence =
    generation.error instanceof ApiRequestError && generation.error.code === 'NO_EVIDENCE';

  return (
    <>
      <Button
        variant="secondary"
        icon={<Icon name="spark" />}
        disabled={generation.isPending || waiting || unchecked}
        onClick={() => {
          generation.run({ sectionId });
        }}
      >
        Suggest answers
      </Button>
      <div className={styles.generationFeedback}>
        <div role="status">
          {generation.isPending ? 'Looking for answers in your source material…' : null}
          {noEvidence ? (
            <p>
              Add source material before asking for suggestions.{' '}
              <Link to={brandPath(brand.slug, assetLibraryPath)}>Upload files</Link>
            </p>
          ) : null}
          {result?.progress.length === 0 && sameScope ? (
            <p>There are no empty questions to suggest answers for.</p>
          ) : null}
          {hasSuggestions ? (
            <p>
              {sectionId && sameScope
                ? 'Suggestions are ready below.'
                : 'Open a strategy section to review its suggestions.'}
            </p>
          ) : proposals?.length && !waiting && !unchecked ? (
            <p>There wasn’t enough evidence to suggest an answer for the questions checked.</p>
          ) : null}
          {stale ? (
            <p>
              Some inputs changed during generation. Ask for suggestions again to use the latest
              information.
            </p>
          ) : null}
          {waiting ? (
            <p>Suggestions are still working. Check back later or refresh for an update.</p>
          ) : null}
        </div>
        {result && (waiting || unchecked) ? (
          <div className={styles.generationError}>
            {unchecked ? <p role="alert">Couldn’t check all suggestion operations.</p> : null}
            <Button
              onClick={() => {
                generation.checkAgain();
              }}
            >
              Refresh suggestions
            </Button>
          </div>
        ) : null}
        {failed ? (
          <p role="alert">Some suggestions couldn’t be generated. Try Suggest answers again.</p>
        ) : null}
        {generation.error && !noEvidence ? (
          <p role="alert">Couldn’t start suggestions. {generation.error.message}</p>
        ) : null}
      </div>
    </>
  );
}
