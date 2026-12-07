import type { KeyboardEvent } from 'react';
import { duplicateLayer, removeLayer, setBbox, type DesignLayer } from '../model';
import type { CanvasStore } from '../store';
import { moveBox, type Point } from './geometry';

const directions: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export function canvasShortcut(
  event: KeyboardEvent,
  store: CanvasStore,
  selected: DesignLayer | undefined,
  openText: (layer: Extract<DesignLayer, { type: 'text' }>) => void,
) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (
    event.target instanceof HTMLElement &&
    event.target.closest('textarea, input, select, [contenteditable], dialog')
  )
    return;

  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  if (modifier && (key === 'z' || key === 'y')) {
    event.preventDefault();
    if (key === 'y' || event.shiftKey) store.redo();
    else store.undo();
    return;
  }

  if (key === 'escape') {
    store.setSelection([]);
    return;
  }
  if (!selected || selected.hidden || selected.locked) return;
  const id = selected.id;
  if (
    key === 'enter' &&
    selected.type === 'text' &&
    event.target instanceof HTMLElement &&
    !event.target.closest('button, a')
  ) {
    event.preventDefault();
    openText(selected);
    return;
  }
  if (selected.role === 'background') return;
  if (modifier && key === 'd') {
    event.preventDefault();
    const previous = store.getSnapshot().document;
    store.apply((document) => duplicateLayer(document, id));
    const index = previous.layers.indexOf(selected);
    const duplicate = store.getSnapshot().document.layers[index + 1];
    if (duplicate && !previous.layers.includes(duplicate)) store.setSelection([duplicate.id]);
  } else if (!modifier && key === 'delete') {
    event.preventDefault();
    store.apply((document) => removeLayer(document, id));
  } else if (!modifier && Object.hasOwn(directions, event.key)) {
    event.preventDefault();
    const direction = directions[event.key];
    if (!direction) return;
    const { x, y } = direction;
    const step = event.shiftKey ? 10 : 1;
    store.apply((document) =>
      setBbox(document, id, moveBox(selected.bbox, { x: x * step, y: y * step })),
    );
  }
}
