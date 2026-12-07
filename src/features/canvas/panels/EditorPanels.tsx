import { useId, useState, type KeyboardEvent } from 'react';
import { Button } from '../../../components/Button/Button';
import type { FontRequirement, MeasureText } from '../layout';
import {
  replaceAsset,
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
  onOpenCrop: (layer: DesignLayerImage) => void;
  onReplaceImage: (layerId: string) => void;
  onTextChange: (text: string) => void;
  onTextEnd: (commit: boolean) => void;
  onOpenText: (layer: DesignLayerText) => void;
}) {
  const [recent, setRecent] = useState<ColourSwatch[]>([]);
  const group = useId();
  const { layers } = snapshot.document;
  const selection = new Set(snapshot.selection);
  const inspector = editable && desktop;
  const textField =
    selected?.type === 'text' && (desktop || !selected.hidden) ? (
      <label className={styles.field}>
        Text content
        <textarea
          rows={desktop ? 3 : 4}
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

  return (
    <aside className={styles.panel} aria-label="Design controls">
      <LayerList
        snapshot={snapshot}
        store={store}
        editable={editable}
        desktop={desktop}
        onOpenText={onOpenText}
      />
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
              onClick={() => {
                onReplaceImage(selected.id);
              }}
            >
              Replace image
            </Button>
            {selected.type === 'image' ? (
              <Button
                disabled={selected.locked || !canCrop}
                onClick={() => {
                  onOpenCrop(selected);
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

      {desktop && selected?.role === 'background' && candidates.length ? (
        <section className={styles.section} aria-label="Background options">
          <h2>Background options</h2>
          {selected.locked && editable ? (
            <p className={styles.hint}>Unlock the background to switch images.</p>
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
                  disabled={!editable || selected.locked || !url}
                  onClick={() => {
                    store.apply((document) => replaceAsset(document, selected.id, assetId));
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
      ) : null}
    </aside>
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
