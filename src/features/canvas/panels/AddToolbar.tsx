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

export function AddToolbar({
  store,
  measure,
  onAddImage,
}: {
  store: CanvasStore;
  measure: MeasureText;
  onAddImage: () => void;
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
    <div className={styles.add} role="group" aria-label="Add layer">
      <span>Add</span>
      <Button
        onClick={() => {
          add();
        }}
      >
        Text
      </Button>
      <Button onClick={onAddImage}>Add image</Button>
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
    </div>
  );
}
