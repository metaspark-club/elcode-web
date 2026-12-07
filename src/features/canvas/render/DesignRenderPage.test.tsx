import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appRoutes } from '../../../app/router';
import { createImageLayer, createShapeLayer, createTextLayer } from '../model';
import { testDocument } from '../testDocument';

function posterDocument() {
  const design = testDocument();
  design.layers = [{ ...createShapeLayer(design), role: 'background' }];
  return design;
}

function openRenderPage(input?: unknown) {
  window.__ELCODE_RENDER__ = input;
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/render/design'] });
  return render(<RouterProvider router={router} />);
}

const decode = vi.fn<() => Promise<void>>();
const loadFont = vi.fn<() => Promise<void>>();
const registerFont = vi.fn();
const frames = new Map<number, FrameRequestCallback>();

function paintFrame() {
  const callbacks = Array.from(frames.values());
  frames.clear();
  act(() => {
    for (const callback of callbacks) callback(0);
  });
}

beforeEach(() => {
  decode.mockResolvedValue(undefined);
  loadFont.mockResolvedValue(undefined);
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 160;
      naturalHeight = 90;
      decode = decode;
    },
  );
  vi.stubGlobal(
    'FontFace',
    class {
      async load() {
        await loadFont();
        return this;
      }
    },
  );
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { add: registerFont, ready: Promise.resolve() },
  });
  let frameId = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});

afterEach(() => {
  delete window.__ELCODE_RENDER__;
  Reflect.deleteProperty(document, 'fonts');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  decode.mockReset();
  loadFont.mockReset();
  registerFont.mockClear();
  frames.clear();
});

it('decodes assets, lays out text after fonts are ready, and waits two frames after SVG image load', async () => {
  const design = posterDocument();
  const image = createImageLayer(design, 'asset_photo');
  const storedText = createTextLayer(design, 'Keep these breaks');
  storedText.props.lines = ['Keep', 'these breaks'];
  const unlaidText = createTextLayer(design, 'Wrap this text');
  unlaidText.id = 'wrap_text';
  unlaidText.bbox.w = 55;
  design.layers.push(image, storedText, unlaidText);

  const measureText = vi.fn((text: string) => ({ width: text.length * 10 }));
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    font: '',
    measureText,
  } as unknown as CanvasRenderingContext2D);
  let finishFonts = () => {};
  Object.defineProperty(document.fonts, 'ready', {
    value: new Promise<void>((resolve) => {
      finishFonts = resolve;
    }),
  });

  const { container } = openRenderPage({
    document: design,
    images: { asset_photo: { url: '/photo.png' } },
    fonts: {},
  });
  await waitFor(() => {
    expect(registerFont).toHaveBeenCalledTimes(1);
  });
  expect(decode).toHaveBeenCalledOnce();
  expect(getContext).not.toHaveBeenCalled();
  expect(container.querySelector('svg')).toBeNull();
  expect(document.body.dataset.renderState).toBeUndefined();

  finishFonts();
  const artwork = await waitFor(() => {
    const artwork = container.querySelector('svg image');
    if (!artwork) throw new Error('Waiting for the poster image');
    return artwork;
  });
  expect(container.querySelector('svg')).toHaveAttribute('width', '1080');
  expect(container.querySelector('svg')).toHaveAttribute('height', '1350');
  expect(artwork).toHaveAttribute('width', '160');
  expect(artwork).toHaveAttribute('height', '90');
  expect([...container.querySelectorAll('tspan')].map(({ textContent }) => textContent)).toEqual([
    'Keep',
    'these breaks',
    'Wrap',
    'this',
    'text',
  ]);
  expect(measureText).not.toHaveBeenCalledWith('Keep');

  paintFrame();
  expect(document.body.dataset.renderState).toBeUndefined();
  await act(async () => {
    fireEvent.load(artwork);
    await Promise.resolve();
  });
  paintFrame();
  expect(document.body.dataset.renderState).toBeUndefined();
  paintFrame();
  expect(document.body).toHaveAttribute('data-render-state', 'ready');
  expect(document.body).not.toHaveAttribute('data-render-error');
});

it('publishes ready after painting a shape-only design', async () => {
  const { container } = openRenderPage({ document: posterDocument(), images: {}, fonts: {} });
  await waitFor(() => expect(container.querySelector('svg')).toBeInTheDocument());
  paintFrame();
  expect(document.body.dataset.renderState).toBeUndefined();
  paintFrame();
  expect(document.body).toHaveAttribute('data-render-state', 'ready');
});

it.each([
  [undefined, 'Missing render input'],
  [{ document: {}, images: {}, fonts: {} }, 'Invalid design document'],
  [{ document: posterDocument(), images: [], fonts: {} }, 'Invalid render input'],
  [
    {
      document: posterDocument(),
      images: { asset_photo: { url: '/image.png', height: -1 } },
      fonts: {},
    },
    'Invalid image input',
  ],
])('fails with a short reason for missing or invalid input', async (input, error) => {
  const { container } = openRenderPage(input);
  await waitFor(() => expect(document.body).toHaveAttribute('data-render-state', 'failed'));
  expect(document.body).toHaveAttribute('data-render-error', error);
  expect(container.querySelector('svg')).toBeNull();
});

it.each([
  [{}, 'Missing image asset'],
  [{ asset_photo: { url: '/image.png' } }, 'Missing image asset'],
  [
    { asset_photo: { url: '/image.png' }, asset_mask: { url: '/secret-mask.png' } },
    'Could not decode an image',
  ],
])(
  'fails before mounting a scene with a missing or broken image or mask',
  async (images, error) => {
    const design = posterDocument();
    const image = createImageLayer(design, 'asset_photo');
    image.props.mask_asset_id = 'asset_mask';
    design.layers.push(image);
    decode.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('/secret-mask.png'));

    const { container } = openRenderPage({ document: design, images, fonts: {} });
    await waitFor(() => expect(document.body).toHaveAttribute('data-render-state', 'failed'));
    expect(document.body).toHaveAttribute('data-render-error', error);
    expect(container.querySelector('svg')).toBeNull();
  },
);

it.each([
  [{}, 'Missing font asset'],
  [{ asset_font: '/secret-font.ttf' }, 'Could not load a font'],
])('fails before mounting a scene with a missing or broken brand font', async (fonts, error) => {
  const design = posterDocument();
  const text = createTextLayer(design);
  text.props.font_asset_id = 'asset_font';
  text.props.lines = [text.props.text];
  design.layers.push(text);
  loadFont.mockRejectedValue(new Error('/secret-font.ttf'));

  const { container } = openRenderPage({ document: design, images: {}, fonts });
  await waitFor(() => expect(document.body).toHaveAttribute('data-render-state', 'failed'));
  expect(document.body).toHaveAttribute('data-render-error', error);
  expect(container.querySelector('svg')).toBeNull();
});

it('fails if the SVG cannot load a previously decoded image', async () => {
  const design = posterDocument();
  design.layers.push(createImageLayer(design, 'asset_photo'));
  const { container } = openRenderPage({
    document: design,
    images: { asset_photo: { url: '/image.png' } },
    fonts: {},
  });
  const artwork = await waitFor(() => {
    const artwork = container.querySelector('svg image');
    if (!artwork) throw new Error('Waiting for the poster image');
    return artwork;
  });
  await act(async () => {
    fireEvent.error(artwork);
    await Promise.resolve();
  });
  paintFrame();
  paintFrame();
  expect(document.body).toHaveAttribute('data-render-state', 'failed');
  expect(document.body).toHaveAttribute('data-render-error', 'Could not paint an image');
  expect(artwork).not.toBeVisible();
});
