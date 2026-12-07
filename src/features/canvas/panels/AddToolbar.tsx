import { Button } from '../../../components/Button/Button';
import { layoutText, type MeasureText } from '../layout';
import {
  addLayer,
  createShapeLayer,
  createTextLayer,
  shapePresets,
  type ShapePreset,
} from '../model';
import type { CanvasStore } from '../store';
import styles from '../interaction/CanvasStage.module.css';
import { Toolbar } from './Toolbar';

export function AddToolbar({
  store,
  measure,
  onAddImage,
}: {
  store: CanvasStore;
  measure: MeasureText;
  onAddImage: (trigger: HTMLButtonElement) => void;
}) {
  function add(preset?: ShapePreset) {
    const { document } = store.getSnapshot();
    let layer = preset ? createShapeLayer(document, preset) : createTextLayer(document);
    if (layer.type === 'text') {
      layer = {
        ...layer,
        props: { ...layer.props, ...layoutText(layer.props, layer.bbox, measure) },
      };
    }
    store.apply((current) => addLayer(current, layer));
    store.setSelection([layer.id]);
  }
  return (
    <Toolbar className={styles.add} label="Add layer">
      <span aria-hidden="true">Add</span>
      <Button
        onClick={() => {
          add();
        }}
      >
        Text
      </Button>
      <Button
        onClick={(event) => {
          onAddImage(event.currentTarget);
        }}
      >
        Add image
      </Button>
      {(Object.keys(shapePresets) as ShapePreset[]).map((preset) => (
        <Button
          key={preset}
          onClick={() => {
            add(preset);
          }}
        >
          {shapePresets[preset]}
        </Button>
      ))}
    </Toolbar>
  );
}
