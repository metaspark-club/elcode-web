import { useState } from 'react';
import type { LibraryItem } from '../../api/library';
import { Button } from '../../components/Button/Button';
import styles from './ApprovedLibrary.module.css';

/**
 * The approved PNG at its stored size. Preview links expire after a few minutes, so a failed load
 * offers to fetch fresh links instead of showing a broken image.
 */
export function ApprovedPoster({
  item,
  onReload,
  lazy = false,
  large = false,
}: {
  item: Pick<LibraryItem, 'name' | 'preview_url' | 'width' | 'height'>;
  onReload: () => void;
  lazy?: boolean;
  large?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const className = [styles.poster, large ? styles.posterLarge : ''].filter(Boolean).join(' ');
  const ratio = `${String(item.width)} / ${String(item.height)}`;
  if (failedUrl === item.preview_url) {
    return (
      <div className={[className, styles.posterFailed].join(' ')} style={{ aspectRatio: ratio }}>
        <p>Preview unavailable</p>
        <Button onClick={onReload}>Reload previews</Button>
      </div>
    );
  }
  return (
    <img
      className={className}
      style={{ aspectRatio: ratio }}
      src={item.preview_url}
      width={item.width}
      height={item.height}
      alt={`Approved poster for ${item.name}`}
      loading={lazy ? 'lazy' : undefined}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        setFailedUrl(item.preview_url);
      }}
    />
  );
}
