import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useApiClient } from '../../../api/ApiProvider';
import { assetsKey, getAsset, useAssets } from '../../../api/assets';
import { factsKey } from '../../../api/facts';
import { nextActionKey } from '../../../api/knowledge';
import { getSourceUsage, reviewQueueKey, sourceUsageKey } from '../../../api/sourceUsage';
import { Button } from '../../../components/Button/Button';
import { Dialog } from '../../../components/Dialog/Dialog';
import { useFocusAfterClose } from '../../../components/Dialog/useFocusAfterClose';
import { AddAssetsDialog } from '../../assets/AddAssetsDialog';
import { photoAssetId, postPhotoBlock } from '../../assets/postPhotos';
import type { ReviewTarget } from '../../review-queue/ReviewQueue';
import { ReviewUsageDialog } from '../../review-queue/ReviewUsageDialog';
import { useDesignAssetLinks } from '../render/useDesignResources';
import styles from './ImagePicker.module.css';

const photoUpload = {
  kind: 'photo',
  title: 'Upload a photo',
  help: 'Choose a JPEG or PNG up to 20 MiB. After it is stored, review its usage rights and consent.',
  submit: 'Upload photo',
} as const;

export function ImagePicker({
  brandId,
  title,
  onClose,
  onChoose,
  onUnsavedChange,
}: {
  brandId: string;
  title: string;
  onClose: () => void;
  onChoose: (assetId: string, name: string) => void;
  onUnsavedChange: (unsaved: boolean) => void;
}) {
  const client = useApiClient();
  const cache = useQueryClient();
  const files = useAssets(client, brandId, false, true);
  const [search, setSearch] = useState('');
  const [upload, setUpload] = useState(false);
  const [review, setReview] = useState<ReviewTarget>();
  const [checkingUpload, setCheckingUpload] = useState(false);
  const [notice, setNotice] = useState('');
  const searchField = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const focusAfterSubdialog = useFocusAfterClose(upload || !!review || checkingUpload);
  const photos = (files.data ?? []).filter(
    (file) => file.brand_id === brandId && file.kind === 'photo' && !file.archived,
  );
  const decisions = useQueries({
    queries: photos.map((file) => ({
      queryKey: sourceUsageKey(brandId, file.id, file.current_revision ?? 0),
      enabled: file.current_revision !== null,
      queryFn: ({ signal }) =>
        getSourceUsage(client, brandId, file.id, file.current_revision ?? 0, signal),
    })),
  });
  const entries = photos.map((file, index) => {
    const decision = decisions[index];
    const checking = file.current_revision !== null && !!decision?.isFetching;
    return {
      file,
      assetId: photoAssetId(file.id),
      reason: checking
        ? 'Checking usage…'
        : postPhotoBlock(brandId, file, decision?.isSuccess ? decision.data : undefined),
      checking,
    };
  });
  const eligible =
    !files.isError && !files.isFetching ? entries.filter(({ reason }) => !reason) : [];
  const links = useDesignAssetLinks(
    brandId,
    eligible.map(({ assetId }) => assetId),
  );
  const urls = new Map(
    links.isError
      ? []
      : links.data?.assets
          .filter(({ content_type }) => content_type.startsWith('image/'))
          .map(({ asset_id, download_url }) => [asset_id, download_url]),
  );
  const matches = (name: string) => name.toLowerCase().includes(search.trim().toLowerCase());
  const choices = eligible.filter(({ file, assetId }) => matches(file.name) && urls.has(assetId));
  const checking =
    files.isPending ||
    files.isFetching ||
    entries.some((entry) => entry.checking) ||
    (eligible.length > 0 && links.isPending);
  const unavailable = entries.flatMap((entry) => {
    if (!matches(entry.file.name) || entry.checking || files.isError) return [];
    const reason =
      entry.reason ??
      (links.isSuccess && !links.isFetching && !urls.has(entry.assetId)
        ? 'The stored image could not be located.'
        : undefined);
    return reason ? [{ file: entry.file, reason, needsReview: !!entry.reason }] : [];
  });

  async function reviewUploaded(fileId: string) {
    setUpload(false);
    setSearch('');
    setCheckingUpload(true);
    setNotice('');
    try {
      const { file } = await getAsset(client, brandId, fileId);
      if (
        file.brand_id === brandId &&
        file.kind === 'photo' &&
        !file.archived &&
        file.current_revision !== null
      ) {
        setReview({ file, version: file.current_revision });
      } else {
        setNotice('The upload is not available for a usage review. Refresh photos to check again.');
      }
    } catch {
      setNotice('Could not open the usage review. Refresh photos to check the upload.');
    } finally {
      focusAfterSubdialog(() => uploadButton.current);
      setCheckingUpload(false);
    }
  }

  function closeReview() {
    const fileId = review?.file.id;
    focusAfterSubdialog(() => {
      if (!fileId) return searchField.current;
      const dialog = searchField.current?.closest('dialog');
      const trigger = Array.from(
        dialog?.querySelectorAll<HTMLButtonElement>('[data-review-file]') ?? [],
      ).find((button) => button.dataset.reviewFile === fileId);
      return trigger ?? searchField.current;
    });
    setReview(undefined);
  }

  if (upload) {
    return (
      <AddAssetsDialog
        brandId={brandId}
        fixed={photoUpload}
        onClose={() => {
          focusAfterSubdialog(() => uploadButton.current);
          setUpload(false);
        }}
        onSaved={(_count, [fileId]) => {
          if (fileId) void reviewUploaded(fileId);
        }}
      />
    );
  }

  if (review) {
    return (
      <ReviewUsageDialog
        brandId={brandId}
        target={review}
        onClose={closeReview}
        onUnsavedChange={onUnsavedChange}
        onSaved={async ({ file_id, source_revision }) => {
          await Promise.all([
            cache.invalidateQueries({
              queryKey: sourceUsageKey(brandId, file_id, source_revision),
            }),
            cache.invalidateQueries({ queryKey: assetsKey(brandId) }),
            cache.invalidateQueries({ queryKey: reviewQueueKey(brandId) }),
            cache.invalidateQueries({ queryKey: nextActionKey(brandId) }),
            cache.invalidateQueries({ queryKey: factsKey(brandId) }),
          ]);
          closeReview();
        }}
        onSourceChanged={() => {
          void cache.invalidateQueries({ queryKey: assetsKey(brandId) });
          setNotice('The photo changed in the library. Review its current version to continue.');
          closeReview();
        }}
      />
    );
  }

  return (
    <Dialog open title={title} onClose={onClose}>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          Search photos
          <input
            ref={searchField}
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </label>
        <Button
          ref={uploadButton}
          disabled={checkingUpload}
          onClick={() => {
            setUpload(true);
          }}
        >
          Upload photo
        </Button>
      </div>
      <p>Choose a current photo approved for use in posts.</p>
      {checkingUpload ? <p role="status">Checking the stored upload…</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {files.isError || links.isError || notice || decisions.some(({ isError }) => isError) ? (
        <div className={styles.toolbar}>
          <p role="status">Some photos or usage decisions could not be loaded.</p>
          <Button
            onClick={() => {
              setNotice('');
              void files.refetch();
              if (eligible.length) void links.refetch();
              void Promise.all(
                decisions.filter(({ isError }) => isError).map((result) => result.refetch()),
              );
            }}
          >
            Refresh photos
          </Button>
        </div>
      ) : null}
      {checking ? <p role="status">Checking photos for use in posts…</p> : null}
      {choices.length ? (
        <ul className={styles.choices} aria-label="Photos eligible for posts">
          {choices.map(({ file, assetId }) => (
            <li key={file.id}>
              <Button
                className={styles.choice}
                onClick={() => {
                  onChoose(assetId, file.name);
                }}
              >
                <img src={urls.get(assetId)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                <span>{file.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : !checking && !files.isError && !links.isError ? (
        <p role="status">
          {search.trim()
            ? 'No eligible photos match your search.'
            : 'There are no photos available for posts.'}
        </p>
      ) : null}
      {unavailable.length > 0 && (
        <details className={styles.unavailable} open>
          <summary>Photos unavailable for posts</summary>
          <ul>
            {unavailable.map(({ file, reason, needsReview }) => {
              const version = file.current_revision;
              return (
                <li key={file.id}>
                  <div>
                    <strong>{file.name}</strong>
                    <p>{reason}</p>
                  </div>
                  {version !== null && needsReview ? (
                    <Button
                      data-review-file={file.id}
                      onClick={() => {
                        setReview({ file, version });
                      }}
                    >
                      Review usage<span className="visually-hidden"> for {file.name}</span>
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </Dialog>
  );
}
