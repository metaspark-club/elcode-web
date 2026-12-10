import { queryOptions, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '../../../api/ApiProvider';
import { getDesignAssetLinks, getDesignAssets, type DesignAsset } from '../../../api/designs';
import { fontKey, loadFonts, type FontRequirement, type FontLoadResult } from '../layout';
import type { ContentAssetId, DesignDocument } from '../model';
import { collectSceneResources, type SceneImage } from './sceneResources';
import { queryKeys } from '../../../api/queryKeys';

function fontQuery(
  brandId: string,
  font: FontRequirement,
  getUrl: () => Promise<string | undefined>,
) {
  return queryOptions({
    queryKey: queryKeys.designFont(brandId, fontKey(font)),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async () => {
      const url = await getUrl();
      const loaded = (
        await loadFonts([font], new Map(font.assetId && url ? [[font.assetId, url]] : []))
      ).get(fontKey(font));
      if (!loaded || loaded.status === 'failed')
        throw new Error(loaded?.error ?? 'Could not load the font.');
      return loaded;
    },
  });
}

async function imageSize(
  url: string,
  signal: AbortSignal,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    function cleanUp() {
      signal.removeEventListener('abort', abort);
      image.onload = null;
      image.onerror = null;
    }
    function abort() {
      cleanUp();
      image.removeAttribute('src');
      reject(new DOMException('Image loading was aborted.', 'AbortError'));
    }
    image.onload = () => {
      cleanUp();
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      cleanUp();
      reject(new Error('Could not open the image.'));
    };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    else image.src = url;
  });
}

export function useDesignAssetLinks(brandId: string, assetIds: readonly ContentAssetId[]) {
  const client = useApiClient();
  const ids = [...new Set(assetIds)].sort();
  return useQuery({
    queryKey: queryKeys.designAssets(brandId, ids),
    enabled: ids.length > 0,
    queryFn: async ({ signal }) => {
      const requestedAt = Date.now();
      const assets = await getDesignAssetLinks(client, brandId, ids, signal);
      const refreshAt = Math.min(
        ...assets.map(({ expires_in }) => {
          const ttl = expires_in * 1000;
          return requestedAt + ttl - Math.min(30_000, ttl / 2);
        }),
      );
      return { assets, refreshAt };
    },
    staleTime: ({ state }) => Math.max(0, (state.data?.refreshAt ?? 0) - state.dataUpdatedAt),
    refetchInterval: ({ state }) => {
      if (state.status === 'error') return 5000;
      const refreshAt = state.data?.refreshAt;
      return refreshAt !== undefined && Number.isFinite(refreshAt)
        ? Math.max(250, refreshAt - Date.now())
        : false;
    },
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });
}

export function useDesignResources(
  brandId: string,
  document: DesignDocument | undefined,
  candidates: readonly ContentAssetId[] = [],
  layoutFonts: readonly FontRequirement[] = [],
) {
  const client = useApiClient();
  const cache = useQueryClient();
  const { assetIds, fonts: documentFonts } = document
    ? collectSceneResources(document)
    : { assetIds: [], fonts: [] };
  const requirements = new Map(
    [...documentFonts, ...layoutFonts].map((font) => [fontKey(font), font]),
  );
  const documentFontKeys = new Set(documentFonts.map(fontKey));
  const layoutAssetIds = layoutFonts.flatMap(({ assetId }) => (assetId ? [assetId] : []));
  const links = useDesignAssetLinks(brandId, [...assetIds, ...candidates, ...layoutAssetIds]);
  const assets = new Map<ContentAssetId, DesignAsset>(
    links.data?.assets.map((asset) => [asset.asset_id, asset]),
  );
  const imageAssets = [...assets.values()].filter(({ content_type }) =>
    content_type.startsWith('image/'),
  );
  const unknownSizes = imageAssets.filter(({ width, height }) => !width || !height);
  const sizes = useQueries({
    queries: unknownSizes.map(({ asset_id, download_url }) => ({
      queryKey: queryKeys.designImageSize(brandId, asset_id, download_url),
      queryFn: ({ signal }: { signal: AbortSignal }) => imageSize(download_url, signal),
      staleTime: Infinity,
    })),
  });
  const images = new Map<ContentAssetId, SceneImage>();
  for (const asset of imageAssets) {
    if (asset.width && asset.height) {
      images.set(asset.asset_id, {
        url: asset.download_url,
        width: asset.width,
        height: asset.height,
      });
    }
  }
  unknownSizes.forEach((asset, index) => {
    const size = sizes[index]?.data;
    if (size) images.set(asset.asset_id, { url: asset.download_url, ...size });
  });

  const fontResults = useQueries({
    queries: [...requirements.values()].map((font) => {
      const url = font.assetId ? assets.get(font.assetId)?.download_url : undefined;
      return {
        ...fontQuery(brandId, font, () => Promise.resolve(url)),
        enabled: !font.assetId || !!url,
      };
    }),
  });
  const fonts = new Map<string, FontLoadResult>();
  const failedFonts = new Set<string>();
  let fontsPending = false;
  let layoutFontsPending = false;
  [...requirements].forEach(([key, font], index) => {
    const result = fontResults[index];
    if (result?.data) fonts.set(key, result.data);
    else if (result?.error || (font.assetId && !assets.has(font.assetId) && !links.isFetching)) {
      const error = result?.error?.message ?? 'Could not get the font file.';
      fonts.set(key, { font, status: 'failed', error });
      if (documentFontKeys.has(key)) failedFonts.add(font.family);
    } else if (documentFontKeys.has(key)) fontsPending = true;
    else layoutFontsPending = true;
  });

  function prepareFont(font: FontRequirement) {
    return cache.query(
      fontQuery(brandId, font, async () => {
        if (!font.assetId) return undefined;
        const current = assets.get(font.assetId);
        if (current) return current.download_url;
        const result = await getDesignAssets(client, brandId, [font.assetId]);
        return result.assets.find(({ asset_id }) => asset_id === font.assetId)?.download_url;
      }),
    );
  }

  return {
    assets,
    images,
    fonts,
    fontsPending,
    layoutFontsPending,
    imagesPending:
      (links.isPending && links.isFetching) ||
      sizes.some((size) => size.isPending && size.isFetching),
    failedFonts: [...failedFonts],
    links,
    prepareFont,
  };
}
