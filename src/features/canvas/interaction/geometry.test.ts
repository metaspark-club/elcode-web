import { expect, it } from 'vitest';
import { createShapeLayer } from '../model';
import { testDocument } from '../testDocument';
import {
  canvasPoint,
  handlePosition,
  hitTest,
  moveBox,
  resizeBox,
  rotateFromPointer,
  rotationHandlePosition,
  type ResizeHandle,
} from './geometry';

const box = { x: 100, y: 200, w: 100, h: 50 };

it.each([
  [0, 32, false, 32],
  [0, 32, true, 30],
  [10, -31, true, -15],
  [25, 90, false, 115],
  [12.5, 0, false, 12.5],
])('rotates %s degrees by %s with snap %s', (original, delta, snap, expected) => {
  const start = rotationHandlePosition(box, original, 28);
  const current = rotationHandlePosition(box, original + delta, 28);
  expect(rotateFromPointer(box, original, start, current, snap)).toBe(expected);
});

it.each([
  [{ x: 0, y: 0 }, box],
  [
    { x: 1, y: -10 },
    { ...box, x: 101, y: 190 },
  ],
  [
    { x: -32, y: 18 },
    { ...box, x: 68, y: 218 },
  ],
])('moves a box by %j in canvas coordinates', (delta, expected) => {
  expect(moveBox(box, delta)).toEqual(expected);
});

it('maps the scaled stage rectangle back to canvas pixels', () => {
  expect(canvasPoint({ x: 110, y: 45 }, { left: 10, top: 20 }, 0.5)).toEqual({ x: 200, y: 50 });
});

it.each<[ResizeHandle, number, number, number, number]>([
  ['nw', 110, 205, 90, 45],
  ['n', 100, 205, 100, 45],
  ['ne', 100, 205, 110, 45],
  ['e', 100, 200, 110, 50],
  ['se', 100, 200, 110, 55],
  ['s', 100, 200, 100, 55],
  ['sw', 110, 200, 90, 55],
  ['w', 110, 200, 90, 50],
])('resizes %s and anchors the opposite side', (handle, x, y, w, h) => {
  expect(resizeBox(box, 0, handle, { x: 10, y: 5 }, false)).toEqual({ x, y, w, h });
});

it.each<[ResizeHandle, ResizeHandle, number, { x: number; y: number }]>([
  ['e', 'w', 90, { x: 0, y: 20 }],
  ['nw', 'se', 45, { x: -12, y: -22 }],
  ['s', 'n', -30, { x: 10, y: 17 }],
])('keeps the opposite %s/%s anchor fixed at %d degrees', (handle, opposite, angle, delta) => {
  const next = resizeBox(box, angle, handle, delta, false);
  const fixed = handlePosition(box, angle, opposite);
  const anchor = handlePosition(next, angle, opposite);
  expect(anchor.x).toBeCloseTo(fixed.x);
  expect(anchor.y).toBeCloseTo(fixed.y);
  const from = handlePosition(box, angle, handle);
  const to = handlePosition(next, angle, handle);
  if (handle.length === 2) {
    expect(to.x).toBeCloseTo(from.x + delta.x);
    expect(to.y).toBeCloseTo(from.y + delta.y);
  }
});

it('keeps the ratio from sides and corners and clamps before crossing the anchor', () => {
  expect(resizeBox(box, 0, 'e', { x: 20, y: 0 }, true)).toEqual({ x: 100, y: 195, w: 120, h: 60 });
  expect(resizeBox(box, 0, 'nw', { x: -20, y: -5 }, true)).toEqual({
    x: 80,
    y: 190,
    w: 120,
    h: 60,
  });
  expect(resizeBox(box, 0, 'w', { x: 200, y: 0 }, false)).toEqual({ x: 199, y: 200, w: 1, h: 50 });
});

const bottom = { ...createShapeLayer(testDocument()), id: 'bottom', bbox: box };
const middle = { ...bottom, id: 'middle', rotation: 90 };
const top = { ...bottom, id: 'top' };

it.each([
  { layers: [bottom, middle, top], point: { x: 150, y: 225 }, expected: 'top' },
  {
    layers: [bottom, middle, { ...top, hidden: true }],
    point: { x: 150, y: 225 },
    expected: 'middle',
  },
  {
    layers: [bottom, { ...middle, locked: true }, { ...top, hidden: true }],
    point: { x: 150, y: 225 },
    expected: 'bottom',
  },
  { layers: [bottom, middle], point: { x: 150, y: 180 }, expected: 'middle' },
  { layers: [middle], point: { x: 105, y: 205 }, expected: undefined },
  { layers: [bottom], point: { x: 99, y: 199 }, expected: undefined },
])(
  'hit-tests $point back to front and skips locked or hidden layers',
  ({ layers, point, expected }) => {
    expect(hitTest(layers, point)?.id).toBe(expected);
  },
);

it('can hit an unlocked background for opening crop mode', () => {
  const background = { ...testDocument().layers[0], locked: false };
  const point = { x: background.bbox.x + 1, y: background.bbox.y + 1 };
  expect(hitTest([background], point)).toBeUndefined();
  expect(hitTest([background], point, true)).toBe(background);
  expect(hitTest([{ ...background, locked: true }], point, true)).toBeUndefined();
});
