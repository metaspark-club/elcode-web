import { validate } from '@elcode-org/contracts';
import type { DesignAiRun } from '../../../api/designAi';
import type { DesignDraft } from '../../../api/designs';
import type { components } from '../../../api/schema.gen';
import { editText } from '../interaction/editLayer';
import type { MeasureText } from '../layout';
import {
  patchLayerProps,
  type DesignDocument,
  type DesignLayer,
  type DesignLayerText,
} from '../model';
import { equalValues } from '../model/equalValues';

export type DesignPatch = components['schemas']['content-interpret-feedback-property-patch'];

export function rewriteable(layer: DesignLayer | undefined): layer is DesignLayerText {
  return (
    layer?.type === 'text' &&
    !layer.locked &&
    !!layer.props.text.trim() &&
    (layer.role === 'headline' ||
      layer.role === 'subhead' ||
      layer.role === 'cta' ||
      layer.role === 'tag')
  );
}

export function getLayer(document: DesignDocument, id: string | null | undefined) {
  return document.layers.find((layer) => layer.id === id);
}

export function getBackground(document: DesignDocument) {
  return document.layers.find((layer) => layer.role === 'background');
}

export function isOutOfDate(
  run: DesignAiRun,
  saved: DesignDraft,
  document: DesignDocument,
  editingText?: string,
) {
  if (run.stale || run.draft_revision !== saved.draft_revision) return true;
  if (run.kind === 'background')
    return !equalValues(getBackground(saved.document), getBackground(document));
  const layerId =
    run.kind === 'rewrite' || run.kind === 'remove_background'
      ? run.result?.layer_id
      : (run.result?.patch?.layer_id ?? run.result?.routing.layer_id);
  return (
    !!layerId &&
    (layerId === editingText ||
      !equalValues(getLayer(saved.document, layerId), getLayer(document, layerId)))
  );
}

export function applyDesignPatch(
  document: DesignDocument,
  patch: DesignPatch,
  measure: MeasureText,
) {
  if (!validate('content-interpret-feedback-property-patch', patch).valid) return document;
  const { layer_id, set } = patch;
  const layer = getLayer(document, layer_id);
  if (!layer) return document;
  const { x, y, w, h, ...props } = set;
  const bounds = {
    x: x ?? layer.bbox.x,
    y: y ?? layer.bbox.y,
    w: w ?? layer.bbox.w,
    h: h ?? layer.bbox.h,
  };
  switch (layer.type) {
    case 'text':
      return editText(document, layer_id, props, measure, bounds);
    case 'image':
    case 'shape':
      return patchLayerProps(document, layer_id, { type: layer.type, props }, bounds);
  }
}

type PatchProperty = keyof DesignPatch['set'];
const propertyLabels: Record<PatchProperty, string> = {
  x: 'Distance from left',
  y: 'Distance from top',
  w: 'Width',
  h: 'Height',
  opacity: 'Opacity',
  font_size: 'Text size',
  colour: 'Text colour',
  fill: 'Fill colour',
  align: 'Text alignment',
};
const pixels = new Set<PatchProperty>(['x', 'y', 'w', 'h', 'font_size']);
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 16 });

export function describePatch(before: DesignLayer, after: DesignLayer) {
  const previous = { ...before.bbox, ...before.props };
  const next = { ...after.bbox, ...after.props };
  const value = (key: PatchProperty, props: object): string => {
    const item = (props as Partial<DesignPatch['set']>)[key];
    if (item === undefined) return 'default';
    if (key === 'opacity') return percent.format(Number(item));
    return `${String(item)}${pixels.has(key) ? ' px' : ''}`;
  };
  return (Object.entries(propertyLabels) as [PatchProperty, string][]).flatMap(([key, label]) => {
    const from = value(key, previous);
    const to = value(key, next);
    return from === to ? [] : [`${label} changes from ${from} to ${to}.`];
  });
}
