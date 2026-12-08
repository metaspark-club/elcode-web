import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '../../../components/Button/Button';
import type { FontRequirement, MeasureText } from '../layout';
import {
  isSelectable,
  moveLayers,
  replaceAsset,
  setHidden,
  type ContentAssetId,
  type DesignLayer,
  type DesignLayerImage,
  type DesignLayerText,
} from '../model';
import type { CanvasSnapshot, CanvasStore } from '../store';
import type { FontChoice } from './brandStyle';
import type { ColourSwatch } from './ColourPicker';
import styles from './EditorPanels.module.css';
import { Inspector } from './Inspector';
import { LayerArrangement } from './LayerArrangement';
import { LayerList } from './LayerList';
import { layerLabel, layerState } from './layerLabel';

const nudges = [
  { label: 'Move left', symbol: '←', x: -10, y: 0 },
  { label: 'Move right', symbol: '→', x: 10, y: 0 },
  { label: 'Move up', symbol: '↑', x: 0, y: -10 },
  { label: 'Move down', symbol: '↓', x: 0, y: 10 },
];

export function EditorPanels({
  snapshot,
  store,
  selected,
  editable,
  desktop,
  textReady,
  text,
  candidates,
  urls,
  brandColours,
  brandFonts,
  measure,
  prepareFont,
  canCrop,
  onOpenCrop,
  onReplaceImage,
  onTextChange,
  onTextEnd,
  onOpenText,
  onDelete,
  aiPanel,
  phoneSaveControls,
}: {
  snapshot: CanvasSnapshot;
  store: CanvasStore;
  selected: DesignLayer | undefined;
  editable: boolean;
  desktop: boolean;
  textReady: boolean;
  text: string | undefined;
  candidates: readonly ContentAssetId[];
  urls: ReadonlyMap<ContentAssetId, { download_url: string }>;
  brandColours: readonly ColourSwatch[];
  brandFonts: readonly FontChoice[];
  measure: MeasureText;
  prepareFont: (font: FontRequirement) => Promise<unknown>;
  canCrop: boolean;
  onOpenCrop: (layer: DesignLayerImage, trigger: HTMLElement) => void;
  onReplaceImage: (layerId: string, trigger: HTMLElement) => void;
  onTextChange: (text: string) => void;
  onTextEnd: (commit: boolean) => void;
  onOpenText: (layer: DesignLayerText) => void;
  onDelete: () => void;
  aiPanel?: ReactNode;
  phoneSaveControls: ReactNode;
}) {
  const [recent, setRecent] = useState<ColourSwatch[]>([]);
  const group = useId();
  const { layers } = snapshot.document;
  const selection = new Set(snapshot.selection);
  const inspector = editable && desktop;
  const textField =
    selected?.type === 'text' ? (
      <label className={styles.field}>
        Text content
        <textarea
          rows={3}
          value={text ?? selected.props.text}
          readOnly={!editable || !textReady || !!selected.locked}
          onChange={(event) => {
            onTextChange(event.currentTarget.value);
          }}
          onBlur={() => {
            onTextEnd(true);
          }}
          onKeyDown={(event) => {
            finishField(event, onTextEnd);
          }}
        />
      </label>
    ) : null;

  const background =
    selected?.role === 'background' && candidates.length ? (
      <section className={styles.section} aria-label="Background options">
        <h2>Background options</h2>
        {desktop && selected.locked && editable ? (
          <p className={styles.hint}>The background is locked.</p>
        ) : null}
        <div className={styles.candidates}>
          {candidates.map((assetId, index) => {
            const url = urls.get(assetId)?.download_url;
            const active = selected.type === 'image' && assetId === selected.props.asset_id;
            const label = 'Background option ' + String(index + 1);
            return (
              <button
                key={assetId}
                type="button"
                className={styles.candidate}
                aria-label={label}
                aria-pressed={active}
                disabled={!editable || (desktop && selected.locked) || !url}
                onClick={() => {
                  store.apply((document) =>
                    replaceAsset(document, selected.id, assetId, {
                      allowLockedBackground: !desktop,
                    }),
                  );
                }}
              >
                {url ? <img src={url} alt="" /> : null}
                <span>
                  {index + 1}
                  {active ? ' · In use' : ''}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    ) : null;

  if (!desktop) {
    return (
      <details className={styles.drawer} open>
        <summary>Design controls</summary>
        <div className={styles.section}>
          <label className={styles.field}>
            Layer
            <select
              value={selected?.id ?? ''}
              onChange={(event) => {
                onTextEnd(true);
                const id = event.currentTarget.value;
                store.setSelection(id ? [id] : []);
              }}
            >
              <option value="">Choose a layer</option>
              {[...layers].reverse().map((layer) => (
                <option key={layer.id} value={layer.id}>
                  {[layerLabel(layer), layerState(layer)].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          </label>
          {textField}
          {editable && selected && selected.role !== 'background' && (
            <div className={styles.actions} role="group" aria-label="Layer actions">
              <Button
                onClick={() => {
                  store.apply((document) => setHidden(document, selected.id, !selected.hidden));
                }}
              >
                {selected.hidden ? 'Show layer' : 'Hide layer'}
              </Button>
              {isSelectable(selected) &&
                nudges.map(({ label, symbol, x, y }) => (
                  <Button
                    key={label}
                    className={styles.nudge}
                    aria-label={label}
                    onClick={() => {
                      store.apply((document) => moveLayers(document, [selected.id], { x, y }));
                    }}
                  >
                    <span aria-hidden="true">{symbol}</span>
                  </Button>
                ))}
            </div>
          )}
          {phoneSaveControls}
        </div>
        {background}
        {aiPanel}
      </details>
    );
  }

  return (
    <>
      <LayerList
        snapshot={snapshot}
        store={store}
        editable={editable}
        onOpenText={onOpenText}
        onDelete={onDelete}
      />
      <aside className={styles.panel} aria-label="Layer properties">
        {inspector ? (
          <Inspector
            key={snapshot.selection.join(' ')}
            layers={layers.filter((layer) => selection.has(layer.id))}
            store={store}
            textReady={textReady}
            textField={textField}
            palette={{
              group,
              brand: brandColours,
              recent,
              remember: (colour) => {
                setRecent((previous) =>
                  [
                    { colour, label: colour },
                    ...previous.filter((swatch) => swatch.colour !== colour),
                  ].slice(0, 8),
                );
              },
            }}
            measure={measure}
            brandFonts={brandFonts}
            prepareFont={prepareFont}
          />
        ) : (
          textField && (
            <section className={styles.section} aria-label="Text properties">
              <h2>Text</h2>
              {textField}
            </section>
          )
        )}
        {inspector && <LayerArrangement snapshot={snapshot} store={store} />}

        {inspector && selected && (selected.type === 'image' || selected.role === 'background') ? (
          <section className={styles.section} aria-label="Image controls">
            <div className={styles.imageActions}>
              <Button
                disabled={selected.locked}
                onClick={(event) => {
                  onReplaceImage(selected.id, event.currentTarget);
                }}
              >
                Replace image
              </Button>
              {selected.type === 'image' ? (
                <Button
                  disabled={selected.locked || !canCrop}
                  onClick={(event) => {
                    onOpenCrop(selected, event.currentTarget);
                  }}
                >
                  Crop image
                </Button>
              ) : null}
            </div>
            {selected.locked ? (
              <p className={styles.hint}>Unlock this layer to edit its image.</p>
            ) : null}
          </section>
        ) : null}

        {background}
        {!selection.size && (
          <p className={styles.section}>Select a layer to view its properties.</p>
        )}
        {aiPanel}
      </aside>
    </>
  );
}

function finishField(event: KeyboardEvent, finish: (commit: boolean) => void) {
  if (
    event.nativeEvent.isComposing ||
    (event.key !== 'Escape' && (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)))
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  finish(event.key === 'Enter');
}
