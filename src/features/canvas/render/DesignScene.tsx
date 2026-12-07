import { useId } from 'react';
import { createBrowserMeasurer } from '../layout/browserMeasurer';
import type { SceneFonts } from '../layout/loadFonts';
import type { MeasureText } from '../layout/textLayout';
import type { DesignDocument } from '../model';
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

export function DesignScene({ document, images, fonts, measure }: DesignSceneProps) {
  const sceneId = Array.from(useId(), (char) => char.codePointAt(0)?.toString(16)).join('-');
  const { canvas, layers } = document;
  let browserMeasure: MeasureText | undefined;
  const measureText: MeasureText =
    measure ??
    ((text, props) => {
      browserMeasure ??= createBrowserMeasurer();
      return browserMeasure(text, props);
    });

  return (
    <svg
      viewBox={[0, 0, canvas.w, canvas.h].join(' ')}
      width={canvas.w}
      height={canvas.h}
      xmlns="http://www.w3.org/2000/svg"
    >
      {layers.map((layer, index) => {
        if (layer.hidden) return null;
        const id = `scene-${sceneId}-${String(index)}`;
        const { x, y, w, h } = layer.bbox;
        return (
          <g
            key={layer.id}
            data-layer-id={layer.id}
            transform={
              layer.rotation
                ? `rotate(${[layer.rotation, x + w / 2, y + h / 2].join(' ')})`
                : undefined
            }
            opacity={layer.props.opacity}
            filter={layer.shadow ? `url(#${id}-shadow)` : undefined}
          >
            {layer.shadow && <LayerShadow id={`${id}-shadow`} layer={layer} canvas={canvas} />}
            {layer.type === 'shape' && <ShapeArtwork layer={layer} id={id} />}
            {layer.type === 'image' && <ImageArtwork layer={layer} images={images} id={id} />}
            {layer.type === 'text' && (
              <TextArtwork layer={layer} fonts={fonts} measure={measureText} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
