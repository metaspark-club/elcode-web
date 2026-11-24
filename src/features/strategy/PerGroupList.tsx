import type { AnswerValue, StrategyQuestion } from '../../api/strategy';
import { IconButton } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { hasValue, isRow, newRow, type Row } from './answerValue';
import { FieldControl, type FieldContext } from './FieldControl';
import styles from './FieldControl.module.css';

export function PerGroupList({
  question,
  value,
  onChange,
  idPrefix,
  context,
}: {
  question: StrategyQuestion;
  value: AnswerValue;
  onChange: (next: AnswerValue) => void;
  idPrefix: string;
  context: FieldContext;
}) {
  const lists = question.fields.filter(
    (field) =>
      field.kind === 'list' &&
      field.fields.some((child) => child.kind === 'reference' && !child.multiple),
  );
  const list = lists[0];
  const groupKey =
    list?.kind === 'list'
      ? list.fields.find((field) => field.kind === 'reference' && !field.multiple)
      : undefined;
  if (lists.length !== 1 || list?.kind !== 'list' || groupKey?.kind !== 'reference') {
    if (import.meta.env.DEV)
      throw new Error(`Question ${question.id} needs exactly one audience-group list`);
    return null;
  }
  const groups = context.referenceOptions(groupKey.target);
  const current = value[list.key];
  const rows = Array.isArray(current)
    ? current
        .filter(isRow)
        .filter((row) => list.fields.some((field) => hasValue(field, row[field.key])))
    : [];
  const orphans = rows.filter((row) => !groups.some((group) => row[groupKey.key] === group.id));
  const ordered = (next: Row[]) => [
    ...groups.flatMap((group) => next.filter((row) => row[groupKey.key] === group.id)),
    ...next.filter((row) => !groups.some((group) => row[groupKey.key] === group.id)),
  ];
  const change = (row: Row, fieldKey: string, next: unknown) => {
    const updated = { ...row, [fieldKey]: next };
    onChange({
      ...value,
      [list.key]: ordered(
        rows.some((current) => current.id === row.id)
          ? rows.map((current) => (current.id === row.id ? updated : current))
          : [...rows, updated],
      ),
    });
  };
  return (
    <div className={styles.field}>
      {question.fields
        .filter((field) => field.key !== list.key)
        .map((field) => (
          <FieldControl
            key={field.key}
            field={field}
            value={value[field.key]}
            onChange={(next) => {
              onChange({ ...value, [field.key]: next });
            }}
            idPrefix={idPrefix}
            context={context}
          />
        ))}
      {groups.length ? (
        groups.map((group) => {
          const existing = rows.find((row) => row[groupKey.key] === group.id);
          return (
            <fieldset key={group.id} className={styles.row} aria-label={`For ${group.label}`}>
              <legend>For {group.label}</legend>
              <div className={styles.children}>
                {list.fields
                  .filter((field) => field.key !== groupKey.key)
                  .map((field) => (
                    <FieldControl
                      key={field.key}
                      field={field}
                      value={existing?.[field.key]}
                      idPrefix={`${idPrefix}-${group.id}`}
                      context={context}
                      onChange={(next) => {
                        change(
                          existing ?? { ...newRow(), [groupKey.key]: group.id },
                          field.key,
                          next,
                        );
                      }}
                    />
                  ))}
              </div>
            </fieldset>
          );
        })
      ) : (
        <p className={styles.hint}>
          Add your audience groups in question {groupKey.target.question_id} first.
        </p>
      )}
      {orphans.map((row) => (
        <fieldset key={row.id} className={styles.row}>
          <legend>Removed group</legend>
          <div className={styles.children}>
            {list.fields
              .filter((field) => field.key !== groupKey.key)
              .map((field) => (
                <FieldControl
                  key={field.key}
                  field={field}
                  value={row[field.key]}
                  idPrefix={`${idPrefix}-${row.id}`}
                  context={context}
                  onChange={(next) => {
                    change(row, field.key, next);
                  }}
                />
              ))}
          </div>
          <IconButton
            label="Remove this group's answer"
            icon={<Icon name="close" />}
            onClick={() => {
              onChange({
                ...value,
                [list.key]: ordered(rows.filter((current) => current.id !== row.id)),
              });
            }}
          />
        </fieldset>
      ))}
    </div>
  );
}
