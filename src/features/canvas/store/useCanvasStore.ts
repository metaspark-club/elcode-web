import { useSyncExternalStore } from 'react';
import type { CanvasSnapshot, CanvasStore } from './canvasStore';

export function useCanvasStore(store: CanvasStore): CanvasSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
