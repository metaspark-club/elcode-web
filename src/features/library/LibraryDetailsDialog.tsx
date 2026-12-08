import { useApiClient } from '../../api/ApiProvider';
import { useLibraryPost, type LibraryItem } from '../../api/library';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { ApprovedPoster } from './ApprovedPoster';
import { Tags } from './LibraryCard';
import { formatApprovedDate, useDownloadPng } from './libraryActions';
import styles from './ApprovedLibrary.module.css';

/** The large approved PNG with its caption and approval history. */
export function LibraryDetailsDialog({
  item,
  onClose,
  onNewDraft,
}: {
  item: LibraryItem;
  onClose: () => void;
  onNewDraft: () => void;
}) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const timeZone = useDisplayTimeZone();
  const detail = useLibraryPost(client, brand.id, item.post_id);
  const download = useDownloadPng(item);
  const post = detail.data ?? item;
  return (
    <Dialog open title={item.name} onClose={onClose}>
      <div className={styles.details}>
        <ApprovedPoster item={post} onReload={() => void detail.refetch()} large />
        <div className={styles.detailText}>
          {post.tags.length ? <Tags tags={post.tags} /> : null}
          <p className={styles.meta}>
            <span>
              Approved{' '}
              <time dateTime={post.approved_at}>
                {formatApprovedDate(post.approved_at, timeZone)}
              </time>
            </span>
            <span>Strategy version {String(post.package_version.number)}</span>
            <span>Design version {String(post.version_number)}</span>
          </p>
          {download.error ? (
            <p role="alert" className={styles.error}>
              {download.error}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button variant="primary" disabled={download.pending} onClick={download.start}>
              {download.pending ? 'Preparing download…' : 'Download PNG'}
            </Button>
            <Button onClick={onNewDraft}>New draft</Button>
          </div>
          {detail.error ? (
            <div role="alert" className={styles.error}>
              <p>Couldn’t load the caption and history. {detail.error.message}</p>
              <Button disabled={detail.isFetching} onClick={() => void detail.refetch()}>
                Try again
              </Button>
            </div>
          ) : !detail.data ? (
            <p role="status">Loading caption and history…</p>
          ) : (
            <>
              <section aria-label="Approved caption">
                <h3 className={styles.subheading}>Approved caption</h3>
                <p className={styles.caption}>{detail.data.caption_text}</p>
              </section>
              <section aria-label="Approvals">
                <h3 className={styles.subheading}>Approval history</h3>
                <ol className={styles.history} aria-label="Approval history">
                  {detail.data.approval_history.map((approval, index) => (
                    <li key={`${String(index)}-${approval.approved_at}`}>
                      <time dateTime={approval.approved_at}>
                        {formatApprovedDate(approval.approved_at, timeZone)}
                      </time>
                      <span>Design version {String(approval.version_number)}</span>
                      {approval.tags.length ? <span>Tags: {approval.tags.join(', ')}</span> : null}
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
