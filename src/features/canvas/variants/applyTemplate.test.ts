import { validate } from '@elcode-org/contracts';
import { describe, expect, it } from 'vitest';
import type { MeasureText } from '../layout';
import { textFits } from '../layout/textLayout';
import { createImageLayer, createShapeLayer, createTextLayer, type DesignDocument } from '../model';
import { testDocument } from '../testDocument';
import { applyTemplate } from './applyTemplate';
import { posterTemplates } from './templates';

const measure: MeasureText = (text, props) => text.length * props.font_size * 0.55;

function fixture(long: boolean): DesignDocument {
  const document = testDocument();
  const copy = {
    headline: long ? 'Bring your biggest ideas to life' : 'Try it',
    subhead: long ? 'A clear path from your next idea to the right people' : 'For teams',
    cta: long ? 'Start your plan today' : 'Start',
    tag: long ? 'Expert support' : 'New',
  };
  const text = Object.entries(copy).map(([role, text]) => ({
    ...createTextLayer(document, text),
    role: role as keyof typeof copy,
    id: 'layer_' + role,
    props: { ...createTextLayer(document, text).props, colour: '#493128', font_family: 'Archivo' },
  }));
  const logo = {
    ...createImageLayer(document, 'asset_logo'),
    role: 'logo' as const,
    id: 'layer_logo',
  };
  const photo = { ...createImageLayer(document, 'asset_photo'), id: 'layer_photo' };
  const cutout = {
    ...createImageLayer(document, 'asset_subject'),
    role: 'cutout' as const,
    id: 'layer_cutout',
    props: {
      asset_id: 'asset_subject',
      mask_asset_id: 'asset_mask',
      opacity: 1,
      fit: 'contain' as const,
    },
  };
  const custom = { ...createShapeLayer(document), id: 'layer_custom', locked: true };
  const extra = { ...createTextLayer(document, 'Extra note'), id: 'layer_extra' };
  return { ...document, layers: [document.layers[0], photo, cutout, ...text, logo, custom, extra] };
}

describe.each(posterTemplates.filter(({ version }) => version === '1.0.0'))('$name', (template) => {
  it.each([false, true])('fits and validates the preserved copy (long=%s)', (long) => {
    const original = fixture(long);
    const next = applyTemplate(original, template, measure, { background: '#F9E7DC' });
    expect(next).toBeDefined();
    if (!next) throw new Error('Layout was unavailable');
    expect(validate('design-document', next)).toEqual({ valid: true });
    expect(next.canvas.template).toBe(template.template_id);
    for (const slot of template.text_slots) {
      const layer = next.layers.find((layer) => layer.role === slot.role);
      if (layer?.type !== 'text' || !layer.props.lines) throw new Error('Missing fitted text');
      const old = original.layers.find((candidate) => candidate.id === layer.id);
      expect(layer.bbox).toEqual(slot.bbox);
      expect(layer.props).toMatchObject({
        ...(old?.type === 'text' && {
          text: old.props.text,
          colour: old.props.colour,
          font_family: old.props.font_family,
        }),
        autofit: true,
        align: slot.align,
        valign: slot.valign,
      });
      expect(layer.props.font_size).toBeGreaterThanOrEqual(slot.font_size_min);
      expect(layer.props.font_size).toBeLessThanOrEqual(slot.font_size_max);
      expect(
        textFits(
          layer.props,
          { ...layer.props, lines: layer.props.lines },
          layer.bbox,
          measure,
          slot.max_lines,
        ),
      ).toBe(true);
    }
    for (const id of ['layer_custom', 'layer_extra']) {
      expect(next.layers.find((layer) => layer.id === id)).toBe(
        original.layers.find((layer) => layer.id === id),
      );
    }
    expect(next.layers.find((layer) => layer.role === 'logo')?.bbox).toEqual(
      template.logo_zone.bbox,
    );
    if (template.photo_slot)
      expect(next.layers.find((layer) => layer.role === 'photo')?.bbox).toEqual(
        template.photo_slot.bbox,
      );
    if (template.cutout_slot)
      expect(next.layers.find((layer) => layer.role === 'cutout')).toMatchObject({
        bbox: template.cutout_slot.bbox,
        props: { mask_asset_id: 'asset_mask' },
      });
    const overlay = next.layers.find((layer) => layer.role === 'scrim');
    if (template.panel || template.scrim.mode !== 'none') {
      expect(overlay).toMatchObject({
        bbox: template.panel?.bbox ?? template.scrim.bbox,
        props: { fill: '#F9E7DC', opacity: template.panel ? 1 : template.scrim.opacity },
      });
      if (template.scrim.mode === 'gradient')
        expect(overlay?.props).toMatchObject({ gradient: { angle: 90 } });
    } else expect(overlay).toBeUndefined();
  });
});

it('excludes a missing mask, required text or image and copy that cannot fit', () => {
  const document = fixture(false);
  const cutout = posterTemplates.find(({ cutout_slot }) => cutout_slot);
  const photo = posterTemplates.find(({ photo_slot }) => photo_slot);
  if (!cutout || !photo) throw new Error('Missing image templates');
  const [background, ...content] = document.layers;
  const withoutCutout: DesignDocument = {
    ...document,
    layers: [background, ...content.filter((layer) => layer.role !== 'cutout')],
  };
  const solid = { ...createShapeLayer(document), role: 'background' as const };
  const withoutPhoto: DesignDocument = {
    ...document,
    layers: [solid, ...content.filter((layer) => layer.role !== 'photo')],
  };
  const withoutHeadline: DesignDocument = {
    ...document,
    layers: [background, ...content.filter((layer) => layer.role !== 'headline')],
  };
  expect(applyTemplate(withoutCutout, cutout, measure)).toBeUndefined();
  expect(applyTemplate(withoutPhoto, photo, measure)).toBeUndefined();
  expect(
    posterTemplates.every((template) => !applyTemplate(withoutHeadline, template, measure)),
  ).toBe(true);
  expect(posterTemplates.every((template) => !applyTemplate(document, template, () => 9999))).toBe(
    true,
  );
});

it('keeps locked mapped layers and their original properties', () => {
  const document = fixture(false);
  const [background, ...content] = document.layers;
  document.layers = [
    { ...background, locked: true },
    ...content.map((layer) =>
      layer.role === 'headline' || layer.role === 'logo' ? { ...layer, locked: true } : layer,
    ),
  ];
  const template = posterTemplates.find(({ name }) => name === 'Headline top');
  if (!template) throw new Error('Missing headline template');
  const next = applyTemplate(document, template, measure);
  expect(next).toBeDefined();
  for (const layer of document.layers.filter(({ locked }) => locked))
    expect(next?.layers.find(({ id }) => id === layer.id)).toBe(layer);
});
