import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { cssFontFamily } from '../layout/fontRequirement';
import type { CanvasSnapshot, CanvasStore } from '../store';
import { isSelectable, setRotation, type DesignLayerImage, type DesignLayerText } from '../model';
import { DesignScene, type DesignSceneProps } from '../render';
import { AddToolbar } from '../panels/AddToolbar';
import { transformLayer } from './editLayer';
import { hitTest, resizeBox } from './geometry';
import { boxStyle, CanvasSelection } from './CanvasSelection';
import { useCanvasGesture } from './useCanvasGesture';
import styles from './CanvasStage.module.css';

const minZoom = 50;
const maxZoom = 200;
type Zoom = number | 'fit';

export type InlineText = { layer: DesignLayerText; text: string };

export function CanvasStage({
  scene,
  stage,
  snapshot,
  store,
  editable,
  canAdd,
  desktop,
  inline,
  onAddImage,
  onOpenCrop,
  onOpenText,
  onChangeText,
  onCloseText,
}: {
  scene: DesignSceneProps & { measure: NonNullable<DesignSceneProps['measure']> };
  stage: RefObject<HTMLDivElement | null>;
  snapshot: CanvasSnapshot;
  store: CanvasStore;
  editable: boolean;
  canAdd: boolean;
  desktop: boolean;
  inline: InlineText | null;
  onAddImage: (trigger: HTMLButtonElement) => void;
  onOpenCrop: (layer: DesignLayerImage, trigger: HTMLElement) => void;
  onOpenText: (layer: DesignLayerText) => void;
  onChangeText: (text: string) => void;
  onCloseText: (commit: boolean, restoreFocus?: boolean) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const mat = useRef<HTMLDivElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [fit, setFit] = useState(0.4);
  const { w, h } = snapshot.document.canvas;
  const activeZoom = desktop ? zoom : 'fit';
  const scale = activeZoom === 'fit' ? fit : activeZoom / 100;
  const direct = editable && desktop;
  const { gesture, preview, point, start, move, finish, keys } = useCanvasGesture(
    stage,
    store,
    snapshot.document,
    editable && !inline ? (desktop ? 'desktop' : 'phone') : undefined,
    scale,
    scene.measure,
  );
  const document = preview?.document ?? snapshot.document;
  const selection = new Set(preview?.selection ?? snapshot.selection);
  const selected = document.layers.filter((layer) => selection.has(layer.id) && !layer.hidden);
  const single = selection.size === 1 ? selected[0] : undefined;
  const phoneLayer =
    !desktop &&
    document.layers.find(
      (layer) => layer.id === (preview?.selection ?? snapshot.selection)[0] && !layer.hidden,
    );

  useLayoutEffect(() => {
    const element = viewport.current;
    const surface = mat.current;
    if (!element || !surface) return;
    function measure() {
      if (!element?.clientWidth || !surface) return;
      const padding = getComputedStyle(surface);
      const horizontal = parseFloat(padding.paddingLeft) + parseFloat(padding.paddingRight) || 0;
      const vertical = parseFloat(padding.paddingTop) + parseFloat(padding.paddingBottom) || 0;
      setFit(
        Math.max(
          0.01,
          Math.min(
            (element.clientWidth - horizontal) / w,
            desktop ? (element.clientHeight - vertical) / h : Infinity,
            desktop ? 1 : Infinity,
          ),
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
  }, [w, h, desktop]);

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
  }, [desktop, fit, gesture]);

  const inlineId = inline?.layer.id;
  useEffect(() => {
    if (inlineId) textArea.current?.focus();
  }, [inlineId]);

  function textKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      event.stopPropagation();
      onCloseText(event.key === 'Enter', true);
    }
  }

  return (
    <section className={styles.canvas} aria-label="Poster canvas">
      {desktop ? (
        <div className={styles.toolbar}>
          {canAdd && <AddToolbar store={store} measure={scene.measure} onAddImage={onAddImage} />}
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
        <div className={styles.mat} ref={mat}>
          <div
            className={styles.stage}
            ref={stage}
            style={{ width: w * scale, height: h * scale }}
            role="group"
            aria-label="Poster"
            tabIndex={editable ? (desktop ? 0 : -1) : undefined}
            data-editable={direct}
            onPointerDown={(event) => {
              if (
                desktop ||
                (event.target instanceof HTMLElement &&
                  event.target.hasAttribute('data-layer-drag'))
              )
                start(event);
            }}
            onPointerMove={move}
            onPointerUp={(event) => {
              finish(event.pointerId, event);
            }}
            onPointerCancel={(event) => {
              finish(event.pointerId);
            }}
            onLostPointerCapture={(event) => {
              finish(event.pointerId);
            }}
            onKeyDown={keys}
            onKeyUp={keys}
            onDoubleClick={(event) => {
              if (!direct || inline) return;
              const layer = hitTest(snapshot.document.layers, point(event), true);
              if (layer?.type === 'text') onOpenText(layer);
              if (layer?.type === 'image') onOpenCrop(layer, event.currentTarget);
            }}
          >
            <DesignScene {...scene} document={document} />
            {editable && phoneLayer && (
              <div
                aria-hidden="true"
                className={styles.outline}
                style={boxStyle(phoneLayer.bbox, scale, phoneLayer.rotation)}
                data-layer-drag={isSelectable(phoneLayer) || undefined}
              />
            )}
            {preview?.guides?.x !== undefined && (
              <div
                aria-hidden="true"
                className={styles.guideX}
                style={{ left: preview.guides.x * scale }}
              />
            )}
            {preview?.guides?.y !== undefined && (
              <div
                aria-hidden="true"
                className={styles.guideY}
                style={{ top: preview.guides.y * scale }}
              />
            )}
            {preview?.marquee && (
              <div
                aria-hidden="true"
                className={styles.marquee}
                style={boxStyle(preview.marquee, scale)}
              />
            )}
            {direct && !inline && (
              <CanvasSelection
                layers={selected}
                scale={scale}
                rotating={!!preview?.rotating}
                onStart={start}
                onResize={(handle, delta, keepRatio) => {
                  if (!single) return;
                  const bbox = resizeBox(
                    single.bbox,
                    single.rotation ?? 0,
                    handle,
                    delta,
                    keepRatio && single.type !== 'shape',
                  );
                  store.apply((document) => transformLayer(document, single, bbox, scene.measure));
                }}
                onRotate={(degrees) => {
                  if (single) store.apply((document) => setRotation(document, single.id, degrees));
                }}
              />
            )}
            {direct && inline ? (
              <textarea
                className={styles.inline}
                ref={textArea}
                aria-label="Edit text on canvas"
                value={inline.text}
                style={{
                  ...boxStyle(inline.layer.bbox, scale, inline.layer.rotation),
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
