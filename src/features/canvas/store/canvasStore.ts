import type { DesignDocument, DesignLayer } from '../model';
import { equalValues } from '../model/equalValues';
import type { AutosaveController } from './autosave';

type LayerId = DesignLayer['id'];

export type CanvasCommand = (document: DesignDocument) => DesignDocument;

export interface ApplyOptions {
  coalesceKey?: string;
}

export interface CanvasSnapshot {
  readonly document: DesignDocument;
  readonly selection: readonly LayerId[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export interface CanvasStore {
  readonly getSnapshot: () => CanvasSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  apply(command: CanvasCommand, options?: ApplyOptions): void;
  undo(): void;
  redo(): void;
  endGesture: () => void;
  setSelection(ids: Iterable<LayerId>): void;
}

const historyLimit = 100;

function existingSelection(document: DesignDocument, ids: Iterable<LayerId>): LayerId[] {
  const available = new Set(document.layers.map((layer) => layer.id));
  return [...new Set(ids)].filter((id) => available.has(id));
}

export function createCanvasStore(
  document: DesignDocument,
  autosave?: Pick<AutosaveController, 'markDirty'>,
): CanvasStore {
  let snapshot: CanvasSnapshot = { document, selection: [], canUndo: false, canRedo: false };
  let gesture: { key: string; evicted?: DesignDocument } | undefined;
  const past: DesignDocument[] = [];
  const future: DesignDocument[] = [];
  const listeners = new Set<() => void>();

  function changeDocument(next: DesignDocument) {
    const selection = existingSelection(next, snapshot.selection);
    snapshot = {
      document: next,
      selection: equalValues(snapshot.selection, selection) ? snapshot.selection : selection,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
    };
    autosave?.markDirty(next);
    listeners.forEach((listener) => {
      listener();
    });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    apply(command, { coalesceKey } = {}) {
      const next = command(snapshot.document);
      if (equalValues(next, snapshot.document)) return;

      if (coalesceKey === undefined || coalesceKey !== gesture?.key) {
        past.push(snapshot.document);
        const evicted = past.length > historyLimit ? past.shift() : undefined;
        gesture = coalesceKey === undefined ? undefined : { key: coalesceKey, evicted };
      } else if (equalValues(next, past.at(-1))) {
        past.pop();
        if (gesture.evicted) past.unshift(gesture.evicted);
        gesture = undefined;
      }
      future.length = 0;
      changeDocument(next);
    },
    undo() {
      gesture = undefined;
      const previous = past.pop();
      if (!previous) return;
      future.push(snapshot.document);
      changeDocument(previous);
    },
    redo() {
      gesture = undefined;
      const next = future.pop();
      if (!next) return;
      past.push(snapshot.document);
      changeDocument(next);
    },
    endGesture() {
      gesture = undefined;
    },
    setSelection(ids) {
      const selection = existingSelection(snapshot.document, ids);
      if (equalValues(snapshot.selection, selection)) return;
      snapshot = { ...snapshot, selection };
      listeners.forEach((listener) => {
        listener();
      });
    },
  };
}
