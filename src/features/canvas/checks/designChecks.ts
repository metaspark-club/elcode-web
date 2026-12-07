import { fitImageCrop, wholeImage } from '../images/cropGeometry';
import { fitText, layoutText, type MeasureText } from '../layout';
import { textFits } from '../layout/textLayout';
import {
  patchLayerProps,
  setBbox,
  visualBounds,
  type DesignBbox,
  type DesignDocument,
  type DesignLayer,
  type DesignLayerImage,
} from '../model';
import { safeMargin } from '../model/bounds';
import { layerLabel } from '../panels/layerLabel';
import type { SceneImages } from '../render/sceneResources';
import type { CanvasCommand } from '../store';

const minimumTextSize = 24;
const minimumContrast = 4.5;

type CheckCode =
  | 'contrast'
  | 'contrast-unavailable'
  | 'overflow'
  | 'safe-margin'
  | 'off-canvas'
  | 'covered'
  | 'logo-missing'
  | 'logo-small'
  | 'text-small'
  | 'image-upscaled'
  | 'checks-unavailable';

export type DesignWarning = {
  code: CheckCode;
  message: string;
  layerId?: string;
  fix?: { label: string; apply: CanvasCommand };
};

// Packed RGB values from the scene, with duplicates removed by the sampler.
export type LayerSamples = {
  background?: ReadonlySet<number>;
  covered?: boolean;
};

export function overlaps(a: DesignBbox, b: DesignBbox) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function isVisible(layer: DesignLayer) {
  return !layer.hidden && layer.props.opacity > 0;
}

export function isCheckTarget(layer: DesignLayer) {
  return layer.role === 'logo' || (layer.type === 'text' && !!layer.props.text.trim());
}

function inside(box: DesignBbox, canvas: DesignDocument['canvas'], margin: number) {
  const tolerance = 1e-8;
  return (
    box.x >= margin - tolerance &&
    box.y >= margin - tolerance &&
    box.x + box.w <= canvas.w - margin + tolerance &&
    box.y + box.h <= canvas.h - margin + tolerance
  );
}

function moveInside(layer: DesignLayer, box: DesignBbox, canvas: DesignDocument['canvas']) {
  const minX = Math.ceil(safeMargin - box.x - 1e-8);
  const maxX = Math.floor(canvas.w - safeMargin - box.x - box.w + 1e-8);
  const minY = Math.ceil(safeMargin - box.y - 1e-8);
  const maxY = Math.floor(canvas.h - safeMargin - box.y - box.h + 1e-8);
  if (minX > maxX || minY > maxY) return undefined;
  const x = layer.bbox.x + Math.max(minX, Math.min(0, maxX));
  const y = layer.bbox.y + Math.max(minY, Math.min(0, maxY));
  return { ...layer.bbox, x, y };
}

function channels(rgb: number) {
  return [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255] as const;
}

function luminance(rgb: readonly number[]) {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgb[0] ?? 0) + 0.7152 * linear(rgb[1] ?? 0) + 0.0722 * linear(rgb[2] ?? 0);
}

function readable(colour: string, opacity: number, backgrounds: ReadonlySet<number>) {
  const foreground = channels(parseInt(colour.slice(1), 16));
  const foregroundLuminance = luminance(foreground);
  for (const rgb of backgrounds) {
    const background = channels(rgb);
    const behind = luminance(background);
    const text =
      opacity === 1
        ? foregroundLuminance
        : luminance(
            foreground.map(
              (channel, index) => channel * opacity + (background[index] ?? 0) * (1 - opacity),
            ),
          );
    if ((Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05) < minimumContrast)
      return false;
  }
  return true;
}

function imageGeometry(layer: DesignLayerImage, images: SceneImages) {
  const image = images.get(layer.props.asset_id);
  if (!image) return undefined;
  return fitImageCrop(image, layer.props.crop ?? wholeImage, layer.bbox, layer.props.fit);
}

export function checkDesign(
  document: DesignDocument,
  measure: MeasureText,
  images: SceneImages,
  samples: ReadonlyMap<string, LayerSamples> = new Map(),
  brandColours: readonly string[] = [],
): DesignWarning[] {
  const warnings: DesignWarning[] = [];
  const layers = document.layers.filter(isVisible);
  if (!layers.some((layer) => layer.role === 'logo')) {
    warnings.push({ code: 'logo-missing', message: 'The design has no visible logo.' });
  }
  for (const layer of layers) {
    const label = layerLabel(layer);
    const { id, bbox, locked } = layer;
    const warn = (code: CheckCode, description: string, fix?: DesignWarning['fix']) =>
      warnings.push({
        code,
        layerId: id,
        message: `${label} ${description}`,
        fix: locked ? undefined : fix,
      });
    const sampled = samples.get(id);
    if (isCheckTarget(layer)) {
      const bounds = visualBounds(bbox, layer.rotation);
      if (!inside(bounds, document.canvas, safeMargin)) {
        const moved = moveInside(layer, bounds, document.canvas);
        const onCanvas = inside(bounds, document.canvas, 0);
        warn(
          onCanvas ? 'safe-margin' : 'off-canvas',
          onCanvas ? 'is outside the 64 px safe margin.' : 'extends outside the canvas.',
          moved && { label: 'Move inside margin', apply: (current) => setBbox(current, id, moved) },
        );
      }
      if (sampled?.covered) warn('covered', 'is covered by another layer.');
    }
    if (layer.type === 'text' && layer.props.text.trim()) {
      const { props } = layer;
      const layout = layoutText(props, bbox, measure);
      if (!textFits(props, layout, bbox, measure)) {
        const fitted = fitText({ ...props, font_size: layout.font_size }, bbox, measure, {
          breakLongWords: false,
          minSize: minimumTextSize,
        });
        const canShrink =
          fitted.font_size >= minimumTextSize && textFits(props, fitted, bbox, measure);
        warn(
          'overflow',
          'does not fit in its text box.',
          canShrink
            ? {
                label: 'Shrink to fit',
                apply: (current) =>
                  patchLayerProps(current, id, {
                    type: 'text',
                    props: { ...fitted, autofit: true },
                  }),
              }
            : undefined,
        );
      }
      if (layout.font_size < minimumTextSize) warn('text-small', 'is smaller than 24 px.');
      const background = sampled?.background;
      if (!background?.size) warn('contrast-unavailable', 'could not be checked for contrast.');
      else if (!readable(props.colour, props.opacity, background)) {
        const colour = locked
          ? undefined
          : brandColours.find((choice) => readable(choice, props.opacity, background));
        warn(
          'contrast',
          'has less than 4.5:1 contrast with its background.',
          colour
            ? {
                label: 'Use readable brand colour',
                apply: (current) =>
                  patchLayerProps(current, id, { type: 'text', props: { colour } }),
              }
            : undefined,
        );
      }
    }
    if (layer.type === 'image') {
      const geometry = imageGeometry(layer, images);
      let { w, h } = bbox;
      if (geometry && layer.props.fit === 'contain') ({ w, h } = geometry.destination);
      if (layer.role === 'logo' && (w < 64 || h < 24))
        warn('logo-small', 'is too small. Use at least 64 px wide and 24 px high.');
      if (geometry && geometry.destination.w / geometry.source.w > 1.5)
        warn('image-upscaled', 'is enlarged more than 1.5× and may look blurry.');
    }
  }
  return warnings;
}
