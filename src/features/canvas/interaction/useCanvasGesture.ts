import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import type { MeasureText } from '../layout';
import {
  enclosingBounds,
  isSelectable,
  marqueeLayers,
  moveLayers,
  selectedLayers,
  setRotation,
  type DesignBbox,
  type DesignDocument,
  type DesignLayer,
  type Point,
} from '../model';
import type { CanvasStore } from '../store';
import { transformLayer } from './editLayer';
import { canvasPoint, hitTest, rotateFromPointer, type ResizeHandle } from './geometry';
import { snapMove, snapResize, snapTargets, type SnapTargets } from './snapping';

export type TransformHandle = ResizeHandle | 'rotate';
type Input = Pick<PointerEvent, 'clientX' | 'clientY' | 'altKey' | 'ctrlKey' | 'shiftKey'>;
type Gesture = {
  base: DesignDocument;
  start: Point;
  scale: number;
  pointer: number;
  input: Input;
  moved: boolean;
  additive: boolean;
  initialSelection: readonly string[];
} & (
  | { kind: 'marquee' }
  | {
      kind: 'move';
      hit: string;
      layers: readonly DesignLayer[];
      ids: string[];
      bounds: DesignBbox;
      targets: SnapTargets;
    }
  | { kind: 'resize'; layer: DesignLayer; handle: ResizeHandle; targets: SnapTargets }
  | { kind: 'rotate'; layer: DesignLayer }
);

type Preview = {
  document: DesignDocument;
  guides?: Partial<Point>;
  marquee?: DesignBbox;
  selection?: readonly string[];
  rotating?: boolean;
};

function pointerInput({ clientX, clientY, altKey, ctrlKey, shiftKey }: Input): Input {
  return { clientX, clientY, altKey, ctrlKey, shiftKey };
}

function toggle(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

export function toggleLayerSelection(store: CanvasStore, layer: DesignLayer) {
  const { document, selection } = store.getSnapshot();
  if (isSelectable(layer))
    store.setSelection(
      toggle(
        selectedLayers(document, selection).map(({ id }) => id),
        layer.id,
      ),
    );
}

export function useCanvasGesture(
  stage: RefObject<HTMLDivElement | null>,
  store: CanvasStore,
  document: DesignDocument,
  mode: 'desktop' | 'phone' | undefined,
  scale: number,
  measure: MeasureText,
) {
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef(0);
  const [preview, setPreview] = useState<{ base: DesignDocument; value: Preview } | null>(null);

  useEffect(() => {
    const element = stage.current;
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      const active = gesture.current;
      if (active) {
        gesture.current = null;
        if (element?.hasPointerCapture(active.pointer))
          element.releasePointerCapture(active.pointer);
        setPreview(null);
      }
    };
  }, [mode, stage, store]);

  function point(event: Pick<Input, 'clientX' | 'clientY'>, currentScale = scale) {
    const rect = stage.current?.getBoundingClientRect();
    return canvasPoint(
      { x: event.clientX, y: event.clientY },
      rect ?? { left: 0, top: 0 },
      currentScale,
    );
  }

  function start(event: PointerEvent, handle?: TransformHandle) {
    if (!mode || event.button !== 0 || gesture.current) return;
    const phone = mode === 'phone';
    stage.current?.focus({ preventScroll: true });
    const { document: base, selection } = store.getSnapshot();
    const origin = point(event);
    const selected = selectedLayers(base, phone ? selection.slice(0, 1) : selection);
    const initialSelection = selected.map(({ id }) => id);
    const additive = !phone && (event.shiftKey || event.ctrlKey || event.metaKey);
    const common = {
      base,
      start: origin,
      scale,
      pointer: event.pointerId,
      input: pointerInput(event),
      moved: false,
      additive,
      initialSelection,
    };

    if (handle) {
      const layer = selection.length === 1 ? selected[0] : undefined;
      if (!layer) return;
      gesture.current =
        handle === 'rotate'
          ? { ...common, kind: 'rotate', layer }
          : { ...common, kind: 'resize', layer, handle, targets: snapTargets(base, [layer.id]) };
    } else {
      const layer = hitTest(phone ? selected : base.layers, origin);
      if (!layer) {
        if (phone) return;
        gesture.current = { ...common, kind: 'marquee' };
      } else {
        const layers = initialSelection.includes(layer.id)
          ? selected
          : additive
            ? [...selected, layer]
            : [layer];
        const ids = layers.map(({ id }) => id);
        if (!additive) store.setSelection(ids);
        gesture.current = {
          ...common,
          kind: 'move',
          hit: layer.id,
          ids,
          layers,
          bounds: enclosingBounds(layers),
          targets: snapTargets(base, ids),
        };
      }
    }
    stage.current?.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function update(active: Gesture): Preview | undefined {
    const { base, start, input, scale } = active;
    const now = point(input, scale);
    const delta = { x: now.x - start.x, y: now.y - start.y };
    if (!active.moved && Math.hypot(delta.x, delta.y) * scale < 2) return;
    active.moved = true;
    const disableSnap = input.altKey || input.ctrlKey || (delta.x === 0 && delta.y === 0);
    switch (active.kind) {
      case 'marquee': {
        const marquee = {
          x: Math.min(start.x, now.x),
          y: Math.min(start.y, now.y),
          w: Math.abs(delta.x),
          h: Math.abs(delta.y),
        };
        const hits = marqueeLayers(base.layers, marquee);
        const selection = active.additive
          ? [...new Set([...active.initialSelection, ...hits])]
          : hits;
        return { document: base, marquee, selection };
      }
      case 'move': {
        const snap = snapMove(
          active.bounds,
          active.layers,
          delta,
          disableSnap ? undefined : active.targets,
          scale,
        );
        return {
          document: moveLayers(base, active.ids, snap.delta),
          guides: snap.guides,
          selection: active.ids,
        };
      }
      case 'rotate': {
        const { layer } = active;
        return {
          document: setRotation(
            base,
            layer.id,
            rotateFromPointer(layer.bbox, layer.rotation ?? 0, start, now, input.shiftKey),
          ),
          rotating: true,
        };
      }
      case 'resize': {
        const { layer, handle } = active;
        const { bbox, guides } = snapResize(
          layer,
          handle,
          delta,
          input.shiftKey && layer.type !== 'shape',
          disableSnap ? undefined : active.targets,
          scale,
        );
        return { document: transformLayer(base, layer, bbox, measure), guides };
      }
    }
  }

  function schedule(active: Gesture) {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (active !== gesture.current || active.base !== store.getSnapshot().document) return;
      const value = update(active);
      if (value) setPreview({ base: active.base, value });
    });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!mode || active?.pointer !== event.pointerId) return;
    active.input = pointerInput(event);
    schedule(active);
  }

  function finish(pointer: number, event?: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (active?.pointer !== pointer) return;
    gesture.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setPreview(null);
    if (stage.current?.hasPointerCapture(pointer)) stage.current.releasePointerCapture(pointer);
    if (!event || !mode || active.base !== store.getSnapshot().document) return;
    active.input = pointerInput(event);
    const result = update(active);
    if (result) {
      store.apply(() => result.document);
      if (result.selection) store.setSelection(result.selection);
    } else if (active.kind === 'move') {
      store.setSelection(
        active.additive ? toggle(active.initialSelection, active.hit) : [active.hit],
      );
    } else if (active.kind === 'marquee' && !active.additive) {
      store.setSelection([]);
    }
  }

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active) return;
    event.stopPropagation();
    if (event.key === 'Escape' && event.type === 'keydown') {
      event.preventDefault();
      finish(active.pointer);
    } else if (event.key === 'Shift' || event.key === 'Alt' || event.key === 'Control') {
      event.preventDefault();
      active.input = {
        ...active.input,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
      };
      schedule(active);
    }
  }

  return {
    preview: mode && preview?.base === document ? preview.value : undefined,
    gesture,
    point,
    start,
    move,
    finish,
    keys,
  };
}
