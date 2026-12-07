import type { DesignBbox, DesignLayerShape } from '../model';

function gradientEndpoints({ x, y, w, h }: DesignBbox, angle: number) {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.round(Math.cos(radians) * 1e12) / 1e12;
  const dy = Math.round(Math.sin(radians) * 1e12) / 1e12;
  const halfLength = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return {
    x1: cx - dx * halfLength,
    y1: cy - dy * halfLength,
    x2: cx + dx * halfLength,
    y2: cy + dy * halfLength,
  };
}

export function ShapeArtwork({ layer, id }: { layer: DesignLayerShape; id: string }) {
  const { bbox, props } = layer;
  const { x, y, w, h } = bbox;
  const { gradient, stroke } = props;
  const fill = gradient ? `url(#${id}-gradient)` : props.fill;
  const paint = { fill, stroke: stroke?.colour, strokeWidth: stroke?.width };

  let shape;
  switch (props.kind) {
    case 'ellipse':
      shape = <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...paint} />;
      break;
    case 'line':
      shape = (
        <line
          x1={x}
          y1={y}
          x2={x + w}
          y2={y + h}
          stroke={gradient ? fill : (stroke?.colour ?? fill)}
          strokeWidth={stroke?.width ?? 1}
        />
      );
      break;
    case 'polygon':
      shape = (
        <polygon
          points={props.points
            .map((point) => [x + point.x * w, y + point.y * h].join(','))
            .join(' ')}
          {...paint}
        />
      );
      break;
    default:
      shape = <rect x={x} y={y} width={w} height={h} rx={props.radius} {...paint} />;
  }

  return (
    <>
      {gradient && (
        <defs>
          <linearGradient
            id={`${id}-gradient`}
            gradientUnits="userSpaceOnUse"
            {...gradientEndpoints(bbox, gradient.angle)}
          >
            {[...gradient.stops]
              .sort((a, b) => a.offset - b.offset)
              .map((stop, index) => (
                <stop
                  key={index}
                  offset={stop.offset}
                  stopColor={stop.colour}
                  stopOpacity={stop.opacity}
                />
              ))}
          </linearGradient>
        </defs>
      )}
      {shape}
    </>
  );
}
