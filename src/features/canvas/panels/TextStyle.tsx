import textSchema from '@elcode-org/contracts/schemas/design-text-props.json';
import { useEffect, useRef, useState } from 'react';
import { editText } from '../interaction/editLayer';
import { fontKey, type FontRequirement, type MeasureText } from '../layout';
import { fontRequirement } from '../layout/fontRequirement';
import { patchLayerProps, type DesignLayerText, type DesignTextProps } from '../model';
import type { CanvasStore } from '../store';
import { appFonts, fontChoiceKey, type FontChoice } from './brandStyle';
import { ColourPicker, type ColourPalette } from './ColourPicker';
import { CheckField, FieldGroup, NumberField, SelectField } from './InspectorFields';
import styles from './EditorPanels.module.css';

export function TextStyle({
  layer,
  store,
  palette,
  brandFonts,
  measure,
  prepareFont,
}: {
  layer: DesignLayerText;
  store: CanvasStore;
  palette: ColourPalette;
  brandFonts: readonly FontChoice[];
  measure: MeasureText;
  prepareFont: (font: FontRequirement) => Promise<unknown>;
}) {
  const { id, props } = layer;
  const [fontError, setFontError] = useState('');
  const [loading, setLoading] = useState(false);
  const job = useRef<symbol | null>(null);
  useEffect(
    () => () => {
      job.current = null;
    },
    [],
  );

  const currentKey = fontChoiceKey(props);
  const brandKeys = new Set(brandFonts.map(fontChoiceKey));
  const bundled = appFonts.filter((font) => !brandKeys.has(fontChoiceKey(font)));
  const isKnown = [...brandFonts, ...bundled].some((font) => fontChoiceKey(font) === currentKey);
  function patch(changes: Partial<DesignTextProps>) {
    store.apply((document) => editText(document, id, changes, measure));
  }

  async function changeFont(changes: Partial<DesignTextProps>) {
    const start = fontKey(fontRequirement(props));
    const next = fontRequirement({ ...props, ...changes });
    if (fontKey(next) === start) return;
    const request = Symbol();
    job.current = request;
    setFontError('');
    setLoading(true);
    try {
      await prepareFont(next);
      if (job.current !== request) return;
      store.apply((document) => {
        const current = document.layers.find((layer) => layer.id === id);
        return current?.type === 'text' && fontKey(fontRequirement(current.props)) === start
          ? editText(document, id, changes, measure)
          : document;
      });
    } catch {
      if (job.current === request) setFontError('Could not load ' + next.family + '.');
    } finally {
      if (job.current === request) setLoading(false);
    }
  }

  return (
    <FieldGroup title="Typography">
      <label className={styles.compactField}>
        Font family
        <select
          value={currentKey}
          disabled={loading}
          onChange={(event) => {
            const font = [...brandFonts, ...bundled].find(
              (choice) => fontChoiceKey(choice) === event.currentTarget.value,
            );
            if (font)
              void changeFont({ font_family: font.font_family, font_asset_id: font.font_asset_id });
          }}
        >
          {!isKnown && <option value={currentKey}>{props.font_family}</option>}
          {brandFonts.length > 0 && (
            <optgroup label="Brand fonts">
              {brandFonts.map((font) => {
                const unavailable =
                  !font.font_asset_id &&
                  !appFonts.some(({ font_family }) => font_family === font.font_family);
                return (
                  <option
                    key={fontChoiceKey(font)}
                    value={fontChoiceKey(font)}
                    disabled={unavailable}
                  >
                    {font.font_family}
                    {unavailable ? ' (no font file)' : ''}
                  </option>
                );
              })}
            </optgroup>
          )}
          <optgroup label="Bundled fonts">
            {bundled.map((font) => (
              <option key={fontChoiceKey(font)} value={fontChoiceKey(font)}>
                {font.font_family}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {loading && (
        <p role="status" className={styles.hint}>
          Loading font…
        </p>
      )}
      {fontError && (
        <p role="alert" className={styles.fieldError}>
          {fontError}
        </p>
      )}
      <div className={styles.fieldGrid}>
        <NumberField
          label="Weight"
          value={props.font_weight}
          limits={textSchema.properties.font_weight}
          disabled={loading}
          onCommit={(font_weight) => void changeFont({ font_weight })}
        />
        <NumberField
          label="Font size (px)"
          value={props.font_size}
          limits={textSchema.properties.font_size}
          onCommit={(font_size) => {
            patch({ font_size });
          }}
        />
        <NumberField
          label="Letter spacing"
          value={props.letter_spacing ?? 0}
          limits={textSchema.properties.letter_spacing}
          onCommit={(letter_spacing) => {
            patch({ letter_spacing });
          }}
        />
        <NumberField
          label="Line height"
          value={props.line_height ?? 1.2}
          limits={textSchema.properties.line_height}
          onCommit={(line_height) => {
            patch({ line_height });
          }}
        />
        <SelectField
          label="Alignment"
          value={props.align}
          options={[
            ['left', 'Left'],
            ['center', 'Centre'],
            ['right', 'Right'],
          ]}
          onChange={(align) => {
            patch({ align });
          }}
        />
        <SelectField
          label="Vertical align"
          value={props.valign ?? 'top'}
          options={[
            ['top', 'Top'],
            ['middle', 'Middle'],
            ['bottom', 'Bottom'],
          ]}
          onChange={(valign) => {
            patch({ valign });
          }}
        />
        <CheckField
          label="Auto-fit"
          checked={props.autofit}
          onChange={(autofit) => {
            patch({ autofit });
          }}
        />
        <CheckField
          label="Italic"
          checked={props.italic}
          disabled={loading}
          onChange={(italic) => void changeFont({ italic })}
        />
        <CheckField
          label="Uppercase"
          checked={props.text_case === 'upper'}
          onChange={(upper) => {
            patch({ text_case: upper ? 'upper' : 'none' });
          }}
        />
      </div>
      <ColourPicker
        label="Text colour"
        value={props.colour}
        palette={palette}
        onChange={(colour, coalesceKey) => {
          store.apply(
            (document) => patchLayerProps(document, id, { type: 'text', props: { colour } }),
            { coalesceKey },
          );
        }}
        onGestureEnd={store.endGesture}
      />
    </FieldGroup>
  );
}
