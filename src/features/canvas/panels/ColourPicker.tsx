import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { hexToHsv, hsvToHex, normalizeHex, type Hsv } from './colour';
import styles from './ColourPicker.module.css';
import fields from './EditorPanels.module.css';

export interface ColourSwatch {
  colour: string;
  label: string;
}

export interface ColourPalette {
  brand: readonly ColourSwatch[];
  recent: readonly ColourSwatch[];
  remember: (hex: string) => void;
  group: string;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function ColourPicker({
  label,
  value,
  palette,
  onChange,
  onGestureEnd,
}: {
  label: string;
  value: string | undefined;
  palette: ColourPalette;
  onChange: (hex: string, gesture?: string) => void;
  onGestureEnd: () => void;
}) {
  const id = useId();
  const drag = useRef<{
    pointer: number;
    initial: string | undefined;
    last: string | undefined;
  } | null>(null);
  const [draft, setDraft] = useState<string>();
  const [chosen, setChosen] = useState<Hsv>();
  const [invalid, setInvalid] = useState(false);
  const summary = useRef<HTMLElement>(null);
  const hex = value?.toLowerCase();
  const hsv = chosen && hsvToHex(chosen) === hex ? chosen : hexToHsv(hex ?? '#ffffff');

  function commit(colour: string) {
    setDraft(undefined);
    setInvalid(false);
    if (colour === hex) return;
    onChange(colour);
    palette.remember(colour);
  }

  function commitHex() {
    if (draft === undefined) return;
    const next = normalizeHex(draft);
    if (next) commit(next);
    else {
      setDraft(undefined);
      setInvalid(true);
    }
  }

  function update(next: Hsv, pointer?: number) {
    setChosen(next);
    const colour = hsvToHex(next);
    if (drag.current && pointer === drag.current.pointer) {
      if (drag.current.last === colour) return;
      drag.current.last = colour;
      onChange(colour, id);
    } else commit(colour);
  }

  function move(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    if (!width || !height) return;
    const x = clamp((event.clientX - left) / width);
    const next =
      event.currentTarget instanceof HTMLInputElement
        ? { ...hsv, h: Math.round(360 * x) }
        : { ...hsv, s: x, v: 1 - clamp((event.clientY - top) / height) };
    update(next, event.pointerId);
  }

  function finish(pointer: number) {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== pointer) return;
    drag.current = null;
    onGestureEnd();
    if (gesture.last && gesture.initial !== gesture.last) palette.remember(gesture.last);
  }

  const dragHandlers = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0 || drag.current) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { pointer: event.pointerId, initial: hex, last: hex };
      move(event);
    },
    onPointerMove: move,
    onPointerUp(event: PointerEvent<HTMLElement>) {
      move(event);
      finish(event.pointerId);
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      finish(event.pointerId);
    },
    onLostPointerCapture(event: PointerEvent<HTMLElement>) {
      finish(event.pointerId);
    },
  };

  function moveWithKeys(event: KeyboardEvent) {
    const step = event.shiftKey ? 0.1 : 0.01;
    const arrows: Record<string, readonly [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const delta = arrows[event.key];
    if (!delta) return;
    event.preventDefault();
    update({ ...hsv, s: clamp(hsv.s + delta[0]), v: clamp(hsv.v + delta[1]) });
  }

  function swatches(title: string, choices: readonly ColourSwatch[]) {
    if (!choices.length) return null;
    return (
      <div className={styles.swatches} role="group" aria-label={title}>
        <span>{title}</span>
        {choices.map(({ colour, label }) => (
          <button
            key={colour}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={hex === colour}
            style={{ background: colour }}
            onClick={() => {
              commit(colour);
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <details
      name={palette.group}
      className={styles.picker}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open && !event.defaultPrevented) {
          event.preventDefault();
          event.currentTarget.open = false;
          summary.current?.focus();
        }
      }}
    >
      <summary ref={summary}>
        <span className={styles.sample} style={{ background: hex }} />
        <span>{label}</span>
        <span className={styles.code}>{hex ?? 'Mixed'}</span>
      </summary>
      <div className={styles.controls}>
        <div
          className={styles.area}
          role="group"
          aria-label="Saturation and value"
          aria-describedby={id}
          tabIndex={0}
          style={{ backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }}
          {...dragHandlers}
          onKeyDown={moveWithKeys}
        >
          <span
            aria-hidden="true"
            className={styles.marker}
            style={{
              left: `${String(hsv.s * 100)}%`,
              top: `${String((1 - hsv.v) * 100)}%`,
              background: hex,
            }}
          />
          <span id={id} className={styles.visuallyHidden}>
            Use left and right for saturation, up and down for value. Saturation{' '}
            {Math.round(hsv.s * 100)}%, value {Math.round(hsv.v * 100)}%.
          </span>
        </div>
        <label className={styles.hue}>
          Hue
          <input
            type="range"
            min={0}
            max={360}
            value={Math.round(hsv.h)}
            {...dragHandlers}
            onChange={(event) => {
              if (!drag.current) update({ ...hsv, h: event.currentTarget.valueAsNumber });
            }}
          />
        </label>
        <label className={fields.compactField}>
          Hex
          <input
            value={draft ?? hex ?? ''}
            spellCheck={false}
            autoComplete="off"
            maxLength={12}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? id + '-error' : undefined}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              setInvalid(false);
            }}
            onBlur={commitHex}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                commitHex();
              } else if (event.key === 'Escape' && draft !== undefined) {
                event.preventDefault();
                setDraft(undefined);
                setInvalid(false);
              }
            }}
          />
        </label>
        {invalid && (
          <p className={fields.hint} id={id + '-error'}>
            Enter a hex colour such as #1a2b3c.
          </p>
        )}
        {swatches('Brand colours', palette.brand)}
        {swatches('Recently used', palette.recent)}
      </div>
    </details>
  );
}
