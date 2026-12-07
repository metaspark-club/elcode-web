import type { PointerEvent } from 'react';
import { isSelectable, type DesignBbox, type DesignLayer, type Point } from '../model';
import {
  handles,
  handlePosition,
  resizeHandles,
  rotationHandlePosition,
  type ResizeHandle,
} from './geometry';
import type { TransformHandle } from './useCanvasGesture';
import styles from './CanvasStage.module.css';

const rotationDistance = 28;

export function boxStyle(bbox: DesignBbox, scale: number, rotation = 0) {
  return {
    left: bbox.x * scale,
    top: bbox.y * scale,
    width: bbox.w * scale,
    height: bbox.h * scale,
    transform: `rotate(${String(rotation)}deg)`,
  };
}

const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export function CanvasSelection({
  layers,
  scale,
  rotating,
  onStart,
  onResize,
  onRotate,
}: {
  layers: readonly DesignLayer[];
  scale: number;
  rotating: boolean;
  onStart: (event: PointerEvent, handle: TransformHandle) => void;
  onResize: (handle: ResizeHandle, delta: Point, keepRatio: boolean) => void;
  onRotate: (degrees: number) => void;
}) {
  const single = layers.length === 1 ? layers[0] : undefined;
  const layer = single && isSelectable(single) ? single : undefined;
  const angle = layer?.rotation ?? 0;
  const positionStyle = ({ x, y }: Point) => ({ left: x * scale, top: y * scale });
  const start = (event: PointerEvent, handle: TransformHandle) => {
    event.stopPropagation();
    onStart(event, handle);
  };

  return (
    <>
      {layers.map(({ id, bbox, rotation }) => (
        <div
          key={id}
          className={styles.outline}
          style={boxStyle(bbox, scale, rotation)}
          aria-hidden="true"
        />
      ))}
      {layer && (
        <>
          {resizeHandles.map((handle) => (
            <button
              key={handle}
              type="button"
              className={styles.handle}
              aria-label={`Resize ${handles[handle].label}`}
              style={{
                ...positionStyle(handlePosition(layer.bbox, angle, handle)),
                cursor: handles[handle].cursor,
              }}
              onPointerDown={(event) => {
                start(event, handle);
              }}
              onKeyDown={(event) => {
                const arrow = arrows[event.key];
                if (!arrow) return;
                event.preventDefault();
                event.stopPropagation();
                onResize(handle, arrow, event.shiftKey);
              }}
            />
          ))}
          <div
            className={styles.rotationStem}
            style={{
              ...positionStyle(handlePosition(layer.bbox, angle, 'n')),
              height: rotationDistance,
              transform: `translateY(-100%) rotate(${String(angle)}deg)`,
            }}
            aria-hidden="true"
          />
          <button
            type="button"
            className={styles.rotationHandle}
            aria-label="Rotate layer"
            style={positionStyle(
              rotationHandlePosition(layer.bbox, angle, rotationDistance / scale),
            )}
            onPointerDown={(event) => {
              start(event, 'rotate');
            }}
            onKeyDown={(event) => {
              const arrow = arrows[event.key];
              if (!arrow) return;
              event.preventDefault();
              event.stopPropagation();
              onRotate(angle + (arrow.x || arrow.y) * (event.shiftKey ? 15 : 1));
            }}
          />
          {rotating && (
            <output
              aria-live="off"
              aria-label="Current rotation"
              className={styles.angle}
              style={positionStyle(
                rotationHandlePosition(layer.bbox, angle, rotationDistance / scale),
              )}
            >
              {angle}°
            </output>
          )}
        </>
      )}
    </>
  );
}
