import { fontKey, fontRequirement, type FontRequirement } from '../layout/fontRequirement';
import type { SceneFonts } from '../layout/loadFonts';
import type {
  ContentAssetId,
  DesignDocument,
  DesignLayer,
  DesignLayerImage,
  DesignLayerText,
} from '../model';

export interface SceneImage {
  url: string;
  width: number;
  height: number;
}

export type SceneImages = ReadonlyMap<ContentAssetId, SceneImage>;

type ImageIssue = {
  kind: 'missing-image' | 'missing-mask';
  layerId: string;
  assetId: ContentAssetId;
};

export type SceneIssue =
  ImageIssue | { kind: 'failed-font'; layerId: string; font: FontRequirement; error: string };

export function layerAssetIds(layer: DesignLayer): ContentAssetId[] {
  if (layer.type === 'image') {
    const { asset_id, mask_asset_id } = layer.props;
    return mask_asset_id ? [asset_id, mask_asset_id] : [asset_id];
  }
  return layer.type === 'text' && layer.props.font_asset_id ? [layer.props.font_asset_id] : [];
}

export function collectSceneResources(document: DesignDocument) {
  const assetIds = new Set<ContentAssetId>();
  const fonts = new Map<string, FontRequirement>();
  for (const layer of document.layers) {
    for (const id of layerAssetIds(layer)) assetIds.add(id);
    if (layer.type === 'text') {
      const font = fontRequirement(layer.props);
      fonts.set(fontKey(font), font);
    }
  }
  return { assetIds: [...assetIds], fonts: [...fonts.values()] };
}

function resolveImage(images: SceneImages, assetId: ContentAssetId) {
  const image = images.get(assetId);
  if (
    image?.url &&
    Number.isFinite(image.width) &&
    Number.isFinite(image.height) &&
    image.width > 0 &&
    image.height > 0
  )
    return image;
  return undefined;
}

export function resolveImageLayer(
  layer: DesignLayerImage,
  images: SceneImages,
): { image: SceneImage; mask: SceneImage | undefined } | { issues: [ImageIssue, ...ImageIssue[]] } {
  const { asset_id, mask_asset_id } = layer.props;
  const image = resolveImage(images, asset_id);
  const mask = mask_asset_id ? resolveImage(images, mask_asset_id) : undefined;
  const missingMask: ImageIssue | undefined =
    mask_asset_id && !mask
      ? { kind: 'missing-mask', layerId: layer.id, assetId: mask_asset_id }
      : undefined;
  if (!image) {
    const missingImage: ImageIssue = {
      kind: 'missing-image',
      layerId: layer.id,
      assetId: asset_id,
    };
    return { issues: missingMask ? [missingImage, missingMask] : [missingImage] };
  }
  return missingMask ? { issues: [missingMask] } : { image, mask };
}

export function fontIssue(layer: DesignLayerText, fonts: SceneFonts): SceneIssue | undefined {
  const font = fontRequirement(layer.props);
  const result = fonts.get(fontKey(font));
  const error =
    result?.status === 'failed'
      ? result.error
      : font.assetId && !result
        ? 'Brand font has not been loaded'
        : undefined;
  if (error !== undefined) return { kind: 'failed-font', layerId: layer.id, font, error };
  return undefined;
}

export function collectSceneIssues(
  document: DesignDocument,
  images: SceneImages,
  fonts: SceneFonts,
) {
  const issues: SceneIssue[] = [];
  for (const layer of document.layers) {
    if (layer.hidden) continue;
    if (layer.type === 'image') {
      const resources = resolveImageLayer(layer, images);
      if ('issues' in resources) issues.push(...resources.issues);
    }
    if (layer.type === 'text') {
      const issue = fontIssue(layer, fonts);
      if (issue) issues.push(issue);
    }
  }
  return issues;
}
