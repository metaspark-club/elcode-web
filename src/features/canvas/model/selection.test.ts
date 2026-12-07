import { validate } from '@elcode-org/contracts';
import { expect, it } from 'vitest';
import { testDocument } from '../testDocument';
import {
  alignLayers,
  createShapeLayer,
  distributeLayers,
  duplicateLayers,
  marqueeLayers,
  moveLayers,
  removeLayers,
  reorderLayers,
  type DesignDocument,
  type LayerOrder,
} from './index';

const fixture = testDocument();
const shape = createShapeLayer(fixture);
const a = { ...shape, id: 'a', bbox: { x: 100, y: 200, w: 100, h: 50 } };
const b = { ...shape, id: 'b', bbox: { x: 300, y: 300, w: 50, h: 100 } };
const c = { ...shape, id: 'c', rotation: 90, bbox: { x: 535, y: 535, w: 50, h: 120 } };
const d = { ...shape, id: 'd', bbox: { x: 100, y: 125, w: 10, h: 10 } };
const document = { ...fixture, layers: [fixture.layers[0], a, b, c, d] } satisfies DesignDocument;
const ids = ['c', 'a'];

it.each([
  [{ x: 99, y: 174, w: 3, h: 3 }, []],
  [{ x: 131, y: 178, w: 4, h: 4 }, ['a']],
  [{ x: 151, y: 221, w: 0, h: 0 }, ['a']],
  [{ x: 0, y: 0, w: 1080, h: 1350 }, ['a', 'b']],
])('selects eligible rotated layers intersecting %j', (area, expected) => {
  const layers = [
    fixture.layers[0],
    { ...a, rotation: 45 },
    b,
    { ...c, hidden: true },
    { ...d, locked: true },
  ];
  expect(marqueeLayers(layers, area)).toEqual(expected);
});

it.each([
  ['left', [0, 200], [100, 200], [135, 535]],
  ['center', [490, 200], [310, 200], [335, 535]],
  ['right', [980, 200], [520, 200], [535, 535]],
  ['top', [100, 0], [100, 200], [535, 165]],
  ['middle', [100, 650], [100, 385], [535, 350]],
  ['bottom', [100, 1300], [100, 570], [535, 535]],
] as const)('aligns %s to canvas or selection bounds', (alignment, [x, y], [ax, ay], [cx, cy]) => {
  expect(alignLayers(document, ['a'], alignment).layers[1]?.bbox).toMatchObject({ x, y });
  const group = alignLayers(document, ids, alignment);
  expect(group.layers[1]?.bbox).toMatchObject({ x: ax, y: ay });
  expect(group.layers[3]?.bbox).toMatchObject({ x: cx, y: cy });
  expect(group.layers[2]).toBe(b);
});

it.each([
  ['x', 325, 300],
  ['y', 300, 360],
] as const)('distributes equal visual gaps along %s', (axis, x, y) => {
  const next = distributeLayers(document, ['c', 'a', 'b'], axis);
  expect(next.layers[2]?.bbox).toMatchObject({ x, y });
  expect(next.layers[1]).toBe(a);
  expect(next.layers[3]).toBe(c);
  expect(distributeLayers(document, ids, axis)).toBe(document);
});

it.each<[LayerOrder, string[]]>([
  ['forward', ['b', 'a', 'd', 'c']],
  ['backward', ['a', 'c', 'b', 'd']],
  ['front', ['b', 'd', 'a', 'c']],
  ['back', ['a', 'c', 'b', 'd']],
])('reorders the selection %s preserving its relative order', (direction, expected) => {
  const next = reorderLayers(document, [...ids, fixture.layers[0].id], direction);
  expect(next.layers.map(({ id }) => id)).toEqual([fixture.layers[0].id, ...expected]);
  expect(next.layers[0]).toBe(fixture.layers[0]);
  expect(next.layers.find(({ id }) => id === 'b')).toBe(b);
});

it('keeps a group together at document limits and protects locked, hidden and background layers', () => {
  const initial = {
    ...document,
    layers: [fixture.layers[0], a, { ...b, locked: true }, c, { ...d, hidden: true }],
  } satisfies DesignDocument;
  const all = initial.layers.map(({ id }) => id);
  const moved = moveLayers(initial, all, { x: 5000, y: 3.6 });
  expect(moved.layers[3]?.bbox).toMatchObject({ x: 3240, y: 539 });
  expect(moved.layers[1]?.bbox).toMatchObject({ x: 2805, y: 204 });
  for (const index of [0, 2, 4]) expect(moved.layers[index]).toBe(initial.layers[index]);
  expect(removeLayers(initial, all).layers.map(({ id }) => id)).toEqual([
    fixture.layers[0].id,
    'b',
    'd',
  ]);
  const result = duplicateLayers(initial, all);
  expect(result.copies).toEqual(['a_copy', 'c_copy']);
  expect(result.document.layers.map(({ id }) => id)).toEqual([
    fixture.layers[0].id,
    'a',
    'a_copy',
    'b',
    'c',
    'c_copy',
    'd',
  ]);
  expect(result.document.layers[2]?.bbox).toEqual({ ...a.bbox, x: 124, y: 224 });
  expect(duplicateLayers(result.document, ids).copies).toEqual(['a_copy_2', 'c_copy_2']);
  expect(validate('design-document', result.document)).toEqual({ valid: true });
});
