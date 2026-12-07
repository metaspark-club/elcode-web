import { validate, type PosterTemplate, type PosterTemplateTextSlot } from '@elcode-org/contracts';
import { fitText, layoutText, type MeasureText } from '../layout';
import { textFits } from '../layout/textLayout';
import type {
  DesignBbox,
  DesignDocument,
  DesignGradient,
  DesignLayer,
  DesignLayerImage,
  DesignLayerText,
} from '../model';
import { equalValues } from '../model/equalValues';
import { availableLayerId, userProvenance } from '../model/layers';

export type LayoutColours = Partial<Record<PosterTemplate['scrim']['colour_role'], string>>;

function changed<T extends DesignLayer>(layer: T, next: T): T {
  return equalValues(layer, next) ? layer : { ...next, last_changed_by: 'user' };
}

function placeText(layer: DesignLayerText, slot: PosterTemplateTextSlot, measure: MeasureText) {
  if (layer.locked) {
    const layout = layoutText(layer.props, layer.bbox, measure);
    return textFits(layer.props, layout, layer.bbox, measure) ? layer : undefined;
  }
  const props = {
    ...layer.props,
    font_size: slot.font_size_max,
    line_height: slot.line_height,
    align: slot.align,
    valign: slot.valign,
    autofit: true,
  };
  const layout = fitText(props, slot.bbox, measure, {
    breakLongWords: false,
    minSize: slot.font_size_min,
    maxLines: slot.max_lines,
  });
  if (!textFits(props, layout, slot.bbox, measure, slot.max_lines)) return undefined;
  return changed(layer, { ...layer, bbox: slot.bbox, rotation: 0, props: { ...props, ...layout } });
}

function placeImage(
  layer: DesignLayerImage,
  bbox: DesignBbox,
  fit: DesignLayerImage['props']['fit'],
) {
  return layer.locked
    ? layer
    : changed(layer, { ...layer, bbox, rotation: 0, props: { ...layer.props, fit } });
}

/** An absent result means this content cannot use the template. */
export function applyTemplate(
  document: DesignDocument,
  template: PosterTemplate,
  measure: MeasureText,
  colours: LayoutColours = {},
): DesignDocument | undefined {
  const visible = document.layers.filter((layer) => !layer.hidden && layer.props.opacity > 0);
  const background = document.layers[0];
  const images = visible.filter((layer) => layer.type === 'image');
  const text = visible.filter((layer) => layer.type === 'text');
  const backgroundImage = images.find((layer) => layer.role === 'background');
  const photoSlot = template.photo_slot;
  const slotPhoto = photoSlot
    ? [...images.filter(({ role }) => role === 'photo'), backgroundImage].find(
        (layer) =>
          layer &&
          (!layer.locked ||
            (equalValues(layer.bbox, photoSlot.bbox) &&
              layer.props.fit === photoSlot.fit &&
              !layer.rotation)),
      )
    : undefined;
  const cutout = images.find((layer) => layer.role === 'cutout' && layer.props.mask_asset_id);
  if (template.cutout_slot && !cutout) return undefined;
  if (photoSlot && !slotPhoto) return undefined;

  const placed = new Map<string, DesignLayer>();
  for (const slot of template.text_slots) {
    const layer = text.find((layer) => layer.role === slot.role && layer.props.text.trim());
    if (!layer) {
      if (slot.required) return undefined;
      continue;
    }
    const fitted = placeText(layer, slot, measure);
    if (!fitted) return undefined;
    placed.set(fitted.id, fitted);
  }

  const logo = images.find((layer) => layer.role === 'logo');
  if (logo) placed.set(logo.id, placeImage(logo, template.logo_zone.bbox, 'contain'));
  if (cutout && template.cutout_slot)
    placed.set(cutout.id, placeImage(cutout, template.cutout_slot.bbox, template.cutout_slot.fit));
  if (slotPhoto && template.photo_slot)
    placed.set(
      slotPhoto.id,
      placeImage(slotPhoto, template.photo_slot.bbox, template.photo_slot.fit),
    );
  if (backgroundImage && slotPhoto !== backgroundImage) {
    const { w, h } = template.canvas;
    placed.set(backgroundImage.id, placeImage(backgroundImage, { x: 0, y: 0, w, h }, 'cover'));
  }

  // The scrim role is shared by the catalogue's solid panels, bands and gradients.
  const oldScrim = document.layers.find((layer) => layer.role === 'scrim' && !layer.locked);
  const overlay = template.panel ?? (template.scrim.mode !== 'none' ? template.scrim : undefined);
  const layers: DesignDocument['layers'] = [
    placed.get(background.id) ?? background,
    ...document.layers
      .slice(1)
      .filter((layer) => layer !== oldScrim)
      .map((layer) => placed.get(layer.id) ?? layer),
  ];
  let overlayIndex = 1;
  if (slotPhoto && slotPhoto !== background && !slotPhoto.locked) {
    const index = layers.findIndex(({ id }) => id === slotPhoto.id);
    layers.splice(1, 0, ...layers.splice(index, 1));
    overlayIndex = 2;
  }
  if (overlay?.bbox) {
    const fill =
      (oldScrim?.type === 'shape' ? oldScrim.props.fill : undefined) ??
      colours[overlay.colour_role] ??
      (background.type === 'shape' ? background.props.fill : '#FFFFFF');
    const opacity = template.panel ? 1 : template.scrim.opacity;
    const gradient: DesignGradient | undefined =
      !template.panel && template.scrim.mode === 'gradient'
        ? {
            angle: 90,
            stops: [
              { offset: 0, colour: fill, opacity: 1 },
              { offset: 1, colour: fill, opacity: 0 },
            ],
          }
        : undefined;
    layers.splice(overlayIndex, 0, {
      id: oldScrim?.id ?? availableLayerId(document, 'layer_layout_scrim'),
      type: 'shape',
      role: 'scrim',
      name: template.panel ? 'Layout panel' : 'Layout scrim',
      bbox: overlay.bbox,
      props: { kind: 'rect', fill, opacity, ...(gradient && { gradient }) },
      last_changed_by: 'user',
      provenance: oldScrim?.provenance ?? userProvenance(document),
    });
  }
  const next = {
    ...document,
    canvas: { ...template.canvas, template: template.template_id },
    layers,
  };
  return validate('design-document', next).valid ? next : undefined;
}
