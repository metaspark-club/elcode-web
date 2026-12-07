import { expect, it } from 'vitest';
import { createShapeLayer, visualBounds } from '../model';
import { testDocument } from '../testDocument';
import { handlePosition, type ResizeHandle } from './geometry';
import { snapMove, snapResize, snapTargets } from './snapping';

const document = testDocument();
const bbox = { x: 100, y: 200, w: 100, h: 50 };
const layer = { ...createShapeLayer(document), bbox };

it.each([
  [-30, 1, -36, 64],
  [-29, 1, -29, undefined],
  [-24, 0.5, -36, 64],
  [-31, 2, -31, undefined],
])('snaps a move of %s at %sx to %s', (x, scale, expected, guide) => {
  const result = snapMove(bbox, [layer], { x, y: 0 }, { x: [64], y: [] }, scale);
  expect(result.delta).toEqual({ x: expected, y: 0 });
  expect(result.guides.x).toBe(guide);
});

it('rounds a fractional snap from a group centre and leaves unsnapped axes free', () => {
  const box = { ...bbox, w: 101 };
  const pointer = { x: 7, y: 2.5 };
  expect(snapMove(box, [layer], pointer, { x: [155], y: [] }, 1)).toEqual({
    delta: { x: 5, y: 3 },
    guides: { x: 155 },
  });
  expect(snapMove(box, [layer], pointer, undefined, 1)).toEqual({
    delta: { x: 7, y: 3 },
    guides: {},
  });
});

it('collects canvas, margin and rotated peer bounds including locked peers', () => {
  const peer = {
    ...layer,
    id: 'peer',
    locked: true,
    rotation: 90,
    bbox: { x: 400, y: 350, w: 100, h: 60 },
  };
  const hidden = { ...layer, id: 'hidden', hidden: true };
  const targets = snapTargets({ ...document, layers: [document.layers[0], layer, peer, hidden] }, [
    layer.id,
  ]);
  expect(targets.x).toEqual([0, 540, 1080, 64, 1016, 420, 450, 480]);
  expect(targets.y).toEqual([0, 675, 1350, 64, 1286, 330, 380, 430]);
  expect(targets.x).not.toContain(100);
});

it.each<[ResizeHandle, number, number, boolean, number[], number[], object, object]>([
  ['e', 21, 0, false, [225], [], { x: 100, y: 200, w: 125, h: 50 }, { x: 225 }],
  ['nw', -9, -8, false, [88], [190], { x: 88, y: 190, w: 112, h: 60 }, { x: 88, y: 190 }],
  ['e', 20, 0, true, [225], [], { x: 100, y: 194, w: 125, h: 63 }, { x: 225 }],
  ['e', 21, 0, false, [228], [], { x: 100, y: 200, w: 121, h: 50 }, {}],
])(
  'snaps resize from %s by (%s, %s), ratio lock %s',
  (handle, x, y, ratio, xs, ys, expected, guides) => {
    expect(snapResize(layer, handle, { x, y }, ratio, { x: xs, y: ys }, 1)).toEqual({
      bbox: expected,
      guides,
    });
  },
);

it('snaps a rotated resize by its visual edge while holding the opposite anchor', () => {
  const { bbox: resized, guides } = snapResize(
    { ...layer, rotation: 90 },
    'e',
    { x: 0, y: 22 },
    false,
    { x: [], y: [300] },
    1,
  );
  const visual = visualBounds(resized, 90);
  expect(guides).toEqual({ y: 300 });
  expect(resized.w).toBe(125);
  expect(Math.abs(visual.y + visual.h - 300)).toBeLessThanOrEqual(0.5);
  const anchor = handlePosition(bbox, 90, 'w');
  const next = handlePosition(resized, 90, 'w');
  expect(Math.hypot(anchor.x - next.x, anchor.y - next.y)).toBeLessThan(1);
});
