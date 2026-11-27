import type { JSX } from 'react';
import type { StrategyVersion } from '../../api/strategy';
import { FileTile } from '../assets/FileTile';
import styles from './VersionView.module.css';

const formats: Record<string, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'font/ttf': 'TTF',
  'font/otf': 'OTF',
  'font/woff': 'WOFF',
  'font/woff2': 'WOFF2',
};
export function FrozenFiles({
  brandId,
  assets,
}: {
  brandId: string;
  assets: StrategyVersion['assets'];
}): JSX.Element {
  return (
    <section className={styles.card} aria-labelledby="version-files">
      <header className={styles.cardHeader}>
        <h2 id="version-files">Files in this version</h2>
        {assets.length ? (
          <span className={styles.count}>
            {assets.length} {assets.length === 1 ? 'file' : 'files'}
          </span>
        ) : null}
      </header>
      {assets.length ? (
        <ul className={styles.files}>
          {assets.map((file) => (
            <li key={file.file_id}>
              <FileTile
                size="thumb"
                name={file.name}
                kind={file.kind}
                preview={{ brandId, fileId: file.file_id, revision: file.revision }}
              />
              <div>
                <p className={styles.factStatement}>{file.name}</p>
                <p className={styles.factDetails}>
                  {file.kind === 'photo' ? 'Image' : 'Font'} ·{' '}
                  {formats[file.mime_type] ?? file.mime_type.split('/').at(-1)?.toUpperCase()} ·
                  Version {file.revision}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>No files were linked in this version.</p>
      )}
    </section>
  );
}
