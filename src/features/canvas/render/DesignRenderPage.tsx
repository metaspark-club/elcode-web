import { validate } from '@elcode-org/contracts';
import { useLayoutEffect, useRef } from 'react';
import { useLoaderData } from 'react-router';
import { createBrowserMeasurer, layoutDocument, loadFonts, type MeasureText } from '../layout';
import type { DesignDocument } from '../model';
import { DesignScene, type DesignSceneProps } from './DesignScene';
import styles from './DesignRenderPage.module.css';
import { collectSceneResources, type SceneImage } from './sceneResources';

declare global {
  interface Window {
    __ELCODE_RENDER__?: unknown;
  }
}

type ImageInput = Pick<SceneImage, 'url'> & Partial<Pick<SceneImage, 'width' | 'height'>>;
type RenderResult = { scene: DesignSceneProps } | { error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUrl(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isImage(value: unknown): value is ImageInput {
  return (
    isRecord(value) &&
    isUrl(value.url) &&
    (value.width === undefined || isSize(value.width)) &&
    (value.height === undefined || isSize(value.height))
  );
}

async function decodeImage({ url, width, height }: ImageInput): Promise<SceneImage> {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (!isSize(image.naturalWidth) || !isSize(image.naturalHeight)) {
    throw new Error('Invalid image dimensions');
  }
  return { url, width: width ?? image.naturalWidth, height: height ?? image.naturalHeight };
}

export async function loadDesignRender(): Promise<RenderResult> {
  const input = window.__ELCODE_RENDER__;
  if (input === undefined) return { error: 'Missing render input' };
  if (!isRecord(input) || !isRecord(input.images) || !isRecord(input.fonts)) {
    return { error: 'Invalid render input' };
  }
  if (!validate('design-document', input.document).valid)
    return { error: 'Invalid design document' };
  const design = input.document as DesignDocument;

  const imageInputs = new Map<string, ImageInput>();
  for (const [id, image] of Object.entries(input.images)) {
    if (!isImage(image)) return { error: 'Invalid image input' };
    imageInputs.set(id, image);
  }
  for (const layer of design.layers) {
    if (layer.type !== 'image') continue;
    const { asset_id, mask_asset_id } = layer.props;
    if (!imageInputs.has(asset_id) || (mask_asset_id && !imageInputs.has(mask_asset_id))) {
      return { error: 'Missing image asset' };
    }
  }

  const fontUrls = new Map<string, string>();
  for (const [id, url] of Object.entries(input.fonts)) {
    if (!isUrl(url)) return { error: 'Invalid font input' };
    fontUrls.set(id, url);
  }
  const { fonts: requirements } = collectSceneResources(design);
  const requiredFontIds = new Set(requirements.map(({ assetId }) => assetId));
  for (const id of requiredFontIds) {
    if (id && !fontUrls.has(id)) return { error: 'Missing font asset' };
  }
  for (const id of fontUrls.keys()) {
    if (!requiredFontIds.has(id))
      requirements.push({ assetId: id, family: id, weight: 400, italic: false });
  }

  const [images, fonts] = await Promise.all([
    Promise.all(
      Array.from(imageInputs, async ([id, image]) => [id, await decodeImage(image)] as const),
    ).then(
      (entries) => new Map(entries),
      () => null,
    ),
    loadFonts(requirements, fontUrls),
  ]);
  if (!images) return { error: 'Could not decode an image' };
  if ([...fonts.values()].some(({ status }) => status === 'failed')) {
    return { error: 'Could not load a font' };
  }

  try {
    await document.fonts.ready;
  } catch {
    return { error: 'Could not load fonts' };
  }
  try {
    let measure: MeasureText | undefined;
    const laidOut = layoutDocument(design, (text, props) =>
      (measure ??= createBrowserMeasurer())(text, props),
    );
    return { scene: { document: laidOut, images, fonts } };
  } catch {
    return { error: 'Could not lay out text' };
  }
}

function imagePainted(image: SVGImageElement): Promise<unknown> {
  // Browsers have SVGImageElement.decode(); TypeScript's DOM types and jsdom do not.
  const { decode } = image as SVGImageElement & { decode?: () => Promise<void> };
  if (decode) return decode.call(image);
  return new Promise((resolve, reject) => {
    image.addEventListener('load', resolve, { once: true });
    image.addEventListener('error', reject, { once: true });
  });
}

function failRender(error: string) {
  document.body.dataset.renderError = error;
  document.body.dataset.renderState = 'failed';
}

export function DesignRenderPage() {
  const result = useLoaderData<typeof loadDesignRender>();
  const poster = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = poster.current;
    if ('error' in result) failRender(result.error);
    if (!node) return clearRenderState;

    // The SVG loads its image references separately from the preloader. decode() settles even
    // when the load event already fired or never fires (images inside masks).
    let frame = 0;
    let cancelled = false;
    node.hidden = false;
    void Promise.all(Array.from(node.querySelectorAll('image'), imagePainted)).then(
      () => {
        if (cancelled) return;
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            document.body.dataset.renderState = 'ready';
          });
        });
      },
      () => {
        if (cancelled) return;
        node.hidden = true;
        failRender('Could not paint an image');
      },
    );

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearRenderState();
    };
  }, [result]);

  return 'scene' in result ? (
    <div ref={poster} className={styles.poster}>
      <DesignScene {...result.scene} />
    </div>
  ) : null;
}

function clearRenderState() {
  delete document.body.dataset.renderState;
  delete document.body.dataset.renderError;
}
