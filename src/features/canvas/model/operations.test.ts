import { validate } from '@elcode-org/contracts';
import { describe, expect, it } from 'vitest';
import { testDocument } from '../testDocument';
import {
  addLayer,
  createImageLayer,
  createShapeLayer,
  createTextLayer,
  duplicateLayer,
  patchLayerProps,
  removeLayer,
  reorderLayer,
  reorderLayerTo,
  replaceAsset,
  setBbox,
  setHidden,
  setLocked,
  setLayersColour,
  setLayersOpacity,
  setName,
  setRotation,
  setShadow,
  type DesignDocument,
  type DesignLayer,
  type LayerOrder,
  type LayerPropsPatch,
  type ShapePreset,
} from './index';

const background = 'layer_bg';
const triangle = 'layer_triangle';
const note = 'layer_note';
const cta = 'layer_cta';
const logo = 'layer_logo';

function byId(document: DesignDocument, id: string): DesignLayer {
  const layer = document.layers.find((candidate) => candidate.id === id);
  if (!layer) throw new Error(`Missing layer ${id}`);
  return layer;
}

function valid(document: DesignDocument) {
  expect(validate('design-document', document)).toEqual({ valid: true });
  expect(document.layers.filter((layer) => layer.role === 'background')).toEqual([
    document.layers[0],
  ]);
  expect(new Set(document.layers.map((layer) => layer.id)).size).toBe(document.layers.length);
  return document;
}

describe('user layers', () => {
  it.each<[ShapePreset, string]>([
    ['rect', 'rect'],
    ['ellipse', 'ellipse'],
    ['line', 'line'],
    ['triangle', 'polygon'],
    ['parallelogram', 'polygon'],
    ['ribbon', 'polygon'],
  ])('centres and adds the %s preset', (preset, kind) => {
    const initial = testDocument();
    const layer = createShapeLayer(initial, preset);
    const { x, y, w, h } = layer.bbox;
    expect([x + w / 2, y + h / 2]).toEqual([initial.canvas.w / 2, initial.canvas.h / 2]);
    expect(layer.props.kind).toBe(kind);
    if (preset === 'triangle' || preset === 'parallelogram' || preset === 'ribbon') {
      expect(layer.props).toHaveProperty(
        'points.length',
        { triangle: 3, parallelogram: 4, ribbon: 6 }[preset],
      );
    }
    expect(valid(addLayer(initial, layer)).layers.at(-1)).toEqual(layer);
  });

  it.each([
    ['text', (document: DesignDocument) => createTextLayer(document)],
    ['shape', createShapeLayer],
    ['image', (document: DesignDocument) => createImageLayer(document, 'asset_photo')],
  ])('creates and adds a %s layer with user provenance', (type, factory) => {
    const initial = testDocument();
    initial.layers[0].provenance.bundle_version = 7;
    const layer = factory(initial);
    expect(validate('design-layer', layer)).toEqual({ valid: true });
    expect(layer.type).toBe(type);
    expect(layer.last_changed_by).toBe('user');
    expect(layer.provenance).toEqual({
      node: 'user',
      model: 'deterministic',
      seed: null,
      prompt: null,
      bundle_version: 7,
    });
    const next = valid(addLayer(initial, layer));
    expect(next.layers.at(-1)).toEqual(layer);
    initial.layers.forEach((previous, index) => {
      expect(next.layers[index]).toBe(previous);
    });
    expect(factory(next).id).not.toBe(layer.id);
    expect(addLayer(next, layer)).toBe(next);
  });

  it('stamps layers supplied by callers and rejects invalid new layers', () => {
    const document = testDocument();
    const layer = byId(document, logo);
    const next = valid(addLayer(document, { ...layer, id: 'new_logo' }));
    expect(byId(next, 'new_logo')).toMatchObject({
      last_changed_by: 'user',
      provenance: { node: 'user' },
    });
    expect(addLayer(document, { ...layer, id: 'contains whitespace' })).toBe(document);
    expect(addLayer(document, { ...document.layers[0], id: 'another_background' })).toBe(document);
    expect(() => createImageLayer(document, 'https://example.com/asset')).toThrow(RangeError);
    expect(createTextLayer(document, '').props.text).toBe('Text');
  });

  it('removes an unlocked layer and preserves the other layer instances', () => {
    const document = testDocument();
    const next = valid(removeLayer(document, triangle));
    expect(next.layers.map(({ id }) => id)).toEqual([background, note, cta, logo]);
    next.layers.forEach((layer) => {
      expect(layer).toBe(byId(document, layer.id));
    });
  });

  it('duplicates above the original with a distinct id and clamped 24px offset', () => {
    const document = valid(setBbox(testDocument(), cta, { x: 3230, y: 10, w: 875, h: 190 }));
    const source = byId(document, cta);
    const first = valid(duplicateLayer(document, cta));
    const second = valid(duplicateLayer(first, cta));
    const index = second.layers.indexOf(source);
    const copy = second.layers[index + 1];
    expect(copy).toMatchObject({
      bbox: { x: 3240, y: 34, w: 875, h: 190 },
      props: source.props,
      last_changed_by: 'user',
      provenance: { node: 'user', bundle_version: 2 },
    });
    expect(copy?.id).not.toBe(first.layers[index + 1]?.id);
    expect(second.layers[index + 2]).toBe(first.layers[index + 1]);
  });
});

describe('inspector operations', () => {
  it.each([
    [logo, triangle, [background, logo, triangle, note, cta]],
    [triangle, logo, [background, note, cta, logo, triangle]],
    [cta, background, [background, cta, triangle, note, logo]],
  ] as const)('moves %s to %s while keeping the background first', (id, target, expected) => {
    const document = setLocked(testDocument(), id, false);
    expect(valid(reorderLayerTo(document, id, target)).layers.map(({ id }) => id)).toEqual(
      expected,
    );
    expect(reorderLayerTo(document, background, target)).toBe(document);
    const locked = setLocked(document, id, true);
    expect(reorderLayerTo(locked, id, target)).toBe(locked);
  });

  it.each([0, 0.25, 1, -1, 2, NaN])('validates a batch opacity of %s', (opacity) => {
    const document = testDocument();
    const next = valid(setLayersOpacity(document, [note, triangle, logo], opacity));
    if (opacity >= 0 && opacity <= 1) {
      expect(byId(next, note).props.opacity).toBe(opacity);
      expect(byId(next, triangle).props.opacity).toBe(opacity);
      expect(byId(next, logo).props.opacity).toBe(opacity);
    } else expect(next).toBe(document);
  });

  it.each(['#ab12ef', '#ABCDEF', 'invalid'])('validates a batch colour of %s', (colour) => {
    const document = testDocument();
    const next = valid(setLayersColour(document, [note, triangle, logo], colour));
    if (colour === 'invalid') expect(next).toBe(document);
    else {
      expect(byId(next, note).props).toMatchObject({ colour });
      expect(byId(next, triangle).props).toMatchObject({ fill: colour });
    }
    expect(byId(next, logo)).toBe(byId(document, logo));
  });

  it.each([-200, 0, 200, 201])('validates shadow offsets of %s', (dx) => {
    const document = testDocument();
    const shadow = { dx, dy: 3, blur: 4, colour: '#102030', opacity: 0.5 };
    const next = valid(setShadow(document, note, shadow));
    if (dx === 201) expect(next).toBe(document);
    else expect(byId(next, note)).toHaveProperty('shadow', shadow);
    expect(byId(valid(setShadow(next, note, undefined)), note)).not.toHaveProperty('shadow');
  });
});

describe('order and geometry', () => {
  it.each<{ direction: LayerOrder; id: string; order: string[] }>([
    { direction: 'forward', id: note, order: [background, triangle, cta, note, logo] },
    { direction: 'backward', id: cta, order: [background, triangle, cta, note, logo] },
    { direction: 'front', id: triangle, order: [background, note, cta, logo, triangle] },
    { direction: 'back', id: logo, order: [background, logo, triangle, note, cta] },
  ])('moves the active layer $direction', ({ direction, id, order }) => {
    const document = testDocument();
    const next = valid(reorderLayer(document, id, direction));
    expect(next.layers.map((layer) => layer.id)).toEqual(order);
    expect(byId(next, id)).not.toBe(byId(document, id));
    expect(byId(next, id).last_changed_by).toBe('user');
    next.layers
      .filter((layer) => layer.id !== id)
      .forEach((layer) => {
        expect(layer).toBe(byId(document, layer.id));
      });
  });

  it.each([
    [
      { x: 3.7, y: -4.7, w: 20.3, h: 50.6 },
      { x: 4, y: -5, w: 20, h: 51 },
    ],
    [
      { x: -9999, y: 9999, w: 0, h: Infinity },
      { x: -2160, y: 4050, w: 1, h: 5400 },
    ],
    [
      { x: Infinity, y: -Infinity, w: 9999, h: -3 },
      { x: 3240, y: -2700, w: 4320, h: 1 },
    ],
    [
      { x: NaN, y: 0, w: 875, h: 190 },
      { x: 100, y: 0, w: 875, h: 190 },
    ],
  ])('normalizes bbox %j', (input, expected) => {
    const document = testDocument();
    const next = valid(setBbox(document, cta, input));
    expect(byId(next, cta)).toMatchObject({ bbox: expected, last_changed_by: 'user' });
    expect(byId(document, cta).bbox).toEqual({ x: 100, y: 370, w: 875, h: 190 });
  });

  it.each([
    [180, 180],
    [-540, -180],
    [182.5, -177.5],
    [-182.5, 177.5],
    [725, 5],
  ])('normalizes rotation %s', (input, expected) => {
    const next = valid(setRotation(testDocument(), cta, input));
    expect(byId(next, cta)).toMatchObject({ rotation: expected, last_changed_by: 'user' });
  });
});

describe('properties and layer metadata', () => {
  it.each<[string, LayerPropsPatch, boolean]>([
    [note, { type: 'text', props: { text: 'A new headline' } }, false],
    [note, { type: 'text', props: { font_family: 'DM Sans' } }, false],
    [note, { type: 'text', props: { font_asset_id: 'asset_font' } }, false],
    [note, { type: 'text', props: { font_weight: 400 } }, false],
    [note, { type: 'text', props: { font_size: 22 } }, false],
    [note, { type: 'text', props: { italic: false } }, false],
    [note, { type: 'text', props: { letter_spacing: 2 } }, false],
    [note, { type: 'text', props: { colour: '#815900' } }, true],
    [triangle, { type: 'shape', props: { fill: '#000000' } }, false],
    [logo, { type: 'image', props: { opacity: 0.5, flip_y: true } }, false],
  ])('patches %s with %j', (id, patch, keepsLines) => {
    const document = testDocument();
    const next = valid(patchLayerProps(document, id, patch));
    expect(byId(next, id)).toMatchObject({ props: patch.props, last_changed_by: 'user' });
    if (keepsLines) expect(byId(next, id).props).toHaveProperty('lines');
    else expect(byId(next, id).props).not.toHaveProperty('lines');
    const original = byId(document, id);
    expect(byId(next, id).provenance).toBe(original.provenance);
    if (id === note) expect(original.props).toHaveProperty('lines');
  });

  it('transitions shapes and clears optional props', () => {
    const document = testDocument();
    const ellipse = valid(
      patchLayerProps(document, triangle, {
        type: 'shape',
        props: { kind: 'ellipse', gradient: undefined },
      }),
    );
    expect(byId(ellipse, triangle).props).not.toHaveProperty('points');
    expect(byId(ellipse, triangle).props).not.toHaveProperty('gradient');
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0.5, y: 1 },
    ] satisfies [object, object, object];
    const polygon = valid(
      patchLayerProps(ellipse, triangle, { type: 'shape', props: { kind: 'polygon', points } }),
    );
    expect(byId(polygon, triangle).props).toMatchObject({ kind: 'polygon', points });
  });

  it.each<[string, (document: DesignDocument) => DesignDocument, object]>([
    ['hide', (doc) => setHidden(doc, cta, true), { hidden: true }],
    ['lock', (doc) => setLocked(doc, cta, true), { locked: true }],
    ['name', (doc) => setName(doc, cta, 'Call to action'), { name: 'Call to action' }],
    [
      'replace asset',
      (doc) => replaceAsset(doc, logo, 'asset_new_logo'),
      { props: { asset_id: 'asset_new_logo', fit: 'contain', opacity: 1 } },
    ],
  ])('applies %s', (kind, operation, expected) => {
    const next = valid(operation(testDocument()));
    expect(byId(next, kind === 'replace asset' ? logo : cta)).toMatchObject({
      ...expected,
      last_changed_by: 'user',
    });
  });

  it('clears names, unhides layers, and allows an unlocked background asset to be replaced', () => {
    const document = testDocument();
    const unlocked = valid(setLocked(document, background, false));
    expect(byId(unlocked, background)).toMatchObject({ locked: false, last_changed_by: 'user' });
    expect(
      byId(valid(replaceAsset(unlocked, background, 'asset_new_bg')), background).props,
    ).toMatchObject({ asset_id: 'asset_new_bg' });
    expect(byId(valid(setHidden(document, note, false)), note).hidden).toBe(false);
    expect(byId(valid(setName(document, note, undefined)), note)).not.toHaveProperty('name');
  });
});

describe('rejected and unchanged edits', () => {
  it.each<[string, (document: DesignDocument) => DesignDocument]>([
    ['background removal', (doc) => removeLayer(doc, background)],
    ['background duplication', (doc) => duplicateLayer(doc, background)],
    ['background reorder', (doc) => reorderLayer(doc, background, 'front')],
    ['background hiding', (doc) => setHidden(doc, background, true)],
    ['moving past background', (doc) => reorderLayer(doc, triangle, 'backward')],
    ['moving past front', (doc) => reorderLayer(doc, logo, 'forward')],
    ['absent removal', (doc) => removeLayer(doc, 'missing')],
    ['absent duplicate', (doc) => duplicateLayer(doc, 'missing')],
    ['absent rotation', (doc) => setRotation(doc, 'missing', 20)],
    ['identical bbox', (doc) => setBbox(doc, cta, byId(doc, cta).bbox)],
    ['equivalent rotation', (doc) => setRotation(doc, cta, 360)],
    ['nonfinite rotation', (doc) => setRotation(doc, cta, Infinity)],
    ['identical visibility', (doc) => setHidden(doc, cta, false)],
    ['identical lock', (doc) => setLocked(doc, cta, false)],
    ['identical name', (doc) => setName(doc, note, 'Editor note')],
    ['empty name', (doc) => setName(doc, note, '')],
    ['overlong name', (doc) => setName(doc, note, 'a'.repeat(81))],
    ['invalid asset', (doc) => replaceAsset(doc, logo, 'invalid')],
    ['identical asset', (doc) => replaceAsset(doc, logo, 'asset_elcode_logo')],
    ['asset on text', (doc) => replaceAsset(doc, cta, 'asset_valid')],
    ['empty text', (doc) => patchLayerProps(doc, note, { type: 'text', props: { text: '' } })],
    [
      'out of range opacity',
      (doc) => patchLayerProps(doc, logo, { type: 'image', props: { opacity: 2 } }),
    ],
    [
      'out of bounds crop',
      (doc) =>
        patchLayerProps(doc, logo, {
          type: 'image',
          props: { crop: { x: 0.5, y: 0, w: 0.8, h: 1 } },
        }),
    ],
    [
      'identical nested props',
      (doc) =>
        patchLayerProps(doc, note, {
          type: 'text',
          props: { lines: ['Build something', 'together'] },
        }),
    ],
    [
      'mismatched lines',
      (doc) => patchLayerProps(doc, note, { type: 'text', props: { lines: ['Different words'] } }),
    ],
  ])('returns the original document for %s', (_, operation) => {
    const document = testDocument();
    expect(valid(operation(document))).toBe(document);
  });

  it.each<[string, (document: DesignDocument) => DesignDocument]>([
    ['bbox', (doc) => setBbox(doc, logo, { x: 2, y: 4, w: 5, h: 6 })],
    ['rotation', (doc) => setRotation(doc, logo, 20)],
    ['props', (doc) => patchLayerProps(doc, logo, { type: 'image', props: { opacity: 0.4 } })],
    ['asset', (doc) => replaceAsset(doc, logo, 'asset_new')],
    ['removal', (doc) => removeLayer(doc, logo)],
  ])('blocks %s on a locked layer', (_, operation) => {
    const document = valid(setLocked(testDocument(), logo, true));
    expect(operation(document)).toBe(document);
    const unlocked = valid(setLocked(document, logo, false));
    expect(valid(operation(unlocked))).not.toBe(unlocked);
  });
});
