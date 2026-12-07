import { useState } from 'react';
import type { DesignAiRun } from '../../../api/designAi';
import type { DesignTarget } from '../../../api/designs';
import { Button } from '../../../components/Button/Button';
import { editText } from '../interaction/editLayer';
import { replaceAsset, type ContentAssetId, type DesignDocument } from '../model';
import { equalValues } from '../model/equalValues';
import panel from '../panels/EditorPanels.module.css';
import { layerLabel } from '../panels/layerLabel';
import { DesignScene, type DesignSceneProps } from '../render/DesignScene';
import { useDesignAssetLinks } from '../render/useDesignResources';
import type { CanvasCommand, CanvasStore } from '../store';
import {
  applyDesignPatch,
  describePatch,
  getBackground,
  getLayer,
  rewriteable,
  type DesignPatch,
} from './designAiEdits';
import styles from './AskAiPanel.module.css';

/** AI warnings name layers by ID; show the names the layers list uses. */
function withLayerName(warning: string, document: DesignDocument) {
  const id = /^([^:\s]+): /u.exec(warning)?.[1];
  const layer = id ? document.layers.find((item) => item.id === id) : undefined;
  return id && layer ? `${layerLabel(layer)}${warning.slice(id.length)}` : warning;
}

export function RunNotes({ run, document }: { run: DesignAiRun; document: DesignDocument }) {
  const needsInput = run.kind === 'background' ? run.result?.needs_input : null;
  const warnings = run.result?.warnings;
  return (
    <>
      {needsInput?.length ? (
        <div role="status">
          <p>AI needs more information. Add it to the background instruction and try again.</p>
          <ul className={styles.list}>
            {needsInput.map((item, index) => (
              <li key={index}>
                {/^[a-z0-9]+(?:_[a-z0-9]+)+$/u.test(item) ? item.replaceAll('_', ' ') : item}
              </li>
            ))}
          </ul>
        </div>
      ) : run.state === 'failed' ? (
        <p className={styles.error} role="alert">
          {run.failure || 'AI couldn’t finish your request. Try again.'}
        </p>
      ) : null}
      {warnings?.length ? (
        <ul className={styles.list} aria-label="AI warnings">
          {warnings.map((item, index) => (
            <li key={index}>{withLayerName(item, document)}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export function PatchPreview({
  patch,
  scene,
  disabled,
  stale,
  onApply,
  onDiscard,
}: {
  patch: DesignPatch | null;
  scene: DesignSceneProps;
  disabled: boolean;
  stale: boolean;
  onApply: (command: CanvasCommand) => void;
  onDiscard: () => void;
}) {
  if (stale) return <Button onClick={onDiscard}>Discard</Button>;
  if (!patch || !scene.measure)
    return <p role="status">AI couldn’t suggest a change to preview.</p>;
  const measure = scene.measure;
  const command = (document: DesignDocument) => applyDesignPatch(document, patch, measure);
  const after = disabled ? scene.document : command(scene.document);
  const from = getLayer(scene.document, patch.layer_id);
  const to = getLayer(after, patch.layer_id);
  const changes = from && to && after !== scene.document ? describePatch(from, to) : [];
  return (
    <div className={styles.result} aria-label="Suggested design change" role="group">
      {changes.length && from ? (
        <>
          <h3>{layerLabel(from)}</h3>
          <ul className={styles.list}>
            {changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
          <div className={styles.previews}>
            <figure aria-label="Before preview">
              <div aria-hidden="true">
                <DesignScene {...scene} />
              </div>
              <figcaption>Before</figcaption>
            </figure>
            <figure aria-label="After preview">
              <div aria-hidden="true">
                <DesignScene {...scene} document={after} />
              </div>
              <figcaption>After</figcaption>
            </figure>
          </div>
        </>
      ) : (
        <p role="status">
          {disabled
            ? 'The preview will be available when the editor is ready.'
            : 'This suggestion makes no visible changes to the layer.'}
        </p>
      )}
      <div className={panel.actions}>
        <Button
          variant="primary"
          disabled={disabled || !changes.length}
          onClick={() => {
            onApply(command);
          }}
        >
          Apply
        </Button>
        <Button onClick={onDiscard}>Discard</Button>
      </div>
    </div>
  );
}

type Rewrite = NonNullable<Extract<DesignAiRun, { kind: 'rewrite' }>['result']>;

export function RewriteOptions({
  result,
  scene,
  disabled,
  onApply,
}: {
  result: Rewrite;
  scene: DesignSceneProps;
  disabled: boolean;
  onApply: (command: CanvasCommand) => void;
}) {
  const layer = getLayer(scene.document, result.layer_id);
  const measure = scene.measure;
  if (!result.options.length)
    return <p role="status">AI returned no rewrite options. Try a more specific instruction.</p>;
  return (
    <div className={styles.result}>
      <h3>{layer ? `Rewrite options for ${layerLabel(layer)}` : 'Rewrite options'}</h3>
      <ol className={styles.options}>
        {result.options.map((option, index) => (
          <li className={styles.option} key={index}>
            <p dir="auto">{option.text}</p>
            <p className={panel.hint}>{option.why}</p>
            <Button
              disabled={
                disabled || !measure || !rewriteable(layer) || option.text === layer.props.text
              }
              onClick={() => {
                if (measure)
                  onApply((document) =>
                    editText(document, result.layer_id, { text: option.text }, measure),
                  );
              }}
            >
              Use option {index + 1}
            </Button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function BackgroundOptions({
  target,
  run,
  document,
  disabled,
  stale,
  revisionChanged,
  isStale,
  store,
  onApply,
}: {
  target: DesignTarget;
  run: Extract<DesignAiRun, { kind: 'background' }>;
  document: DesignDocument;
  disabled: boolean;
  stale: boolean;
  revisionChanged: boolean;
  isStale: () => boolean;
  store: CanvasStore;
  onApply: (command: CanvasCommand, allow: () => boolean) => boolean;
}) {
  const [original, setOriginal] = useState<DesignDocument>();
  const ids = [...new Set(run.result?.asset_ids)];
  const links = useDesignAssetLinks(target.brandId, ids);
  const background = getBackground(document);
  const active = background?.type === 'image' ? background.props.asset_id : undefined;
  function replaceBackground(current: DesignDocument, id: ContentAssetId) {
    const layer = getBackground(current);
    return layer ? replaceAsset(current, layer.id, id, { allowLockedBackground: true }) : current;
  }

  // Keep the batch available across our own picks and undo, even after they autosave.
  function canSwitch(current: DesignDocument) {
    if (!original || run.stale || revisionChanged) return false;
    if (equalValues(original, current)) return true;
    const layer = getBackground(current);
    return (
      layer?.type === 'image' &&
      ids.includes(layer.props.asset_id) &&
      equalValues(replaceBackground(original, layer.props.asset_id), current)
    );
  }
  const older = (stale || !!original) && !canSwitch(document);

  function choose(id: ContentAssetId) {
    let before = store.getSnapshot().document;
    if (
      onApply(
        (current) => {
          before = current;
          return replaceBackground(current, id);
        },
        () => (original ? canSwitch(store.getSnapshot().document) : !isStale()),
      )
    )
      setOriginal(original ?? before);
  }

  return (
    <div className={styles.result}>
      <h3>Generated backgrounds</h3>
      {older ? (
        <p role="status">These backgrounds are out of date. Ask again for the current design.</p>
      ) : null}
      {!background ? <p role="status">This design has no background layer to replace.</p> : null}
      {links.isFetching ? <p role="status">Loading background previews…</p> : null}
      {links.isError ? (
        <div>
          <p role="alert">Couldn’t load background previews.</p>
          <Button disabled={links.isFetching} onClick={() => void links.refetch()}>
            Retry previews
          </Button>
        </div>
      ) : null}
      <div className={panel.candidates}>
        {ids.map((id, index) => {
          const url = links.data?.assets.find(({ asset_id }) => asset_id === id)?.download_url;
          const label = `Background option ${String(index + 1)}`;
          return (
            <button
              key={id}
              type="button"
              className={panel.candidate}
              aria-label={label}
              aria-pressed={id === active}
              disabled={disabled || older || !background || !url}
              onClick={() => {
                choose(id);
              }}
            >
              {url ? <img src={url} alt="" /> : null}
              <span>
                {index + 1}
                {id === active ? ' · In use' : !url && !links.isFetching ? ' · Unavailable' : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
