import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '../../../components/Button/Button';
import { useFocusAfterClose } from '../../../components/Dialog/useFocusAfterClose';
import { toggleLayerSelection } from '../interaction/useCanvasGesture';
import {
  duplicateLayer,
  duplicateLayers,
  reorderLayerTo,
  setHidden,
  setLocked,
  setName,
  type DesignLayerText,
} from '../model';
import type { CanvasSnapshot, CanvasStore } from '../store';
import styles from './EditorPanels.module.css';
import { NameField } from './InspectorFields';
import { layerLabel, layerState } from './layerLabel';

interface LayerDrag {
  id: string;
  pointer: number;
  y: number;
  frame: number;
  target: string;
}

export function LayerList({
  snapshot,
  store,
  editable,
  onOpenText,
  onDelete,
}: {
  snapshot: CanvasSnapshot;
  store: CanvasStore;
  editable: boolean;
  onOpenText: (layer: DesignLayerText) => void;
  onDelete: () => void;
}) {
  const { layers } = snapshot.document;
  const selection = new Set(snapshot.selection);
  const selected = layers.filter(({ id }) => selection.has(id));
  const single = selected.length === 1 ? selected[0] : undefined;
  const canDuplicate = selected.some(
    (layer) => !layer.locked && layer.role !== 'background' && (single || !layer.hidden),
  );
  const list = useRef<HTMLUListElement>(null);
  const drag = useRef<LayerDrag | null>(null);
  const [drop, setDrop] = useState<string>();
  const [rename, setRename] = useState<string>();
  const renameTrigger = useRef<HTMLButtonElement>(null);
  const focusAfterRename = useFocusAfterClose(rename !== undefined);

  useEffect(
    () => () => {
      if (drag.current) cancelAnimationFrame(drag.current.frame);
      drag.current = null;
    },
    [],
  );

  function aim(active: LayerDrag) {
    if (!list.current) return;
    const bounds = list.current.getBoundingClientRect();
    const y = Math.max(bounds.top + 1, Math.min(bounds.bottom - 1, active.y));
    const row = Array.from(list.current.children).find(
      (row) => row.getBoundingClientRect().bottom >= y,
    );
    const id = row instanceof HTMLElement ? row.dataset.rowId : undefined;
    active.target = id ?? active.id;
    setDrop(active.target === active.id ? undefined : active.target);
  }

  function follow(active: LayerDrag) {
    if (drag.current !== active || !list.current) return;
    const bounds = list.current.getBoundingClientRect();
    const edge = 24;
    const top = bounds.top + edge;
    const bottom = bounds.bottom - edge;
    if (active.y < top) list.current.scrollTop -= Math.min(edge, top - active.y) / 3;
    if (active.y > bottom) list.current.scrollTop += Math.min(edge, active.y - bottom) / 3;
    aim(active);
    active.frame = requestAnimationFrame(() => {
      follow(active);
    });
  }

  function start(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0 || drag.current) return;
    const active = { id, target: id, pointer: event.pointerId, frame: 0, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = active;
    active.frame = requestAnimationFrame(() => {
      follow(active);
    });
  }

  function finish(pointer: number, y?: number) {
    const active = drag.current;
    if (!active || active.pointer !== pointer) return;
    if (y !== undefined) {
      active.y = y;
      aim(active);
      if (active.id !== active.target) {
        store.apply((document) => reorderLayerTo(document, active.id, active.target));
        if (!selection.has(active.id)) store.setSelection([active.id]);
      }
    }
    cancelAnimationFrame(active.frame);
    drag.current = null;
    setDrop(undefined);
  }

  function closeRename(restoreFocus: boolean) {
    setRename(undefined);
    if (restoreFocus) focusAfterRename(() => renameTrigger.current);
  }

  function duplicate() {
    const { document } = store.getSnapshot();
    if (single?.hidden) {
      const next = duplicateLayer(document, single.id);
      const copy = next.layers[document.layers.findIndex(({ id }) => id === single.id) + 1];
      store.apply(() => next);
      if (next !== document && copy) store.setSelection([copy.id]);
    } else {
      const { document: next, copies } = duplicateLayers(document, snapshot.selection);
      store.apply(() => next);
      if (copies.length) store.setSelection(copies);
    }
  }

  return (
    <section className={[styles.panel, styles.section].join(' ')} aria-label="Layers">
      <h2>Layers</h2>
      {layers.length ? (
        <ul className={styles.layers} ref={list}>
          {[...layers].reverse().map((layer) => {
            const name = layerLabel(layer);
            return (
              <li
                key={layer.id}
                className={styles.layerRow}
                data-row-id={layer.id}
                data-drop={(editable && drop === layer.id) || undefined}
              >
                <button
                  type="button"
                  className={styles.layer}
                  data-layer-select={layer.id}
                  aria-pressed={selection.has(layer.id)}
                  onClick={(event) => {
                    if (event.shiftKey || event.ctrlKey || event.metaKey)
                      toggleLayerSelection(store, layer);
                    else store.setSelection([layer.id]);
                  }}
                  onDoubleClick={(event) => {
                    if (!editable) return;
                    renameTrigger.current = event.currentTarget;
                    setRename(layer.id);
                  }}
                  onKeyDown={(event) => {
                    if (
                      ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) &&
                      !event.ctrlKey &&
                      !event.metaKey &&
                      !event.altKey &&
                      !event.shiftKey
                    ) {
                      const controls = Array.from(
                        list.current?.querySelectorAll<HTMLButtonElement>('[data-layer-select]') ??
                          [],
                      );
                      const index = controls.indexOf(event.currentTarget);
                      const next =
                        event.key === 'Home'
                          ? 0
                          : event.key === 'End'
                            ? controls.length - 1
                            : index + (event.key === 'ArrowUp' ? -1 : 1);
                      event.preventDefault();
                      controls[next]?.focus();
                    } else if (editable && event.key === 'F2') {
                      event.preventDefault();
                      renameTrigger.current = event.currentTarget;
                      setRename(layer.id);
                    } else if (
                      event.key === 'Enter' &&
                      editable &&
                      layer === single &&
                      layer.type === 'text' &&
                      !layer.hidden &&
                      !layer.locked
                    ) {
                      event.preventDefault();
                      onOpenText(layer);
                    }
                  }}
                >
                  <span>{name}</span>
                  {(layer.hidden || layer.locked) && (
                    <span className={styles.layerState}>{layerState(layer)}</span>
                  )}
                </button>
                {editable && layer.role !== 'background' && !layer.locked && (
                  <button
                    type="button"
                    className={styles.dragHandle}
                    aria-label={'Reorder ' + name}
                    title="Drag or use Up and Down"
                    onPointerDown={(event) => {
                      start(event, layer.id);
                    }}
                    onPointerMove={(event) => {
                      if (drag.current?.pointer === event.pointerId) {
                        drag.current.y = event.clientY;
                        aim(drag.current);
                      }
                    }}
                    onPointerUp={(event) => {
                      finish(event.pointerId, event.clientY);
                    }}
                    onPointerCancel={(event) => {
                      finish(event.pointerId);
                    }}
                    onLostPointerCapture={(event) => {
                      finish(event.pointerId);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && drag.current) {
                        event.preventDefault();
                        finish(drag.current.pointer);
                        return;
                      }
                      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                      event.preventDefault();
                      const index = layers.indexOf(layer);
                      const target = layers[index + (event.key === 'ArrowUp' ? 1 : -1)];
                      if (target)
                        store.apply((document) => reorderLayerTo(document, layer.id, target.id));
                    }}
                  >
                    <svg
                      width="14"
                      height="18"
                      viewBox="0 0 14 18"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path
                        d="M4 4h.01M10 4h.01M4 9h.01M10 9h.01M4 14h.01M10 14h.01"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
                {editable && rename === layer.id && (
                  <div className={styles.rename}>
                    <NameField
                      label="Rename layer"
                      value={layer.name ?? name}
                      autoFocus
                      onCancel={closeRename}
                      onCommit={(name, restoreFocus) => {
                        store.apply((document) => setName(document, layer.id, name));
                        closeRename(restoreFocus);
                      }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.hint}>There are no layers in this design.</p>
      )}
      {editable && selected.length > 0 && (
        <div className={styles.actions} role="group" aria-label="Layer actions">
          {single && (
            <>
              {single.role !== 'background' && (
                <Button
                  className={styles.compactButton}
                  onClick={() => {
                    store.apply((document) => setHidden(document, single.id, !single.hidden));
                  }}
                >
                  {single.hidden ? 'Show' : 'Hide'}
                </Button>
              )}
              <Button
                className={styles.compactButton}
                onClick={() => {
                  store.apply((document) => setLocked(document, single.id, !single.locked));
                }}
              >
                {single.locked ? 'Unlock' : 'Lock'}
              </Button>
            </>
          )}
          {canDuplicate && (
            <>
              <Button className={styles.compactButton} onClick={duplicate}>
                Duplicate
              </Button>
              <Button className={styles.compactButton} onClick={onDelete}>
                Delete
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
