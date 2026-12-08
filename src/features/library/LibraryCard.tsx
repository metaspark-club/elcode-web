import type { LibraryItem } from '../../api/library';
import { Button } from '../../components/Button/Button';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { ApprovedPoster } from './ApprovedPoster';
import { formatApprovedDate, useDownloadPng } from './libraryActions';
import styles from './ApprovedLibrary.module.css';

export function LibraryCard({
  item,
  onDetails,
  onNewDraft,
  onReloadPreviews,
}: {
  item: LibraryItem;
  onDetails: () => void;
  onNewDraft: () => void;
  onReloadPreviews: () => void;
}) {
  const timeZone = useDisplayTimeZone();
  const download = useDownloadPng(item);
  const named = (word: string) => (
    <span className="visually-hidden">
      {' '}
      {word} {item.name}
    </span>
  );
  return (
    <li className={styles.card}>
      <ApprovedPoster item={item} onReload={onReloadPreviews} lazy />
      <div className={styles.body}>
        <h2 className={styles.name}>{item.name}</h2>
        {item.tags.length ? <Tags tags={item.tags} /> : null}
        <p className={styles.meta}>
          <span>
            Approved{' '}
            <time dateTime={item.approved_at}>
              {formatApprovedDate(item.approved_at, timeZone)}
            </time>
          </span>
          <span>Strategy version {String(item.package_version.number)}</span>
          <span>Design version {String(item.version_number)}</span>
        </p>
        {download.error ? (
          <p role="alert" className={styles.error}>
            {download.error}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button variant="primary" disabled={download.pending} onClick={download.start}>
            {download.pending ? 'Preparing download…' : 'Download PNG'}
            {named('for')}
          </Button>
          <Button onClick={onNewDraft}>
            New draft
            {named('from')}
          </Button>
          <Button variant="quiet" onClick={onDetails}>
            View details
            {named('for')}
          </Button>
        </div>
      </div>
    </li>
  );
}

export function Tags({ tags }: { tags: string[] }) {
  return (
    <ul className={styles.tags} aria-label="Tags">
      {tags.map((tag, index) => (
        <li key={`${String(index)}-${tag}`}>{tag}</li>
      ))}
    </ul>
  );
}
