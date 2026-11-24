import { useRef, type JSX } from 'react';
import type { StrategyField } from '../../api/strategy';
import { Button, IconButton } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { isRecord, isRow, newRow } from './answerValue';
import styles from './FieldControl.module.css';

export interface FieldContext {
  questionId: string;
  /** Saved rows of the target list, in row order. */
  referenceOptions(target: {
    question_id: string;
    field_key: string;
  }): { id: string; label: string }[];
}
export function FieldControl({
  field,
  value,
  onChange,
  idPrefix,
  context,
}: {
  field: StrategyField;
  value: unknown;
  onChange: (next: unknown) => void;
  idPrefix: string;
  context: FieldContext;
}): JSX.Element {
  const container = useRef<HTMLDivElement>(null);
  const id = `${idPrefix}-${field.key}`.replace(/[^A-Za-z0-9_-]/g, '-');
  const label = (
    <>
      {field.label}
      {field.required ? <span className={styles.required}>Required</span> : null}
    </>
  );
  const text = typeof value === 'string' ? value : '';
  const strings = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
  const rows = Array.isArray(value) ? value.filter(isRow) : [];
  const object = isRecord(value) ? value : {};
  function focusAfterChange(last: boolean) {
    requestAnimationFrame(() => {
      const inputs = container.current?.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >('input, textarea, select');
      (last ? inputs?.[inputs.length - 1] : inputs?.[0])?.focus();
    });
  }
  function children(
    fields: StrategyField[],
    current: Record<string, unknown>,
    prefix: string,
    change: (next: Record<string, unknown>) => void,
  ) {
    return fields.map((child) => (
      <FieldControl
        key={child.key}
        field={child}
        value={current[child.key]}
        idPrefix={prefix}
        context={context}
        onChange={(next) => {
          change({ ...current, [child.key]: next });
        }}
      />
    ));
  }
  let control: JSX.Element;
  switch (field.kind) {
    case 'text': {
      const invalid =
        field.format === 'hex_colour' && text.trim() !== '' && !/^#[0-9A-Fa-f]{6}$/.test(text);
      control = (
        <>
          <label htmlFor={id}>{label}</label>
          {field.multiline ? (
            <>
              <textarea
                id={id}
                rows={4}
                maxLength={field.max_length}
                value={text}
                onChange={(event) => {
                  onChange(event.target.value);
                }}
                aria-describedby={`${id}-count`}
              />
              <span id={`${id}-count`} className={styles.hint}>
                {text.length} / {field.max_length}
              </span>
            </>
          ) : (
            <div className={styles.colour}>
              <input
                id={id}
                maxLength={field.max_length}
                value={text}
                placeholder={field.format === 'hex_colour' ? '#1A2B3C' : undefined}
                spellCheck={field.format === 'hex_colour' ? false : undefined}
                aria-invalid={invalid || undefined}
                onChange={(event) => {
                  onChange(event.target.value);
                }}
              />
              {field.format === 'hex_colour' ? (
                <span
                  aria-hidden="true"
                  className={styles.swatch}
                  style={{ backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(text) ? text : undefined }}
                />
              ) : null}
            </div>
          )}
        </>
      );
      break;
    }
    case 'choice':
      control = (
        <>
          <label htmlFor={id}>{label}</label>
          <select
            id={id}
            value={text}
            onChange={(event) => {
              onChange(event.target.value || null);
            }}
          >
            <option value="">Not decided yet</option>
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </>
      );
      break;
    case 'multi_choice':
      control = (
        <fieldset id={id}>
          <legend>{label}</legend>
          {field.options.map((option) => (
            <label key={option.value} className={styles.checkbox}>
              <input
                id={`${id}-${option.value}`.replace(/[^A-Za-z0-9_-]/g, '-')}
                type="checkbox"
                checked={strings.includes(option.value)}
                onChange={(event) => {
                  onChange(
                    field.options
                      .filter((candidate) =>
                        candidate.value === option.value
                          ? event.target.checked
                          : strings.includes(candidate.value),
                      )
                      .map((candidate) => candidate.value),
                  );
                }}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      );
      break;
    case 'number': {
      const number = typeof value === 'number' ? value : null;
      const dial = field.integer && field.min === 0 && field.max === 100;
      control = (
        <>
          <label htmlFor={id}>{label}</label>
          <input
            id={id}
            type={dial ? 'range' : 'number'}
            min={field.min ?? undefined}
            max={field.max ?? undefined}
            step={field.integer ? 1 : 'any'}
            value={number ?? (dial ? 50 : '')}
            aria-valuetext={dial ? (number === null ? 'Not set' : String(number)) : undefined}
            onChange={(event) => {
              onChange(event.target.value === '' ? null : Number(event.target.value));
            }}
            onPointerUp={(event) => {
              // An unset dial already shows 50, so choosing 50 fires no change event.
              if (dial && number === null) onChange(Number(event.currentTarget.value));
            }}
          />
          {dial ? <output htmlFor={id}>{number === null ? 'Not set' : number}</output> : null}
        </>
      );
      break;
    }
    case 'date':
      control = (
        <>
          <label htmlFor={id}>{label}</label>
          <input
            id={id}
            type="date"
            value={text}
            onChange={(event) => {
              onChange(event.target.value || null);
            }}
          />
        </>
      );
      break;
    case 'text_list': {
      const items = strings.length ? strings : [''];
      control = (
        <fieldset id={id}>
          <legend>{label}</legend>
          {items.map((item, index) => (
            <div key={index} className={styles.item}>
              <label className={styles.itemLabel} htmlFor={`${id}-${String(index)}`}>
                {field.label} {index + 1}
              </label>
              <input
                id={`${id}-${String(index)}`}
                value={item}
                maxLength={field.item_max_length}
                onChange={(event) => {
                  onChange(items.map((current, i) => (i === index ? event.target.value : current)));
                }}
              />
              <IconButton
                label={`Remove ${field.label} ${String(index + 1)}`}
                icon={<Icon name="close" />}
                onClick={() => {
                  onChange(items.filter((_, i) => i !== index));
                  focusAfterChange(false);
                }}
              />
            </div>
          ))}
          <Button
            aria-label={`Add to ${field.label}`}
            icon={<Icon name="plus" />}
            disabled={items.length >= field.max_items}
            onClick={() => {
              onChange([...items, '']);
              focusAfterChange(true);
            }}
          >
            Add
          </Button>
          <p className={styles.hint}>
            {field.min_items > 1 ? `At least ${String(field.min_items)}. ` : ''}Up to{' '}
            {field.max_items}.
          </p>
        </fieldset>
      );
      break;
    }
    case 'list':
      control = (
        <fieldset id={id}>
          <legend>{label}</legend>
          {rows.map((row, index) => (
            <fieldset className={styles.row} key={row.id}>
              <legend>
                {field.label} {index + 1}
              </legend>
              <div className={styles.children}>
                {children(field.fields, row, `${idPrefix}-${row.id}`, (next) => {
                  onChange(
                    rows.map((current) =>
                      current.id === row.id ? { ...next, id: row.id } : current,
                    ),
                  );
                })}
              </div>
              <IconButton
                label={`Remove ${field.label} ${String(index + 1)}`}
                icon={<Icon name="close" />}
                onClick={() => {
                  onChange(rows.filter((current) => current.id !== row.id));
                  focusAfterChange(false);
                }}
              />
            </fieldset>
          ))}
          <Button
            aria-label={`Add to ${field.label}`}
            icon={<Icon name="plus" />}
            disabled={rows.length >= field.max_items}
            onClick={() => {
              onChange([...rows, newRow()]);
              focusAfterChange(true);
            }}
          >
            Add
          </Button>
          <p className={styles.hint}>
            {field.min_items > 1 ? `At least ${String(field.min_items)} complete. ` : ''}Up to{' '}
            {field.max_items}.
          </p>
        </fieldset>
      );
      break;
    case 'group':
      control = (
        <fieldset id={id}>
          <legend>{label}</legend>
          <div className={styles.children}>
            {children(field.fields, object, idPrefix, onChange)}
          </div>
        </fieldset>
      );
      break;
    case 'reference': {
      const options = context.referenceOptions(field.target);
      if (!options.length)
        control = (
          <>
            <span>{label}</span>
            <p className={styles.hint}>Add entries to question {field.target.question_id} first.</p>
          </>
        );
      else if (field.multiple)
        control = (
          <fieldset id={id}>
            <legend>{label}</legend>
            {options.map((option) => (
              <label key={option.id} className={styles.checkbox}>
                <input
                  id={`${id}-${option.id}`.replace(/[^A-Za-z0-9_-]/g, '-')}
                  type="checkbox"
                  checked={strings.includes(option.id)}
                  onChange={(event) => {
                    onChange(
                      event.target.checked
                        ? [...strings, option.id]
                        : strings.filter((selected) => selected !== option.id),
                    );
                  }}
                />
                {option.label}
              </label>
            ))}
          </fieldset>
        );
      else
        control = (
          <>
            <label htmlFor={id}>{label}</label>
            <select
              id={id}
              value={text}
              onChange={(event) => {
                onChange(event.target.value || null);
              }}
            >
              <option value="">Not chosen</option>
              {text && !options.some((option) => option.id === text) ? (
                <option value={text}>Removed entry</option>
              ) : null}
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </>
        );
      break;
    }
    case 'fact':
      control = (
        <>
          <span>{label}</span>
          <p className={styles.hint}>
            Proof links to a confirmed fact. Facts arrive in a later release, so use Decide later
            for now.
          </p>
        </>
      );
      break;
    case 'asset':
      control = (
        <>
          <span>{label}</span>
          <p className={styles.hint}>
            Files come from the asset library in a later release, so use Decide later for now.
          </p>
        </>
      );
      break;
  }
  return (
    <div ref={container} className={styles.field}>
      {control}
    </div>
  );
}
