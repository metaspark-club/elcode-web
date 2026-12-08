import type { DesignBbox, DesignLayer, DesignTextProps } from '../model';
import { visualBounds } from '../model/bounds';
import { composite, hasTextContrast, rgbChannels } from '../model/contrast';
import type { LayoutColours, LayoutTextSlot } from './templateTypes';

type Backdrop = ReturnType<typeof rgbChannels> | undefined;

const channels = (colour: string) => rgbChannels(parseInt(colour.slice(1), 16));

const corners = ({ x, y, w, h }: DesignBbox) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

function intersects(a: DesignBbox, b: DesignBbox) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function coverage(layer: DesignLayer, target: DesignBbox) {
  const { bbox } = layer;
  if (!intersects(visualBounds(bbox, layer.rotation), target)) return 'none';
  if (layer.rotation || layer.type !== 'shape' || layer.shadow) return 'unknown';
  const { props } = layer;
  if (props.gradient || props.stroke) return 'unknown';
  if (props.kind === 'rect' && !props.radius) {
    return corners(target).every(
      ({ x, y }) => x >= bbox.x && y >= bbox.y && x <= bbox.x + bbox.w && y <= bbox.y + bbox.h,
    )
      ? 'full'
      : 'partial';
  }
  if (props.kind !== 'polygon') return 'unknown';

  const points = props.points.map(({ x, y }) => ({
    x: bbox.x + x * bbox.w,
    y: bbox.y + y * bbox.h,
  }));
  const targetCorners = corners(target);
  let inside = true;
  for (const [index, start] of points.entries()) {
    const end = points[(index + 1) % points.length] ?? start;
    const side = ({ x, y }: (typeof points)[number]) =>
      (end.x - start.x) * (y - start.y) - (end.y - start.y) * (x - start.x);
    const sides = points.map(side);
    // Authored decorations are convex. Treat other editable shapes conservatively.
    if (sides.some((value) => value < -1e-6) && sides.some((value) => value > 1e-6))
      return 'unknown';
    if (sides.every((value) => Math.abs(value) <= 1e-6)) continue;
    const direction = sides.some((value) => value < -1e-6) ? -1 : 1;
    const distances = targetCorners.map((corner) => direction * side(corner));
    if (distances.every((distance) => distance <= 0)) return 'none';
    inside &&= distances.every((distance) => distance >= 0);
  }
  return inside ? 'full' : 'partial';
}

function backdropColours(target: DesignBbox, behind: readonly DesignLayer[]) {
  let colours: Backdrop[] = [undefined];
  for (const layer of behind) {
    const { opacity } = layer.props;
    if (layer.hidden || !opacity) continue;
    const area = coverage(layer, target);
    if (area === 'none') continue;
    if (area === 'unknown' || layer.type !== 'shape') {
      if (!colours.includes(undefined)) colours.push(undefined);
      continue;
    }
    const fill = channels(layer.props.fill);
    const mixed =
      opacity === 1 ? [fill] : colours.map((colour) => colour && composite(fill, opacity, colour));
    colours = area === 'full' ? mixed : [...colours, ...mixed];
    if (colours.length > 64) colours = [undefined];
  }
  return colours;
}

export function templateTextTreatment(
  props: DesignTextProps,
  slot: LayoutTextSlot,
  target: DesignBbox,
  behind: readonly DesignLayer[],
  palette: LayoutColours,
  defaultBackground: string,
): { colour: string; opacity: number; backing?: string } | undefined {
  const { colour_role, backing_colour_role } = slot;
  if (!colour_role && !backing_colour_role) return { colour: props.colour, opacity: props.opacity };

  const colours = [
    ...new Set([
      (colour_role && palette[colour_role]) ?? palette.text ?? props.colour,
      palette.text ?? props.colour,
      palette.background ?? defaultBackground,
      palette.neutral,
      palette.accent,
    ]),
  ].filter((colour) => colour !== undefined);
  const select = (backdrops: readonly Backdrop[], candidates = colours) => {
    for (const opacity of new Set([props.opacity, 1])) {
      const colour = candidates.find((candidate) =>
        backdrops.every((backdrop) => backdrop && hasTextContrast(candidate, opacity, backdrop)),
      );
      if (colour) return { colour, opacity };
    }
  };

  if (!backing_colour_role) {
    const backdrops = backdropColours(target, behind);
    const treatment = select(backdrops) ?? select(backdrops, ['#000000', '#FFFFFF']);
    if (treatment) return treatment;
  }

  // Photos and gradients can contain any colour. Use an opaque brand backing when
  // there is no single legible brand colour across the slot.
  const backingColours = new Set([
    backing_colour_role && palette[backing_colour_role],
    palette.background ?? defaultBackground,
    ...colours,
  ]);
  for (const backing of backingColours) {
    if (!backing) continue;
    const treatment = select([channels(backing)]);
    if (treatment) return { ...treatment, backing };
  }
}
