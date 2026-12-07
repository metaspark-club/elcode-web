import { IconButton } from '../../../components/Button/Button';
import {
  alignLayers,
  distributeLayers,
  reorderLayers,
  selectedLayers,
  type LayerAlignment,
  type LayerOrder,
} from '../model';
import type { CanvasSnapshot, CanvasStore } from '../store';
import styles from './EditorPanels.module.css';
import { Toolbar } from './Toolbar';

const alignments: readonly [LayerAlignment, string, string][] = [
  ['left', 'Align left', 'M4 3v18M4 8h13M4 16h9'],
  ['center', 'Align centre', 'M12 3v18M5 8h14M8 16h8'],
  ['right', 'Align right', 'M20 3v18M7 8h13M11 16h9'],
  ['top', 'Align top', 'M3 4h18M8 4v13M16 4v9'],
  ['middle', 'Align middle', 'M3 12h18M8 5v14M16 8v8'],
  ['bottom', 'Align bottom', 'M3 20h18M8 7v13M16 11v9'],
];

const directions: readonly [LayerOrder, string, string][] = [
  ['forward', 'Bring forward', 'M4 3h8v8H4zM12 7h7v12H7v-8M16 14v-4m-2 2 2-2 2 2'],
  ['backward', 'Send backward', 'M5 5h12v8H5zM8 13v6h12V9h-3M12 14v3m-2-2 2 2 2-2'],
  ['front', 'Bring to front', 'M4 4h11v11H4zM9 15v5h11V9h-5M9.5 12V7m-2 2 2-2 2 2'],
  ['back', 'Send to back', 'M9 9h11v11H9zM15 9V4H4v11h5m5.5-3v5m-2-2 2 2 2-2'],
];

function icon(path: string) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} />
    </svg>
  );
}

export function LayerArrangement({
  snapshot,
  store,
}: {
  snapshot: CanvasSnapshot;
  store: CanvasStore;
}) {
  const { document, selection } = snapshot;
  const count = selectedLayers(document, selection).length;
  if (!count) return null;

  return (
    <section className={styles.section} aria-label="Arrange layers">
      <h2>Arrange</h2>
      <Toolbar className={styles.actions} label="Alignment and distribution">
        {alignments.map(([alignment, label, path]) => (
          <IconButton
            key={alignment}
            label={label}
            title={label}
            icon={icon(path)}
            onClick={() => {
              store.apply((document) => alignLayers(document, selection, alignment));
            }}
          />
        ))}
        <IconButton
          label="Distribute horizontally"
          title="Distribute horizontally"
          disabled={count < 3}
          icon={icon('M3 4v16M21 4v16M7 8v8M12 6v12M17 8v8')}
          onClick={() => {
            store.apply((document) => distributeLayers(document, selection, 'x'));
          }}
        />
        <IconButton
          label="Distribute vertically"
          title="Distribute vertically"
          disabled={count < 3}
          icon={icon('M4 3h16M4 21h16M8 7h8M6 12h12M8 17h8')}
          onClick={() => {
            store.apply((document) => distributeLayers(document, selection, 'y'));
          }}
        />
      </Toolbar>
      <Toolbar className={styles.actions} label="Layer order">
        {directions.map(([direction, label, path]) => (
          <IconButton
            key={direction}
            label={label}
            title={label}
            icon={icon(path)}
            disabled={reorderLayers(document, selection, direction) === document}
            onClick={() => {
              store.apply((document) => reorderLayers(document, selection, direction));
            }}
          />
        ))}
      </Toolbar>
    </section>
  );
}
