import { describe, expect, it } from 'vitest';
import {
  adjustCrop,
  cropPreviewSize,
  fitImageCrop,
  sourceCropDelta,
  wholeImage,
  type Crop,
  type CropHandle,
} from './cropGeometry';
import type { Point } from '../model';

const inner = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };

describe('crop rectangles', () => {
  it.each<[string, Crop, CropHandle, Point, Crop]>([
    ['right edge', inner, { x: 1, y: 0 }, { x: 0.5, y: 1 }, { ...inner, w: 0.75 }],
    ['left edge', inner, { x: -1, y: 0 }, { x: -0.5, y: 0 }, { ...inner, x: 0, w: 0.75 }],
    ['top edge', inner, { x: 0, y: -1 }, { x: 0, y: 1 }, { ...inner, y: 0.74, h: 0.01 }],
    ['bottom edge', inner, { x: 0, y: 1 }, { x: 0, y: 1 }, { ...inner, h: 0.75 }],
    [
      'corner',
      wholeImage,
      { x: -1, y: 1 },
      { x: 0.25, y: -0.25 },
      { x: 0.25, y: 0, w: 0.75, h: 0.75 },
    ],
    ['pan into bounds', inner, 'pan', { x: 0.9, y: -0.9 }, { ...inner, x: 0.5, y: 0 }],
    ['pan full source', wholeImage, 'pan', { x: 0.9, y: -0.9 }, wholeImage],
    [
      'tiny existing crop',
      { ...inner, w: 0.005 },
      { x: 1, y: 0 },
      { x: -0.5, y: 0 },
      { ...inner, w: 0.005 },
    ],
  ])('%s', (_, crop, handle, delta, expected) => {
    const result = adjustCrop(crop, handle, delta);
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      expect(result[key]).toBeCloseTo(expected[key], 10);
    }
    expect(result.x + result.w).toBeLessThanOrEqual(1);
    expect(result.y + result.h).toBeLessThanOrEqual(1);
  });

  it.each([
    { rotation: 0, delta: { x: 40, y: 10 }, expected: { x: 0.2, y: 0.1 } },
    { rotation: 90, delta: { x: -10, y: 40 }, expected: { x: 0.2, y: 0.1 } },
    { rotation: 90, flipX: true, delta: { x: -10, y: -40 }, expected: { x: 0.2, y: 0.1 } },
    { rotation: -90, flipY: true, delta: { x: -10, y: -40 }, expected: { x: 0.2, y: 0.1 } },
    {
      rotation: 45,
      flipX: true,
      flipY: true,
      delta: { x: -15 * Math.SQRT2, y: -25 * Math.SQRT2 },
      expected: { x: 0.2, y: 0.1 },
    },
  ])(
    'maps a screen drag to the source ($rotation degrees)',
    ({ delta, expected, ...orientation }) => {
      const actual = sourceCropDelta(delta, { width: 200, height: 100 }, orientation);
      expect(actual.x).toBeCloseTo(expected.x, 10);
      expect(actual.y).toBeCloseTo(expected.y, 10);
    },
  );

  it.each([
    [0, 180, 90],
    [90, 120, 60],
  ])('fits the entire rotated source at %s degrees', (rotation, width, height) => {
    const preview = cropPreviewSize(
      { width: 400, height: 200 },
      { x: 0, y: 0, w: 180, h: 120 },
      rotation,
    );
    expect(preview.width).toBeCloseTo(width);
    expect(preview.height).toBeCloseTo(height);
  });

  it.each([
    ['cover', { x: -40, y: 20, w: 200, h: 100 }],
    ['contain', { x: 10, y: 45, w: 100, h: 50 }],
  ] as const)('renders the same crop with fit %s', (fit, destination) => {
    expect(
      fitImageCrop({ width: 400, height: 200 }, inner, { x: 10, y: 20, w: 100, h: 100 }, fit),
    ).toEqual({ source: { x: 100, y: 50, w: 200, h: 100 }, destination });
  });
});
