import bounds from '@elcode-org/contracts/schemas/design-bbox.json';
import { boxCenter, rotate, type DesignBbox, type DesignLayer, type Point } from '../model';
export type { Point } from '../model';

export const handles = {
  nw: { x: -1, y: -1, label: 'top left', cursor: 'nwse-resize' },
  n: { x: 0, y: -1, label: 'top', cursor: 'ns-resize' },
  ne: { x: 1, y: -1, label: 'top right', cursor: 'nesw-resize' },
  e: { x: 1, y: 0, label: 'right', cursor: 'ew-resize' },
  se: { x: 1, y: 1, label: 'bottom right', cursor: 'nwse-resize' },
  s: { x: 0, y: 1, label: 'bottom', cursor: 'ns-resize' },
  sw: { x: -1, y: 1, label: 'bottom left', cursor: 'nesw-resize' },
  w: { x: -1, y: 0, label: 'left', cursor: 'ew-resize' },
} as const;

export type ResizeHandle = keyof typeof handles;
export const resizeHandles = Object.keys(handles) as ResizeHandle[];

export function canvasPoint(
  point: Point,
  rect: Pick<DOMRectReadOnly, 'left' | 'top'>,
  scale: number,
): Point {
  return { x: (point.x - rect.left) / scale, y: (point.y - rect.top) / scale };
}

export function moveBox(box: DesignBbox, delta: Point): DesignBbox {
  return { ...box, x: box.x + delta.x, y: box.y + delta.y };
}

export function handlePosition(box: DesignBbox, rotation: number, name: ResizeHandle): Point {
  const handle = handles[name];
  const offset = rotate({ x: (handle.x * box.w) / 2, y: (handle.y * box.h) / 2 }, rotation);
  return { x: box.x + box.w / 2 + offset.x, y: box.y + box.h / 2 + offset.y };
}

export function rotationHandlePosition(box: DesignBbox, rotation: number, distance: number): Point {
  const center = boxCenter(box);
  const offset = rotate({ x: 0, y: -box.h / 2 - distance }, rotation);
  return { x: center.x + offset.x, y: center.y + offset.y };
}

export function rotateFromPointer(
  box: DesignBbox,
  rotation: number,
  start: Point,
  current: Point,
  snap: boolean,
): number {
  const center = boxCenter(box);
  const angle = (point: Point) => Math.atan2(point.y - center.y, point.x - center.x);
  const degrees =
    current.x === center.x && current.y === center.y
      ? rotation
      : rotation + ((angle(current) - angle(start)) * 180) / Math.PI;
  return snap ? Math.round(degrees / 15) * 15 : Math.round(degrees * 10) / 10;
}

export function resizeBox(
  box: DesignBbox,
  rotation: number,
  name: ResizeHandle,
  delta: Point,
  keepRatio: boolean,
): DesignBbox {
  const handle = handles[name];
  const local = rotate(delta, -rotation);
  const width = box.w + local.x * handle.x;
  const height = box.h + local.y * handle.y;
  const maxWidth = bounds.properties.w.maximum;
  const maxHeight = bounds.properties.h.maximum;
  let w = Math.min(maxWidth, Math.max(1, width));
  let h = Math.min(maxHeight, Math.max(1, height));
  if (keepRatio) {
    const sx = width / box.w;
    const sy = height / box.h;
    const scale =
      handle.x === 0 || (handle.y !== 0 && Math.abs(sy - 1) > Math.abs(sx - 1)) ? sy : sx;
    const bounded = Math.min(
      maxWidth / box.w,
      maxHeight / box.h,
      Math.max(1 / box.w, 1 / box.h, scale),
    );
    w = box.w * bounded;
    h = box.h * bounded;
  }

  return resizeAroundAnchor(box, rotation, name, w, h);
}

export function resizeAroundAnchor(
  box: DesignBbox,
  rotation: number,
  name: ResizeHandle,
  w: number,
  h: number,
): DesignBbox {
  // Shift the centre in the layer's local axes to keep the opposite anchor fixed.
  const handle = handles[name];
  const shift = rotate(
    { x: ((w - box.w) * handle.x) / 2, y: ((h - box.h) * handle.y) / 2 },
    rotation,
  );
  return { x: box.x + (box.w - w) / 2 + shift.x, y: box.y + (box.h - h) / 2 + shift.y, w, h };
}

export function hitTest(
  layers: readonly DesignLayer[],
  point: Point,
  includeBackground = false,
): DesignLayer | undefined {
  for (let index = layers.length - 1; index >= 0; index--) {
    const layer = layers[index];
    if (
      !layer ||
      layer.hidden ||
      layer.locked ||
      (!includeBackground && layer.role === 'background')
    )
      continue;
    const { x, y, w, h } = layer.bbox;
    const local = rotate(
      { x: point.x - x - w / 2, y: point.y - y - h / 2 },
      -(layer.rotation ?? 0),
    );
    if (Math.abs(local.x) <= w / 2 && Math.abs(local.y) <= h / 2) return layer;
  }
  return undefined;
}
