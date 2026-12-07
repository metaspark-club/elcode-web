import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createShapeLayer, createTextLayer, type DesignDocument } from '../model';
import { DesignScene } from '../render/DesignScene';
import { testDocument } from '../testDocument';
import { sampleScene } from './sampleScene';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([true, false])(
  'reads the SVG behind text separately from coverage (readable=%s)',
  async (readable) => {
    const base = testDocument();
    const box = { x: 100, y: 100, w: 12, h: 12 };
    const background = {
      ...createShapeLayer(base),
      id: 'back',
      role: 'background' as const,
      bbox: box,
    };
    const text = { ...createTextLayer(base, 'A'), id: 'copy', bbox: box };
    const overlay = { ...createShapeLayer(base), id: 'front', bbox: box };
    const document: DesignDocument = { ...base, layers: [background, text, overlay] };
    const { container } = render(
      <DesignScene document={document} fonts={new Map()} images={new Map()} measure={() => 9} />,
    );
    const svg = container.querySelector('svg');
    if (!svg) throw new Error('Scene did not render');

    const blobs = new Map<string, Blob>();
    const serialized: string[] = [];
    class RasterImage {
      src = '';
      artwork = '';
      async decode() {
        const blob = blobs.get(this.src);
        if (!blob) throw new Error('Missing SVG blob');
        const reader = new FileReader();
        this.artwork = await new Promise<string>((resolve, reject) => {
          reader.onload = () => {
            if (typeof reader.result === 'string') resolve(reader.result);
            else reject(new Error('Missing serialized artwork'));
          };
          reader.readAsText(blob);
        });
        serialized.push(this.artwork);
      }
    }
    vi.stubGlobal('Image', RasterImage);
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL(blob: Blob) {
          const id = `blob:${String(blobs.size)}`;
          blobs.set(id, blob);
          return id;
        }
        static override revokeObjectURL() {
          /* The strings are inspected after sampling. */
        }
      },
    );
    let drawn = '';
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: (image: RasterImage) => {
        drawn = image.artwork;
      },
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        if (!readable && drawn.includes('data-layer-id="back"'))
          throw new DOMException('Tainted canvas');
        const data = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < data.length; i += 4) data.set([12, 34, 56, 255], i);
        return { data };
      },
    } as unknown as CanvasRenderingContext2D);

    const result = await sampleScene(
      svg,
      document,
      new Map(),
      new Map(),
      new AbortController().signal,
    );
    expect(result.get('copy')).toEqual({
      background: readable ? new Set([0x0c2238]) : undefined,
      covered: true,
    });
    expect(serialized).toHaveLength(3);
    expect(serialized.every((source) => source.includes('viewBox="100 100 12 12"'))).toBe(true);
    expect(serialized.find((source) => source.includes('data-layer-id="back"'))).not.toMatch(
      /data-layer-id="(?:front|copy)"/u,
    );
  },
);
