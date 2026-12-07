import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import { factsKey } from '../../api/facts';
import {
  assetsKey,
  createAssetRevision,
  getAssetDownload,
  setAssetArchived,
  useAsset,
  type SourceFile,
  type SourceRevision,
} from '../../api/assets';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, evidencePath, intelligencePath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import buttonStyles from '../../components/Button/Button.module.css';
import { Dialog } from '../../components/Dialog/Dialog';
import { FileTile } from './FileTile';
import { PhotoProposal } from './PhotoProposal';
import {
  acceptFor,
  assetDate,
  materialTypes,
  storageUrl,
  uploadAsset,
  uploadError,
  uploadSteps,
  validateFile,
} from './assetFiles';
import styles from './Assets.module.css';

function fileSize(bytes: number) {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

export function AssetDetailsDialog({
  brandId,
  file,
  onClose,
  onCollectionChange,
}: {
  brandId: string;
  file: SourceFile;
  onClose: () => void;
  onCollectionChange: (file: SourceFile) => void;
}) {
  const timeZone = useDisplayTimeZone();
  const client = useApiClient();
  const { slug } = useCurrentBrand();
  const cache = useQueryClient();
  const detail = useAsset(client, brandId, file.id);
  const current = detail.data?.file;
  const revisions = detail.data?.revisions.slice().sort((a, b) => b.revision - a.revision);
  const latest = revisions?.find((revision) => revision.revision === current?.current_revision);
  const [replacement, setReplacement] = useState<{
    file: File;
    expectedRevision: number | null;
  }>();
  const [inputVersion, setInputVersion] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function replace(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || current.kind === 'note' || !replacement || busy) return;
    const validation = validateFile(replacement.file, current.kind);
    setError(validation ?? '');
    setNotice('');
    if (validation) return;
    setBusy(uploadSteps.preparing);
    try {
      const stored = await uploadAsset(
        client,
        brandId,
        replacement.file,
        (sha256) =>
          createAssetRevision(client, brandId, current.id, {
            expected_revision: replacement.expectedRevision,
            original_filename: replacement.file.name,
            size_bytes: replacement.file.size,
            sha256,
          }),
        (step) => {
          setBusy(uploadSteps[step]);
        },
      );
      setNotice(`Version ${String(stored.revision)} stored.`);
      setReplacement(undefined);
      setInputVersion((version) => version + 1);
    } catch (failure) {
      setError(uploadError(failure));
      if (failure instanceof ApiRequestError && failure.status === 409) {
        setReplacement(undefined);
        setInputVersion((version) => version + 1);
      }
    } finally {
      await cache.invalidateQueries({ queryKey: assetsKey(brandId) });
      // The file's facts may change whether they can be used in posts (D-31).
      void cache.invalidateQueries({ queryKey: factsKey(brandId) });
      setBusy('');
    }
  }

  async function changeCollection() {
    if (!current || busy) return;
    setError('');
    setNotice('');
    setBusy(current.archived ? 'Restoring file…' : 'Archiving file…');
    try {
      const changed = await setAssetArchived(client, brandId, current.id, !current.archived);
      await cache.invalidateQueries({ queryKey: assetsKey(brandId) });
      // The file's facts may change whether they can be used in posts (D-31).
      void cache.invalidateQueries({ queryKey: factsKey(brandId) });
      onCollectionChange(changed);
    } catch (failure) {
      setError(uploadError(failure));
    } finally {
      setBusy('');
    }
  }

  async function download(revision: SourceRevision) {
    if (busy) return;
    setError('');
    setNotice('');
    setBusy('Preparing download…');
    try {
      const signed = await getAssetDownload(client, brandId, file.id, revision.revision);
      const link = document.createElement('a');
      link.href = storageUrl(signed.download_url);
      link.download = revision.original_filename ?? file.name;
      link.referrerPolicy = 'no-referrer';
      link.click();
      setNotice(`Download requested for version ${String(revision.revision)}.`);
    } catch (failure) {
      setError(uploadError(failure));
    } finally {
      setBusy('');
    }
  }

  const actionsDisabled = Boolean(busy) || detail.isError;
  return (
    <Dialog
      open
      title={current?.name ?? file.name}
      onClose={onClose}
      dismissDisabled={Boolean(busy)}
    >
      <div className={styles.stack}>
        {detail.isPending ? <p role="status">Loading file history…</p> : null}
        {detail.isError ? (
          <div className={styles.error}>
            <p role="alert">Couldn’t load file history. {detail.error.message}</p>
            <Button
              disabled={detail.isFetching || Boolean(busy)}
              onClick={() => {
                void detail.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : null}
        {current && revisions ? (
          <>
            <FileTile
              name={latest?.original_filename ?? current.name}
              kind={current.kind}
              preview={{ brandId, fileId: current.id, revision: current.current_revision }}
              size="large"
            />
            <dl className={styles.metadata}>
              <div>
                <dt>Material type</dt>
                <dd>{materialTypes[current.kind]}</dd>
              </div>
              <div>
                <dt>Collection</dt>
                <dd>{current.archived ? 'Archived' : 'Current'}</dd>
              </div>
              <div>
                <dt>Current version</dt>
                <dd>
                  {latest
                    ? `v${String(latest.revision)} · ${fileSize(latest.size_bytes)}`
                    : 'No stored version'}
                </dd>
              </div>
              {latest?.original_filename ? (
                <div>
                  <dt>Original filename</dt>
                  <dd>{latest.original_filename}</dd>
                </div>
              ) : null}
            </dl>
            {current.kind === 'photo' && latest?.processing_state === 'stored' ? (
              <>
                <PhotoProposal brandId={brandId} fileId={current.id} version={latest.revision} />
                {!current.archived ? (
                  <div className={styles.actions}>
                    <Link
                      className={[buttonStyles.button, buttonStyles.outline].join(' ')}
                      to={{
                        pathname: brandPath(slug, intelligencePath),
                        search: new URLSearchParams({
                          tab: 'reviews',
                          asset: current.id,
                        }).toString(),
                      }}
                    >
                      Review photo usage
                    </Link>
                  </div>
                ) : null}
              </>
            ) : null}
            {latest?.replacement_text != null ? (
              <label className={styles.field}>
                Original reference text
                <textarea rows={4} readOnly value={latest.replacement_text} />
              </label>
            ) : null}
            {latest?.original_filename && current.kind !== 'note' ? (
              <div className={styles.actions}>
                <Button
                  disabled={actionsDisabled}
                  onClick={() => {
                    void download(latest);
                  }}
                >
                  Download original
                </Button>
              </div>
            ) : null}
            <section className={styles.history} aria-label="Versions and file management">
              <h3>Versions &amp; file management</h3>
              <ol className={styles.rows}>
                {revisions.map((revision) => (
                  <li key={revision.id} className={styles.historyRow}>
                    <div>
                      <p>
                        <strong>v{revision.revision}</strong> ·{' '}
                        {revision.original_filename ?? current.name}
                      </p>
                      <p className={styles.help}>
                        <time dateTime={revision.updated_at}>
                          {assetDate(revision.updated_at, timeZone)}
                        </time>
                        {' · '}
                        {revision.processing_state === 'stored' ? 'Stored' : 'Pending upload'}
                      </p>
                    </div>
                    <div className={styles.actions}>
                      {current.kind !== 'photo' &&
                      revision.processing_state === 'stored' &&
                      !actionsDisabled ? (
                        <Link
                          className={[buttonStyles.button, buttonStyles.outline].join(' ')}
                          to={evidencePath(slug, current.id, revision.revision)}
                        >
                          View evidence for v{revision.revision}
                        </Link>
                      ) : null}
                      {current.kind !== 'note' &&
                      revision.processing_state === 'stored' &&
                      revision.original_filename ? (
                        <Button
                          disabled={actionsDisabled}
                          onClick={() => {
                            void download(revision);
                          }}
                        >
                          Download v{revision.revision}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
              {current.kind !== 'note' && !current.archived ? (
                <form
                  className={styles.stack}
                  onSubmit={(event) => {
                    void replace(event);
                  }}
                >
                  <label className={styles.field}>
                    Replacement original (up to 20 MiB)
                    <input
                      key={inputVersion}
                      type="file"
                      accept={acceptFor(current.kind)}
                      disabled={actionsDisabled}
                      onChange={(event) => {
                        const selected = event.currentTarget.files?.[0];
                        setReplacement(
                          selected
                            ? { file: selected, expectedRevision: current.current_revision }
                            : undefined,
                        );
                        setError('');
                        setNotice('');
                      }}
                    />
                  </label>
                  <div className={styles.actions}>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={!replacement || actionsDisabled}
                    >
                      Save new version
                    </Button>
                  </div>
                </form>
              ) : null}
              <div className={styles.actions}>
                <Button
                  disabled={actionsDisabled}
                  onClick={() => {
                    void changeCollection();
                  }}
                >
                  {current.archived ? 'Restore file' : 'Archive file'}
                </Button>
              </div>
            </section>
          </>
        ) : null}
        <p role="status" className={busy || notice ? styles.help : 'visually-hidden'}>
          {busy || notice}
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
