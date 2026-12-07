import bounds from '@elcode-org/contracts/schemas/design-bbox.json';
import {
  limitTranslation,
  visualBounds,
  type DesignBbox,
  type DesignDocument,
  type DesignLayer,
  type Point,
} from '../model';
import { safeMargin } from '../model/bounds';
import { handles, moveBox, resizeAroundAnchor, resizeBox, type ResizeHandle } from './geometry';

type Axis = keyof Point;
type Guides = Partial<Point>;
export type SnapTargets = Record<Axis, number[]>;
const axes = ['x', 'y'] as const;
const threshold = 6;
const epsilon = 1e-8;

function anchors(box: DesignBbox, axis: Axis) {
  const size = axis === 'x' ? box.w : box.h;
  return [box[axis], box[axis] + size / 2, box[axis] + size];
}

export function snapTargets(document: DesignDocument, moving: readonly string[]): SnapTargets {
  const { w, h } = document.canvas;
  const targets = { x: [0, w / 2, w], y: [0, h / 2, h] };
  if (w >= safeMargin * 2) targets.x.push(safeMargin, w - safeMargin);
  if (h >= safeMargin * 2) targets.y.push(safeMargin, h - safeMargin);
  const excluded = new Set(moving);
  for (const layer of document.layers) {
    if (layer.hidden || layer.role === 'background' || excluded.has(layer.id)) continue;
    const box = visualBounds(layer.bbox, layer.rotation);
    for (const axis of axes) targets[axis].push(...anchors(box, axis));
  }
  return { x: [...new Set(targets.x)], y: [...new Set(targets.y)] };
}

function nearby(value: number, targets: readonly number[], limit: number) {
  return targets
    .map((target) => ({ target, offset: target - value }))
    .filter(({ offset }) => Math.abs(offset) <= limit + epsilon);
}

export function snapMove(
  box: DesignBbox,
  layers: readonly DesignLayer[],
  raw: Point,
  targets: SnapTargets | undefined,
  scale: number,
): { delta: Point; guides: Guides } {
  const delta = limitTranslation(layers, raw);
  const guides: Guides = {};
  if (!targets) return { delta, guides };
  const moved = moveBox(box, raw);
  for (const axis of axes) {
    const candidates = anchors(moved, axis).flatMap((value) =>
      nearby(value, targets[axis], threshold / scale),
    );
    candidates.sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset));
    for (const { offset, target } of candidates) {
      const desired = Math.round(raw[axis] + offset);
      if (limitTranslation(layers, { ...delta, [axis]: desired })[axis] !== desired) continue;
      delta[axis] = desired;
      guides[axis] = target;
      break;
    }
  }
  return { delta, guides };
}

type ResizeMatch = {
  axis: Axis;
  index: number;
  target: number;
  offset: number;
  dw: number;
  dh: number;
};

export function snapResize(
  layer: DesignLayer,
  handle: ResizeHandle,
  delta: Point,
  keepRatio: boolean,
  targets: SnapTargets | undefined,
  scale: number,
): { bbox: DesignBbox; guides: Guides } {
  const original = layer.bbox;
  const rotation = layer.rotation ?? 0;
  const raw = resizeBox(original, rotation, handle, delta, keepRatio);
  const anchored = (w: number, h: number) => resizeAroundAnchor(original, rotation, handle, w, h);
  const rounded = (w: number, h: number) => {
    const rect = anchored(Math.round(w), Math.round(h));
    const { x, y } = bounds.properties;
    return {
      ...rect,
      x: Math.max(x.minimum, Math.min(x.maximum, Math.round(rect.x))),
      y: Math.max(y.minimum, Math.min(y.maximum, Math.round(rect.y))),
    };
  };
  const fallback = { bbox: rounded(raw.w, raw.h), guides: {} };
  if (!targets) return fallback;

  // Visual edges change linearly with the dimensions while the opposite handle stays fixed.
  const visual = visualBounds(raw, rotation);
  const byWidth = visualBounds(anchored(raw.w + 1, raw.h), rotation);
  const byHeight = visualBounds(anchored(raw.w, raw.h + 1), rotation);
  const matches: ResizeMatch[] = [];
  for (const axis of axes) {
    const widths = anchors(byWidth, axis);
    const heights = anchors(byHeight, axis);
    anchors(visual, axis).forEach((value, index) => {
      const dw = handles[handle].x || keepRatio ? (widths[index] ?? value) - value : 0;
      const dh = handles[handle].y || keepRatio ? (heights[index] ?? value) - value : 0;
      if (Math.abs(dw) + Math.abs(dh) < epsilon) return;
      for (const { offset, target } of nearby(value, targets[axis], threshold / scale)) {
        matches.push({ axis, index, target, offset, dw, dh });
      }
    });
  }
  matches.sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset));

  function candidate(dw: number, dh: number, ...guides: ResizeMatch[]) {
    const w = raw.w + dw;
    const h = raw.h + dh;
    if (
      w < 1 - epsilon ||
      h < 1 - epsilon ||
      w > bounds.properties.w.maximum + epsilon ||
      h > bounds.properties.h.maximum + epsilon
    )
      return;
    // A nearly parallel guide can otherwise cause a large jump in the handle.
    if (Math.hypot(dw, dh) * scale > threshold * 2) return;
    const bbox = rounded(w, h);
    const visual = visualBounds(bbox, rotation);
    const aligned = guides.every(
      ({ axis, index, target }) =>
        Math.abs((anchors(visual, axis)[index] ?? Infinity) - target) <= 1 + epsilon,
    );
    if (aligned) return bbox;
  }

  for (const match of matches) {
    const { axis, offset, dw, dh, target } = match;
    const ratio = original.h / original.w;
    const slope = dw + ratio * dh;
    const length = dw ** 2 + dh ** 2;
    if (keepRatio ? Math.abs(slope) < epsilon : length < epsilon ** 2) continue;
    const width = keepRatio ? offset / slope : (offset * dw) / length;
    const height = keepRatio ? width * ratio : (offset * dh) / length;
    const single = candidate(width, height, match);
    if (!single) continue;
    for (const other of matches) {
      if (other.axis === axis) continue;
      if (candidate(width, height, match, other))
        return { bbox: single, guides: { [axis]: target, [other.axis]: other.target } };
      const determinant = dw * other.dh - dh * other.dw;
      if (keepRatio || Math.abs(determinant) < epsilon) continue;
      const both = candidate(
        (offset * other.dh - dh * other.offset) / determinant,
        (dw * other.offset - offset * other.dw) / determinant,
        match,
        other,
      );
      if (both) return { bbox: both, guides: { [axis]: target, [other.axis]: other.target } };
    }
    return { bbox: single, guides: { [axis]: target } };
  }
  return fallback;
}
