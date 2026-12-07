// @vitest-environment node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { validate } from '@elcode-org/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import {
  createImageLayer,
  createShapeLayer,
  createTextLayer,
  type DesignLayerShape,
} from '../model';
import { testDocument } from '../testDocument';
import { DesignScene, type SceneImages } from './index';

const svgImage = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

const landscape = svgImage(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 740">
  <defs>
    <linearGradient id="sky" x2="0" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#3d5c6e"/><stop offset="1" stop-color="#f2b085"/>
    </linearGradient>
    <linearGradient id="sand" x2="0" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#c27550"/><stop offset="1" stop-color="#713b39"/>
    </linearGradient>
  </defs>
  <path fill="url(#sky)" d="M0 0h1200v740H0z"/>
  <circle cx="854" cy="264" r="104" fill="#ffd6a0"/>
  <path fill="#8d6765" d="M0 475 160 385 248 404 420 300 580 356 655 420 797 372 1010 491 1200 414V740H0Z"/>
  <path fill="#594851" d="M0 516 150 448 258 495 440 447 538 519 700 503 927 451 1084 456 1200 505V740H0Z"/>
  <path fill="url(#sand)" d="M0 555Q372 478 600 568t600-39v211H0Z"/>
  <path fill="#492d39" d="M0 700q320-200 600-47t600-42v129H0Z"/>
  <path d="M285 670q246-122 546-18m-432 60q190-56 361-7" fill="none" stroke="#ed9a66" opacity=".45" stroke-width="3"/>
</svg>`);

const mask = svgImage(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 620">
  <path d="M0 620V290a420 290 0 0 1 840 0v330z" fill="#000"/>
</svg>`);

it('writes a standalone SVG scene preview', async () => {
  const document = testDocument();
  const makeShape = (id: string, bbox: { x: number; y: number; w: number; h: number }) => ({
    ...createShapeLayer(document),
    id,
    bbox,
  });
  const background: DesignLayerShape = {
    ...makeShape('background', { x: 0, y: 0, w: 1080, h: 1350 }),
    role: 'background' as const,
    props: {
      fill: '#f1dfcb',
      opacity: 1,
      gradient: {
        angle: 112,
        stops: [
          { offset: 0, colour: '#fcf0da', opacity: 1 },
          { offset: 1, colour: '#e9c4a8', opacity: 1 },
        ],
      },
    },
  };
  const picture = {
    ...createImageLayer(document, 'asset_landscape'),
    id: 'landscape',
    bbox: { x: 120, y: 442, w: 840, h: 620 },
    props: {
      asset_id: 'asset_landscape',
      mask_asset_id: 'asset_arch',
      opacity: 1,
      fit: 'cover' as const,
      crop: { x: 0.1, y: 0.04, w: 0.8, h: 0.96 },
      radius: 26,
    },
    shadow: { dx: 0, dy: 22, blur: 42, colour: '#542c2a', opacity: 0.5 },
  };
  const seal = {
    ...makeShape('seal', { x: 808, y: 878, w: 178, h: 178 }),
    props: {
      kind: 'ellipse' as const,
      fill: '#fce5b9',
      opacity: 1,
      stroke: { colour: '#522f3f', width: 3 },
    },
  };
  const peak: DesignLayerShape = {
    ...makeShape('peak', { x: 853, y: 930, w: 88, h: 61 }),
    rotation: -9,
    props: {
      kind: 'polygon' as const,
      fill: '#522f3f',
      opacity: 1,
      points: [
        { x: 0, y: 1 },
        { x: 0.54, y: 0 },
        { x: 1, y: 1 },
      ],
    },
  };
  const rule = {
    ...makeShape('rule', { x: 120, y: 1120, w: 840, h: 1 }),
    props: {
      kind: 'line' as const,
      fill: '#682f3b',
      opacity: 0.5,
      stroke: { colour: '#682f3b', width: 2 },
    },
  };
  const heading = createTextLayer(document, 'Where the\ncanyon opens');
  heading.id = 'heading';
  heading.bbox = { x: 115, y: 145, w: 850, h: 242 };
  heading.props = {
    ...heading.props,
    lines: ['Where the', 'canyon opens'],
    align: 'center',
    font_family: 'Bricolage Grotesque',
    font_weight: 700,
    font_size: 115,
    colour: '#522f3f',
    line_height: 0.95,
    letter_spacing: -3,
  };
  const label = createTextLayer(document, 'FIELD NOTES  /  HIGH DESERT');
  label.id = 'label';
  label.bbox = { x: 120, y: 70, w: 840, h: 54 };
  label.props = {
    ...label.props,
    align: 'center',
    lines: [label.props.text],
    font_size: 25,
    colour: '#813d46',
    letter_spacing: 4,
  };
  const caption = createTextLayer(
    document,
    'Walk west as the light changes.\nThe last ridge holds the sun.',
  );
  caption.id = 'caption';
  caption.bbox = { x: 120, y: 1160, w: 840, h: 120 };
  caption.props = {
    ...caption.props,
    lines: ['Walk west as the light changes.', 'The last ridge holds the sun.'],
    align: 'center',
    font_size: 36,
    colour: '#522f3f',
    italic: true,
  };
  document.layers = [background, picture, heading, label, seal, peak, rule, caption];

  expect(validate('design-document', document)).toEqual({ valid: true });
  const images: SceneImages = new Map([
    ['asset_landscape', { url: landscape, width: 1200, height: 740 }],
    ['asset_arch', { url: mask, width: 840, height: 620 }],
  ]);
  const markup = renderToStaticMarkup(
    <DesignScene document={document} images={images} fonts={new Map()} />,
  );
  expect(markup).toContain('data:image/svg+xml,');

  const [display, body] = await Promise.all([
    readFile(new URL('../../../assets/fonts/bricolage-grotesque-3.ttf', import.meta.url), 'base64'),
    readFile(new URL('../../../assets/fonts/dm-sans-0.ttf', import.meta.url), 'base64'),
  ]);
  const preview = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Canvas scene sample</title><style>
@font-face{font-family:"Bricolage Grotesque";font-weight:700;src:url(data:font/ttf;base64,${display})}
@font-face{font-family:"DM Sans";font-weight:400;src:url(data:font/ttf;base64,${body})}
body{margin:0;background:#29242a;display:grid;justify-items:center;padding:24px}
body > svg{display:block;max-width:100%;height:auto}
</style></head><body>${markup}</body></html>`;

  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/scene-sample.html', preview, 'utf8');
});
