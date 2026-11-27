import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon/Icon';
import type { SourceFile } from '../../api/assets';
import { fileExtension, materialTypes } from './assetFiles';
import { PhotoPreview } from './PhotoPreview';
import styles from './Assets.module.css';

export function FileTile({
  name,
  kind,
  preview,
  size = 'card',
}: {
  name: string;
  kind: SourceFile['kind'];
  preview?: { brandId: string; fileId: string; revision: number | null };
  size?: 'card' | 'large' | 'thumb';
}) {
  const tile = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  // The asset list identifies JPEG/PNG uploads by kind and may contain custom display names.
  const revision = preview?.revision;
  const canPreview = kind === 'photo' && preview !== undefined && revision != null;
  useEffect(() => {
    if (!canPreview || visible || !tile.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(tile.current);
    return () => {
      observer.disconnect();
    };
  }, [canPreview, visible]);

  const extension = fileExtension(name).slice(1);
  const fallback = (
    <div className={styles.tileFallback} aria-hidden="true">
      <Icon name={kind === 'photo' ? 'photo' : 'file'} />
      <span>
        {kind !== 'note' && extension.length <= 5 && extension
          ? extension.toUpperCase()
          : materialTypes[kind]}
      </span>
    </div>
  );
  return (
    <div
      className={
        size === 'large' ? styles.largeTile : size === 'thumb' ? styles.thumbTile : styles.tile
      }
      ref={tile}
    >
      {canPreview && visible ? (
        <PhotoPreview
          key={JSON.stringify([preview.brandId, preview.fileId, revision])}
          brandId={preview.brandId}
          fileId={preview.fileId}
          revision={revision}
          name={name}
          fallback={fallback}
        />
      ) : (
        fallback
      )}
    </div>
  );
}
