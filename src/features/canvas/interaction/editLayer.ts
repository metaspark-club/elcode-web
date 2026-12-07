import { layoutText, type MeasureText } from '../layout';
import {
  patchLayerProps,
  setBbox,
  type DesignBbox,
  type DesignDocument,
  type DesignLayer,
  type DesignTextProps,
} from '../model';

export function editText(
  document: DesignDocument,
  id: string,
  props: Partial<DesignTextProps>,
  measure: MeasureText,
  bbox?: DesignBbox,
): DesignDocument {
  const edited = patchLayerProps(document, id, { type: 'text', props }, bbox);
  if (edited === document) return document;
  const layer = edited.layers.find((layer) => layer.id === id);
  if (layer?.type !== 'text' || layer.props.lines) return edited;
  return patchLayerProps(edited, id, {
    type: 'text',
    props: layoutText(layer.props, layer.bbox, measure),
  });
}

export function transformLayer(
  document: DesignDocument,
  original: DesignLayer,
  bbox: DesignBbox,
  measure: MeasureText,
): DesignDocument {
  const edited = setBbox(document, original.id, bbox);
  const index = edited.layers.findIndex(({ id }) => id === original.id);
  const layer = edited.layers[index];
  if (edited === document || !layer) return document;

  if (
    layer.type !== 'text' ||
    (layer.bbox.w === original.bbox.w && layer.bbox.h === original.bbox.h)
  )
    return edited;
  const props = { ...layer.props };
  delete props.lines;
  const layers: DesignDocument['layers'] = [...edited.layers];
  layers[index] = { ...layer, props: { ...props, ...layoutText(props, layer.bbox, measure) } };
  return { ...edited, layers };
}
