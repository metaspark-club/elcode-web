import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cssFontFamily } from '../layout/fontRequirement';
import type { CanvasSnapshot, CanvasStore } from '../store';
import type { DesignLayer, DesignLayerText } from '../model';
import { DesignScene, type DesignSceneProps } from '../render';
import { transformLayer } from './editLayer';
import {
  canvasPoint,
  handles,
  handlePosition,
  hitTest,
  moveBox,
  resizeBox,
  resizeHandles,
  type Point,
  type ResizeHandle,
} from './geometry';
import styles from './CanvasStage.module.css';

const minZoom = 50;
const maxZoom = 200;
type Zoom = number | 'fit';

type Gesture = {
  layer: DesignLayer;
  handle?: ResizeHandle;
  start: Point;
  scale: number;
  pointer: number;
  moved?: boolean;
};

export type InlineText = { layer: DesignLayerText; text: string };

export function CanvasStage({
  scene,
  snapshot,
  store,
  editable,
  desktop,
  inline,
  onOpenText,
  onChangeText,
  onCloseText,
}: {
  scene: DesignSceneProps & { measure: NonNullable<DesignSceneProps['measure']> };
  snapshot: CanvasSnapshot;
  store: CanvasStore;
  editable: boolean;
  desktop: boolean;
  inline: InlineText | null;
  onOpenText: (layer: DesignLayerText) => void;
  onChangeText: (text: string) => void;
  onCloseText: (commit: boolean) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [fit, setFit] = useState(0.4);
  const { w, h } = snapshot.document.canvas;
  const activeZoom = desktop ? zoom : 'fit';
  const scale = activeZoom === 'fit' ? fit : activeZoom / 100;
  const direct = editable && desktop;
  const selected = snapshot.document.layers.find(({ id }) => id === snapshot.selection[0]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    function measure() {
      if (!element?.clientWidth || !element.clientHeight) return;
      setFit(
        Math.max(
          0.01,
          Math.min((element.clientWidth - 32) / w, (element.clientHeight - 32) / h, 1),
        ),
      );
    }
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => {
        observer.disconnect();
      };
    }
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [w, h]);

  useEffect(() => {
    const element = viewport.current;
    if (!element || !desktop) return;
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey || event.deltaY === 0 || gesture.current) return;
      event.preventDefault();
      setZoom((current) => {
        const next =
          (current === 'fit' ? Math.round(fit * 100) : current) + (event.deltaY < 0 ? 10 : -10);
        return event.deltaY > 0 && next < minZoom && fit * 100 < minZoom
          ? 'fit'
          : Math.max(minZoom, Math.min(maxZoom, next));
      });
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', wheel);
    };
  }, [desktop, fit]);

  const inlineId = inline?.layer.id;
  useEffect(() => {
    if (inlineId) textArea.current?.focus();
  }, [inlineId]);

  useEffect(() => {
    if (direct) return;
    gesture.current = null;
    store.endGesture();
  }, [direct, store]);

  function point(event: Pick<PointerEvent, 'clientX' | 'clientY'>, currentScale = scale) {
    const rect = stage.current?.getBoundingClientRect();
    return canvasPoint(
      { x: event.clientX, y: event.clientY },
      rect ?? { left: 0, top: 0 },
      currentScale,
    );
  }

  function start(event: PointerEvent, handle?: ResizeHandle) {
    if (!direct || event.button !== 0 || gesture.current || inline) return;
    const start = point(event);
    const layer = handle ? selected : hitTest(snapshot.document.layers, start);
    stage.current?.focus({ preventScroll: true });
    store.setSelection(layer ? [layer.id] : []);
    if (!layer || layer.role === 'background') return;
    gesture.current = { layer, start, scale, handle, pointer: event.pointerId };
    stage.current?.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!direct || !active || active.pointer !== event.pointerId) return;
    const now = point(event, active.scale);
    const delta = { x: now.x - active.start.x, y: now.y - active.start.y };
    if (!active.moved && Math.hypot(delta.x, delta.y) * active.scale < 2) return;
    active.moved = true;
    const { layer, handle } = active;
    const bbox = handle
      ? resizeBox(
          layer.bbox,
          layer.rotation ?? 0,
          handle,
          delta,
          event.shiftKey && layer.type !== 'shape',
        )
      : moveBox(layer.bbox, delta);
    store.apply((document) => transformLayer(document, layer, bbox, scene.measure), {
      coalesceKey: layer.id,
    });
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointer !== event.pointerId) return;
    gesture.current = null;
    store.endGesture();
  }

  function finishText(commit: boolean) {
    onCloseText(commit);
    stage.current?.focus({ preventScroll: true });
  }

  function textKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      event.stopPropagation();
      finishText(event.key === 'Enter');
    }
  }

  return (
    <section className={styles.canvas} aria-label="Poster canvas">
      {desktop ? (
        <div className={styles.toolbar}>
          <label>
            Zoom{' '}
            <select
              value={activeZoom === 'fit' ? 'fit' : 'percent'}
              onChange={(event) => {
                setZoom(
                  event.currentTarget.value === 'fit'
                    ? 'fit'
                    : Math.max(minZoom, Math.min(maxZoom, Math.round(fit * 100))),
                );
              }}
            >
              <option value="fit">Fit</option>
              <option value="percent">Custom</option>
            </select>
          </label>
          <label className={styles.zoomRange}>
            <span className={styles.srOnly}>Zoom percentage</span>
            <input
              type="range"
              min={minZoom}
              max={maxZoom}
              value={Math.max(minZoom, Math.round(scale * 100))}
              onChange={(event) => {
                setZoom(event.currentTarget.valueAsNumber);
              }}
            />
          </label>
          <output aria-label="Current zoom">{Math.round(scale * 100)}%</output>
        </div>
      ) : null}
      <div className={styles.viewport} ref={viewport}>
        <div className={styles.mat}>
          <div
            className={styles.stage}
            ref={stage}
            style={{ width: w * scale, height: h * scale }}
            role="group"
            aria-label="Poster"
            tabIndex={direct ? 0 : undefined}
            data-editable={direct}
            onPointerDown={(event) => {
              start(event);
            }}
            onPointerMove={move}
            onPointerUp={(event) => {
              move(event);
              end(event);
            }}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onDoubleClick={(event) => {
              if (!direct || inline) return;
              const layer = hitTest(snapshot.document.layers, point(event));
              if (layer?.type === 'text') onOpenText(layer);
            }}
          >
            <DesignScene {...scene} />
            {direct && selected && !selected.hidden && !inline ? (
              <Selection
                layer={selected}
                scale={scale}
                onStart={start}
                onResize={(handle, delta, keepRatio) => {
                  const bbox = resizeBox(
                    selected.bbox,
                    selected.rotation ?? 0,
                    handle,
                    delta,
                    keepRatio && selected.type !== 'shape',
                  );
                  store.apply((document) =>
                    transformLayer(document, selected, bbox, scene.measure),
                  );
                }}
              />
            ) : null}
            {direct && inline ? (
              <textarea
                className={styles.inline}
                ref={textArea}
                aria-label="Edit text on canvas"
                value={inline.text}
                style={{
                  ...boxStyle(inline.layer, scale),
                  fontFamily: cssFontFamily(inline.layer.props),
                  fontSize: inline.layer.props.font_size * scale,
                  fontWeight: inline.layer.props.font_weight,
                  fontStyle: inline.layer.props.italic ? 'italic' : undefined,
                  lineHeight: inline.layer.props.line_height ?? 1.2,
                  letterSpacing: (inline.layer.props.letter_spacing ?? 0) * scale,
                  textAlign: inline.layer.props.align,
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                }}
                onChange={(event) => {
                  onChangeText(event.currentTarget.value);
                }}
                onBlur={() => {
                  onCloseText(true);
                }}
                onKeyDown={textKeys}
              />
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function boxStyle({ bbox, rotation }: DesignLayer, scale: number) {
  return {
    left: bbox.x * scale,
    top: bbox.y * scale,
    width: bbox.w * scale,
    height: bbox.h * scale,
    transform: `rotate(${String(rotation ?? 0)}deg)`,
  };
}

const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

function Selection({
  layer,
  scale,
  onStart,
  onResize,
}: {
  layer: DesignLayer;
  scale: number;
  onStart: (event: PointerEvent, handle: ResizeHandle) => void;
  onResize: (handle: ResizeHandle, delta: Point, keepRatio: boolean) => void;
}) {
  return (
    <>
      <div className={styles.outline} style={boxStyle(layer, scale)} aria-hidden="true" />
      {!layer.locked && layer.role !== 'background'
        ? resizeHandles.map((handle) => {
            const position = handlePosition(layer.bbox, layer.rotation ?? 0, handle);
            return (
              <button
                key={handle}
                type="button"
                className={styles.handle}
                aria-label={`Resize ${handles[handle].label}`}
                style={{
                  left: position.x * scale,
                  top: position.y * scale,
                  cursor: handles[handle].cursor,
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  onStart(event, handle);
                }}
                onKeyDown={(event) => {
                  const arrow = arrows[event.key];
                  if (!arrow) return;
                  event.preventDefault();
                  event.stopPropagation();
                  onResize(handle, arrow, event.shiftKey);
                }}
              />
            );
          })
        : null}
    </>
  );
}
