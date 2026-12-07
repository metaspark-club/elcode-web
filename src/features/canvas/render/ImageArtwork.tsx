import type { DesignLayerImage } from '../model';
import { fitImageCrop, wholeImage } from '../images/cropGeometry';
import { ResourcePlaceholder } from './ResourcePlaceholder';
import { resolveImageLayer, type SceneImages } from './sceneResources';

export function ImageArtwork({
  layer,
  images,
  id,
}: {
  layer: DesignLayerImage;
  images: SceneImages;
  id: string;
}) {
  const { bbox, props } = layer;
  const { x, y, w, h } = bbox;
  const resources = resolveImageLayer(layer, images);
  if ('issues' in resources) {
    return <ResourcePlaceholder box={bbox} issue={resources.issues[0]} />;
  }
  const { image, mask } = resources;
  const { source, destination } = fitImageCrop(image, props.crop ?? wholeImage, bbox, props.fit);
  const flipX = props.flip_x ? -1 : 1;
  const flipY = props.flip_y ? -1 : 1;
  const offset = [props.flip_x ? 2 * x + w : 0, props.flip_y ? 2 * y + h : 0];

  return (
    <>
      <defs>
        <clipPath id={`${id}-clip`} clipPathUnits="userSpaceOnUse">
          <rect x={x} y={y} width={w} height={h} rx={props.radius} />
        </clipPath>
        {mask && (
          <mask
            id={`${id}-mask`}
            x={x}
            y={y}
            width={w}
            height={h}
            maskUnits="userSpaceOnUse"
            maskContentUnits="userSpaceOnUse"
            style={{ maskType: 'alpha' }}
          >
            <image href={mask.url} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />
          </mask>
        )}
      </defs>
      <g clipPath={`url(#${id}-clip)`} mask={mask ? `url(#${id}-mask)` : undefined}>
        {props.alt && <title>{props.alt}</title>}
        <g transform={`translate(${offset.join(' ')}) scale(${[flipX, flipY].join(' ')})`}>
          <svg
            x={destination.x}
            y={destination.y}
            width={destination.w}
            height={destination.h}
            viewBox={[source.x, source.y, source.w, source.h].join(' ')}
            preserveAspectRatio="none"
            overflow="hidden"
          >
            <image
              href={image.url}
              width={image.width}
              height={image.height}
              preserveAspectRatio="none"
            />
          </svg>
        </g>
      </g>
    </>
  );
}
