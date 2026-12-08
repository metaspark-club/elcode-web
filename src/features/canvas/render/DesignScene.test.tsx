import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { fontKey, type SceneFonts } from '../layout';
import {
  createImageLayer,
  createShapeLayer,
  createTextLayer,
  moveLayers,
  type DesignLayerShape,
} from '../model';
import { testDocument } from '../testDocument';
import { collectSceneIssues, collectSceneResources, DesignScene, type SceneImages } from './index';

const assets: SceneImages = new Map([
  ['asset_photo', { url: '/photo.png', width: 400, height: 200 }],
  ['asset_mask', { url: '/mask.png', width: 200, height: 200 }],
]);
const emptyFonts: SceneFonts = new Map();

function artwork() {
  const document = testDocument();
  const rect = createShapeLayer(document);
  rect.id = 'rect';
  rect.role = 'background';
  rect.bbox = { x: 10, y: 20, w: 200, h: 100 };
  rect.props = { fill: '#123456', opacity: 0.6, radius: 11 };
  rect.rotation = 25;
  rect.shadow = { blur: 12, dx: -4, dy: 5, colour: '#000000', opacity: 0.3 };
  const ellipse = {
    ...rect,
    id: 'ellipse',
    role: 'graphic' as const,
    shadow: undefined,
    props: {
      ...rect.props,
      kind: 'ellipse' as const,
      gradient: {
        angle: 90,
        stops: [
          { offset: 0, colour: '#ffffff', opacity: 1 },
          { offset: 1, colour: '#000000', opacity: 0.5 },
        ],
      },
    },
  } satisfies DesignLayerShape;
  const line: DesignLayerShape = {
    ...ellipse,
    id: 'line',
    props: {
      kind: 'line' as const,
      fill: '#111111',
      opacity: 1,
      stroke: { colour: '#333333', width: 7 },
    },
  };
  const polygon: DesignLayerShape = {
    ...ellipse,
    id: 'polygon',
    props: {
      ...ellipse.props,
      kind: 'polygon' as const,
      points: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.25 },
        { x: 1, y: 1 },
      ],
      gradient: { ...ellipse.props.gradient, angle: 0 },
    },
  };
  const image = createImageLayer(document, 'asset_photo');
  image.id = 'photo';
  image.bbox = rect.bbox;
  image.props = {
    ...image.props,
    crop: { x: 0.25, y: 0.1, w: 0.5, h: 0.8 },
    radius: 20,
    mask_asset_id: 'asset_mask',
    flip_x: true,
    flip_y: true,
  };
  const text = createTextLayer(document, '  a b\nc');
  text.id = 'text';
  text.bbox = rect.bbox;
  text.props = {
    ...text.props,
    lines: ['  a b', 'c'],
    font_size: 20,
    font_weight: 700,
    opacity: 0.4,
    align: 'right',
    valign: 'middle',
    text_case: 'upper',
    italic: true,
    letter_spacing: 2,
  };
  document.layers = [
    rect,
    ellipse,
    line,
    polygon,
    image,
    text,
    { ...text, id: 'hidden', hidden: true },
  ];
  return { document, image, text };
}

function byLayer(root: HTMLElement, id: string) {
  const layer = root.querySelector(`[data-layer-id="${id}"]`);
  if (!layer) throw new Error(`Missing rendered layer ${id}`);
  return layer;
}

describe('DesignScene', () => {
  it('skips unchanged artwork when a layer moves in a 50-layer scene', () => {
    const document = testDocument();
    const text = createTextLayer(document, 'Measure this line');
    const layers = Array.from({ length: 49 }, (_, index) => ({
      ...text,
      id: `text_${String(index)}`,
    }));
    document.layers = [document.layers[0], ...layers];
    const measure = vi.fn((line: string) => line.length);
    const { rerender, container } = render(
      <DesignScene document={document} images={assets} fonts={emptyFonts} measure={measure} />,
    );
    const callsPerLayer = measure.mock.calls.length / layers.length;
    expect(callsPerLayer).toBeGreaterThan(0);
    measure.mockClear();
    const moved = moveLayers(document, ['text_0'], { x: 42, y: 0 });
    rerender(<DesignScene document={moved} images={assets} fonts={emptyFonts} measure={measure} />);
    expect(measure).toHaveBeenCalledTimes(callsPerLayer);
    expect(byLayer(container, 'text_0').querySelector('text')).toHaveAttribute('x', '342');
    expect(byLayer(container, 'text_1').querySelector('text')).toHaveAttribute('x', '300');
  });

  it('draws shape kinds, gradients and a shadow in layer order and skips hidden layers', () => {
    const { document } = artwork();
    const { container } = render(
      <DesignScene document={document} images={assets} fonts={emptyFonts} />,
    );
    expect(container.firstElementChild).toHaveAttribute('viewBox', '0 0 1080 1350');
    expect(
      [...container.querySelectorAll('[data-layer-id]')].map((g) =>
        g.getAttribute('data-layer-id'),
      ),
    ).toEqual(['rect', 'ellipse', 'line', 'polygon', 'photo', 'text']);

    const rect = byLayer(container, 'rect');
    expect(rect).toHaveAttribute('transform', 'rotate(25 110 70)');
    expect(rect).toHaveAttribute('opacity', '0.6');
    expect(rect.querySelector('rect')).toHaveAttribute('rx', '11');
    expect(rect.querySelector('rect')).toHaveAttribute('fill', '#123456');
    const shadow = rect.querySelector('filter');
    expect(rect).toHaveAttribute('filter', `url(#${shadow?.id ?? ''})`);
    expect(shadow?.querySelector('feDropShadow')).toHaveAttribute('stdDeviation', '6');
    expect(shadow?.querySelector('feDropShadow')).toHaveAttribute('dx', '-4');

    const ellipse = byLayer(container, 'ellipse');
    expect(ellipse.querySelector('ellipse')).toHaveAttribute('rx', '100');
    const vertical = ellipse.querySelector('linearGradient');
    expect(vertical).toHaveAttribute('x1', '110');
    expect(vertical).toHaveAttribute('x2', '110');
    expect(vertical).toHaveAttribute('y1', '20');
    expect(vertical).toHaveAttribute('y2', '120');
    expect(vertical?.querySelector('stop[offset="1"]')).toHaveAttribute('stop-opacity', '0.5');
    expect(ellipse.querySelector('ellipse')).toHaveAttribute('fill', `url(#${vertical?.id ?? ''})`);

    const line = byLayer(container, 'line').querySelector('line');
    expect(line).toHaveAttribute('x2', '210');
    expect(line).toHaveAttribute('y2', '120');
    expect(line).toHaveAttribute('stroke', '#333333');
    expect(line).toHaveAttribute('stroke-width', '7');

    const polygon = byLayer(container, 'polygon');
    expect(polygon.querySelector('polygon')).toHaveAttribute('points', '10,20 110,45 210,120');
    const horizontal = polygon.querySelector('linearGradient');
    expect(horizontal).toHaveAttribute('x1', '10');
    expect(horizontal).toHaveAttribute('x2', '210');
    expect(horizontal).toHaveAttribute('y1', '70');
    expect(horizontal).toHaveAttribute('y2', '70');
  });

  it.each([
    { fit: 'contain', x: '47.5', y: '20', width: '125', height: '100' },
    { fit: 'cover', x: '10', y: '-10', width: '200', height: '160' },
  ] as const)(
    'applies the source crop, $fit, rounding, flips and alpha mask',
    ({ fit, x, y, width, height }) => {
      const { document, image } = artwork();
      image.props.fit = fit;
      const { container } = render(
        <DesignScene document={document} images={assets} fonts={emptyFonts} />,
      );
      const layer = byLayer(container, 'photo');
      const viewport = layer.querySelector('svg');
      for (const [name, value] of Object.entries({ x, y, width, height })) {
        expect(viewport).toHaveAttribute(name, value);
      }
      expect(viewport).toHaveAttribute('viewBox', '100 20 200 160');
      expect(viewport?.querySelector(':scope > image')).toHaveAttribute('href', '/photo.png');
      expect(viewport?.parentElement).toHaveAttribute(
        'transform',
        'translate(220 140) scale(-1 -1)',
      );
      expect(layer.querySelector('clipPath rect')).toHaveAttribute('rx', '20');
      const mask = layer.querySelector('mask');
      expect(mask).toHaveStyle({ maskType: 'alpha' });
      expect(mask?.querySelector('image')).toHaveAttribute('href', '/mask.png');
      expect(mask?.closest('svg')).toBe(layer.querySelector('svg'));
      expect(layer.querySelector('image[mask]')).toHaveAttribute('mask', `url(#${mask?.id ?? ''})`);
    },
  );

  it('paints a line gradient with the configured stroke width', () => {
    const { document } = artwork();
    const ellipse = document.layers.find((layer) => layer.id === 'ellipse');
    const line = document.layers.find((layer) => layer.id === 'line');
    if (line?.type !== 'shape' || ellipse?.type !== 'shape' || !ellipse.props.gradient)
      throw new Error('Missing gradient and line fixtures');
    line.props.gradient = ellipse.props.gradient;
    const { container } = render(
      <DesignScene document={document} images={assets} fonts={emptyFonts} />,
    );
    const artworkLine = byLayer(container, 'line');
    const gradient = artworkLine.querySelector('linearGradient');
    expect(artworkLine.querySelector('line')).toHaveAttribute(
      'stroke',
      `url(#${gradient?.id ?? ''})`,
    );
    expect(artworkLine.querySelector('line')).toHaveAttribute('stroke-width', '7');
  });

  it('renders stored lines as positioned SVG text and preserves whitespace and case', () => {
    const { document } = artwork();
    const measure = vi.fn(() => 1);
    const { container } = render(
      <DesignScene document={document} images={assets} fonts={emptyFonts} measure={measure} />,
    );
    const layer = byLayer(container, 'text');
    expect(layer).toHaveAttribute('opacity', '0.4');
    const text = layer.querySelector('text');
    expect(text).toHaveAttribute('text-anchor', 'end');
    expect(text).toHaveAttribute('font-family', '"DM Sans"');
    expect(text).toHaveAttribute('font-weight', '700');
    expect(text).toHaveAttribute('font-style', 'italic');
    expect(text?.getAttribute('style')).toContain('font-synthesis: style');
    expect(text).toHaveAttribute('letter-spacing', '2');
    expect(text).toHaveAttribute('xml:space', 'preserve');
    expect(text).toHaveStyle({ whiteSpace: 'pre' });
    expect(
      [...layer.querySelectorAll('tspan')].map((line) => [
        line.textContent,
        line.getAttribute('x'),
        line.getAttribute('y'),
      ]),
    ).toEqual([
      ['  A B', '210', '58'],
      ['C', '210', '82'],
    ]);
    expect(container.querySelector('foreignObject')).toBeNull();
    expect(measure).not.toHaveBeenCalled();
  });

  it.each([
    { valign: undefined, align: 'left', anchor: 'start', x: '10', y: ['30', '50'] },
    { valign: 'bottom', align: 'center', anchor: 'middle', x: '110', y: ['90', '110'] },
  ] as const)(
    'uses layout for uncomputed $align-aligned text',
    ({ valign, align, anchor, x, y }) => {
      const { document, text } = artwork();
      text.props = {
        ...text.props,
        text: 'alpha beta',
        lines: undefined,
        align,
        valign,
        line_height: 1,
      };
      const { container } = render(
        <DesignScene
          document={document}
          images={assets}
          fonts={emptyFonts}
          measure={(line) => line.length * 30}
        />,
      );
      const layer = byLayer(container, 'text');
      expect(layer.querySelector('text')).toHaveAttribute('text-anchor', anchor);
      expect(
        [...layer.querySelectorAll('tspan')].map((line) => [
          line.textContent,
          line.getAttribute('x'),
          line.getAttribute('y'),
        ]),
      ).toEqual([
        ['ALPHA', x, y[0]],
        ['BETA', x, y[1]],
      ]);
    },
  );

  it('scopes every definition and fragment reference to its scene for SSR and on the client', () => {
    const { document } = artwork();
    const scenes = (
      <>
        <DesignScene document={document} images={assets} fonts={emptyFonts} />
        <DesignScene document={document} images={assets} fonts={emptyFonts} />
      </>
    );
    const { container } = render(scenes);
    const staticHtml = new DOMParser().parseFromString(renderToStaticMarkup(scenes), 'text/html');

    for (const root of [container, staticHtml]) {
      const ids = [...root.querySelectorAll('defs [id]')].map((def) => def.id);
      expect(ids).toHaveLength(10);
      expect(new Set(ids).size).toBe(ids.length);
      for (const scene of root.querySelectorAll(':not(g) > svg[xmlns]')) {
        const sceneIds = new Set([...scene.querySelectorAll('defs [id]')].map((def) => def.id));
        const refs = [...scene.outerHTML.matchAll(/url\(#([^)]*)\)/gu)].map((match) => match[1]);
        expect(refs).toHaveLength(5);
        expect(refs.every((ref) => ref && sceneIds.has(ref))).toBe(true);
      }
    }
  });

  it('reports missing image and mask inputs and failed brand fonts', () => {
    const { document, text } = artwork();
    text.props = { ...text.props, font_asset_id: 'asset_brand' };
    const duplicate = { ...text, id: 'also-hidden', hidden: true };
    document.layers.push(duplicate);
    const resources = collectSceneResources(document);
    expect(resources.assetIds).toEqual(['asset_photo', 'asset_mask', 'asset_brand']);
    expect(resources.fonts).toEqual([
      { family: 'DM Sans', weight: 700, italic: true, assetId: 'asset_brand' },
      { family: 'DM Sans', weight: 700, italic: true },
    ]);
    const font = resources.fonts[0];
    if (!font) throw new Error('Missing brand requirement');
    const fonts: SceneFonts = new Map([
      [fontKey(font), { status: 'failed', font, error: 'Bad font' }],
    ]);
    const noImages = new Map();
    const { container, rerender } = render(
      <DesignScene document={document} images={noImages} fonts={fonts} />,
    );
    expect(byLayer(container, 'photo').querySelector('text')).toHaveTextContent('Missing image');
    expect(byLayer(container, 'text').querySelector('text')).toHaveTextContent('Missing font');
    expect(collectSceneIssues(document, noImages, fonts)).toEqual([
      { kind: 'missing-image', layerId: 'photo', assetId: 'asset_photo' },
      { kind: 'missing-mask', layerId: 'photo', assetId: 'asset_mask' },
      { kind: 'failed-font', layerId: 'text', font, error: 'Bad font' },
    ]);

    const photoOnly: SceneImages = new Map([...assets].filter(([id]) => id === 'asset_photo'));
    rerender(
      <DesignScene
        document={document}
        images={photoOnly}
        fonts={new Map([[fontKey(font), { status: 'loaded', font }]])}
      />,
    );
    expect(byLayer(container, 'photo').querySelector('text')).toHaveTextContent('Missing mask');
    expect(byLayer(container, 'text').querySelector('text')).toHaveAttribute(
      'font-family',
      '"elcode-brand-asset_brand"',
    );
  });
});
