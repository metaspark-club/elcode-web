import { describe, expect, it } from 'vitest';
import type { MeasureText } from '../layout';
import {
  createImageLayer,
  createShapeLayer,
  createTextLayer,
  type DesignDocument,
  type DesignLayerText,
} from '../model';
import type { SceneImages } from '../render/sceneResources';
import { testDocument } from '../testDocument';
import { checkDesign, type DesignWarning, type LayerSamples } from './designChecks';

const measure: MeasureText = (text, props) => text.length * props.font_size * 0.5;
const bbox = { x: 100, y: 100, w: 260, h: 100 };
const white = { background: new Set([0xffffff]) };
const logoImage = { url: 'logo.png', width: 200, height: 80 };
const images: SceneImages = new Map([['asset_logo', logoImage]]);

function fixture(props: Partial<DesignLayerText['props']> = {}) {
  const base = testDocument();
  const background = {
    ...createShapeLayer(base),
    id: 'bg',
    role: 'background' as const,
    bbox: { x: 0, y: 0, w: 1080, h: 1350 },
  };
  const initialText = createTextLayer(base, 'Check this');
  const text = {
    ...initialText,
    id: 'copy',
    name: 'Headline',
    bbox,
    props: { ...initialText.props, colour: '#000000', ...props },
  };
  const logo = {
    ...createImageLayer(base, 'asset_logo'),
    id: 'logo',
    role: 'logo' as const,
    bbox: { x: 780, y: 1100, w: 200, h: 80 },
  };
  const document: DesignDocument = { ...base, layers: [background, text, logo] };
  return { document, text, logo };
}

function run(document: DesignDocument, sample: LayerSamples = white, logos = images) {
  return checkDesign(document, measure, logos, new Map([['copy', sample]]), ['#000000', '#FFFFFF']);
}

function issue(warnings: DesignWarning[], code: DesignWarning['code']) {
  return warnings.find((warning) => warning.code === code);
}

describe('design checks', () => {
  it('has no warnings for a readable design with a visible logo and a full-resolution image', () => {
    expect(run(fixture().document)).toEqual([]);
  });

  it('uses all sampled colours and accounts for text opacity', () => {
    const { document } = fixture();
    expect(
      issue(run(document, { background: new Set([0xffffff, 0x111111]) }), 'contrast'),
    ).toBeDefined();
    const faded = fixture({ opacity: 0.4 });
    expect(issue(run(faded.document), 'contrast')).toBeDefined();
    expect(
      issue(run(document, { background: new Set([0xffffff, 0xeeeeee]) }), 'contrast'),
    ).toBeUndefined();
  });

  it('offers a readable brand colour, and reports unavailable pixel reads separately', () => {
    const { document } = fixture();
    const dark = { background: new Set([0x000000]) };
    const fix = issue(run(document, dark), 'contrast')?.fix;
    expect(fix?.label).toBe('Use readable brand colour');
    if (!fix) throw new Error('Missing colour fix');
    expect(run(fix.apply(document), dark)).toEqual([]);
    expect(issue(run(document, {}), 'contrast-unavailable')).toBeDefined();
    expect(issue(run(document, {}), 'contrast')).toBeUndefined();
    expect(issue(run(document), 'contrast-unavailable')).toBeUndefined();
  });

  it('checks persisted lines for overflow and shrinks when it can retain 24 px text', () => {
    const { document, text } = fixture({
      text: 'A fairly long headline',
      lines: ['A fairly long headline'],
    });
    const fix = issue(run(document), 'overflow')?.fix;
    expect(fix?.label).toBe('Shrink to fit');
    if (!fix) throw new Error('Missing shrink fix');
    expect(run(fix.apply(document))).toEqual([]);
    document.layers[1] = { ...text, bbox: { ...bbox, h: 12 } };
    expect(issue(run(document), 'overflow')).toMatchObject({ fix: undefined });
    expect(issue(run(fixture({ font_size: 23 }).document), 'text-small')).toBeDefined();
    expect(issue(run(fixture({ font_size: 24 }).document), 'text-small')).toBeUndefined();
  });

  it.each(['copy', 'logo'])(
    'moves %s inside the safe margin and distinguishes off-canvas content',
    (id) => {
      const { document, text, logo } = fixture();
      const index = id === 'copy' ? 1 : 2;
      const layer = id === 'copy' ? text : logo;
      document.layers[index] = { ...layer, bbox: { ...layer.bbox, x: 12 }, rotation: 5 };
      const fix = issue(run(document), 'safe-margin')?.fix;
      expect(fix?.label).toBe('Move inside margin');
      if (!fix) throw new Error('Missing margin fix');
      expect(run(fix.apply(document))).toEqual([]);
      document.layers[index] = { ...layer, bbox: { ...layer.bbox, x: -20 }, locked: true };
      expect(issue(run(document), 'off-canvas')).toMatchObject({ layerId: id, fix: undefined });
    },
  );

  it.each(['copy', 'logo'])('checks whether a later layer covers %s', (id) => {
    const { document } = fixture();
    const samples = new Map<string, LayerSamples>([
      ['copy', white],
      [id, { ...white, covered: true }],
    ]);
    expect(issue(checkDesign(document, measure, images, samples), 'covered')).toMatchObject({
      layerId: id,
    });
    expect(issue(run(document, { ...white, covered: false }), 'covered')).toBeUndefined();
  });

  it('checks missing and small logos, including space lost to contain fit', () => {
    const { document, logo } = fixture();
    document.layers[2] = { ...logo, hidden: true };
    expect(issue(run(document), 'logo-missing')).toBeDefined();
    document.layers[2] = logo;
    const narrowLogo = new Map([['asset_logo', { ...logoImage, width: 40, height: 200 }]]);
    expect(issue(run(document, white, narrowLogo), 'logo-small')).toBeDefined();
    expect(issue(run(document), 'logo-missing')).toBeUndefined();
    expect(issue(run(document), 'logo-small')).toBeUndefined();
  });

  it('warns above 1.5×, using the source crop and image fit', () => {
    const { document, logo } = fixture();
    const source = new Map([['asset_logo', { ...logoImage, width: 160, height: 64 }]]);
    expect(issue(run(document, white, source), 'image-upscaled')).toBeUndefined();
    document.layers[2] = {
      ...logo,
      props: { ...logo.props, crop: { x: 0, y: 0, w: 0.5, h: 0.5 } },
    };
    expect(issue(run(document, white, source), 'image-upscaled')).toMatchObject({
      layerId: 'logo',
    });
  });
});
