import type { DesignBbox, DesignLayer } from '@elcode-org/contracts';

export type Point = { x: number; y: number };
export const safeMargin = 64;

export function boxCenter({ x, y, w, h }: DesignBbox): Point {
  return { x: x + w / 2, y: y + h / 2 };
}

export function rotate(point: Point, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

export function visualBounds(box: DesignBbox, rotation = 0): DesignBbox {
  const { x, y } = boxCenter(box);
  const axis = rotate({ x: 1, y: 0 }, rotation);
  const cos = Math.abs(axis.x);
  const sin = Math.abs(axis.y);
  const w = box.w * cos + box.h * sin;
  const h = box.w * sin + box.h * cos;
  return { x: x - w / 2, y: y - h / 2, w, h };
}

export function enclosingBounds(layers: readonly DesignLayer[]): DesignBbox {
  const boxes = layers.map(({ bbox, rotation }) => visualBounds(bbox, rotation));
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((box) => box.x + box.w)) - x,
    h: Math.max(...boxes.map((box) => box.y + box.h)) - y,
  };
}

export function isSelectable(layer: DesignLayer): boolean {
  return layer.role !== 'background' && !layer.hidden && !layer.locked;
}

export function marqueeLayers(layers: readonly DesignLayer[], area: DesignBbox): string[] {
  const center = boxCenter(area);
  return layers
    .filter((layer) => {
      if (!isSelectable(layer)) return false;
      const rotation = layer.rotation ?? 0;
      const bounds = visualBounds(layer.bbox, rotation);
      if (
        bounds.x > area.x + area.w ||
        bounds.x + bounds.w < area.x ||
        bounds.y > area.y + area.h ||
        bounds.y + bounds.h < area.y
      )
        return false;

      // Also test the rotated rectangle's own axes to reject empty corners of its bounds.
      const origin = boxCenter(layer.bbox);
      const offset = rotate({ x: center.x - origin.x, y: center.y - origin.y }, -rotation);
      const axis = rotate({ x: 1, y: 0 }, rotation);
      const w = area.w * Math.abs(axis.x) + area.h * Math.abs(axis.y);
      const h = area.w * Math.abs(axis.y) + area.h * Math.abs(axis.x);
      return (
        Math.abs(offset.x) <= (layer.bbox.w + w) / 2 + 1e-9 &&
        Math.abs(offset.y) <= (layer.bbox.h + h) / 2 + 1e-9
      );
    })
    .map(({ id }) => id);
}
