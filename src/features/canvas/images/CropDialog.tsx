import { useRef, useState, type PointerEvent } from 'react';
import { Button } from '../../../components/Button/Button';
import { Dialog } from '../../../components/Dialog/Dialog';
import { equalValues } from '../model/equalValues';
import type { DesignLayerImage, Point } from '../model';
import { NumberField } from '../panels/InspectorFields';
import type { SceneImage } from '../render/sceneResources';
import {
  adjustCrop,
  cropPreviewSize,
  sourceCropDelta,
  wholeImage,
  type Crop,
  type CropHandle,
} from './cropGeometry';
import styles from './CropDialog.module.css';

const viewport = { x: 0, y: 0, w: 640, h: 360 };
const directions = [-1, 0, 1] as const;
const handles = directions.flatMap((x) => directions.flatMap((y) => (x || y ? [{ x, y }] : [])));
const fields = [
  { key: 'x', label: 'Left (%)', handle: 'pan', axis: 'x' },
  { key: 'y', label: 'Top (%)', handle: 'pan', axis: 'y' },
  { key: 'w', label: 'Width (%)', handle: { x: 1, y: 0 }, axis: 'x' },
  { key: 'h', label: 'Height (%)', handle: { x: 0, y: 1 }, axis: 'y' },
] as const;

export function CropDialog({
  layer,
  image,
  onApply,
  onClose,
}: {
  layer: DesignLayerImage;
  image: SceneImage;
  onApply: (crop: Crop | undefined) => void;
  onClose: () => void;
}) {
  const initial = layer.props.crop ?? wholeImage;
  const [crop, setCrop] = useState(initial);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ pointer: number; start: Point; crop: Crop; handle: CropHandle }>(null);
  const orientation = {
    rotation: layer.rotation ?? 0,
    flipX: layer.props.flip_x,
    flipY: layer.props.flip_y,
  };
  const preview = cropPreviewSize(
    image,
    { ...viewport, w: viewport.w - 32, h: viewport.h - 32 },
    orientation.rotation,
  );
  const { width, height } = preview;
  const left = -width / 2;
  const top = -height / 2;
  const box = {
    x: left + crop.x * width,
    y: top + crop.y * height,
    w: crop.w * width,
    h: crop.h * height,
  };

  function point(event: PointerEvent) {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function begin(event: PointerEvent, handle: CropHandle) {
    const start = point(event);
    if (!start || !svg.current || event.button !== 0 || drag.current) return;
    event.preventDefault();
    svg.current.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, start, crop, handle };
  }

  function move(event: PointerEvent) {
    const active = drag.current;
    const current = point(event);
    if (!active || active.pointer !== event.pointerId || !current) return;
    const delta = sourceCropDelta(
      { x: current.x - active.start.x, y: current.y - active.start.y },
      preview,
      orientation,
    );
    setCrop(adjustCrop(active.crop, active.handle, delta));
  }

  function cancelDrag(event: PointerEvent) {
    if (drag.current?.pointer !== event.pointerId) return;
    setCrop(drag.current.crop);
    drag.current = null;
  }

  return (
    <Dialog open title={`Crop ${layer.name ?? 'image'}`} onClose={onClose}>
      <div className={styles.content}>
        <p>
          Drag the edges or corners to resize and drag inside to move. The percentage fields follow
          the original image axes.
        </p>
        <svg
          ref={svg}
          className={styles.preview}
          viewBox={`0 0 ${String(viewport.w)} ${String(viewport.h)}`}
          role="img"
          aria-label="Full image with crop rectangle"
          onPointerMove={move}
          onPointerUp={(event) => {
            if (drag.current?.pointer !== event.pointerId) return;
            move(event);
            drag.current = null;
          }}
          onPointerCancel={cancelDrag}
          onLostPointerCapture={cancelDrag}
        >
          <g
            transform={`translate(320 180) rotate(${String(orientation.rotation)}) scale(${orientation.flipX ? '-1' : '1'} ${orientation.flipY ? '-1' : '1'})`}
          >
            <image href={image.url} x={left} y={top} width={width} height={height} />
            <path
              className={styles.shade}
              fillRule="evenodd"
              d={`M ${String(left)} ${String(top)} h ${String(width)} v ${String(height)} h ${String(-width)} Z M ${String(box.x)} ${String(box.y)} h ${String(box.w)} v ${String(box.h)} h ${String(-box.w)} Z`}
            />
            <rect
              className={styles.crop}
              x={box.x}
              y={box.y}
              width={box.w}
              height={box.h}
              vectorEffect="non-scaling-stroke"
              onPointerDown={(event) => {
                begin(event, 'pan');
              }}
            />
            {handles.map((handle) => {
              const { x, y } = handle;
              if (x && y) return null;
              const edgeX = box.x + (x === 1 ? box.w : 0);
              const edgeY = box.y + (y === 1 ? box.h : 0);
              return (
                <line
                  key={`${String(x)}-${String(y)}`}
                  className={styles.edge}
                  x1={edgeX}
                  x2={edgeX + (y ? box.w : 0)}
                  y1={edgeY}
                  y2={edgeY + (x ? box.h : 0)}
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(event) => {
                    begin(event, handle);
                  }}
                />
              );
            })}
            {handles.map((handle) => {
              const { x, y } = handle;
              if (!x || !y) return null;
              return (
                <circle
                  key={`${String(x)}-${String(y)}`}
                  className={styles.corner}
                  cx={box.x + (x === 1 ? box.w : 0)}
                  cy={box.y + (y === 1 ? box.h : 0)}
                  r={6}
                  vectorEffect="non-scaling-stroke"
                  onPointerDown={(event) => {
                    begin(event, handle);
                  }}
                />
              );
            })}
          </g>
        </svg>
        <div className={styles.fields}>
          {fields.map(({ key, label, handle, axis }) => (
            <NumberField
              key={key}
              label={label}
              value={Number((crop[key] * 100).toFixed(2))}
              limits={{ minimum: 0, maximum: 100 }}
              onCommit={(value) => {
                setCrop((current) =>
                  adjustCrop(current, handle, {
                    x: 0,
                    y: 0,
                    [axis]: value / 100 - current[key],
                  }),
                );
              }}
            />
          ))}
        </div>
        <div className={styles.actions}>
          <Button
            onClick={() => {
              setCrop(wholeImage);
            }}
          >
            Reset crop
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              onApply(
                equalValues(crop, initial)
                  ? layer.props.crop
                  : equalValues(crop, wholeImage)
                    ? undefined
                    : crop,
              );
            }}
          >
            Apply crop
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
