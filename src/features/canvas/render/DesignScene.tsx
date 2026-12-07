import { memo, useId, useMemo, type Ref } from 'react';
import { createBrowserMeasurer } from '../layout/browserMeasurer';
import type { SceneFonts } from '../layout/loadFonts';
import type { MeasureText } from '../layout/textLayout';
import type { DesignDocument, DesignLayer } from '../model';
import { ImageArtwork } from './ImageArtwork';
import { LayerShadow } from './LayerShadow';
import type { SceneImages } from './sceneResources';
import { ShapeArtwork } from './ShapeArtwork';
import { TextArtwork } from './TextArtwork';

export interface DesignSceneProps {
  document: DesignDocument;
  images: SceneImages;
  fonts: SceneFonts;
  measure?: MeasureText;
}

export const DesignScene = memo(function DesignScene({
  document,
  images,
  fonts,
  measure,
  svgRef,
}: DesignSceneProps & { svgRef?: Ref<SVGSVGElement> }) {
  const sceneId = Array.from(useId(), (char) => char.codePointAt(0)?.toString(16)).join('-');
  const { canvas, layers } = document;
  const measureText = useMemo((): MeasureText => {
    if (measure) return measure;
    let browserMeasure: MeasureText | undefined;
    return (text, props) => {
      browserMeasure ??= createBrowserMeasurer();
      return browserMeasure(text, props);
    };
  }, [measure]);

  return (
    <svg
      ref={svgRef}
      viewBox={[0, 0, canvas.w, canvas.h].join(' ')}
      width={canvas.w}
      height={canvas.h}
      xmlns="http://www.w3.org/2000/svg"
    >
      {layers.map((layer, index) =>
        layer.hidden ? null : (
          <SceneLayer
            key={layer.id}
            id={`scene-${sceneId}-${String(index)}`}
            layer={layer}
            canvas={canvas}
            images={layer.type === 'image' ? images : undefined}
            fonts={layer.type === 'text' ? fonts : undefined}
            measure={layer.type === 'text' ? measureText : undefined}
          />
        ),
      )}
    </svg>
  );
});

const SceneLayer = memo(function SceneLayer({
  id,
  layer,
  canvas,
  images,
  fonts,
  measure,
}: {
  id: string;
  layer: DesignLayer;
  canvas: DesignDocument['canvas'];
  images?: SceneImages;
  fonts?: SceneFonts;
  measure?: MeasureText;
}) {
  const { x, y, w, h } = layer.bbox;
  return (
    <g
      data-layer-id={layer.id}
      transform={
        layer.rotation ? `rotate(${[layer.rotation, x + w / 2, y + h / 2].join(' ')})` : undefined
      }
      opacity={layer.props.opacity}
      filter={layer.shadow ? `url(#${id}-shadow)` : undefined}
    >
      {layer.shadow && <LayerShadow id={`${id}-shadow`} layer={layer} canvas={canvas} />}
      {layer.type === 'shape' && <ShapeArtwork layer={layer} id={id} />}
      {layer.type === 'image' && images && <ImageArtwork layer={layer} images={images} id={id} />}
      {layer.type === 'text' && fonts && measure && (
        <TextArtwork layer={layer} fonts={fonts} measure={measure} />
      )}
    </g>
  );
});
