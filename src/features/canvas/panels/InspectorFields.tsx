import { useId, useState, type ReactNode } from 'react';
import styles from './EditorPanels.module.css';

interface NumberLimits {
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  type?: string;
}

export function NumberField({
  label,
  value,
  limits = {},
  disabled,
  onCommit,
}: {
  label: string;
  value: number | undefined;
  limits?: NumberLimits;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const { minimum, maximum, exclusiveMinimum, type } = limits;
  const integer = type === 'integer';

  function commit() {
    if (draft === undefined) return;
    const next = Number(draft);
    const valid =
      draft.trim() !== '' &&
      Number.isFinite(next) &&
      (!integer || Number.isInteger(next)) &&
      (minimum === undefined || next >= minimum) &&
      (maximum === undefined || next <= maximum) &&
      (exclusiveMinimum === undefined || next > exclusiveMinimum);

    setDraft(undefined);
    setInvalid(!valid);
    if (valid && next !== value) onCommit(next);
  }

  return (
    <label className={styles.compactField}>
      {label}
      <input
        type="number"
        step={integer ? 1 : 'any'}
        min={minimum}
        max={maximum}
        value={draft ?? value ?? ''}
        placeholder={value === undefined ? 'Mixed' : undefined}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          setInvalid(false);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            setDraft(undefined);
            setInvalid(false);
          }
        }}
      />
      {invalid && (
        <span id={errorId} className={styles.fieldError}>
          Value out of range or invalid.
        </span>
      )}
    </label>
  );
}

export function NameField({
  label,
  value,
  autoFocus,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  autoFocus?: boolean;
  onCommit: (value: string | undefined, restoreFocus: boolean) => void;
  onCancel?: (restoreFocus: boolean) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const id = useId();

  function finish(restoreFocus: boolean) {
    if (draft === undefined) {
      onCancel?.(restoreFocus);
      return;
    }
    const name = draft.trim();
    setDraft(undefined);
    if (Array.from(name).length > 80) setInvalid(true);
    else onCommit(name || undefined, restoreFocus);
  }

  return (
    <label className={styles.compactField}>
      {label}
      <input
        value={draft ?? value}
        autoFocus={autoFocus}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? id : undefined}
        onFocus={
          autoFocus
            ? (event) => {
                event.currentTarget.select();
              }
            : undefined
        }
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          setInvalid(false);
        }}
        onBlur={() => {
          finish(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            finish(true);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            setDraft(undefined);
            setInvalid(false);
            onCancel?.(true);
          }
        }}
      />
      {invalid && (
        <span id={id} className={styles.fieldError}>
          Use 80 characters or fewer.
        </span>
      )}
    </label>
  );
}

export function CheckField({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean | undefined;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={styles.checkField}>
      <input
        type="checkbox"
        checked={checked ?? false}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.currentTarget.checked);
        }}
      />
      {label}
    </label>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <label className={styles.compactField}>
      {label}
      <select
        value={value}
        onChange={(event) => {
          const option = options.find(([key]) => key === event.currentTarget.value);
          if (option) onChange(option[0]);
        }}
      >
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={styles.fieldGroup}>
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}
