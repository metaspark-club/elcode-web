import gradientSchema from '@elcode-org/contracts/schemas/design-gradient.json';
import stopSchema from '@elcode-org/contracts/schemas/design-gradient-stop.json';
import shapeSchema from '@elcode-org/contracts/schemas/design-non-polygon-props.json';
import strokeSchema from '@elcode-org/contracts/schemas/design-stroke.json';
import { Button } from '../../../components/Button/Button';
import {
  patchLayerProps,
  type DesignGradient,
  type DesignLayerShape,
  type DesignShapeProps,
} from '../model';
import type { CanvasStore } from '../store';
import { ColourPicker, type ColourPalette } from './ColourPicker';
import { CheckField, FieldGroup, NumberField, SelectField } from './InspectorFields';
import styles from './EditorPanels.module.css';

const stopLimits = { min: 2, max: 5 };

export function ShapeStyle({
  layer,
  store,
  palette,
}: {
  layer: DesignLayerShape;
  store: CanvasStore;
  palette: ColourPalette;
}) {
  const { id, props } = layer;
  const { kind, fill, gradient, stroke } = props;
  const line = kind === 'line';
  const solidColour = line ? (stroke?.colour ?? fill) : fill;
  const defaultStroke = { colour: line ? fill : '#161616', width: 2 };

  function patch(changes: Partial<DesignShapeProps>, coalesceKey?: string) {
    store.apply((document) => patchLayerProps(document, id, { type: 'shape', props: changes }), {
      coalesceKey,
    });
  }

  function setFillType(type: 'solid' | 'gradient') {
    patch({
      gradient:
        type === 'gradient'
          ? {
              angle: 0,
              stops: [
                { colour: solidColour, offset: 0, opacity: 1 },
                {
                  colour: solidColour === '#ffffff' ? '#161616' : '#ffffff',
                  offset: 1,
                  opacity: 1,
                },
              ],
            }
          : undefined,
    });
  }

  function updateStop(
    index: number,
    change: Partial<DesignGradient['stops'][number]>,
    gesture?: string,
  ) {
    const stop = gradient?.stops[index];
    if (!gradient || !stop) return;
    const stops: DesignGradient['stops'] = [...gradient.stops];
    stops[index] = { ...stop, ...change };
    patch({ gradient: { ...gradient, stops } }, gesture);
  }

  function addStop(current: DesignGradient) {
    if (current.stops.length >= stopLimits.max) return;
    const sorted = [...current.stops].sort((a, b) => a.offset - b.offset);
    let widest = -1;
    let stop = current.stops[0];
    for (const [index, left] of sorted.entries()) {
      const right = sorted[index + 1];
      if (!right || right.offset - left.offset <= widest) continue;
      widest = right.offset - left.offset;
      stop = { ...left, offset: left.offset + widest / 2 };
    }
    const stops = [...current.stops, stop] as DesignGradient['stops'];
    patch({ gradient: { ...current, stops } });
  }

  return (
    <FieldGroup title="Shape">
      <SelectField
        label="Fill type"
        value={gradient ? 'gradient' : 'solid'}
        options={[
          ['solid', 'Solid'],
          ['gradient', 'Linear gradient'],
        ]}
        onChange={setFillType}
      />
      {gradient ? (
        <>
          <NumberField
            label="Gradient angle"
            value={gradient.angle}
            limits={gradientSchema.properties.angle}
            onCommit={(angle) => {
              patch({ gradient: { ...gradient, angle } });
            }}
          />
          {gradient.stops.map((stop, index) => (
            <div className={styles.stop} key={index}>
              <ColourPicker
                label={'Stop ' + String(index + 1) + ' colour'}
                value={stop.colour}
                palette={palette}
                onChange={(colour, gesture) => {
                  updateStop(index, { colour }, gesture);
                }}
                onGestureEnd={store.endGesture}
              />
              <div className={styles.fieldGrid}>
                <NumberField
                  label={'Stop ' + String(index + 1) + ' position'}
                  value={stop.offset}
                  limits={stopSchema.properties.offset}
                  onCommit={(offset) => {
                    updateStop(index, { offset });
                  }}
                />
                <NumberField
                  label={'Stop ' + String(index + 1) + ' opacity'}
                  value={stop.opacity}
                  limits={stopSchema.properties.opacity}
                  onCommit={(opacity) => {
                    updateStop(index, { opacity });
                  }}
                />
              </div>
              {gradient.stops.length > stopLimits.min && (
                <Button
                  variant="quiet"
                  className={styles.compactButton}
                  aria-label={'Remove stop ' + String(index + 1)}
                  onClick={() => {
                    patch({
                      gradient: {
                        ...gradient,
                        stops: gradient.stops.filter(
                          (_, other) => other !== index,
                        ) as DesignGradient['stops'],
                      },
                    });
                  }}
                >
                  Remove stop
                </Button>
              )}
            </div>
          ))}
          <Button
            className={styles.compactButton}
            disabled={gradient.stops.length >= stopLimits.max}
            onClick={() => {
              addStop(gradient);
            }}
          >
            Add gradient stop
          </Button>
        </>
      ) : (
        <ColourPicker
          label="Fill colour"
          value={solidColour}
          palette={palette}
          onGestureEnd={store.endGesture}
          onChange={(colour, gesture) => {
            patch(
              { fill: colour, ...(line && stroke && { stroke: { ...stroke, colour } }) },
              gesture,
            );
          }}
        />
      )}
      <CheckField
        label="Stroke"
        checked={!!stroke}
        onChange={(enabled) => {
          patch({ stroke: enabled ? defaultStroke : undefined });
        }}
      />
      {stroke && (
        <>
          {(!line || !gradient) && (
            <ColourPicker
              label="Stroke colour"
              value={stroke.colour}
              palette={palette}
              onGestureEnd={store.endGesture}
              onChange={(colour, gesture) => {
                patch({ stroke: { ...stroke, colour } }, gesture);
              }}
            />
          )}
          <NumberField
            label="Stroke width"
            value={stroke.width}
            limits={strokeSchema.properties.width}
            onCommit={(width) => {
              patch({ stroke: { ...stroke, width } });
            }}
          />
        </>
      )}
      {(!kind || kind === 'rect') && (
        <NumberField
          label="Corner radius"
          value={props.radius ?? 0}
          limits={shapeSchema.properties.radius}
          onCommit={(radius) => {
            patch({ radius });
          }}
        />
      )}
    </FieldGroup>
  );
}
