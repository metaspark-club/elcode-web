import { layoutDocument, type MeasureText } from '../layout';
import {
  patchLayerProps,
  setBbox,
  type DesignBbox,
  type DesignDocument,
  type DesignLayer,
  type DesignTextProps,
} from '../model';
import { equalValues } from '../model/equalValues';

export function editText(
  document: DesignDocument,
  id: string,
  props: Partial<DesignTextProps>,
  measure: MeasureText,
): DesignDocument {
  const edited = patchLayerProps(document, id, { type: 'text', props });
  return edited === document ? document : layoutDocument(edited, measure);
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

  // Use the original text size throughout the gesture so autofit can grow back as the box grows.
  let replacement = layer;
  if (equalValues(layer.bbox, original.bbox)) {
    replacement = original;
  } else if (layer.type === 'text' && original.type === 'text') {
    const props = { ...original.props };
    if (layer.bbox.w !== original.bbox.w || layer.bbox.h !== original.bbox.h) delete props.lines;
    replacement = { ...layer, props };
  }
  const layers: DesignDocument['layers'] = [...edited.layers];
  layers[index] = replacement;
  return layoutDocument({ ...edited, layers }, measure);
}
