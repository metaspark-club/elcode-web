import { validate } from '@elcode-org/contracts';
import type {
  ContentAssetId,
  DesignBbox,
  DesignDocument,
  DesignImageProps,
  DesignLayer,
  DesignPolygonProps,
  DesignShapeProps,
  DesignShadow,
  DesignTextProps,
} from '@elcode-org/contracts';
import bboxSchema from '@elcode-org/contracts/schemas/design-bbox.json';
import { enclosingBounds, isSelectable, visualBounds, type Point } from './bounds';
import { equalValues } from './equalValues';
import { availableLayerId, unusedLayerId, userProvenance } from './layers';

export type LayerOrder = 'forward' | 'backward' | 'front' | 'back';
export type LayerAlignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export type LayerPropsPatch =
  | { type: 'image'; props: Partial<DesignImageProps> }
  | { type: 'text'; props: Partial<DesignTextProps> }
  | {
      type: 'shape';
      props: Partial<DesignShapeProps> & { points?: DesignPolygonProps['points'] };
    };

function updateLayer(
  document: DesignDocument,
  id: DesignLayer['id'],
  edit: (layer: DesignLayer) => DesignLayer,
): DesignDocument {
  const index = document.layers.findIndex((layer) => layer.id === id);
  const layer = document.layers[index];
  if (!layer) return document;

  const edited = edit(layer);
  if (equalValues(layer, edited) || !validate('design-layer', edited).valid) return document;

  const layers: DesignDocument['layers'] = [...document.layers];
  layers[index] = { ...edited, last_changed_by: 'user' };
  return { ...document, layers };
}

export function addLayer(document: DesignDocument, layer: DesignLayer): DesignDocument {
  if (
    layer.role === 'background' ||
    document.layers.some(({ id }) => id === layer.id) ||
    !validate('design-layer', layer).valid
  ) {
    return document;
  }
  const added = {
    ...layer,
    last_changed_by: 'user' as const,
    provenance: userProvenance(document),
  };
  return { ...document, layers: [...document.layers, added] };
}

export function removeLayer(document: DesignDocument, id: DesignLayer['id']): DesignDocument {
  const index = document.layers.findIndex((layer) => layer.id === id);
  if (index <= 0 || document.layers[index]?.locked) return document;
  const layers: DesignDocument['layers'] = [...document.layers];
  layers.splice(index, 1);
  return { ...document, layers };
}

export function duplicateLayer(document: DesignDocument, id: DesignLayer['id']): DesignDocument {
  const index = document.layers.findIndex((layer) => layer.id === id);
  const layer = document.layers[index];
  if (index <= 0 || !layer) return document;

  const duplicate: DesignLayer = {
    ...layer,
    id: availableLayerId(document, `${id}_copy`),
    bbox: normalizeBbox({ ...layer.bbox, x: layer.bbox.x + 24, y: layer.bbox.y + 24 }, layer.bbox),
    last_changed_by: 'user',
    provenance: userProvenance(document),
  };
  const layers: DesignDocument['layers'] = [...document.layers];
  layers.splice(index + 1, 0, duplicate);
  return { ...document, layers };
}

export function reorderLayer(
  document: DesignDocument,
  id: DesignLayer['id'],
  direction: LayerOrder,
): DesignDocument {
  const index = document.layers.findIndex((layer) => layer.id === id);
  const layer = document.layers[index];
  if (index <= 0 || !layer) return document;

  const last = document.layers.length - 1;
  const target = {
    forward: Math.min(index + 1, last),
    backward: Math.max(index - 1, 1),
    front: last,
    back: 1,
  }[direction];
  return moveLayerToIndex(document, index, target);
}

function moveLayerToIndex(document: DesignDocument, index: number, target: number): DesignDocument {
  const layer = document.layers[index];
  if (!layer || index === target) return document;

  const layers: DesignDocument['layers'] = [...document.layers];
  layers.splice(index, 1);
  layers.splice(target, 0, { ...layer, last_changed_by: 'user' });
  return { ...document, layers };
}

export function reorderLayerTo(
  document: DesignDocument,
  id: string,
  targetId: string,
): DesignDocument {
  const index = document.layers.findIndex((layer) => layer.id === id);
  const target = document.layers.findIndex((layer) => layer.id === targetId);
  if (index < 1 || target < 0 || document.layers[index]?.locked) return document;
  return moveLayerToIndex(document, index, Math.max(1, target));
}

function normalizeBbox(bbox: DesignBbox, previous: DesignBbox): DesignBbox {
  const clamp = (key: keyof DesignBbox) => {
    const value = bbox[key];
    const { minimum, maximum } = bboxSchema.properties[key];
    return Number.isNaN(value)
      ? previous[key]
      : Math.min(maximum, Math.max(minimum, Math.round(value) || 0));
  };
  return { x: clamp('x'), y: clamp('y'), w: clamp('w'), h: clamp('h') };
}

export function selectedLayers(document: DesignDocument, ids: readonly string[]): DesignLayer[] {
  const selection = new Set(ids);
  return document.layers.filter((layer) => selection.has(layer.id) && isSelectable(layer));
}

export function limitTranslation(layers: readonly DesignLayer[], delta: Point): Point {
  const clamp = (axis: keyof Point) => {
    const { minimum, maximum } = bboxSchema.properties[axis];
    let low = -Infinity;
    let high = Infinity;
    for (const layer of layers) {
      low = Math.max(low, minimum - layer.bbox[axis]);
      high = Math.min(high, maximum - layer.bbox[axis]);
    }
    return Math.min(high, Math.max(low, Math.round(delta[axis]) || 0));
  };
  return { x: clamp('x'), y: clamp('y') };
}

function translateLayers(
  document: DesignDocument,
  offsets: ReadonlyMap<string, Point>,
): DesignDocument {
  let layers: DesignDocument['layers'] | undefined;
  for (const [index, layer] of document.layers.entries()) {
    const delta = offsets.get(layer.id);
    if (!delta) continue;
    const { bbox } = layer;
    const next = normalizeBbox({ ...bbox, x: bbox.x + delta.x, y: bbox.y + delta.y }, bbox);
    if (next.x === bbox.x && next.y === bbox.y) continue;
    layers ??= [...document.layers];
    layers[index] = { ...layer, bbox: next, last_changed_by: 'user' };
  }
  return layers ? { ...document, layers } : document;
}

export function moveLayers(
  document: DesignDocument,
  ids: readonly string[],
  delta: Point,
): DesignDocument {
  const layers = selectedLayers(document, ids);
  const offset = limitTranslation(layers, delta);
  return translateLayers(document, new Map(layers.map(({ id }) => [id, offset])));
}

export function removeLayers(document: DesignDocument, ids: readonly string[]): DesignDocument {
  const selection = new Set(selectedLayers(document, ids));
  if (!selection.size) return document;
  const [background, ...layers] = document.layers;
  return { ...document, layers: [background, ...layers.filter((layer) => !selection.has(layer))] };
}

export function duplicateLayers(document: DesignDocument, ids: readonly string[]) {
  const selection = new Set(selectedLayers(document, ids));
  const copies: string[] = [];
  if (!selection.size) return { document, copies };
  const used = new Set(document.layers.map(({ id }) => id));
  const { x, y } = limitTranslation([...selection], { x: 24, y: 24 });
  const [background, ...layers] = document.layers;
  const provenance = userProvenance(document);
  const duplicated = layers.flatMap((layer) => {
    if (!selection.has(layer)) return [layer];
    const id = unusedLayerId(used, `${layer.id}_copy`);
    used.add(id);
    copies.push(id);
    const bbox = { ...layer.bbox, x: layer.bbox.x + x, y: layer.bbox.y + y };
    return [layer, { ...layer, id, bbox, provenance, last_changed_by: 'user' as const }];
  });
  return {
    document: { ...document, layers: [background, ...duplicated] } satisfies DesignDocument,
    copies,
  };
}

export function reorderLayers(
  document: DesignDocument,
  ids: readonly string[],
  direction: LayerOrder,
): DesignDocument {
  const selection = new Set(selectedLayers(document, ids));
  if (!selection.size) return document;
  const [background, ...original] = document.layers;
  let layers = [...original];
  if (direction === 'front' || direction === 'back') {
    const selected = [...selection];
    const others = original.filter((layer) => !selection.has(layer));
    layers = direction === 'front' ? [...others, ...selected] : [...selected, ...others];
  } else {
    // Scan against the direction of travel so each layer can cross at most one neighbour.
    const step = direction === 'forward' ? 1 : -1;
    for (
      let index = step > 0 ? layers.length - 2 : 1;
      index >= 0 && index < layers.length;
      index -= step
    ) {
      const layer = layers[index];
      const neighbour = layers[index + step];
      if (layer && neighbour && selection.has(layer) && !selection.has(neighbour)) {
        layers[index] = neighbour;
        layers[index + step] = layer;
      }
    }
  }
  if (layers.every((layer, index) => layer === original[index])) return document;
  return {
    ...document,
    layers: [
      background,
      ...layers.map((layer, index) =>
        selection.has(layer) && original[index] !== layer
          ? { ...layer, last_changed_by: 'user' as const }
          : layer,
      ),
    ],
  };
}

export function alignLayers(
  document: DesignDocument,
  ids: readonly string[],
  alignment: LayerAlignment,
): DesignDocument {
  const layers = selectedLayers(document, ids);
  if (!layers.length) return document;
  const axis = alignment === 'left' || alignment === 'center' || alignment === 'right' ? 'x' : 'y';
  const size = axis === 'x' ? 'w' : 'h';
  const fraction =
    alignment === 'left' || alignment === 'top'
      ? 0
      : alignment === 'center' || alignment === 'middle'
        ? 0.5
        : 1;
  const bounds = layers.length === 1 ? { ...document.canvas, x: 0, y: 0 } : enclosingBounds(layers);
  const target = bounds[axis] + bounds[size] * fraction;
  return translateLayers(
    document,
    new Map(
      layers.map((layer) => {
        const box = visualBounds(layer.bbox, layer.rotation);
        return [layer.id, { x: 0, y: 0, [axis]: target - box[axis] - box[size] * fraction }];
      }),
    ),
  );
}

export function distributeLayers(
  document: DesignDocument,
  ids: readonly string[],
  axis: keyof Point,
): DesignDocument {
  const layers = selectedLayers(document, ids);
  if (layers.length < 3) return document;
  const size = axis === 'x' ? 'w' : 'h';
  const items = layers.map((layer) => ({
    id: layer.id,
    box: visualBounds(layer.bbox, layer.rotation),
  }));
  const [first, ...remaining] = items.sort((a, b) => a.box[axis] - b.box[axis]);
  const last = remaining.pop();
  if (!first || !last) return document;
  const total = items.reduce((sum, item) => sum + item.box[size], 0);
  const gap = (last.box[axis] + last.box[size] - first.box[axis] - total) / (items.length - 1);
  let position = first.box[axis] + first.box[size] + gap;
  return translateLayers(
    document,
    new Map(
      remaining.map(({ id, box }) => {
        const delta = position - box[axis];
        position += box[size] + gap;
        return [id, { x: 0, y: 0, [axis]: delta }];
      }),
    ),
  );
}

export function setBbox(
  document: DesignDocument,
  id: DesignLayer['id'],
  bbox: DesignBbox,
): DesignDocument {
  return updateLayer(document, id, (layer) =>
    layer.locked ? layer : { ...layer, bbox: normalizeBbox(bbox, layer.bbox) },
  );
}

export function setRotation(
  document: DesignDocument,
  id: DesignLayer['id'],
  degrees: number,
): DesignDocument {
  if (!Number.isFinite(degrees)) return document;
  const angle = degrees % 360 || 0;
  const rotation = angle > 180 ? angle - 360 : angle < -180 ? angle + 360 : angle;
  return updateLayer(document, id, (layer) =>
    layer.locked || (layer.rotation ?? 0) === rotation ? layer : { ...layer, rotation },
  );
}

function mergeProps<T extends object>(previous: T, patch: Partial<T>): T {
  const props = { ...previous, ...patch };
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (patch[key] === undefined) Reflect.deleteProperty(props, key);
  }
  return props;
}

const textLayoutKeys = [
  'text',
  'font_family',
  'font_asset_id',
  'font_weight',
  'font_size',
  'italic',
  'letter_spacing',
  'line_height',
  'text_case',
  'autofit',
] as const satisfies readonly (keyof DesignTextProps)[];

export function patchLayerProps(
  document: DesignDocument,
  id: DesignLayer['id'],
  patch: LayerPropsPatch,
  bounds?: DesignBbox,
): DesignDocument {
  return updateLayer(document, id, (layer) => {
    if (layer.locked) return layer;
    const bbox = bounds ? normalizeBbox(bounds, layer.bbox) : layer.bbox;
    if (layer.type === 'text' && patch.type === 'text') {
      const props = mergeProps(layer.props, patch.props);
      if (
        !Object.hasOwn(patch.props, 'lines') &&
        (bbox.w !== layer.bbox.w ||
          bbox.h !== layer.bbox.h ||
          textLayoutKeys.some((key) => layer.props[key] !== props[key]))
      )
        delete props.lines;
      if (
        props.lines &&
        (props.text !== layer.props.text || !equalValues(props.lines, layer.props.lines))
      ) {
        const words = (text: string) => text.trim().replace(/\s+/gu, ' ');
        if (words(props.lines.join(' ')) !== words(props.text)) return layer;
      }
      return { ...layer, bbox, props };
    }
    if (layer.type === 'image' && patch.type === 'image') {
      const props = mergeProps(layer.props, patch.props);
      if (props.crop && !equalValues(props.crop, layer.props.crop)) {
        const { x, y, w, h } = props.crop;
        if (x + w > 1 || y + h > 1) return layer;
      }
      return { ...layer, bbox, props };
    }
    if (layer.type === 'shape' && patch.type === 'shape') {
      const props = mergeProps(layer.props, patch.props);
      if (props.kind !== 'polygon' && !Object.hasOwn(patch.props, 'points')) {
        Reflect.deleteProperty(props, 'points');
      }
      return { ...layer, bbox, props };
    }
    return layer;
  });
}

export function setHidden(
  document: DesignDocument,
  id: DesignLayer['id'],
  hidden: boolean,
): DesignDocument {
  return updateLayer(document, id, (layer) =>
    (hidden && layer.role === 'background') || (layer.hidden ?? false) === hidden
      ? layer
      : { ...layer, hidden },
  );
}

export function setLocked(
  document: DesignDocument,
  id: DesignLayer['id'],
  locked: boolean,
): DesignDocument {
  return updateLayer(document, id, (layer) =>
    (layer.locked ?? false) === locked ? layer : { ...layer, locked },
  );
}

export function setName(
  document: DesignDocument,
  id: DesignLayer['id'],
  name: string | undefined,
): DesignDocument {
  return updateLayer(document, id, (layer) => {
    const renamed = { ...layer, name };
    if (name === undefined) delete renamed.name;
    return renamed;
  });
}

export function setShadow(document: DesignDocument, id: string, shadow: DesignShadow | undefined) {
  return updateLayer(document, id, (layer) => {
    if (layer.locked) return layer;
    const next = { ...layer, shadow };
    if (!shadow) delete next.shadow;
    return next;
  });
}

export function setLayersOpacity(
  document: DesignDocument,
  ids: readonly string[],
  opacity: number,
) {
  return [...new Set(ids)].reduce((next, id) => {
    const type = next.layers.find((layer) => layer.id === id)?.type;
    return type ? patchLayerProps(next, id, { type, props: { opacity } }) : next;
  }, document);
}

export function setLayersColour(document: DesignDocument, ids: readonly string[], colour: string) {
  return [...new Set(ids)].reduce((next, id) => {
    const layer = next.layers.find((layer) => layer.id === id);
    if (layer?.type === 'text')
      return patchLayerProps(next, id, { type: 'text', props: { colour } });
    if (layer?.type !== 'shape') return next;
    const { kind, stroke, gradient } = layer.props;
    return patchLayerProps(next, id, {
      type: 'shape',
      props: {
        fill: colour,
        ...(kind === 'line' && stroke && { stroke: { ...stroke, colour } }),
        ...(gradient && {
          gradient: {
            ...gradient,
            stops: gradient.stops.map((stop) => ({ ...stop, colour })) as typeof gradient.stops,
          },
        }),
      },
    });
  }, document);
}

export function replaceAsset(
  document: DesignDocument,
  id: DesignLayer['id'],
  assetId: ContentAssetId,
  { allowLockedBackground = false } = {},
): DesignDocument {
  return updateLayer(document, id, (layer) => {
    if (layer.locked && !(allowLockedBackground && layer.role === 'background')) return layer;
    if (layer.type === 'image') {
      if (layer.props.asset_id === assetId) return layer;
      const props = { ...layer.props, asset_id: assetId };
      delete props.crop;
      delete props.mask_asset_id;
      delete props.alt;
      return { ...layer, props };
    }
    if (layer.type === 'shape' && layer.role === 'background') {
      return {
        ...layer,
        type: 'image',
        role: 'background',
        props: { asset_id: assetId, fit: 'cover', opacity: layer.props.opacity },
      };
    }
    return layer;
  });
}

export function removeRejectedAssetLayer(document: DesignDocument, id: string): DesignDocument {
  const background = document.layers[0];
  if (background.id !== id) return removeLayer(setLocked(document, id, false), id);
  return updateLayer(document, id, (layer) => ({
    ...layer,
    type: 'shape',
    role: 'background',
    props: { kind: 'rect', fill: '#ffffff', opacity: 1 },
  }));
}
