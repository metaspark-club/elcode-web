import type { DesignDocument, DesignLayer } from '../model';

export function LayerShadow({
  id,
  layer,
  canvas,
}: {
  id: string;
  layer: DesignLayer;
  canvas: DesignDocument['canvas'];
}) {
  const { bbox, shadow } = layer;
  if (!shadow) return null;

  const { dx, dy, blur, colour, opacity } = shadow;
  const stroke = layer.type === 'shape' ? (layer.props.stroke?.width ?? 1) : 0;
  // Include miter joins and four standard deviations of the shadow.
  const padding = 2 * stroke + 2 * blur + 1;
  let { x, y, w, h } = bbox;
  if (layer.type === 'text') {
    // Non-autofit text can overflow its box. Keep visible text and its shadow
    // inside the filter even when the layer is rotated.
    const cx = x + w / 2;
    const cy = y + h / 2;
    const viewportRadius = Math.hypot(
      Math.max(Math.abs(cx), Math.abs(canvas.w - cx)),
      Math.max(Math.abs(cy), Math.abs(canvas.h - cy)),
    );
    x = cx - viewportRadius;
    y = cy - viewportRadius;
    w = h = 2 * viewportRadius;
  }

  return (
    <defs>
      <filter
        id={id}
        filterUnits="userSpaceOnUse"
        x={x - padding + Math.min(0, dx)}
        y={y - padding + Math.min(0, dy)}
        width={w + 2 * padding + Math.abs(dx)}
        height={h + 2 * padding + Math.abs(dy)}
        colorInterpolationFilters="sRGB"
      >
        <feDropShadow
          dx={dx}
          dy={dy}
          stdDeviation={blur / 2}
          floodColor={colour}
          floodOpacity={opacity}
        />
      </filter>
    </defs>
  );
}
