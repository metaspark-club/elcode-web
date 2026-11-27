import type { AnswerValue, StrategyField, StrategyQuestion } from '../../api/strategy';

export type Row = { id: string } & Record<string, unknown>;
export function newRow(): Row {
  return { id: crypto.randomUUID() };
}
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function isRow(value: unknown): value is Row {
  return isRecord(value) && typeof value.id === 'string';
}
export function hasValue(field: StrategyField, value: unknown): boolean {
  if (value === null || value === undefined) return false;
  switch (field.kind) {
    case 'text':
    case 'date':
      return typeof value === 'string' && value.trim() !== '';
    case 'choice':
    case 'number':
      return true;
    case 'reference':
      return field.multiple
        ? Array.isArray(value) &&
            value.some((item) => typeof item === 'string' && item.trim() !== '')
        : typeof value === 'string' && value.trim() !== '';
    case 'multi_choice':
    case 'text_list':
      return (
        Array.isArray(value) && value.some((item) => typeof item === 'string' && item.trim() !== '')
      );
    case 'group':
      return isRecord(value) && field.fields.some((child) => hasValue(child, value[child.key]));
    case 'list':
      return (
        Array.isArray(value) &&
        value.some(
          (row) => isRecord(row) && field.fields.some((child) => hasValue(child, row[child.key])),
        )
      );
    case 'fact':
      return typeof value === 'string' && value.trim() !== '';
    case 'asset':
      return typeof value === 'string' && value.trim() !== '';
  }
}
/** True when the field is, or contains, a fact field. */
export function hasFactField(field: StrategyField): boolean {
  if (field.kind === 'fact') return true;
  return (field.kind === 'list' || field.kind === 'group') && field.fields.some(hasFactField);
}
/** True when the field is, or contains, an asset field. */
export function hasAssetField(field: StrategyField): boolean {
  if (field.kind === 'asset') return true;
  return (field.kind === 'list' || field.kind === 'group') && field.fields.some(hasAssetField);
}
export function hasContent(question: StrategyQuestion, value: AnswerValue): boolean {
  return question.fields.some((field) => hasValue(field, value[field.key]));
}
export function initialValue(question: StrategyQuestion, saved: AnswerValue): AnswerValue {
  const value = structuredClone(saved);
  for (const field of question.fields) {
    const current = value[field.key];
    if (field.kind === 'choice' && value[field.key] === undefined && field.default !== null)
      value[field.key] = field.default;
    if (
      field.kind === 'list' &&
      (current === undefined || (Array.isArray(current) && current.length === 0))
    )
      value[field.key] = [newRow()];
  }
  return value;
}
function cleanFields(fields: StrategyField[], value: AnswerValue): AnswerValue {
  const result = { ...value };
  for (const field of fields) {
    const current = value[field.key];
    if (field.kind === 'text_list' && Array.isArray(current))
      result[field.key] = current.filter((item) => typeof item !== 'string' || item.trim() !== '');
    else if (field.kind === 'group' && isRecord(current))
      result[field.key] = cleanFields(field.fields, current);
    else if (field.kind === 'list' && Array.isArray(current))
      result[field.key] = current
        .filter(isRecord)
        .map((row) => cleanFields(field.fields, row))
        .filter((row) => field.fields.some((child) => hasValue(child, row[child.key])));
  }
  return result;
}
export function cleanValue(question: StrategyQuestion, value: AnswerValue): AnswerValue {
  return cleanFields(question.fields, value);
}
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, index) => valuesEqual(item, b[index]));
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && valuesEqual(a[key], b[key]))
    );
  }
  return false;
}
export function hexError(question: StrategyQuestion, value: AnswerValue): string | null {
  const invalid = (fields: StrategyField[], object: AnswerValue): boolean =>
    fields.some((field) => {
      const current = object[field.key];
      if (field.kind === 'text' && field.format === 'hex_colour')
        return (
          typeof current === 'string' && current.trim() !== '' && !/^#[0-9A-Fa-f]{6}$/.test(current)
        );
      if (field.kind === 'group' && isRecord(current)) return invalid(field.fields, current);
      if (field.kind === 'list' && Array.isArray(current))
        return current.some((row) => isRecord(row) && invalid(field.fields, row));
      return false;
    });
  return invalid(question.fields, value) ? 'Use a hex colour like #1A2B3C.' : null;
}
export function rowLabel(
  listField: StrategyField & { kind: 'list' },
  row: Row,
  index: number,
): string {
  const first = listField.fields.find((field) => field.kind === 'text');
  const value = first ? row[first.key] : undefined;
  return typeof value === 'string' && value.trim()
    ? value.trim()
    : `${listField.label} ${String(index + 1)}`;
}
