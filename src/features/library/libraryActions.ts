import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import { downloadFinalPost } from '../../api/finalApproval';
import { libraryKey, type LibraryItem } from '../../api/library';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { storageUrl } from '../assets/assetFiles';

export function formatApprovedDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone }).format(new Date(value));
}

/** Downloads the approved PNG through the final-approval attachment route, as the post page does. */
export function useDownloadPng(item: Pick<LibraryItem, 'post_id'>) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const download = await downloadFinalPost(client, { brandId: brand.id, postId: item.post_id });
      const link = document.createElement('a');
      link.href = storageUrl(download.download_url);
      link.download = download.file_name;
      link.referrerPolicy = 'no-referrer';
      link.click();
    } catch (failure) {
      if (
        failure instanceof ApiRequestError &&
        (failure.status === 409 || failure.status === 404)
      ) {
        setError('This post is no longer approved. The library is being refreshed.');
        await cache.invalidateQueries({ queryKey: libraryKey(brand.id) });
      } else {
        setError(
          `Couldn’t download the PNG. ${failure instanceof Error ? failure.message : 'Try again.'}`,
        );
      }
    } finally {
      setPending(false);
    }
  }

  return {
    pending,
    error,
    start: () => {
      void run();
    },
  };
}
