import type { KeyboardEvent } from 'react';
import {
  duplicateLayers,
  isSelectable,
  moveLayers,
  reorderLayers,
  type DesignLayer,
  type Point,
} from '../model';
import type { CanvasStore } from '../store';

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
  deleteSelection: () => void,
) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (
    event.target instanceof HTMLElement &&
    event.target.closest('textarea, input, select, [contenteditable], dialog, summary')
  )
    return;

  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  const { document, selection } = store.getSnapshot();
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
  if (modifier && key === 'a') {
    event.preventDefault();
    store.setSelection(document.layers.filter(isSelectable).map(({ id }) => id));
    return;
  }
  if (!selection.length) return;
  if (
    key === 'enter' &&
    selected?.type === 'text' &&
    isSelectable(selected) &&
    event.target instanceof HTMLElement &&
    !event.target.closest('button, a')
  ) {
    event.preventDefault();
    openText(selected);
    return;
  }
  const forwards = event.code === 'BracketRight' || key === ']' || key === '}';
  const backwards = event.code === 'BracketLeft' || key === '[' || key === '{';
  if (modifier && (forwards || backwards)) {
    event.preventDefault();
    const direction = forwards
      ? event.shiftKey
        ? 'front'
        : 'forward'
      : event.shiftKey
        ? 'back'
        : 'backward';
    store.apply((document) => reorderLayers(document, selection, direction));
    return;
  }
  if (modifier && key === 'd') {
    event.preventDefault();
    const result = duplicateLayers(document, selection);
    store.apply(() => result.document);
    if (result.copies.length) store.setSelection(result.copies);
  } else if (!modifier && key === 'delete') {
    event.preventDefault();
    deleteSelection();
  } else if (!modifier && !event.altKey && Object.hasOwn(directions, event.key)) {
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('button:not([data-layer-select]), a')
    )
      return;
    event.preventDefault();
    const direction = directions[event.key];
    if (!direction) return;
    const { x, y } = direction;
    const step = event.shiftKey ? 10 : 1;
    store.apply((document) => moveLayers(document, selection, { x: x * step, y: y * step }));
  }
}
