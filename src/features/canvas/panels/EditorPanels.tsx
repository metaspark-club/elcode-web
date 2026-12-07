import { useState, type KeyboardEvent } from 'react';
import { Button } from '../../../components/Button/Button';
import {
  reorderLayer,
  replaceAsset,
  setHidden,
  setLocked,
  type ContentAssetId,
  type DesignLayer,
  type DesignLayerText,
  type DesignTextProps,
} from '../model';
import type { CanvasSnapshot, CanvasStore } from '../store';
import styles from './EditorPanels.module.css';

const roleNames: Record<DesignLayer['role'], string> = {
  background: 'Background',
  logo: 'Logo',
  cutout: 'Cutout',
  photo: 'Photo',
  graphic: 'Graphic',
  scrim: 'Scrim',
  decoration: 'Decoration',
  headline: 'Headline',
  subhead: 'Subhead',
  cta: 'Call to action',
  tag: 'Tag',
  disclaimer: 'Disclaimer',
  text: 'Text',
};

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
  onTextChange,
  onTextEnd,
  onTextProps,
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
  onTextChange: (text: string) => void;
  onTextEnd: (commit: boolean) => void;
  onTextProps: (props: Partial<DesignTextProps>) => void;
  onOpenText: (layer: DesignLayerText) => void;
}) {
  const { layers } = snapshot.document;
  const layerList = desktop
    ? layers
    : layers.filter((layer) => layer.type === 'text' && !layer.hidden);
  const index = selected ? layers.indexOf(selected) : -1;
  const editableText =
    editable && textReady && selected?.type === 'text' && !selected.locked && !selected.hidden;
  return (
    <aside className={styles.panel} aria-label="Design controls">
      <section className={styles.section} aria-label={desktop ? 'Layers' : 'Text layers'}>
        <h2>{desktop ? 'Layers' : 'Text layers'}</h2>
        {layerList.length ? (
          <ul className={styles.layers}>
            {[...layerList].reverse().map((layer) => (
              <li key={layer.id}>
                <button
                  type="button"
                  className={styles.layer}
                  aria-pressed={layer.id === selected?.id}
                  onClick={() => {
                    store.setSelection([layer.id]);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && desktop && editableText && layer === selected) {
                      event.preventDefault();
                      event.stopPropagation();
                      onOpenText(selected);
                    }
                  }}
                >
                  <span>{layer.name || roleNames[layer.role]}</span>
                  {layer.hidden || layer.locked ? (
                    <span className={styles.layerState}>
                      {[layer.hidden && 'Hidden', layer.locked && 'Locked']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.hint}>There are no text layers in this design.</p>
        )}
      </section>

      {selected && editable && desktop ? (
        <section className={styles.section} aria-label="Layer actions">
          <div className={styles.actions}>
            {selected.role !== 'background' ? (
              <Button
                onClick={() => {
                  store.apply((document) => setHidden(document, selected.id, !selected.hidden));
                }}
              >
                {selected.hidden ? 'Show' : 'Hide'}
              </Button>
            ) : null}
            <Button
              onClick={() => {
                store.apply((document) => setLocked(document, selected.id, !selected.locked));
              }}
            >
              {selected.locked ? 'Unlock' : 'Lock'}
            </Button>
            {index > 0 ? (
              <>
                <Button
                  disabled={index === layers.length - 1}
                  onClick={() => {
                    store.apply((document) => reorderLayer(document, selected.id, 'forward'));
                  }}
                >
                  Move up
                </Button>
                <Button
                  disabled={index === 1}
                  onClick={() => {
                    store.apply((document) => reorderLayer(document, selected.id, 'backward'));
                  }}
                >
                  Move down
                </Button>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {selected?.type === 'text' && !selected.hidden ? (
        <section className={styles.section} aria-label="Text properties">
          <h2>Text</h2>
          <label className={styles.field}>
            Text content
            <textarea
              rows={4}
              value={text ?? selected.props.text}
              readOnly={!editableText}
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
          {editableText && desktop ? (
            <>
              <FontSize
                key={`${selected.id}:${String(selected.props.font_size)}`}
                size={selected.props.font_size}
                onChange={onTextProps}
              />
              <label className={styles.field}>
                Colour
                <input
                  type="color"
                  value={selected.props.colour}
                  onChange={(event) => {
                    onTextProps({ colour: event.currentTarget.value });
                  }}
                />
              </label>
              <label className={styles.field}>
                Alignment
                <select
                  value={selected.props.align}
                  onChange={(event) => {
                    const align = event.currentTarget.value;
                    if (align === 'left' || align === 'center' || align === 'right')
                      onTextProps({ align });
                  }}
                >
                  <option value="left">Left</option>
                  <option value="center">Centre</option>
                  <option value="right">Right</option>
                </select>
              </label>
            </>
          ) : null}
        </section>
      ) : null}

      {desktop &&
      selected?.role === 'background' &&
      selected.type === 'image' &&
      candidates.length ? (
        <section className={styles.section} aria-label="Background options">
          <h2>Background options</h2>
          {selected.locked && editable ? (
            <p className={styles.hint}>Unlock the background to switch images.</p>
          ) : null}
          <div className={styles.candidates}>
            {candidates.map((assetId, index) => {
              const url = urls.get(assetId)?.download_url;
              const active = assetId === selected.props.asset_id;
              const label = `Background option ${String(index + 1)}`;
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
  if (event.key !== 'Escape' && (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)))
    return;
  event.preventDefault();
  event.stopPropagation();
  finish(event.key === 'Enter');
}

function FontSize({
  size,
  onChange,
}: {
  size: number;
  onChange: (props: Partial<DesignTextProps>) => void;
}) {
  const [value, setValue] = useState(String(size));
  function finish(commit: boolean) {
    const next = Number(value);
    if (commit && Number.isFinite(next) && next >= 1) onChange({ font_size: next });
    setValue(String(size));
  }
  return (
    <label className={styles.field}>
      Font size (px)
      <input
        type="number"
        min="1"
        step="any"
        value={value}
        onChange={(event) => {
          setValue(event.currentTarget.value);
        }}
        onBlur={() => {
          finish(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            finish(true);
          } else finishField(event, finish);
        }}
      />
    </label>
  );
}
