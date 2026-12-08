import { useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { getApprovedLibraryPost, type LibraryItem } from '../../api/library';
import { Button } from '../../components/Button/Button';
import { storageUrl } from '../assets/assetFiles';
import styles from './ApprovedLibrary.module.css';

type Recovery = { source: string } & (
  { state: 'loading' | 'failed' } | { state: 'retried'; url: string }
);

export function LibraryPreview({
  post,
  brandId,
  onOpen,
}: {
  post: LibraryItem;
  brandId: string;
  onOpen?: () => void;
}) {
  const client = useApiClient();
  const [recovery, setRecovery] = useState<Recovery>();
  const source = post.preview_url;
  const current = recovery?.source === source ? recovery : undefined;

  async function refresh() {
    const request = { source, state: 'loading' } as const;
    setRecovery(request);
    let result: Recovery;
    try {
      const fresh = await getApprovedLibraryPost(client, { brandId, postId: post.post_id });
      result = { source, state: 'retried', url: storageUrl(fresh.preview_url) };
    } catch {
      result = { source, state: 'failed' };
    }
    setRecovery((latest) => (latest === request ? result : latest));
  }

  const image =
    current?.state === 'loading' || current?.state === 'failed' ? (
      <span className={styles.previewMessage} role="status">
        {current.state === 'loading' ? 'Refreshing preview…' : 'PNG preview unavailable'}
      </span>
    ) : (
      <img
        src={current?.state === 'retried' ? current.url : source}
        alt={onOpen ? '' : `${post.name} approved artwork`}
        width={post.width}
        height={post.height}
        loading={onOpen ? 'lazy' : 'eager'}
        referrerPolicy="no-referrer"
        onError={() => {
          if (current) setRecovery({ source, state: 'failed' });
          else void refresh();
        }}
      />
    );

  return (
    <div className={onOpen ? styles.thumbnail : styles.largePreview}>
      {onOpen ? (
        <button
          className={styles.previewTrigger}
          type="button"
          aria-label={`Preview ${post.name}`}
          onClick={onOpen}
        >
          {image}
        </button>
      ) : (
        image
      )}
      {current?.state === 'failed' ? (
        <Button className={styles.retryPreview} onClick={() => void refresh()}>
          Retry preview
        </Button>
      ) : null}
    </div>
  );
}
