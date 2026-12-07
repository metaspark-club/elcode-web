import { validate } from '@elcode-org/contracts';
import type {
  ContentAssetId,
  DesignBbox,
  DesignDocument,
  DesignImageProps,
  DesignLayer,
  DesignPolygonProps,
  DesignShapeProps,
  DesignTextProps,
} from '@elcode-org/contracts';
import bboxSchema from '@elcode-org/contracts/schemas/design-bbox.json';
import { equalValues } from './equalValues';
import { availableLayerId, userProvenance } from './layers';

export type LayerOrder = 'forward' | 'backward' | 'front' | 'back';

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
  if (index === target) return document;

  const layers: DesignDocument['layers'] = [...document.layers];
  layers.splice(index, 1);
  layers.splice(target, 0, { ...layer, last_changed_by: 'user' });
  return { ...document, layers };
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
): DesignDocument {
  return updateLayer(document, id, (layer) => {
    if (layer.locked) return layer;
    if (layer.type === 'text' && patch.type === 'text') {
      const props = mergeProps(layer.props, patch.props);
      if (textLayoutKeys.some((key) => layer.props[key] !== props[key])) delete props.lines;
      if (props.lines && !equalValues(props.lines, layer.props.lines)) {
        const words = (text: string) => text.trim().replace(/\s+/gu, ' ');
        if (words(props.lines.join(' ')) !== words(props.text)) return layer;
      }
      return { ...layer, props };
    }
    if (layer.type === 'image' && patch.type === 'image') {
      const props = mergeProps(layer.props, patch.props);
      if (props.crop && !equalValues(props.crop, layer.props.crop)) {
        const { x, y, w, h } = props.crop;
        if (x + w > 1 || y + h > 1) return layer;
      }
      return { ...layer, props };
    }
    if (layer.type === 'shape' && patch.type === 'shape') {
      const props = mergeProps(layer.props, patch.props);
      if (props.kind !== 'polygon' && !Object.hasOwn(patch.props, 'points')) {
        Reflect.deleteProperty(props, 'points');
      }
      return { ...layer, props };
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

export function replaceAsset(
  document: DesignDocument,
  id: DesignLayer['id'],
  assetId: ContentAssetId,
): DesignDocument {
  return patchLayerProps(document, id, { type: 'image', props: { asset_id: assetId } });
}
