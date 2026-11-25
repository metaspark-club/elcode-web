import type { StrategyAnswer, StrategyCatalog } from '../../api/strategy';
import { isRow, rowLabel } from './answerValue';

export function referenceOptions(
  catalog: StrategyCatalog | undefined,
  answer: StrategyAnswer | undefined,
  target: { question_id: string; field_key: string },
) {
  const question = catalog?.sections
    .flatMap((section) => section.questions)
    .find(({ id }) => id === target.question_id);
  const field = question?.fields.find(({ key }) => key === target.field_key);
  const value = answer?.value[target.field_key];
  return field?.kind === 'list' && Array.isArray(value)
    ? value.filter(isRow).map((row, index) => ({ id: row.id, label: rowLabel(field, row, index) }))
    : [];
}
