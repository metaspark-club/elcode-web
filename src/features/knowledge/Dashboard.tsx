import { createPath } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useNextAction, type NextAction } from '../../api/knowledge';
import { ButtonLink } from '../../components/Button/ButtonLink';
import { useCurrentBrand } from '../../app/CurrentBrand';
import {
  brandPath,
  evidencePath,
  intelligencePath,
  strategyPath,
  strategySectionPath,
} from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { FollowUpPanel } from './FollowUpPanel';
import styles from './Knowledge.module.css';

const labels = {
  review_file_usage: 'Review file usage',
  review_evidence: 'Review evidence',
  answer_follow_up: 'Go to question',
  review_strategy_section: 'Review strategy section',
  publish_strategy: 'Open review & publish',
} satisfies Record<NextAction['kind'], string>;

function actionPath(action: NextAction, id: string, slug: string) {
  if (typeof action.href !== 'string') return null;
  const [path, query] = action.href.split('?');
  const params = new URLSearchParams(query);
  const file = params.get('file');
  const revision = Number(params.get('revision'));
  const section = params.get('section');
  const question = params.get('question');
  const brand = `/brands/${id}`;
  switch (action.kind) {
    case 'review_file_usage':
      return path === `${brand}/intelligence` && params.get('view') === 'review-queue' && file
        ? `${brandPath(slug, intelligencePath)}?${new URLSearchParams({ tab: 'reviews', asset: file }).toString()}`
        : null;
    case 'review_evidence':
      if (
        path === `${brand}/intelligence` &&
        params.get('view') === 'evidence' &&
        file &&
        Number.isSafeInteger(revision) &&
        revision > 0
      ) {
        return createPath(evidencePath(slug, file, revision));
      }
      return null;
    case 'answer_follow_up':
      return path === `${brand}/dashboard` && question
        ? `${brandPath(slug)}?${new URLSearchParams({ question }).toString()}`
        : null;
    case 'review_strategy_section':
      return path === `${brand}/strategy` && section && /^[a-z0-9_-]+$/i.test(section)
        ? strategySectionPath(slug, section)
        : null;
    case 'publish_strategy':
      return path === `${brand}/strategy` && params.get('view') === 'publish'
        ? `${brandPath(slug, strategyPath)}#review-publish`
        : null;
    default:
      return null;
  }
}

export function Dashboard() {
  const { id, slug } = useCurrentBrand();
  const next = useNextAction(useApiClient(), id);
  const action = next.data;
  const to = action ? actionPath(action, id, slug) : null;

  return (
    <>
      <PageHeader title="Dashboard" />
      <section aria-labelledby="next-action" className={[styles.panel, styles.primary].join(' ')}>
        <h2 id="next-action">Next action</h2>
        {next.isPending ? <p role="status">Loading the next action…</p> : null}
        {next.isError ||
        (action && (!to || typeof action.message !== 'string' || !action.message.trim())) ? (
          <>
            <p role="alert" className={styles.error}>
              Couldn’t load the next action. {next.error?.message}
            </p>
            <Button disabled={next.isFetching} onClick={() => void next.refetch()}>
              Try again
            </Button>
          </>
        ) : action && to ? (
          <>
            <p>{action.message}</p>
            <ButtonLink to={to} variant="primary">
              {labels[action.kind]}
            </ButtonLink>
          </>
        ) : next.isSuccess ? (
          <p>There’s no next action for this brand right now.</p>
        ) : null}
      </section>
      <FollowUpPanel key={id} brandId={id} slug={slug} />
    </>
  );
}
