import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import type { ApiRequestError } from '../../api/client';
import {
  usePublishStrategyVersion,
  useStrategyVersions,
  type StrategyPackage,
  type StrategySection,
} from '../../api/strategy';
import { strategySectionPath, strategyVersionPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { StateBadge } from './StateBadge';
import {
  cardStateLabels,
  formatTimestamp,
  gapLabel,
  reviewedCount,
  reviewListState,
} from './review';
import { copyFor } from './sectionCopy';
import styles from './ReviewPublishCard.module.css';

export function ReviewPublishCard({
  brandSlug,
  brandId,
  sections,
  basics,
  pkg,
  exportLink,
}: {
  brandSlug: string;
  brandId: string;
  sections: StrategySection[];
  basics: StrategySection | undefined;
  pkg: UseQueryResult<StrategyPackage, ApiRequestError>;
  exportLink: ReactNode;
}): JSX.Element {
  const timeZone = useDisplayTimeZone();
  const client = useApiClient();
  const { hash } = useLocation();
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hash !== '#review-publish' || !details.current) return;
    details.current.open = true;
    summary.current?.focus({ preventScroll: true });
    details.current.scrollIntoView({ block: 'start' });
  }, [hash]);
  const versions = useStrategyVersions(client, brandId);
  const publish = usePublishStrategyVersion(client, brandId);
  const [expected, setExpected] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = pkg.data?.latest_version?.number ?? 0;
  function confirm() {
    if (expected === null) return;
    setExpected(null);
    publish.mutate(expected, {
      onSuccess: (result) => {
        setMessage(`Published v${String(result.number)}.`);
      },
      onError: (reason) => {
        if (reason.status === 409 && reason.code === 'PUBLISH_BLOCKED')
          setError('Something still blocks publishing. The list above is up to date.');
        else if (reason.status === 409 && reason.code === 'NOTHING_TO_PUBLISH')
          setError('Nothing has changed since the latest version.');
        else if (reason.status === 409 && reason.code === 'VERSION_CONFLICT')
          setError(
            'Someone published a new version in the meantime. Check the latest version before publishing again.',
          );
        else setError(`Couldn’t publish: ${reason.message}`);
      },
    });
  }
  return (
    <details id="review-publish" ref={details} className={styles.card}>
      <summary ref={summary} className={styles.summary}>
        <span>Review &amp; publish</span>
        {pkg.isSuccess ? <span>{reviewedCount(pkg.data)} of 7 sections reviewed</span> : null}
      </summary>
      <div className={styles.body}>
        <p>
          Publishing saves a fixed version. Later edits never change it; they go into the working
          draft.
        </p>
        {exportLink}
        {pkg.isPending ? (
          <p role="status">Loading review status…</p>
        ) : pkg.isError ? (
          <div>
            <p>Couldn’t load the review status.</p>
            <Button
              onClick={() => {
                void pkg.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : (
          <>
            <ul className={styles.list} aria-label="Section reviews">
              {sections.map((section) => {
                const status = pkg.data.sections.find((s) => s.section_id === section.id)?.status;
                const state = reviewListState(status ?? 'not_ready');
                return (
                  <li key={section.id}>
                    <Link to={strategySectionPath(brandSlug, section.id)}>
                      {copyFor(section.id).number}. {section.title}
                    </Link>
                    <StateBadge state={state} label={cardStateLabels[state]} />
                  </li>
                );
              })}
            </ul>
            {pkg.data.blockers.length ? (
              <div>
                <h3>Before you can publish</h3>
                <ul id="publish-blockers" className={styles.blockers}>
                  {pkg.data.blockers.map((blocker, index) => {
                    if (blocker.code === 'BASICS_INCOMPLETE')
                      return (
                        <li key={index}>
                          <Link to={strategySectionPath(brandSlug, 'basics')}>
                            Brand basics: answer or defer “
                            {basics?.questions.find((q) => q.id === blocker.question_id)?.prompt ??
                              blocker.question_id}
                            ”.
                          </Link>
                        </li>
                      );
                    if (blocker.code === 'SECTION_NOT_REVIEWED')
                      return (
                        <li key={index}>
                          <Link to={strategySectionPath(brandSlug, blocker.section_id)}>
                            {copyFor(blocker.section_id).number}.{' '}
                            {sections.find((s) => s.id === blocker.section_id)?.title ??
                              blocker.section_id}{' '}
                            isn’t reviewed yet.
                          </Link>
                        </li>
                      );
                    if (blocker.code === 'UNSUPPORTED_CLAIM') {
                      const section = sections.find((s) =>
                        s.questions.some((q) => q.id === blocker.question_id),
                      );
                      const question = section?.questions.find((q) => q.id === blocker.question_id);
                      return (
                        <li key={index}>
                          {section && question ? (
                            <Link to={strategySectionPath(brandSlug, section.id)}>
                              {`${String(copyFor(section.id).number)}. ${section.title}: “${question.prompt}” uses a fact that isn’t confirmed.`}
                            </Link>
                          ) : (
                            `Question ${blocker.question_id} uses a fact that isn’t confirmed.`
                          )}
                        </li>
                      );
                    }
                    if (blocker.code === 'ASSET_ARCHIVED') {
                      const section = sections.find((s) =>
                        s.questions.some((q) => q.id === blocker.question_id),
                      );
                      const question = section?.questions.find((q) => q.id === blocker.question_id);
                      return (
                        <li key={index}>
                          {section && question ? (
                            <Link to={strategySectionPath(brandSlug, section.id)}>
                              {`${String(copyFor(section.id).number)}. ${section.title}: “${question.prompt}” uses a file that is archived.`}
                            </Link>
                          ) : (
                            `Question ${blocker.question_id} uses a file that is archived.`
                          )}
                        </li>
                      );
                    }
                    return <li key={index}>Nothing has changed since v{latest}.</li>;
                  })}
                </ul>
              </div>
            ) : null}
            <Button
              variant="primary"
              disabled={!pkg.data.can_publish || publish.isPending}
              aria-describedby={pkg.data.blockers.length ? 'publish-blockers' : undefined}
              onClick={() => {
                setError(null);
                setMessage(null);
                setExpected(latest);
              }}
            >
              Publish v{latest + 1}
            </Button>
          </>
        )}
        {error ? (
          <div role="alert" className={styles.error}>
            {error}
          </div>
        ) : null}
        <div role="status">{message}</div>
        <div>
          <h3 id="published-versions-title">Published versions</h3>
          {versions.isPending ? (
            <p>Loading versions…</p>
          ) : versions.isError ? (
            <>
              <p>Couldn’t load the versions.</p>
              <Button
                onClick={() => {
                  void versions.refetch();
                }}
              >
                Try again
              </Button>
            </>
          ) : versions.data.length === 0 ? (
            <p>No published versions yet. Your first publish creates v1.</p>
          ) : (
            <ul className={styles.list} aria-labelledby="published-versions-title">
              {versions.data.map((version) => (
                <li key={version.number}>
                  <Link to={strategyVersionPath(brandSlug, version.number)}>v{version.number}</Link>
                  <span>Published {formatTimestamp(version.published_at, timeZone)}</span>
                  <span>{gapLabel(version.gap_count)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {expected !== null ? (
        <Dialog
          title={`Publish v${String(expected + 1)}?`}
          onClose={() => {
            setExpected(null);
          }}
        >
          <p>
            A published version never changes. Later edits go into the working draft and become the
            next version when you publish again.
          </p>
          <div className={styles.dialogActions}>
            <Button
              variant="secondary"
              onClick={() => {
                setExpected(null);
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={confirm}>
              Publish v{expected + 1}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </details>
  );
}
