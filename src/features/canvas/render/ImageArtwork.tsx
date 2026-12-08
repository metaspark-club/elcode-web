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
      </defs>
      <g clipPath={`url(#${id}-clip)`}>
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
            {mask && (
              <defs>
                <mask
                  id={`${id}-mask`}
                  x={0}
                  y={0}
                  width={image.width}
                  height={image.height}
                  maskUnits="userSpaceOnUse"
                  maskContentUnits="userSpaceOnUse"
                  style={{ maskType: 'alpha' }}
                >
                  <image
                    href={mask.url}
                    width={image.width}
                    height={image.height}
                    preserveAspectRatio="none"
                  />
                </mask>
              </defs>
            )}
            <image
              href={image.url}
              width={image.width}
              height={image.height}
              preserveAspectRatio="none"
              mask={mask ? `url(#${id}-mask)` : undefined}
            />
          </svg>
        </g>
      </g>
    </>
  );
}
