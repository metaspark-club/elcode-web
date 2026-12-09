import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { getAssetDownload } from '../../api/assets';
import { storageUrl } from './assetFiles';
import styles from './Assets.module.css';
import { queryKeys } from '../../api/queryKeys';

const maxActiveLinks = 3;
const waiting: (() => Promise<void>)[] = [];
let activeLinks = 0;

function startNextLink() {
  const next = activeLinks < maxActiveLinks ? waiting.shift() : undefined;
  if (!next) return;
  activeLinks++;
  void next().finally(() => {
    activeLinks--;
    startNextLink();
  });
}

function queueLink<T>(signal: AbortSignal, request: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    waiting.push(async () => {
      try {
        // A file may be filtered out or the user may switch brands while it waits.
        signal.throwIfAborted();
        resolve(await request());
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Couldn’t prepare the photo preview.'));
      }
    });
    startNextLink();
  });
}

type PreviewLink = { url: string; expiresIn: number };

export function PhotoPreview({
  brandId,
  fileId,
  revision,
  name,
  fallback,
}: {
  brandId: string;
  fileId: string;
  revision: number;
  name: string;
  fallback: ReactNode;
}) {
  const client = useApiClient();
  const link = useQuery({
    queryKey: queryKeys.assetPreview(brandId, fileId, revision),
    queryFn: ({ signal }) =>
      queueLink<PreviewLink>(signal, async () => {
        const signed = await getAssetDownload(client, brandId, fileId, revision, signal);
        return { url: storageUrl(signed.download_url), expiresIn: signed.expires_in };
      }),
    staleTime: (query) => (query.state.data?.expiresIn ?? 0) * 1000,
    structuralSharing: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const [image, setImage] = useState<{ link: PreviewLink; loaded: boolean }>();
  const retried = useRef(false);
  const current = link.data;
  const loaded = image?.link === current && image?.loaded;
  if (!current || link.isFetching || link.isError || (image?.link === current && !loaded)) {
    return fallback;
  }

  return (
    <>
      {loaded ? null : fallback}
      <img
        key={link.dataUpdatedAt}
        alt={name}
        className={styles.preview}
        decoding="async"
        hidden={!loaded}
        referrerPolicy="no-referrer"
        src={current.url}
        onLoad={() => {
          setImage({ link: current, loaded: true });
        }}
        onError={() => {
          setImage({ link: current, loaded: false });
          if (retried.current) return;
          retried.current = true;
          void link.refetch({ cancelRefetch: false });
        }}
      />
    </>
  );
}
