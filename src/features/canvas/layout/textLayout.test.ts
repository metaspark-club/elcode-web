import { validate } from '@elcode-org/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createTextLayer } from '../model';
import { testDocument } from '../testDocument';
import {
  createBrowserMeasurer,
  fitText,
  layoutDocument,
  wrapText,
  type MeasureText,
} from './index';

const width = (content: string) => content.length;
const measure: MeasureText = (content, font) => content.length * font.font_size;
const textProps = createTextLayer(testDocument()).props;

describe('wrapText', () => {
  it.each([
    { text: '', max: 7, lines: [''] },
    { text: 'alpha beta', max: 5, lines: ['alpha', 'beta'] },
    { text: 'alpha beta', max: 10, lines: ['alpha beta'] },
    { text: '  a  b  ', max: 8, lines: ['  a  b  '] },
    { text: 'ab   cd', max: 4, lines: ['ab  ', 'cd'] },
    { text: 'one\r\n\r\ntwo\rthree\n', max: 9, lines: ['one', '', 'two', 'three', ''] },
    { text: 'abcdef hi there', max: 4, lines: ['abcd', 'ef', 'hi', 'ther', 'e'] },
    { text: 'a👩‍🎨b', max: 2, lines: ['a', '👩‍🎨', 'b'] },
  ])('wraps $text at width $max', ({ text, max, lines }) => {
    expect(wrapText(text, max, width)).toEqual(lines);
  });
});

describe('fitText', () => {
  it.each([
    { text: 'word', w: 120, h: 30, font_size: 24, limit: 24, lines: ['word'] },
    { text: 'hi', w: 24, h: 24, font_size: 24, limit: 12, lines: ['hi'] },
    { text: 'hi', w: 25, h: 24, font_size: 24, limit: 12.5, lines: ['hi'] },
    { text: 'abcdef', w: 30, h: 24, font_size: 20, limit: 10, lines: ['abc', 'def'] },
    { text: 'first\nlast', w: 200, h: 2, font_size: 24, limit: 8, lines: ['first', 'last'] },
    { text: 'x', w: 10, h: 2, font_size: 6, limit: 6, lines: ['x'] },
  ])('fits $text from $font_size to $limit', ({ text, w, h, font_size, limit, lines }) => {
    expect(fitText({ ...textProps, text, font_size }, { w, h }, measure)).toEqual({
      lines,
      font_size: limit,
    });
  });

  it('uses the configured line-height multiplier and counts explicit blank lines', () => {
    expect(
      fitText({ ...textProps, text: 'a\n\nb', line_height: 2 }, { w: 50, h: 72 }, measure),
    ).toEqual({ font_size: 12, lines: ['a', '', 'b'] });
  });
});

describe('layoutDocument', () => {
  it.each([
    {
      text: 'case  Sensitive\n\nLast',
      autofit: false,
      lines: ['case ', 'Sensitive', '', 'Last'],
      size: 24,
    },
    { text: 'one two', autofit: true, lines: ['one', 'two'], size: 12.5 },
    { text: 'a verylongword', autofit: true, lines: ['a', 'verylongword'], size: 8 },
  ])('stores contract-safe lines for $text', ({ text, autofit, lines, size }) => {
    const document = testDocument();
    const layer = createTextLayer(document, text);
    layer.bbox = { x: 0, y: 0, w: 72, h: 30 };
    layer.props = { ...layer.props, font_size: 24, text_case: 'upper', autofit };
    document.layers = [document.layers[0], layer];
    const result = layoutDocument(document, measure);
    expect(validate('design-document', result)).toEqual({ valid: true });
    expect(result.layers[0]).toBe(document.layers[0]);
    expect(result.layers[1]?.props).toEqual({ ...layer.props, lines, font_size: size });
    expect(lines.join(' ').match(/\S+/gu)).toEqual(text.match(/\S+/gu));
    expect(layer.props.lines).toBeUndefined();
    expect(layoutDocument(result, measure)).toBe(result);
  });

  it('returns the original document when lines are already stored', () => {
    const document = testDocument();
    const layer = createTextLayer(document, 'one two');
    layer.props = { ...layer.props, lines: ['one two'], autofit: true };
    document.layers = [document.layers[0], layer];
    const unused = vi.fn(measure);
    expect(layoutDocument(document, unused)).toBe(document);
    expect(unused).not.toHaveBeenCalled();
  });
});

describe('createBrowserMeasurer', () => {
  it('uses the canvas font, transformed string and native letter spacing', () => {
    const context = {
      font: '',
      letterSpacing: '',
      measureText: vi.fn(() => ({ width: 48 }) as TextMetrics),
    };
    expect(
      createBrowserMeasurer(context)('a ß', {
        ...textProps,
        font_size: 20,
        font_weight: 600,
        italic: true,
        text_case: 'upper',
        letter_spacing: -0.5,
        font_asset_id: 'asset_brand',
      }),
    ).toBe(48);
    expect(context.font).toBe('italic 600 20px "elcode-brand-asset_brand"');
    expect(context.letterSpacing).toBe('-0.5px');
    expect(context.measureText).toHaveBeenCalledWith('A SS');
    createBrowserMeasurer(context)('a', textProps);
    expect(context.letterSpacing).toBe('0px');
  });

  it('counts grapheme spacing when the canvas API lacks letterSpacing', () => {
    const context = { font: '', measureText: () => ({ width: 20 }) as TextMetrics };
    expect(createBrowserMeasurer(context)('é 👩‍🎨', { ...textProps, letter_spacing: 2 })).toBe(26);
  });
});
