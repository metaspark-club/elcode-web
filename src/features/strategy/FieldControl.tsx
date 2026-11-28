import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { todayIn } from '../settings/settings';
import { useRef, type JSX } from 'react';
import { Link } from 'react-router';
import type { Fact } from '../../api/facts';
import type { StrategyField } from '../../api/strategy';
import { Button, IconButton } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { isRecord, isRow, newRow } from './answerValue';
import { factChoices, factNote, fillFromFact } from './factChoices';
import { AssetPicker, type AssetContext } from './AssetPicker';
import styles from './FieldControl.module.css';

export interface FieldContext {
  assets?: AssetContext;
  questionId: string;
  /** Saved rows of the target list, in row order. */
  referenceOptions(target: {
    question_id: string;
    field_key: string;
  }): { id: string; label: string }[];
  /** The brand's facts for fact fields. Absent where facts can't be picked. */
  facts?: {
    data: readonly Fact[] | undefined;
    error: string | null;
    retry: () => void;
    /** Where the user adds, confirms and restores facts. */
    ledger: string;
  };
}
export interface PickedFact {
  fact: Fact;
  /** The fact linked before this pick, if any. */
  previous: Fact | undefined;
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
  /** `picked` is set by a fact field, so its row can use the chosen fact's statement. */
  onChange: (next: unknown, picked?: PickedFact) => void;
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
        onChange={(next, picked) => {
          const updated = { ...current, [child.key]: next };
          change(
            picked
              ? fillFromFact(fields, updated, picked.fact.statement, picked.previous?.statement)
              : updated,
          );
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
        <FactPicker id={id} label={label} value={text} onChange={onChange} facts={context.facts} />
      );
      break;
    case 'asset':
      control = (
        <AssetPicker
          id={id}
          label={label}
          accepts={field.accepts}
          value={text}
          onChange={onChange}
          assets={context.assets}
        />
      );
      break;
  }
  return (
    <div ref={container} className={styles.field}>
      {control}
    </div>
  );
}

function FactPicker({
  id,
  label,
  value,
  onChange,
  facts,
}: {
  id: string;
  label: JSX.Element;
  value: string;
  onChange: (next: string | null, picked?: PickedFact) => void;
  facts: FieldContext['facts'];
}): JSX.Element {
  const timeZone = useDisplayTimeZone();
  const ledgerLink = facts ? (
    <Link className={styles.hintLink} to={facts.ledger}>
      Open Evidence &amp; facts
    </Link>
  ) : null;
  if (!facts)
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint}>Pick this fact in Brand strategy, question 4.3.</p>
      </>
    );
  if (facts.error && !facts.data)
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint} role="alert">
          Couldn’t load facts: {facts.error}
        </p>
        <Button onClick={facts.retry}>Try again</Button>
      </>
    );
  if (!facts.data)
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint} role="status">
          Loading facts…
        </p>
      </>
    );
  const choices = factChoices(facts.data, value);
  if (!choices.length)
    return (
      <>
        <span>{label}</span>
        <p className={styles.hint}>
          No confirmed facts yet. Add a fact and confirm it, then pick it here. {ledgerLink}
        </p>
      </>
    );
  const linked = value ? facts.data.find((fact) => fact.id === value) : undefined;
  const note = value ? factNote(linked, todayIn(timeZone)) : null;
  const stale = Boolean(value) && linked?.status !== 'confirmed';
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        aria-describedby={note ? `${id}-note` : undefined}
        onChange={(event) => {
          const next = event.target.value;
          const fact = facts.data?.find((candidate) => candidate.id === next);
          onChange(next || null, fact ? { fact, previous: linked } : undefined);
        }}
      >
        <option value="">Not chosen</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      {facts.error ? (
        <div className={styles.refreshError}>
          <p className={styles.hint} role="alert">
            Couldn’t refresh facts: {facts.error}
          </p>
          <Button onClick={facts.retry}>Try again</Button>
        </div>
      ) : null}
      {note ? (
        <p id={`${id}-note`} className={styles.hint} data-tone={stale ? 'warning' : undefined}>
          {note} {stale ? ledgerLink : null}
        </p>
      ) : null}
    </>
  );
}
