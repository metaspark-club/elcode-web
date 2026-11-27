import { useState } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { getAssetDownload, useAsset, type SourceFile, type SourceRevision } from '../../api/assets';
import { ApiRequestError } from '../../api/client';
import { Button } from '../../components/Button/Button';
import buttonStyles from '../../components/Button/Button.module.css';
import { FileTile } from '../assets/FileTile';
import { materialTypes, storageUrl } from '../assets/assetFiles';
import { CurrentSourceDecisions } from './ReviewQueue';
import styles from './ReviewQueue.module.css';

export function SelectedSource({
  brandId,
  fileId,
  version,
  library,
  review,
  openCurrent,
}: {
  brandId: string;
  fileId: string;
  version: string | null;
  library: string;
  review: boolean;
  openCurrent: () => void;
}) {
  const asset = useAsset(useApiClient(), brandId, fileId);
  if (asset.error) {
    return (
      <section className={styles.failure} aria-label="Selected source">
        <p role="alert">Couldn’t load the selected source. {asset.error.message}</p>
        <Button disabled={asset.isFetching} onClick={() => void asset.refetch()}>
          Retry selected source
        </Button>
      </section>
    );
  }
  if (!asset.data)
    return (
      <p className={styles.message} role="status">
        Loading selected source…
      </p>
    );

  const { file, revisions } = asset.data;
  const revision = revisions.find((item) =>
    version === null ? item.revision === file.current_revision : String(item.revision) === version,
  );
  const current = revision?.revision === file.current_revision;
  const historical = version !== null && !current;
  const libraryParams = new URLSearchParams({ asset: file.id });
  if (file.archived) libraryParams.set('collection', 'archived');

  return (
    <>
      <section className={styles.source} aria-label="Selected source">
        <FileTile size="large" name={revision?.original_filename ?? file.name} kind={file.kind} />
        <div className={styles.sourceDetails}>
          <h2>{file.name}</h2>
          <p className={styles.meta}>
            {materialTypes[file.kind]}
            {revision ? ` / Version ${String(revision.revision)}` : ''}
            {revision?.original_filename && revision.original_filename !== file.name
              ? ` / ${revision.original_filename}`
              : ''}
            {file.archived ? ' / Archived' : ''}
          </p>
          {historical ? (
            <p className={styles.sourceNote}>
              {revision ? 'You’re viewing an earlier version.' : 'This version is unavailable.'}
              {file.current_revision !== null
                ? ` Current version: ${String(file.current_revision)}.`
                : ''}
            </p>
          ) : !revision ? (
            <p className={styles.sourceNote}>
              Usage review is available after the upload is complete.
            </p>
          ) : null}
          <div className={styles.sourceActions}>
            {historical && file.current_revision !== null ? (
              <Button variant="primary" onClick={openCurrent}>
                Open current version
              </Button>
            ) : null}
            {revision?.processing_state === 'stored' && file.kind !== 'note' ? (
              <DownloadSource key={revision.id} brandId={brandId} file={file} revision={revision} />
            ) : null}
            <Link
              className={[buttonStyles.button, buttonStyles.outline].join(' ')}
              to={{ pathname: library, search: libraryParams.toString() }}
            >
              Open file in library
            </Link>
          </div>
        </div>
      </section>
      {review && current && revision.processing_state === 'stored' && !file.archived ? (
        <CurrentSourceDecisions brandId={brandId} target={{ file, version: revision.revision }} />
      ) : null}
    </>
  );
}

function DownloadSource({
  brandId,
  file,
  revision,
}: {
  brandId: string;
  file: SourceFile;
  revision: SourceRevision;
}) {
  const client = useApiClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  async function download() {
    setBusy(true);
    setFailure('');
    try {
      const source = await getAssetDownload(client, brandId, file.id, revision.revision);
      const link = document.createElement('a');
      link.href = storageUrl(source.download_url);
      link.download = revision.original_filename ?? file.name;
      link.referrerPolicy = 'no-referrer';
      link.click();
    } catch (error) {
      setFailure(
        error instanceof ApiRequestError ? error.message : 'Couldn’t download the source.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button disabled={busy} onClick={() => void download()}>
        {busy ? 'Preparing download…' : 'Download source'}
      </Button>
      {failure ? (
        <p role="alert" className={styles.downloadError}>
          {failure}
        </p>
      ) : null}
    </>
  );
}
