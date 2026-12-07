import bboxSchema from '@elcode-org/contracts/schemas/design-bbox.json';
import imageSchema from '@elcode-org/contracts/schemas/design-image-props.json';
import layerSchema from '@elcode-org/contracts/schemas/design-layer-shape.json';
import shadowSchema from '@elcode-org/contracts/schemas/design-shadow.json';
import type { ReactNode } from 'react';
import { transformLayer } from '../interaction/editLayer';
import type { FontRequirement, MeasureText } from '../layout';
import {
  patchLayerProps,
  setLayersColour,
  setLayersOpacity,
  setName,
  setRotation,
  setShadow,
  type DesignBbox,
  type DesignImageProps,
  type DesignLayer,
  type DesignShadow,
} from '../model';
import type { CanvasStore } from '../store';
import type { FontChoice } from './brandStyle';
import { ColourPicker, type ColourPalette } from './ColourPicker';
import { CheckField, FieldGroup, NameField, NumberField, SelectField } from './InspectorFields';
import { ShapeStyle } from './ShapeStyle';
import { TextStyle } from './TextStyle';
import styles from './EditorPanels.module.css';

const boxFields = [
  ['x', 'X'],
  ['y', 'Y'],
  ['w', 'Width'],
  ['h', 'Height'],
] as const;
const defaultShadow: DesignShadow = { dx: 0, dy: 8, blur: 16, colour: '#000000', opacity: 0.3 };

function layerColours(layer: DesignLayer): string[] {
  if (layer.type === 'text') return [layer.props.colour.toLowerCase()];
  if (layer.type !== 'shape') return [];
  const { gradient, stroke, kind, fill } = layer.props;
  if (gradient) return gradient.stops.map((stop) => stop.colour.toLowerCase());
  return [(kind === 'line' ? (stroke?.colour ?? fill) : fill).toLowerCase()];
}

export function Inspector({
  layers,
  store,
  palette,
  textReady,
  textField,
  measure,
  brandFonts,
  prepareFont,
}: {
  layers: readonly DesignLayer[];
  store: CanvasStore;
  palette: ColourPalette;
  textReady: boolean;
  textField?: ReactNode;
  measure: MeasureText;
  brandFonts: readonly FontChoice[];
  prepareFont: (font: FontRequirement) => Promise<unknown>;
}) {
  const layer = layers[0];
  if (!layer) return null;
  const { id } = layer;
  const editable = layers.filter((item) => !item.locked);
  const ids = editable.map(({ id }) => id);
  const opacity = editable[0]?.props.opacity;
  const sharedOpacity = editable.every((item) => item.props.opacity === opacity)
    ? opacity
    : undefined;
  const colours = new Set(editable.flatMap(layerColours));

  function changeBox(key: keyof DesignBbox, value: number) {
    store.apply((document) => {
      const current = document.layers.find((item) => item.id === id);
      return current
        ? transformLayer(document, current, { ...current.bbox, [key]: value }, measure)
        : document;
    });
  }

  function changeImage(props: Partial<DesignImageProps>) {
    store.apply((document) => patchLayerProps(document, id, { type: 'image', props }));
  }

  function shadow(value: DesignShadow | undefined, coalesceKey?: string) {
    store.apply((document) => setShadow(document, id, value), { coalesceKey });
  }

  return (
    <section className={styles.section} aria-label="Inspector">
      <h2>Inspector</h2>
      {layers.length === 1 ? (
        <NameField
          label="Layer name"
          value={layer.name ?? ''}
          onCommit={(name) => {
            store.apply((document) => setName(document, layer.id, name));
          }}
        />
      ) : (
        <p className={styles.hint}>{layers.length} layers selected</p>
      )}
      {editable.length === 0 ? (
        <>
          {textField}
          <p className={styles.hint}>Unlock a layer to edit its style.</p>
        </>
      ) : (
        <>
          <FieldGroup title={layers.length === 1 ? 'Transform' : 'Appearance'}>
            {layers.length === 1 && (
              <div className={styles.fieldGrid}>
                {boxFields.map(([key, label]) => (
                  <NumberField
                    key={key}
                    label={label}
                    value={layer.bbox[key]}
                    limits={bboxSchema.properties[key]}
                    disabled={layer.type === 'text' && !textReady && (key === 'w' || key === 'h')}
                    onCommit={(value) => {
                      changeBox(key, value);
                    }}
                  />
                ))}
                <NumberField
                  label="Rotation"
                  value={layer.rotation ?? 0}
                  limits={layerSchema.properties.rotation}
                  onCommit={(degrees) => {
                    store.apply((document) => setRotation(document, layer.id, degrees));
                  }}
                />
              </div>
            )}
            <NumberField
              label="Opacity"
              value={sharedOpacity}
              limits={imageSchema.properties.opacity}
              onCommit={(value) => {
                store.apply((document) => setLayersOpacity(document, ids, value));
              }}
            />
            {layers.length > 1 && colours.size > 0 && (
              <ColourPicker
                label="Colour"
                value={colours.size === 1 ? [...colours][0] : undefined}
                palette={palette}
                onChange={(colour, coalesceKey) => {
                  store.apply((document) => setLayersColour(document, ids, colour), {
                    coalesceKey,
                  });
                }}
                onGestureEnd={store.endGesture}
              />
            )}
          </FieldGroup>
          {layers.length === 1 && (
            <>
              {textField}
              {layer.type === 'text' && textReady && (
                <TextStyle
                  layer={layer}
                  store={store}
                  measure={measure}
                  palette={palette}
                  brandFonts={brandFonts}
                  prepareFont={prepareFont}
                />
              )}
              {layer.type === 'shape' && (
                <ShapeStyle layer={layer} store={store} palette={palette} />
              )}
              {layer.type === 'image' && (
                <FieldGroup title="Image">
                  <div className={styles.fieldGrid}>
                    <SelectField
                      label="Image fit"
                      value={layer.props.fit}
                      options={[
                        ['cover', 'Cover'],
                        ['contain', 'Contain'],
                      ]}
                      onChange={(fit) => {
                        changeImage({ fit });
                      }}
                    />
                    <NumberField
                      label="Corner radius"
                      value={layer.props.radius ?? 0}
                      limits={imageSchema.properties.radius}
                      onCommit={(radius) => {
                        changeImage({ radius });
                      }}
                    />
                    <CheckField
                      label="Flip horizontally"
                      checked={layer.props.flip_x}
                      onChange={(flip_x) => {
                        changeImage({ flip_x });
                      }}
                    />
                    <CheckField
                      label="Flip vertically"
                      checked={layer.props.flip_y}
                      onChange={(flip_y) => {
                        changeImage({ flip_y });
                      }}
                    />
                  </div>
                </FieldGroup>
              )}
              <FieldGroup title="Shadow">
                <CheckField
                  label="Enable shadow"
                  checked={!!layer.shadow}
                  onChange={(enabled) => {
                    shadow(enabled ? defaultShadow : undefined);
                  }}
                />
                {layer.shadow && (
                  <>
                    <div className={styles.fieldGrid}>
                      {(
                        [
                          ['dx', 'Shadow X'],
                          ['dy', 'Shadow Y'],
                          ['blur', 'Shadow blur'],
                          ['opacity', 'Shadow opacity'],
                        ] as const
                      ).map(([key, label]) => {
                        const current = layer.shadow ?? defaultShadow;
                        return (
                          <NumberField
                            key={key}
                            label={label}
                            value={current[key]}
                            limits={shadowSchema.properties[key]}
                            onCommit={(value) => {
                              shadow({ ...current, [key]: value });
                            }}
                          />
                        );
                      })}
                    </div>
                    <ColourPicker
                      label="Shadow colour"
                      value={layer.shadow.colour}
                      palette={palette}
                      onGestureEnd={store.endGesture}
                      onChange={(colour, gesture) => {
                        shadow({ ...(layer.shadow ?? defaultShadow), colour }, gesture);
                      }}
                    />
                  </>
                )}
              </FieldGroup>
            </>
          )}
        </>
      )}
    </section>
  );
}
