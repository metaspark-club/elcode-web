import { validate } from '@elcode-org/contracts';
import { fitText, layoutText, type MeasureText } from '../layout';
import { fontKey, fontRequirement } from '../layout/fontRequirement';
import { textFits, textLineHeight } from '../layout/textLayout';
import type {
  DesignBbox,
  DesignDocument,
  DesignGradient,
  DesignLayer,
  DesignLayerImage,
  DesignLayerShape,
  DesignLayerText,
} from '../model';
import { equalValues } from '../model/equalValues';
import { availableLayerId, userProvenance } from '../model/layers';
import { templateTextTreatment } from './templateContrast';
import type { LayoutColours, LayoutFonts, LayoutTemplate, LayoutTextSlot } from './templateTypes';

const chipPadding = { x: 16, y: 10 };
const minimumTemplateFontSize = 24;

function changed<T extends DesignLayer>(layer: T, next: T): T {
  return equalValues(layer, next) ? layer : { ...next, last_changed_by: 'user' };
}

function textStyle(layer: DesignLayerText, slot: LayoutTextSlot, fonts: LayoutFonts) {
  const font = fonts[slot.font_role];
  const { font_asset_id, ...props } = layer.props;
  const assetId = font ? font.font_asset_id : font_asset_id;
  return {
    ...props,
    font_family: font?.font_family ?? props.font_family,
    ...(assetId && { font_asset_id: assetId }),
    font_weight: slot.weight ?? layer.props.font_weight,
    ...(slot.italic !== undefined && { italic: slot.italic }),
    ...(slot.case !== undefined && { text_case: slot.case }),
    ...(slot.letter_spacing !== undefined && { letter_spacing: slot.letter_spacing }),
  };
}

function templateText(
  layers: readonly DesignLayer[],
  slot: LayoutTextSlot,
): DesignLayerText | undefined {
  return layers.find(
    (layer): layer is DesignLayerText =>
      layer.type === 'text' &&
      layer.role === slot.role &&
      !layer.hidden &&
      layer.props.opacity > 0 &&
      !!layer.props.text.trim(),
  );
}

export function layoutFontRequirements(
  document: DesignDocument,
  templates: readonly LayoutTemplate[],
  fonts: LayoutFonts,
) {
  const required = templates.flatMap((template) =>
    template.text_slots.flatMap((slot) => {
      const layer = templateText(document.layers, slot);
      return layer && !layer.locked ? [fontRequirement(textStyle(layer, slot, fonts))] : [];
    }),
  );
  return [...new Map(required.map((font) => [fontKey(font), font])).values()];
}

function placeText(
  layer: DesignLayerText,
  slot: LayoutTextSlot,
  measure: MeasureText,
  fonts: LayoutFonts,
  treatment: NonNullable<ReturnType<typeof templateTextTreatment>>,
) {
  if (layer.locked) {
    const layout = layoutText(layer.props, layer.bbox, measure);
    return layout.font_size >= minimumTemplateFontSize &&
      textFits(layer.props, layout, layer.bbox, measure)
      ? { layer }
      : undefined;
  }
  if (slot.font_size_max < minimumTemplateFontSize) return undefined;
  const { backing, ...paint } = treatment;
  const { x, y, w, h } = slot.bbox;
  const bbox = backing
    ? {
        x: x + chipPadding.x,
        y: y + chipPadding.y,
        w: w - 2 * chipPadding.x,
        h: h - 2 * chipPadding.y,
      }
    : slot.bbox;
  const props = {
    ...textStyle(layer, slot, fonts),
    ...paint,
    font_size: slot.font_size_max,
    line_height: slot.line_height,
    align: slot.align,
    valign: slot.valign,
    autofit: true,
  };
  const layout = fitText(props, bbox, measure, {
    breakLongWords: false,
    minSize: Math.max(minimumTemplateFontSize, slot.font_size_min),
    maxLines: slot.max_lines,
  });
  if (!textFits(props, layout, bbox, measure, slot.max_lines)) return undefined;
  const fitted = { ...props, ...layout };
  const placed = changed(layer, { ...layer, bbox, rotation: 0, props: fitted });
  if (!backing) return { layer: placed };

  const width = Math.ceil(Math.max(...layout.lines.map((line) => measure(line, fitted))));
  const height = layout.lines.length * textLineHeight(fitted);
  const spareWidth = bbox.w - width;
  const spareHeight = bbox.h - height;
  const left = Math.floor(
    bbox.x + { left: 0, center: spareWidth / 2, right: spareWidth }[slot.align],
  );
  const textTop = bbox.y + { top: 0, middle: spareHeight / 2, bottom: spareHeight }[slot.valign];
  const top = Math.floor(textTop);
  return {
    layer: placed,
    backing: {
      bbox: {
        x: left - chipPadding.x,
        y: top - chipPadding.y,
        w: width + 2 * chipPadding.x + (slot.align === 'center' ? 1 : 0),
        h: Math.ceil(textTop + height) - top + 2 * chipPadding.y,
      },
      fill: backing,
    },
  };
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
  template: LayoutTemplate,
  measure: MeasureText,
  colours: LayoutColours = {},
  fonts: LayoutFonts = {},
): DesignDocument | undefined {
  const visible = document.layers.filter((layer) => !layer.hidden && layer.props.opacity > 0);
  const background = document.layers[0];
  const images = visible.filter((layer) => layer.type === 'image');
  const backgroundImage = images.find((layer) => layer.role === 'background');
  const photoSlot = template.photo_slot;
  const slotPhoto = photoSlot
    ? [...images.filter(({ role }) => role === 'photo'), backgroundImage].find(
        (layer) =>
          layer &&
          (!layer.locked ||
            (!layer.rotation &&
              layer.props.fit === photoSlot.fit &&
              (equalValues(layer.bbox, photoSlot.bbox) ||
                (template.decorations?.length &&
                  layer === backgroundImage &&
                  equalValues(layer.bbox, {
                    x: 0,
                    y: 0,
                    w: template.canvas.w,
                    h: template.canvas.h,
                  }))))),
      )
    : undefined;
  const cutout = images.find((layer) => layer.role === 'cutout' && layer.props.mask_asset_id);
  if (template.cutout_slot && !cutout) return undefined;
  if (photoSlot && !slotPhoto) return undefined;

  const slots = new Map<string, LayoutTextSlot>();
  for (const slot of template.text_slots) {
    const layer = templateText(visible, slot);
    if (layer) slots.set(layer.id, slot);
    else if (slot.required) return undefined;
  }

  const placed = new Map<string, DesignLayer>();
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
  const oldScrim = document.layers.find(
    (layer) =>
      layer.role === 'scrim' &&
      !layer.locked &&
      (layer.provenance.node !== 'user' || /^layer_layout_scrim(?:_\d+)?$/u.test(layer.id)),
  );
  const overlay = template.panel ?? (template.scrim.mode !== 'none' ? template.scrim : undefined);
  const layers: DesignDocument['layers'] = [
    placed.get(background.id) ?? background,
    ...document.layers
      .slice(1)
      .filter(
        (layer) =>
          layer !== oldScrim &&
          !(
            layer.role === 'decoration' &&
            /^layer_layout_(?:decoration_\d+|backing_(?:headline|subhead|cta|tag)(?:_accent)?)(?:_\d+)?$/u.test(
              layer.id,
            )
          ),
      )
      .map((layer) => placed.get(layer.id) ?? layer),
  ];
  let overlayIndex = 1;
  if (slotPhoto && slotPhoto !== background && !slotPhoto.locked) {
    const index = layers.findIndex(({ id }) => id === slotPhoto.id);
    layers.splice(1, 0, ...layers.splice(index, 1));
    overlayIndex = 2;
  }
  const defaultBackground = background.type === 'shape' ? background.props.fill : '#FFFFFF';
  if (overlay?.bbox) {
    const fill =
      (oldScrim?.type === 'shape' ? oldScrim.props.fill : undefined) ??
      colours[overlay.colour_role] ??
      defaultBackground;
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
    layers.splice(overlayIndex++, 0, {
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

  const provenance = userProvenance(document);
  const decorations: DesignLayerShape[] = [];
  for (const [index, decoration] of (template.decorations ?? []).entries()) {
    const { bbox, points, colour_role, opacity = 1 } = decoration;
    if (bbox.x + bbox.w > template.canvas.w || bbox.y + bbox.h > template.canvas.h)
      return undefined;
    const fill = colours[colour_role] ?? colours.background ?? defaultBackground;
    decorations.push({
      id: availableLayerId({ ...document, layers }, `layer_layout_decoration_${String(index + 1)}`),
      type: 'shape',
      role: 'decoration',
      name: 'Layout decoration',
      bbox,
      props: points ? { kind: 'polygon', points, fill, opacity } : { kind: 'rect', fill, opacity },
      last_changed_by: 'user',
      provenance,
    });
  }
  layers.splice(overlayIndex, 0, ...decorations);

  const result: DesignDocument['layers'] = [layers[0]];
  for (const layer of layers.slice(1)) {
    const slot = slots.get(layer.id);
    if (!slot || layer.type !== 'text') {
      result.push(layer);
      continue;
    }
    const treatment = layer.locked
      ? { colour: layer.props.colour, opacity: layer.props.opacity }
      : templateTextTreatment(layer.props, slot, slot.bbox, result, colours, defaultBackground);
    if (!treatment) return undefined;
    const fitted = placeText(layer, slot, measure, fonts, treatment);
    if (!fitted) return undefined;
    if (fitted.backing) {
      const { bbox, fill } = fitted.backing;
      const chip: DesignLayerShape = {
        id: availableLayerId({ ...document, layers }, `layer_layout_backing_${slot.role}`),
        type: 'shape',
        role: 'decoration',
        name: slot.role === 'tag' ? 'Tag chip' : 'Text backing',
        bbox,
        props: { kind: 'rect', fill, opacity: 1 },
        last_changed_by: 'user',
        provenance,
      };
      result.push(chip);
      const accent = slot.backing_colour_role && colours[slot.backing_colour_role];
      if (accent && accent !== fill) {
        result.push({
          ...chip,
          id: availableLayerId({ ...document, layers }, `layer_layout_backing_${slot.role}_accent`),
          name: 'Tag accent',
          bbox: { ...bbox, w: 6 },
          props: { kind: 'rect', fill: accent, opacity: 1 },
        });
      }
    }
    result.push(fitted.layer);
  }
  const next = {
    ...document,
    canvas: { ...template.canvas, template: template.template_id },
    layers: result,
  };
  return validate('design-document', next).valid ? next : undefined;
}
