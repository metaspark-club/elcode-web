import type { DesignBbox, DesignDocument, DesignTextProps } from '../model';
import { wrapText } from './wrapText';

export type MeasureText = (text: string, font: DesignTextProps) => number;

type TextLayout = { lines: NonNullable<DesignTextProps['lines']>; font_size: number };
type TextBox = Pick<DesignBbox, 'w' | 'h'>;

export function textLineHeight(props: DesignTextProps) {
  return props.font_size * (props.line_height ?? 1.2);
}

export function textFits(
  props: DesignTextProps,
  layout: TextLayout,
  box: TextBox,
  measure: MeasureText,
  maxLines = Infinity,
) {
  const font = { ...props, font_size: layout.font_size };
  return (
    layout.lines.length <= maxLines &&
    layout.lines.length * textLineHeight(font) <= box.h &&
    layout.lines.every((line) => measure(line, font) <= box.w)
  );
}

export function fitText(
  props: DesignTextProps,
  box: TextBox,
  measure: MeasureText,
  { breakLongWords = true, minSize = 8, maxLines = Infinity } = {},
): TextLayout {
  const atSize = (size: number) => {
    const font = { ...props, font_size: size };
    const width = (line: string) => measure(line, font);
    const layout = {
      lines: wrapText(props.text, box.w, width, { breakLongWords }),
      font_size: size,
    };
    return { ...layout, fits: textFits(props, layout, box, measure, maxLines) };
  };

  const current = atSize(props.font_size);
  if (current.fits || props.font_size <= minSize)
    return { lines: current.lines, font_size: current.font_size };

  let best = atSize(minSize);
  // Search to a hundredth of a canvas pixel when the original size overflows.
  let low = Math.floor(minSize * 100) + 1;
  let high = Math.min(
    Math.ceil(props.font_size * 100) - 1,
    Math.floor((box.h * 100) / (props.line_height ?? 1.2)),
  );
  while (low <= high) {
    const guess = Math.floor((low + high) / 2);
    const candidate = atSize(guess / 100);
    if (candidate.fits) {
      best = candidate;
      low = guess + 1;
    } else {
      high = guess - 1;
    }
  }
  return { lines: best.lines, font_size: best.font_size };
}

export function layoutText(props: DesignTextProps, box: TextBox, measure: MeasureText): TextLayout {
  if (props.lines) return { lines: props.lines, font_size: props.font_size };
  // The document contract compares words across lines, so persisted breaks cannot split a word.
  const options = { breakLongWords: false };
  if (props.autofit) return fitText(props, box, measure, options);
  return {
    lines: wrapText(props.text, box.w, (line) => measure(line, props), options),
    font_size: props.font_size,
  };
}

export function layoutDocument(document: DesignDocument, measure: MeasureText): DesignDocument {
  let layers: DesignDocument['layers'] | undefined;
  for (const [index, layer] of document.layers.entries()) {
    if (layer.type !== 'text' || layer.props.lines) continue;
    layers ??= [...document.layers];
    layers[index] = {
      ...layer,
      props: { ...layer.props, ...layoutText(layer.props, layer.bbox, measure) },
    };
  }
  return layers ? { ...document, layers } : document;
}
