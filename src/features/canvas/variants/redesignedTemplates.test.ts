import { validate } from '@elcode-org/contracts';
import { describe, expect, it } from 'vitest';
import { displayText } from '../layout/fontRequirement';
import { textFits, textLineHeight, type MeasureText } from '../layout/textLayout';
import {
  createImageLayer,
  createShapeLayer,
  createTextLayer,
  duplicateLayer,
  type DesignBbox,
  type DesignDocument,
  type DesignLayerShape,
} from '../model';
import { composite, hasTextContrast, rgbChannels } from '../model/contrast';
import { testDocument } from '../testDocument';
import { applyTemplate } from './applyTemplate';
import { posterTemplates } from './templates';

const copies = {
  short: ['KEEP THE PROOF', 'Written report every month', 'Book a trial session', 'Cairo'],
  long: [
    'Keep the proof from the first session',
    'Get a written progress report every month so your family knows what changed',
    'Book your first trial session this month',
    'Greater Cairo',
  ],
};
const palettes = {
  dark: { background: '#14102B', text: '#FFFFFF', accent: '#B6FF2E', neutral: '#7B2CBF' },
  light: { background: '#F6F3EC', text: '#12203A', accent: '#E4572E', neutral: '#8A8F98' },
};
const fonts = {
  headline: { font_family: 'Archivo Narrow' },
  body: { font_family: 'DM Sans' },
};
const measure: MeasureText = (text, props) =>
  Array.from(displayText(text, props.text_case)).reduce(
    (width, char) =>
      width +
      props.font_size * (char === ' ' ? 0.28 : /[A-Z]/u.test(char) ? 0.62 : 0.56) +
      (props.letter_spacing ?? 0),
    0,
  );

function fixture(copy: string[]) {
  const document = testDocument();
  const photo = createImageLayer(document, 'asset_preview_photo');
  const roles = ['headline', 'subhead', 'cta', 'tag'] as const;
  document.layers = [
    {
      ...photo,
      role: 'background',
      bbox: document.layers[0].bbox,
      props: { ...photo.props, fit: 'cover' },
    },
    ...roles.map((role, index) => ({
      ...createTextLayer(document, copy[index]),
      id: 'layer_' + role,
      role,
    })),
    { ...createImageLayer(document, 'asset_preview_logo'), id: 'layer_logo', role: 'logo' },
  ];
  return document;
}

// Sample through the finished scene in paint order, independently of slot contrast selection.
function surfaceAt(
  layers: readonly DesignDocument['layers'][number][],
  x: number,
  y: number,
  photoRgb: number,
) {
  let rgb = rgbChannels(photoRgb);
  for (const layer of layers) {
    if (layer.type !== 'shape' || layer.hidden) continue;
    const { bbox, props } = layer;
    const u = (x - bbox.x) / bbox.w;
    const v = (y - bbox.y) / bbox.h;
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    if (props.kind === 'polygon') {
      let inside = false;
      const { points } = props;
      for (const [index, a] of points.entries()) {
        const b = points[(index + 1) % points.length] ?? a;
        if (a.y > v !== b.y > v && u < ((b.x - a.x) * (v - a.y)) / (b.y - a.y) + a.x)
          inside = !inside;
      }
      if (!inside) continue;
    }
    rgb = composite(rgbChannels(parseInt(props.fill.slice(1), 16)), props.opacity, rgb);
  }
  return rgb;
}

function boxPoints({ x, y, w, h }: DesignBbox) {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

function decorationPoints({ bbox, props }: DesignLayerShape) {
  return props.kind === 'polygon'
    ? props.points.map(({ x, y }) => ({ x: bbox.x + x * bbox.w, y: bbox.y + y * bbox.h }))
    : boxPoints(bbox);
}

function boxCoverage(polygon: ReturnType<typeof boxPoints>, target: DesignBbox) {
  const box = boxPoints(target);
  let containsBox = true;
  // A gap along any edge normal separates the convex polygon and the box.
  for (const shape of [polygon, box]) {
    for (const [index, a] of shape.entries()) {
      const b = shape[(index + 1) % shape.length] ?? a;
      const project = ({ x, y }: (typeof box)[number]) => (b.y - a.y) * x - (b.x - a.x) * y;
      const p = polygon.map(project);
      const q = box.map(project);
      if (Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p)) return 'clear';
      containsBox &&= Math.min(...p) <= Math.min(...q) && Math.max(...p) >= Math.max(...q);
    }
  }
  return containsBox ? 'backing' : 'collision';
}

function expectClearance(decorations: DesignLayerShape[], target: DesignBbox, role: string) {
  const backings = decorations.filter((decoration) => {
    const coverage = boxCoverage(decorationPoints(decoration), target);
    expect(coverage, `${decoration.id} / ${role}`).not.toBe('collision');
    return coverage === 'backing';
  });
  expect(backings.length, role).toBeLessThanOrEqual(1);
  if (backings[0]) expect(backings[0].props.opacity).toBe(1);
}

const redesigned = posterTemplates.filter(({ version }) => version === '2.0.0');

describe.skipIf(!redesigned.length)('redesigned catalogue', () => {
  it('contains all six redesigns and retains the original cut-out', () => {
    expect(redesigned).toHaveLength(6);
    expect(posterTemplates.find(({ cutout_slot }) => cutout_slot)?.version).toBe('1.0.0');
  });

  for (const template of redesigned) {
    describe(template.name, () => {
      const scenarios = Object.entries(copies).flatMap(([length, copy]) =>
        Object.entries(palettes).map(([brand, palette]) => ({ length, copy, brand, palette })),
      );
      it.each(scenarios)('fits $length copy for the $brand brand', ({ copy, brand, palette }) => {
        const next = applyTemplate(fixture(copy), template, measure, palette, fonts);
        if (!next) throw new Error('Layout was unavailable');
        expect(validate('design-document', next)).toEqual({ valid: true });
        expect(next.layers.filter(({ name }) => name === 'Layout decoration')).toHaveLength(
          template.decorations?.length ?? 0,
        );
        const tagAccent = next.layers.find(({ name }) => name === 'Tag accent');
        const tagBacking = next.layers.find(({ name }) => name === 'Tag chip');
        expect((tagAccent ?? tagBacking)?.props).toMatchObject({
          fill: palette.accent,
          opacity: 1,
        });
        const decorations = next.layers.filter(
          (layer): layer is DesignLayerShape =>
            layer.type === 'shape' && layer.role === 'decoration',
        );
        const authored = decorations.filter(({ name }) => name === 'Layout decoration');
        const accentsAndChips = decorations.filter(({ name }) => name !== 'Layout decoration');
        expect(accentsAndChips.map(({ id }) => id)).toEqual(
          tagAccent
            ? ['layer_layout_backing_tag', 'layer_layout_backing_tag_accent']
            : ['layer_layout_backing_tag'],
        );
        const logo = next.layers.find(({ role }) => role === 'logo');
        if (logo?.type !== 'image') throw new Error('Missing logo');
        expect(logo.bbox).toEqual(template.logo_zone.bbox);
        expectClearance(decorations, logo.bbox, 'logo');

        if (brand === 'light' && template.name === 'CTA forward') {
          expect(next.layers.find(({ role }) => role === 'cta')?.props).toMatchObject({
            colour: '#000000',
          });
          expect(next.layers.some(({ id }) => id.startsWith('layer_layout_backing_cta'))).toBe(
            false,
          );
        }

        for (const slot of template.text_slots) {
          const layerIndex = next.layers.findIndex(({ role }) => role === slot.role);
          const layer = next.layers[layerIndex];
          if (layer?.type !== 'text') throw new Error('Missing fitted text');
          const { bbox, props } = layer;
          const { lines } = props;
          if (!lines) throw new Error('Missing fitted lines');
          expect(props.text).toBe(copy[['headline', 'subhead', 'cta', 'tag'].indexOf(slot.role)]);
          expect(props.font_family).toBe(fonts[slot.font_role].font_family);
          expect(props.font_weight).toBe(slot.weight);
          expect(props.italic).toBe(slot.italic);
          expect(props.text_case).toBe(slot.case);
          expect(props.letter_spacing).toBe(slot.letter_spacing);
          expect([...Object.values(palette), '#000000', '#FFFFFF']).toContain(props.colour);
          expect(props.font_size).toBeGreaterThanOrEqual(Math.max(24, slot.font_size_min));
          if (template.name === 'Headline band' && slot.role === 'subhead') {
            expect(props.font_size).toBeGreaterThanOrEqual(36);
          }
          expect(props.font_size).toBeLessThanOrEqual(slot.font_size_max);
          expect(textFits(props, { ...props, lines }, bbox, measure, slot.max_lines)).toBe(true);
          expect(boxCoverage(boxPoints(logo.bbox), bbox), `${slot.role} / logo`).toBe('clear');
          expectClearance(authored, bbox, slot.role);

          const lineHeight = textLineHeight(props);
          const spare = bbox.h - lineHeight * lines.length;
          const top = bbox.y + { top: 0, middle: spare / 2, bottom: spare }[slot.valign];
          for (const [lineIndex, line] of lines.entries()) {
            const width = measure(line, props);
            const left =
              bbox.x + { left: 0, center: (bbox.w - width) / 2, right: bbox.w - width }[slot.align];
            const lineBox = { x: left, y: top + lineIndex * lineHeight, w: width, h: lineHeight };
            for (const decoration of accentsAndChips) {
              const ownsBacking = decoration.id === `layer_layout_backing_${slot.role}`;
              expect(
                boxCoverage(decorationPoints(decoration), lineBox),
                `${decoration.id} / ${slot.role}`,
              ).toBe(ownsBacking ? 'backing' : 'clear');
            }
            for (const dx of [0.01, 0.25, 0.5, 0.75, 0.99]) {
              for (const dy of [0.01, 0.5, 0.99]) {
                const x = left + dx * width;
                const y = top + (lineIndex + dy) * lineHeight;
                for (const photo of [0x000000, 0xffffff]) {
                  const behind = surfaceAt(next.layers.slice(0, layerIndex), x, y, photo);
                  expect(hasTextContrast(props.colour, props.opacity, behind), slot.role).toBe(
                    true,
                  );
                }
              }
            }
          }
        }
      });
    });
  }

  it('uses white on a dark CTA ribbon when the brand colours fail contrast', () => {
    const template = redesigned.find(({ name }) => name === 'CTA forward');
    if (!template) throw new Error('Missing CTA template');
    const next = applyTemplate(
      fixture(copies.long),
      template,
      measure,
      { background: '#101010', text: '#888888', accent: '#444444', neutral: '#333333' },
      fonts,
    );
    expect(next?.layers.find(({ role }) => role === 'cta')?.props).toMatchObject({
      colour: '#FFFFFF',
    });
    expect(next?.layers.some(({ id }) => id.startsWith('layer_layout_backing_cta'))).toBe(false);
  });

  it('replaces layout layers on switching and keeps user layers and copies', () => {
    const [first, second] = redesigned;
    if (!first || !second) throw new Error('Missing redesigned templates');
    const document = fixture(copies.short);
    const user = { ...createShapeLayer(document), role: 'decoration' as const };
    document.layers.push(user);
    const a = applyTemplate(document, first, measure, palettes.dark, fonts);
    if (!a) throw new Error('First layout was unavailable');
    const decoration = a.layers.find(({ name }) => name === 'Layout decoration');
    if (!decoration) throw new Error('Missing layout decoration');
    const edited = duplicateLayer(a, decoration.id);
    const duplicate = edited.layers.find(({ id }) => id === decoration.id + '_copy');
    if (!duplicate) throw new Error('Missing pasted decoration');

    const b = applyTemplate(edited, second, measure, palettes.light, fonts);
    const baseline = applyTemplate(document, second, measure, palettes.light, fonts);
    if (!b || !baseline) throw new Error('Second layout was unavailable');
    expect(b.layers.find(({ id }) => id === user.id)).toBe(user);
    expect(b.layers.find(({ id }) => id === duplicate.id)).toBe(duplicate);
    expect(
      b.layers.filter(({ id }) => id.startsWith('layer_layout_') && id !== duplicate.id),
    ).toEqual(baseline.layers.filter(({ id }) => id.startsWith('layer_layout_')));
    expect(applyTemplate(b, second, measure, palettes.light, fonts)).toEqual(b);
  });
});
