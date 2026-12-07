import { useId } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { inProgress, useCaptions, useCaptionWriting } from '../../api/captions';
import type { Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import { missingSentence } from './BriefStatus';
import { CaptionEditor } from './CaptionEditor';
import { CaptionGeneration } from './CaptionGeneration';
import { useCaptionDraft } from './captionDraft';
import styles from './Content.module.css';

/**
 * The caption review stage: writing options (`CaptionGeneration`) and the caption being edited and
 * approved (`CaptionEditor`). This part owns what both need: the polled captions, the draft text
 * and whether writes can be sent now.
 */
export function Captions({ post }: { post: Post }) {
  const id = useId();
  const client = useApiClient();
  const brand = useCurrentBrand();
  const query = useCaptions(client, brand.id, post.id);
  const busy = useCaptionWriting(brand.id, post.id);
  const draft = useCaptionDraft(brand.id, post.id, query.data?.caption ?? null);
  // A failed refresh keeps the captions and keeps polling (D-42). The text stays editable, but
  // writes wait for captions that are up to date.
  const writesDisabled = busy || query.isError;

  return (
    <section className={styles.captionReview} aria-labelledby={id}>
      {query.isPending ? (
        <div className={styles.card}>
          <h2 id={id}>Caption review</h2>
          {!post.brief.complete ? (
            <p className={styles.note}>
              The saved brief still needs {missingSentence(post.brief)} before you can write
              captions.
            </p>
          ) : null}
          <p role="status">Loading captions…</p>
        </div>
      ) : query.isLoadingError ? (
        <div className={styles.card}>
          <h2 id={id}>Caption review</h2>
          <div className={styles.notice} role="alert">
            <p>Couldn’t load captions. {query.error.message}</p>
            <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        </div>
      ) : (
        <>
          <CaptionGeneration
            headingId={id}
            post={post}
            captions={query.data}
            draft={draft}
            busy={busy}
            writesDisabled={writesDisabled}
            notice={
              query.isRefetchError ? (
                <RefreshNotice
                  subject="captions"
                  error={query.error}
                  checking={query.isFetching}
                  polling={inProgress(query.data.generation) || inProgress(query.data.rewrite)}
                  onRetry={() => void query.refetch()}
                >
                  Writing, saving and approving wait until captions are up to date.
                </RefreshNotice>
              ) : null
            }
          />
          <CaptionEditor
            post={post}
            captions={query.data}
            draft={draft}
            busy={busy}
            writesDisabled={writesDisabled}
          />
        </>
      )}
    </section>
  );
}
