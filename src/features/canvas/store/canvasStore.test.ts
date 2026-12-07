import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addLayer, createTextLayer, removeLayer, setName, setRotation } from '../model';
import { testDocument } from '../testDocument';
import { createCanvasStore, useCanvasStore, type CanvasStore } from './index';

const target = 'layer_cta';
const rotate = (angle: number) => (document: ReturnType<typeof testDocument>) =>
  setRotation(document, target, angle);
const angleOf = (store: CanvasStore) =>
  store.getSnapshot().document.layers.find(({ id }) => id === target)?.rotation ?? 0;

describe('canvas history', () => {
  it('applies, undoes and redoes snapshots and notifies autosave on document edits', () => {
    const document = testDocument();
    const markDirty = vi.fn();
    const store = createCanvasStore(document, { markDirty });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.apply(rotate(15));
    const changed = store.getSnapshot().document;
    expect(store.getSnapshot()).toMatchObject({ canUndo: true, canRedo: false });
    store.undo();
    expect(store.getSnapshot()).toMatchObject({ canUndo: false, canRedo: true });
    expect(store.getSnapshot().document).toBe(document);
    store.redo();
    expect(store.getSnapshot().document).toBe(changed);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(markDirty.mock.calls).toEqual([[changed], [document], [changed]]);
    unsubscribe();
    store.undo();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it.each([
    { label: 'the same key', keys: ['drag', 'drag', 'drag'], undo: [0] },
    { label: 'different keys', keys: ['drag', 'typing', 'drag'], undo: [20, 10, 0] },
    { label: 'unkeyed commands', keys: [undefined, undefined, undefined], undo: [20, 10, 0] },
    {
      label: 'a discrete edit between gestures',
      keys: ['drag', undefined, 'drag'],
      undo: [20, 10, 0],
    },
  ])('records consecutive changes with $label', ({ keys, undo }) => {
    const store = createCanvasStore(testDocument());
    keys.forEach((coalesceKey, index) => {
      store.apply(rotate((index + 1) * 10), { coalesceKey });
    });
    expect(angleOf(store)).toBe(30);
    for (const angle of undo) {
      store.undo();
      expect(angleOf(store)).toBe(angle);
    }
    expect(store.getSnapshot().canUndo).toBe(false);
    for (const angle of [...undo.slice(0, -1).reverse(), 30]) {
      store.redo();
      expect(angleOf(store)).toBe(angle);
    }
    expect(store.getSnapshot().canRedo).toBe(false);
  });

  it('closes a gesture explicitly and when undo or redo moves history', () => {
    const store = createCanvasStore(testDocument());
    const options = { coalesceKey: 'drag' };
    store.apply(rotate(10), options);
    store.endGesture();
    store.apply(rotate(20), options);
    store.undo();
    expect(angleOf(store)).toBe(10);
    store.redo();
    store.apply(rotate(30), options);
    store.undo();
    expect(angleOf(store)).toBe(20);
  });

  it('preserves redo and snapshot identity on no-ops and clears redo on a change', () => {
    const store = createCanvasStore(testDocument());
    store.apply(rotate(10));
    store.undo();
    const snapshot = store.getSnapshot();
    const listener = vi.fn();
    store.subscribe(listener);
    store.apply(rotate(0));
    store.apply((document) => structuredClone(document));
    store.undo();
    expect(store.getSnapshot()).toBe(snapshot);
    expect(listener).not.toHaveBeenCalled();
    store.apply(rotate(30));
    store.redo();
    expect(angleOf(store)).toBe(30);
    expect(store.getSnapshot().canRedo).toBe(false);
  });

  it.each([0, 100])('drops a net-zero gesture with %s prior history entries', (entries) => {
    const store = createCanvasStore(setRotation(testDocument(), target, 15));
    for (let i = 1; i <= entries; i += 1) store.apply(rotate(15 + i));
    const before = store.getSnapshot().document;
    const options = { coalesceKey: 'drag' };
    store.apply(rotate(120), options);
    store.apply(rotate(15 + entries), options);
    expect(store.getSnapshot().document).toEqual(before);
    for (let i = 0; i < entries; i += 1) store.undo();
    expect(angleOf(store)).toBe(15);
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('keeps at most 100 undo entries', () => {
    const store = createCanvasStore(testDocument());
    for (let i = 1; i <= 105; i += 1) store.apply(rotate(i));
    for (let i = 0; i < 100; i += 1) store.undo();
    expect(angleOf(store)).toBe(5);
    expect(store.getSnapshot().canUndo).toBe(false);
    for (let i = 0; i < 100; i += 1) store.redo();
    expect(angleOf(store)).toBe(105);
    expect(store.getSnapshot().canRedo).toBe(false);
  });
});

it('keeps only selected ids present in the current document through edits, undo and redo', () => {
  const initial = testDocument();
  const store = createCanvasStore(initial);
  const layer = createTextLayer(initial);
  store.apply((doc) => addLayer(doc, layer));
  store.setSelection([target, layer.id, 'missing', target]);
  expect(store.getSnapshot().selection).toEqual([target, layer.id]);
  store.undo();
  expect(store.getSnapshot().selection).toEqual([target]);
  store.redo();
  expect(store.getSnapshot().selection).toEqual([target]);
  store.apply((doc) => removeLayer(doc, target));
  expect(store.getSnapshot().selection).toEqual([]);
  store.undo();
  expect(store.getSnapshot().selection).toEqual([]);
});

it('exposes a stable React snapshot and updates it on edits and selection changes', () => {
  const store = createCanvasStore(testDocument());
  const { result } = renderHook(() => useCanvasStore(store));
  expect(result.current).toBe(store.getSnapshot());
  act(() => {
    store.setSelection([target]);
  });
  expect(result.current.selection).toEqual([target]);
  act(() => {
    store.apply((doc) => setName(doc, target, 'New name'));
  });
  expect(result.current.document.layers.find((layer) => layer.id === target)?.name).toBe(
    'New name',
  );
  expect(result.current.canUndo).toBe(true);
  const previous = result.current;
  act(() => {
    store.setSelection([target]);
  });
  expect(result.current).toBe(previous);
});
