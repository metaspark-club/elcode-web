type MeasureWidth = (text: string) => number;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function splitWord(word: string, maxWidth: number, measure: MeasureWidth) {
  const pieces: string[] = [];
  let piece = '';
  for (const { segment } of graphemes.segment(word)) {
    const next = piece + segment;
    if (piece && measure(next) > maxWidth) {
      pieces.push(piece);
      piece = segment;
    } else {
      piece = next;
    }
  }
  pieces.push(piece);
  return pieces;
}

function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  measure: MeasureWidth,
  breakLongWords: boolean,
) {
  const lines: string[] = [];
  let line = '';
  let spaces = '';
  let hasWord = false;

  for (const token of paragraph.match(/\s+|\S+/gu) ?? []) {
    if (/^\s/u.test(token)) {
      spaces = token;
      continue;
    }

    if (hasWord && measure(line + spaces + token) > maxWidth) {
      // The line break replaces one separator. Keep any additional spacing.
      lines.push(line + spaces.slice(1));
      line = '';
      spaces = '';
    }

    if (breakLongWords && measure(token) > maxWidth) {
      const pieces = splitWord(token, maxWidth, measure);
      for (const piece of pieces.slice(0, -1)) {
        lines.push(line + spaces + piece);
        line = '';
        spaces = '';
      }
      line += spaces + (pieces.at(-1) ?? '');
    } else {
      line += spaces + token;
    }
    spaces = '';
    hasWord = true;
  }

  lines.push(line + spaces);
  return lines;
}

export function wrapText(
  text: string,
  maxWidth: number,
  measure: MeasureWidth,
  { breakLongWords = true } = {},
): [string, ...string[]] {
  const [first = '', ...rest] = text
    .split(/\r\n?|\n|\u2028|\u2029/u)
    .flatMap((paragraph) => wrapParagraph(paragraph, maxWidth, measure, breakLongWords));
  return [first, ...rest];
}
