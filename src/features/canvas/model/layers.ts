import { validate } from '@elcode-org/contracts';
import type {
  ContentAssetId,
  DesignDocument,
  DesignLayer,
  DesignLayerImage,
  DesignLayerShape,
  DesignLayerText,
  DesignPolygonProps,
} from '@elcode-org/contracts';

export const shapePresets = {
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  triangle: 'Triangle',
  parallelogram: 'Angled panel',
  ribbon: 'Ribbon',
} as const;

export type ShapePreset = keyof typeof shapePresets;

const polygonPresets = {
  triangle: [
    { x: 0.5, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  parallelogram: [
    { x: 0.2, y: 0 },
    { x: 1, y: 0 },
    { x: 0.8, y: 1 },
    { x: 0, y: 1 },
  ],
  ribbon: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0.85, y: 0.5 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
    { x: 0.15, y: 0.5 },
  ],
} satisfies Record<string, DesignPolygonProps['points']>;

export function availableLayerId(document: DesignDocument, base: string): DesignLayer['id'] {
  return unusedLayerId(new Set(document.layers.map((layer) => layer.id)), base);
}

export function unusedLayerId(ids: ReadonlySet<string>, base: string): DesignLayer['id'] {
  let id = base;
  for (let suffix = 2; ids.has(id); suffix += 1) id = `${base}_${String(suffix)}`;
  return id;
}

export function userProvenance(document: DesignDocument): DesignLayer['provenance'] {
  return {
    node: 'user',
    model: 'deterministic',
    seed: null,
    prompt: null,
    bundle_version: document.layers[0].provenance.bundle_version,
  };
}

function layerDefaults(document: DesignDocument, type: DesignLayer['type'], w: number, h: number) {
  return {
    id: availableLayerId(document, `layer_${type}`),
    bbox: { x: (document.canvas.w - w) / 2, y: (document.canvas.h - h) / 2, w, h },
    last_changed_by: 'user' as const,
    provenance: userProvenance(document),
  };
}

export function createTextLayer(document: DesignDocument, text = 'Text'): DesignLayerText {
  return {
    ...layerDefaults(document, 'text', 480, 100),
    type: 'text',
    role: 'text',
    name: 'Text',
    props: {
      text: text || 'Text',
      font_family: 'DM Sans',
      font_weight: 400,
      font_size: 48,
      colour: '#161616',
      align: 'left',
      opacity: 1,
    },
  };
}

export function createShapeLayer(document: DesignDocument, preset?: ShapePreset): DesignLayerShape {
  const kind = preset ?? 'rect';
  const fill = '#161616';
  const props = { fill, opacity: 1 };
  return {
    ...layerDefaults(document, 'shape', 240, kind === 'line' ? 2 : 160),
    type: 'shape',
    role: 'graphic',
    name: preset ? shapePresets[preset] : 'Shape',
    props:
      kind === 'rect' || kind === 'ellipse' || kind === 'line'
        ? { ...props, kind, ...(kind === 'line' && { stroke: { colour: fill, width: 4 } }) }
        : {
            ...props,
            kind: 'polygon',
            points: polygonPresets[kind].map((point) => ({
              ...point,
            })) as DesignPolygonProps['points'],
          },
  };
}

export function createImageLayer(
  document: DesignDocument,
  assetId: ContentAssetId,
): DesignLayerImage {
  if (!validate('content-asset-id', assetId).valid) throw new RangeError('Invalid canvas asset ID');

  return {
    ...layerDefaults(document, 'image', 320, 320),
    type: 'image',
    role: 'photo',
    name: 'Image',
    props: { asset_id: assetId, fit: 'contain', opacity: 1 },
  };
}
