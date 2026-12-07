import { cssFontFamily, displayText } from './fontRequirement';
import type { MeasureText } from './textLayout';

type CanvasTextContext = Pick<CanvasRenderingContext2D, 'font' | 'measureText'> &
  Partial<Pick<CanvasRenderingContext2D, 'letterSpacing'>>;

export function createBrowserMeasurer(
  context: CanvasTextContext | null = typeof document === 'undefined'
    ? null
    : document.createElement('canvas').getContext('2d'),
): MeasureText {
  if (!context) throw new Error('Text layout requires a canvas context or an injected measurer');
  const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

  return (text, props) => {
    const content = displayText(text, props.text_case);
    const spacing = props.letter_spacing ?? 0;
    context.font = `${props.italic ? 'italic' : 'normal'} ${String(props.font_weight)} ${String(props.font_size)}px ${cssFontFamily(props)}`;

    if ('letterSpacing' in context) {
      context.letterSpacing = `${String(spacing)}px`;
      return context.measureText(content).width;
    }

    return (
      context.measureText(content).width + spacing * Array.from(graphemes.segment(content)).length
    );
  };
}
