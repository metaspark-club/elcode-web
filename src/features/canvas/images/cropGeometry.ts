import { rotate, visualBounds, type DesignBbox, type DesignImageProps, type Point } from '../model';

export type Crop = NonNullable<DesignImageProps['crop']>;
export const wholeImage: Crop = { x: 0, y: 0, w: 1, h: 1 };
type Direction = -1 | 0 | 1;
export type CropHandle = { x: Direction; y: Direction } | 'pan';
type ImageSize = { width: number; height: number };
type Orientation = { rotation: number; flipX?: boolean; flipY?: boolean };

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function adjustAxis(start: number, size: number, delta: number, edge: Direction | 'pan') {
  const end = Math.min(1, start + size);
  const minimum = Math.min(size, 0.01);
  if (edge === 'pan') return [clamp(start + delta, 0, 1 - size), size] as const;
  if (edge === -1) {
    const next = clamp(start + delta, 0, end - minimum);
    return [next, end - next] as const;
  }
  if (edge === 1) return [start, clamp(size + delta, minimum, 1 - start)] as const;
  return [start, size] as const;
}

export function adjustCrop(crop: Crop, handle: CropHandle, delta: Point): Crop {
  const [x, w] = adjustAxis(crop.x, crop.w, delta.x, handle === 'pan' ? handle : handle.x);
  const [y, h] = adjustAxis(crop.y, crop.h, delta.y, handle === 'pan' ? handle : handle.y);
  return { x, y, w, h };
}

export function cropPreviewSize(image: ImageSize, viewport: DesignBbox, rotation: number) {
  const bounds = visualBounds({ x: 0, y: 0, w: image.width, h: image.height }, rotation);
  const scale = Math.min(viewport.w / bounds.w, viewport.h / bounds.h);
  return { width: image.width * scale, height: image.height * scale };
}

// Deltas are in viewport units. Undo rotation first, then the source-axis flips.
export function sourceCropDelta(delta: Point, preview: ImageSize, orientation: Orientation): Point {
  const local = rotate(delta, -orientation.rotation);
  return {
    x: (local.x * (orientation.flipX ? -1 : 1)) / preview.width,
    y: (local.y * (orientation.flipY ? -1 : 1)) / preview.height,
  };
}

export function fitImageCrop(
  image: ImageSize,
  crop: Crop,
  bbox: DesignBbox,
  fit: DesignImageProps['fit'],
) {
  const source = {
    x: crop.x * image.width,
    y: crop.y * image.height,
    w: crop.w * image.width,
    h: crop.h * image.height,
  };
  const chooseScale = fit === 'cover' ? Math.max : Math.min;
  const scale = chooseScale(bbox.w / source.w, bbox.h / source.h);
  const w = source.w * scale;
  const h = source.h * scale;
  return {
    source,
    destination: { x: bbox.x + (bbox.w - w) / 2, y: bbox.y + (bbox.h - h) / 2, w, h },
  };
}
