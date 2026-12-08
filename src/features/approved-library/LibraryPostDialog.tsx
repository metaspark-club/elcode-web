import { useApiClient } from '../../api/ApiProvider';
import { useApprovedLibraryPost, type LibraryItem } from '../../api/library';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { formatAddedDate } from '../facts/facts';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import styles from './ApprovedLibrary.module.css';
import { LibraryPreview } from './LibraryPreview';

export function LibraryPostDialog({
  post,
  brandId,
  showHistory,
  onClose,
}: {
  post: LibraryItem;
  brandId: string;
  showHistory: boolean;
  onClose: () => void;
}) {
  const detail = useApprovedLibraryPost(useApiClient(), { brandId, postId: post.post_id });
  const timeZone = useDisplayTimeZone();
  return (
    <Dialog open title={post.name} onClose={onClose}>
      <div className={styles.dialogBody}>
        {detail.isError ? (
          <div className={styles.notice}>
            <p role="alert">Couldn’t load post details. {detail.error.message}</p>
            <Button onClick={() => void detail.refetch()} disabled={detail.isFetching}>
              Try again
            </Button>
          </div>
        ) : null}
        {detail.data ? (
          <>
            {showHistory ? null : <LibraryPreview post={detail.data} brandId={brandId} />}
            <section>
              <h3>Approval history</h3>
              <ol className={styles.history}>
                {detail.data.approval_history.map((approval, index) =>
                  approval ? (
                    <li key={index}>
                      Design version {approval.version_number} approved on{' '}
                      <time dateTime={approval.approved_at}>
                        {formatAddedDate(approval.approved_at, timeZone)}
                      </time>
                      {approval.tags.length ? ` · ${approval.tags.join(', ')}` : ''}
                    </li>
                  ) : null,
                )}
              </ol>
            </section>
            <section>
              <h3>Approved caption</h3>
              <p className={styles.caption} dir="auto">
                {detail.data.caption_text}
              </p>
            </section>
            {showHistory ? <LibraryPreview post={detail.data} brandId={brandId} /> : null}
          </>
        ) : detail.isPending ? (
          <p role="status">Loading post details…</p>
        ) : null}
      </div>
    </Dialog>
  );
}
