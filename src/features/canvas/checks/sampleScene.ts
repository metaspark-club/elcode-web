import { cssString, fontKey, fontRequirement } from '../layout/fontRequirement';
import { sceneFontSource, type SceneFonts } from '../layout/loadFonts';
import {
  visualBounds,
  type ContentAssetId,
  type DesignBbox,
  type DesignDocument,
  type DesignLayer,
} from '../model';
import { isCheckTarget, isVisible, overlaps, type LayerSamples } from './designChecks';

function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Invalid artwork data'));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Artwork resource could not be read'));
    };
    reader.readAsDataURL(blob);
  });
}

function sampleArea(layer: DesignLayer, canvas: DesignDocument['canvas']) {
  const box = visualBounds(layer.bbox, layer.rotation);
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const w = Math.min(canvas.w, box.x + box.w) - x;
  const h = Math.min(canvas.h, box.y + box.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

function sampledColours(
  pixels: Uint8ClampedArray | undefined,
  layer: DesignLayer,
  area: DesignBbox,
) {
  if (!pixels) return undefined;
  const box = layer.bbox;
  // The raster also includes the corners of a rotated box's enclosing rectangle.
  const angle = (-(layer.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const { width, height } = sampleSize(area);
  const colours = new Set<number>();
  for (let row = 0; row < height; row += 1) {
    const dy = area.y + ((row + 0.5) * area.h) / height - box.y - box.h / 2;
    for (let col = 0; col < width; col += 1) {
      const dx = area.x + ((col + 0.5) * area.w) / width - box.x - box.w / 2;
      if (Math.abs(dx * cos - dy * sin) > box.w / 2 || Math.abs(dx * sin + dy * cos) > box.h / 2)
        continue;
      const i = (row * width + col) * 4;
      if (pixels[i + 3] !== 255) return undefined;
      colours.add(((pixels[i] ?? 0) << 16) | ((pixels[i + 1] ?? 0) << 8) | (pixels[i + 2] ?? 0));
    }
  }
  return colours;
}

function sampleSize(area: DesignBbox) {
  const scale = Math.min(1, 192 / Math.max(area.w, area.h));
  return {
    width: Math.max(1, Math.ceil(area.w * scale)),
    height: Math.max(1, Math.ceil(area.h * scale)),
  };
}

function coverage(front: Uint8ClampedArray | undefined, target: Uint8ClampedArray | undefined) {
  if (!front || !target) return undefined;
  for (let i = 3; i < target.length; i += 4) {
    if ((target[i] ?? 0) >= 64 && (front[i] ?? 0) >= 32) return true;
  }
  return false;
}

/** Rasterize the same SVG artwork used by the stage and the exported design. */
export async function sampleScene(
  svg: SVGSVGElement,
  document: DesignDocument,
  fonts: SceneFonts,
  assetUrls: ReadonlyMap<ContentAssetId, string>,
  signal: AbortSignal,
): Promise<Map<string, LayerSamples>> {
  const samples = new Map<string, LayerSamples>();
  const layers = document.layers.filter(isVisible);
  if (!layers.some(isCheckTarget)) return samples;
  const canvas = svg.ownerDocument.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (typeof context?.drawImage !== 'function') return samples;
  const groups = new Map(
    Array.from(svg.children, (group) => [group.getAttribute('data-layer-id'), group]),
  );
  const encoded = new Map<string, Promise<string>>();
  const readSignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  function inline(url: string) {
    let data = encoded.get(url);
    if (!data) {
      data = url.startsWith('data:')
        ? Promise.resolve(url)
        : fetch(url, { signal: readSignal }).then(async (response) => {
            if (!response.ok) throw new Error('Artwork resource could not be read');
            return dataUrl(await response.blob());
          });
      encoded.set(url, data);
    }
    return data;
  }

  const prepared = new Map<string, Promise<Element>>();
  function prepare(layer: DesignLayer) {
    let ready = prepared.get(layer.id);
    if (!ready) {
      ready = (async () => {
        const group = groups.get(layer.id)?.cloneNode(true);
        if (!(group instanceof Element) || group.querySelector('[data-scene-issue]:not(text)'))
          throw new Error('Artwork resource is missing');
        await Promise.all(
          Array.from(group.querySelectorAll('image[href]'), async (image) => {
            const href = image.getAttribute('href');
            if (href) image.setAttribute('href', await inline(href));
          }),
        );
        if (layer.type === 'text') {
          const font = fontRequirement(layer.props);
          if (fonts.get(fontKey(font))?.status === 'loaded') {
            const { url, family, weight } = sceneFontSource(font, assetUrls);
            if (url) {
              const style = svg.ownerDocument.createElementNS(svg.namespaceURI, 'style');
              style.textContent = `@font-face{font-family:${cssString(family)};font-weight:${weight};src:url(${cssString(await inline(url))})}`;
              group.prepend(style);
            }
          }
        }
        return group;
      })();
      prepared.set(layer.id, ready);
    }
    return ready;
  }

  async function raster(layers: readonly DesignLayer[], area: DesignBbox, includeShadows = true) {
    if (!context || signal.aborted) return undefined;
    try {
      const scene = svg.cloneNode(false) as SVGSVGElement;
      const { width, height } = sampleSize(area);
      scene.setAttribute('viewBox', [area.x, area.y, area.w, area.h].join(' '));
      scene.setAttribute('preserveAspectRatio', 'none');
      scene.setAttribute('width', String(width));
      scene.setAttribute('height', String(height));
      const artwork = await Promise.all(layers.map(prepare));
      for (const layer of artwork) {
        const group = layer.cloneNode(true) as Element;
        if (!includeShadows) group.removeAttribute('filter');
        scene.append(group);
      }
      const source = new XMLSerializer().serializeToString(scene);
      const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        signal.throwIfAborted();
        canvas.width = width;
        canvas.height = height;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, width, height).data;
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      // Missing, cross-origin or tainted resources make these pixels unreadable.
      return undefined;
    }
  }

  for (const [index, layer] of layers.entries()) {
    if (signal.aborted) break;
    if (!isCheckTarget(layer)) continue;
    const area = sampleArea(layer, document.canvas);
    if (!area) continue;
    const intersects = (candidate: DesignLayer) => {
      const bounds = visualBounds(candidate.bbox, candidate.rotation);
      const stroke = candidate.type === 'shape' ? (candidate.props.stroke?.width ?? 0) / 2 : 0;
      return (
        candidate.shadow ||
        candidate.type === 'text' ||
        overlaps(area, {
          x: bounds.x - stroke,
          y: bounds.y - stroke,
          w: bounds.w + stroke * 2,
          h: bounds.h + stroke * 2,
        })
      );
    };
    const above = layers.slice(index + 1).filter(intersects);
    const textAvailable =
      layer.type === 'text' && !groups.get(layer.id)?.querySelector('g[data-scene-issue]');
    const [behind, front, target] = await Promise.all([
      textAvailable ? raster(layers.slice(0, index).filter(intersects), area) : undefined,
      above.length ? raster(above, area) : undefined,
      above.length ? raster([layer], area, false) : undefined,
    ]);
    samples.set(layer.id, {
      background: sampledColours(behind, layer, area),
      covered: coverage(front, target),
    });
  }
  return samples;
}
