import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { isRevisionConflict } from '../../api/captions';
import { ApiRequestError } from '../../api/client';
import {
  freezeDesign,
  getDesign,
  isDesignEditable,
  isDesignWriteForbidden,
  restoreDesign,
  saveDesign,
  useDesign,
  useDesignGeneration,
  type DesignDraft,
  type DesignTarget,
} from '../../api/designs';
import { usePost, type Post } from '../../api/posts';
import { useStrategyAnswers } from '../../api/strategy';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { parseDesignEditorOrigin, postPath } from '../../app/routes';
import { NotFound } from '../../app/NotFound';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { useFocusAfterClose } from '../../components/Dialog/useFocusAfterClose';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import {
  useUnsavedChangesGuard,
  LeaveWithoutSavingDialog,
} from '../../components/UnsavedChanges/UnsavedChanges';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { AskAiPanel } from './ai/AskAiPanel';
import { CropDialog } from './images/CropDialog';
import { ImagePicker } from './images/ImagePicker';
import { RejectedAssets, RejectedDesignAssets } from './images/RejectedAssets';
import { CanvasStage, type InlineText } from './interaction/CanvasStage';
import { editText } from './interaction/editLayer';
import { canvasShortcut } from './interaction/shortcuts';
import { createBrowserMeasurer, type MeasureText } from './layout';
import {
  addLayer,
  createImageLayer,
  patchLayerProps,
  removeLayer,
  removeLayers,
  replaceAsset,
  type DesignLayerImage,
  type DesignLayerText,
} from './model';
import { removeRejectedAssetLayer } from './model/operations';
import { readBrandStyle } from './panels/brandStyle';
import { DesignReviewPanels } from './panels/DesignReviewPanels';
import { EditorPanels } from './panels/EditorPanels';
import { layerLabel } from './panels/layerLabel';
import { Toolbar } from './panels/Toolbar';
import type { SceneImage } from './render/sceneResources';
import { useDesignResources } from './render/useDesignResources';
import { layoutFontRequirements } from './variants/applyTemplate';
import { posterTemplates } from './variants/templates';
import {
  createAutosaveController,
  createCanvasStore,
  useCanvasStore,
  type CanvasCommand,
} from './store';
import styles from './DesignEditor.module.css';
import { queryKeys } from '../../api/queryKeys';

const narrowQuery = '(width < 900px)';
const exportStatus = {
  queued: 'Export queued',
  running: 'Exporting PNG…',
  succeeded: 'PNG ready',
  failed: 'Export failed',
};

function subscribeToViewport(change: () => void) {
  const media = window.matchMedia(narrowQuery);
  media.addEventListener('change', change);
  return () => {
    media.removeEventListener('change', change);
  };
}

function isDesktop() {
  return !window.matchMedia(narrowQuery).matches;
}

export function DesignEditor() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const { postId = '' } = useParams();
  const target = { brandId: brand.id, postId };
  const post = usePost(client, brand.id, postId);
  const draft = useDesign(client, target, true);
  const [search] = useSearchParams();
  // Back to the stage the editor was opened from: the canvas, or final approval.
  const back = postPath(brand.slug, postId, parseDesignEditorOrigin(search.get('from')));
  if (post.error?.status === 404 || post.error?.status === 400 || draft.data === null)
    return <NotFound />;
  if (!post.data || !draft.data) {
    const error = post.error ?? draft.error;
    return (
      <>
        <Link className={styles.back} to={back}>
          Back to post
        </Link>
        <PageHeader title="Visual editor" />
        {error ? (
          <div className={styles.alert} role="alert">
            <p>Couldn’t open the design. {error.message}</p>
            <Button
              onClick={() => {
                if (post.error) void post.refetch();
                if (draft.error) void draft.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : (
          <p role="status">Loading design…</p>
        )}
      </>
    );
  }
  return (
    <EditorSession key={postId} post={post.data} draft={draft.data} target={target} back={back} />
  );
}

type TextDraft = InlineText & { source: 'canvas' | 'panel' };
type Pending = 'freeze' | 'restore' | 'reload';
type VersionInfo = DesignDraft['versions'][number];
type ImageTool =
  | { mode: 'add' }
  | { mode: 'replace'; layerId: string }
  | { mode: 'crop'; layerId: string; image: SceneImage };

function EditorSession({
  post,
  draft,
  target,
  back,
}: {
  post: Post;
  draft: DesignDraft;
  target: DesignTarget;
  back: string;
}) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const cache = useQueryClient();
  const timeZone = useDisplayTimeZone();
  const desktop = useSyncExternalStore(subscribeToViewport, isDesktop);
  const queryKey = queryKeys.design(target);
  const [autosave] = useState(() =>
    createAutosaveController({
      initialRevision: draft.draft_revision,
      save: async (document, expected_revision) => {
        const saved = await saveDesign(client, target, { document, expected_revision }).catch(
          (error: unknown) => {
            if (
              error instanceof ApiRequestError &&
              error.status === 400 &&
              error.code === 'INVALID_DESIGN_ASSET'
            ) {
              throw new RejectedDesignAssets(document);
            }
            throw error;
          },
        );
        await cache.cancelQueries({ queryKey, exact: true });
        cache.setQueryData(queryKey, saved);
        return { revision: saved.draft_revision };
      },
    }),
  );
  const [store, setStore] = useState(() => createCanvasStore(draft.document, autosave));
  const saved = useSyncExternalStore(autosave.subscribe, autosave.getSnapshot);
  const snapshot = useCanvasStore(store);
  const generation = useDesignGeneration(client, target);
  const candidates = generation.data?.generation?.result?.background_candidates ?? [];
  const [layoutsOpen, setLayoutsOpen] = useState(false);
  const measureRef = useRef<MeasureText | null>(null);
  const measure = useCallback<MeasureText>((text, props) => {
    measureRef.current ??= createBrowserMeasurer();
    return measureRef.current(text, props);
  }, []);
  const [text, setText] = useState<TextDraft | null>(null);
  const currentText = useRef<TextDraft | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [writeError, setWriteError] = useState<unknown>(null);
  const [versionConflict, setVersionConflict] = useState(false);
  const [notice, setNotice] = useState('');
  const [restore, setRestore] = useState<VersionInfo | null>(null);
  const [imageTool, setImageTool] = useState<ImageTool>();
  const [usageUnsaved, setUsageUnsaved] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const textTrigger = useRef<HTMLElement | null>(null);
  const imageTrigger = useRef<HTMLElement | null>(null);
  const restoreTrigger = useRef<HTMLButtonElement>(null);
  const versionsToggle = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const saveError = 'error' in saved ? saved.error : null;
  const conflict = saved.status === 'conflict' || versionConflict;
  const permissionDenied = isDesignWriteForbidden(writeError) || isDesignWriteForbidden(saveError);
  const allowed = isDesignEditable(post, draft, brand) && !permissionDenied;
  const editable = allowed && !pending && !restore && !conflict;
  const strategy = useStrategyAnswers(client, target.brandId, allowed);
  const brandStyle = useMemo(() => readBrandStyle(strategy.data), [strategy.data]);
  const layoutFonts = useMemo(
    () =>
      layoutsOpen
        ? layoutFontRequirements(snapshot.document, posterTemplates, brandStyle.layoutFonts)
        : [],
    [layoutsOpen, snapshot.document, brandStyle.layoutFonts],
  );
  const resources = useDesignResources(target.brandId, snapshot.document, candidates, layoutFonts);
  const scene = {
    document: snapshot.document,
    images: resources.images,
    fonts: resources.fonts,
    measure,
  };
  const selected =
    snapshot.selection.length === 1 || !desktop
      ? snapshot.document.layers.find(({ id }) => id === snapshot.selection[0])
      : undefined;
  const textChanged = text !== null && text.text !== text.layer.props.text;
  const cropLayer =
    imageTool?.mode === 'crop' && selected?.id === imageTool.layerId && selected.type === 'image'
      ? selected
      : undefined;
  const cropImage =
    cropLayer && imageTool?.mode === 'crop'
      ? (resources.images.get(cropLayer.props.asset_id) ?? imageTool.image)
      : undefined;
  const designUnsaved = saved.status !== 'saved' || textChanged || !!pending;
  const blocked = useUnsavedChangesGuard(designUnsaved || usageUnsaved);
  const imageOpen = !!(
    editable &&
    imageTool &&
    (imageTool.mode !== 'crop' || (cropLayer && cropImage))
  );
  const focusAfterImage = useFocusAfterClose(imageOpen);
  const focusAfterRestore = useFocusAfterClose(!!restore);
  const focusAfterText = useFocusAfterClose(desktop && text?.source === 'canvas');
  const focusAfterStay = useFocusAfterClose(blocked.state === 'blocked');
  useEffect(
    () => () => {
      autosave.reset(autosave.getSnapshot().revision);
    },
    [autosave],
  );

  function setTextDraft(value: TextDraft | null) {
    currentText.current = value;
    setText(value);
  }

  function closeText(commit: boolean, restoreFocus = false) {
    const current = currentText.current;
    if (!current) return;
    setTextDraft(null);
    if (commit && current.text !== current.layer.props.text) {
      store.apply((document) =>
        editText(document, current.layer.id, { text: current.text || ' ' }, measure),
      );
    }
    if (restoreFocus) focusAfterText(() => returnTarget(textTrigger.current));
  }

  function openText(layer: DesignLayerText) {
    if (!editable || resources.fontsPending || layer.locked || layer.hidden) return;
    const active = document.activeElement;
    textTrigger.current =
      active instanceof HTMLElement && editor.current?.contains(active) ? active : null;
    store.setSelection([layer.id]);
    setTextDraft({ source: 'canvas', layer, text: layer.props.text });
  }

  function returnTarget(trigger: HTMLElement | null) {
    if (trigger?.isConnected && !trigger.matches(':disabled')) return trigger;
    return stage.current?.hasAttribute('tabindex') ? stage.current : heading.current;
  }

  function deleteSelection() {
    const { selection } = store.getSnapshot();
    const id = selection[0];
    if (id === undefined) return;
    applyDeletion((document) =>
      selection.length === 1 ? removeLayer(document, id) : removeLayers(document, selection),
    );
  }

  function applyDeletion(command: CanvasCommand) {
    const before = store.getSnapshot();
    store.apply(command);
    const after = store.getSnapshot();
    if (before.document === after.document) return;
    const rows = Array.from(
      editor.current?.querySelectorAll<HTMLButtonElement>('[data-layer-select]') ?? [],
    );
    const remaining = new Set(after.document.layers.map((layer) => layer.id));
    const survives = (button: HTMLButtonElement) => remaining.has(button.dataset.layerSelect ?? '');
    const firstRemoved = rows.findIndex((button) => !survives(button));
    const next =
      firstRemoved < 0
        ? null
        : (rows.slice(firstRemoved + 1).find(survives) ??
          rows.slice(0, firstRemoved).reverse().find(survives));
    returnTarget(next ?? null)?.focus();
  }

  function openImageTool(tool: ImageTool, trigger: HTMLElement) {
    if (!editable || !desktop) return;
    imageTrigger.current = trigger;
    closeText(true);
    setImageTool(tool);
  }

  function openCrop(layer: DesignLayerImage, trigger: HTMLElement) {
    const image = resources.images.get(layer.props.asset_id);
    if (!editable || !desktop || layer.locked || !image) return;
    store.setSelection([layer.id]);
    openImageTool({ mode: 'crop', layerId: layer.id, image }, trigger);
  }

  function closeImageTool() {
    setImageTool(undefined);
    focusAfterImage(() => returnTarget(imageTrigger.current));
  }

  function replaceDraft(latest: DesignDraft) {
    cache.setQueryData(queryKey, latest);
    autosave.reset(latest.draft_revision);
    setVersionConflict(false);
    setStore(createCanvasStore(latest.document, autosave));
    setTextDraft(null);
    setImageTool(undefined);
  }

  function closeRestore(restored = false) {
    setRestore(null);
    focusAfterRestore(() =>
      returnTarget(restored ? versionsToggle.current : restoreTrigger.current),
    );
  }

  async function write(action: Pending, version?: VersionInfo) {
    closeText(true);
    setPending(action);
    setWriteError(null);
    setNotice('');
    try {
      if (action === 'reload') {
        await cache.cancelQueries({ queryKey, exact: true });
        const latest = await getDesign(client, target);
        if (!latest) throw new Error('The latest design is no longer available.');
        replaceDraft(latest);
        setNotice('Latest design loaded.');
        return;
      }
      const flushed = await autosave.flush();
      if (flushed.status !== 'saved') return;
      if (action === 'restore' && version) {
        const latest = await restoreDesign(client, target, version.number, flushed.revision);
        await cache.cancelQueries({ queryKey, exact: true });
        replaceDraft(latest);
        closeRestore(true);
        setNotice(`Version ${String(version.number)} restored to the draft.`);
      } else {
        const { number, caption_revision_id, created_at, render } = await freezeDesign(
          client,
          target,
          flushed.revision,
        );
        await cache.cancelQueries({ queryKey, exact: true });
        cache.setQueryData<DesignDraft>(
          queryKey,
          (previous) =>
            previous && {
              ...previous,
              versions: [
                { number, caption_revision_id, created_at, render },
                ...previous.versions.filter((v) => v.number !== number),
              ],
            },
        );
        setNotice(
          `Version ${String(number)} saved. Go to Final approval on the post page to approve it.`,
        );
      }
    } catch (error) {
      setWriteError(error);
      if (error instanceof ApiRequestError && isRevisionConflict(error)) setVersionConflict(true);
    } finally {
      setPending(null);
    }
  }

  const history = allowed ? (
    <Toolbar className={styles.history} label="Design history">
      <Button
        aria-disabled={!editable || !snapshot.canUndo}
        onClick={() => {
          if (!editable) return;
          closeText(true);
          store.undo();
        }}
      >
        Undo
      </Button>
      <Button
        aria-disabled={!editable || !snapshot.canRedo}
        onClick={() => {
          if (!editable) return;
          closeText(true);
          store.redo();
        }}
      >
        Redo
      </Button>
      <Button
        variant="primary"
        aria-disabled={!editable || resources.fontsPending}
        onClick={() => {
          if (editable && !resources.fontsPending) void write('freeze');
        }}
      >
        {pending === 'freeze' ? 'Saving version…' : 'Save version'}
      </Button>
    </Toolbar>
  ) : null;
  const saveStatus =
    allowed || saveError ? (
      <p className={styles.saveStatus} role="status">
        {conflict
          ? 'Save conflict'
          : saved.status === 'saved'
            ? 'Saved'
            : saved.status === 'error'
              ? 'Save failed'
              : 'Saving…'}
      </p>
    ) : null;
  const saveNotice = (
    <div className={styles.notice} role="status">
      {notice && <p className={styles.note}>{notice}</p>}
    </div>
  );

  const selectionStatus = selected
    ? `${layerLabel(selected)} selected.`
    : snapshot.selection.length
      ? `${String(snapshot.selection.length)} layers selected.`
      : 'No layer selected.';

  return (
    <div
      ref={editor}
      className={styles.editor}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement && !event.target.closest('dialog')) {
          previousFocus.current = event.target;
        }
      }}
      onKeyDown={(event) => {
        if (editable && desktop && !imageTool)
          canvasShortcut(event, store, selected, openText, deleteSelection);
      }}
    >
      <header className={styles.top}>
        <div>
          <Link className={styles.back} to={back}>
            Back to post
          </Link>
          <h1 ref={heading} tabIndex={-1}>
            {post.name}
          </h1>
        </div>
        <div className={styles.actions}>
          {desktop && saveStatus}
          {desktop && history}
          <details className={styles.versions}>
            <summary ref={versionsToggle}>Versions</summary>
            <div className={styles.versionList}>
              {draft.versions.length ? (
                <ul aria-label="Saved versions">
                  {draft.versions.map((version) => (
                    <li key={version.number}>
                      <div>
                        Version {version.number}
                        <br />
                        <time dateTime={version.created_at}>
                          {new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone }).format(
                            new Date(version.created_at),
                          )}
                        </time>
                        <p className={styles.exportStatus}>{exportStatus[version.render.state]}</p>
                      </div>
                      {allowed && desktop ? (
                        <Button
                          aria-label={`Restore version ${String(version.number)}`}
                          disabled={!editable || resources.fontsPending}
                          onClick={(event) => {
                            restoreTrigger.current = event.currentTarget;
                            setWriteError(null);
                            setRestore(version);
                          }}
                        >
                          Restore
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No saved versions yet.</p>
              )}
            </div>
          </details>
        </div>
      </header>

      {desktop && saveNotice}
      <p className="visually-hidden" role="status">
        {selectionStatus}
      </p>
      {!allowed ? <p className={styles.note}>This design is read-only.</p> : null}
      {draft.caption_changed ? (
        <p className={styles.note}>The approved caption changed after this visual was created.</p>
      ) : null}
      {resources.failedFonts.length ? (
        <p className={styles.note} role="status">
          Couldn’t load {resources.failedFonts.join(', ')}.
        </p>
      ) : null}
      {resources.links.error ? (
        <div className={styles.alert} role="alert">
          <p>Couldn’t refresh design files.</p>
          <Button
            disabled={resources.links.isFetching}
            onClick={() => void resources.links.refetch()}
          >
            Retry files
          </Button>
        </div>
      ) : null}
      {conflict ? (
        <div className={styles.alert} role="alert">
          <p>The draft changed elsewhere. Reloading the latest draft discards your local edits.</p>
          <Button disabled={!!pending} onClick={() => void write('reload')}>
            Reload latest
          </Button>
        </div>
      ) : null}
      {saveError instanceof RejectedDesignAssets ? (
        <RejectedAssets
          brandId={target.brandId}
          rejected={saveError}
          document={snapshot.document}
          onRetry={editable ? () => void autosave.flush() : undefined}
          onRemove={
            editable && desktop
              ? (id) => {
                  applyDeletion((document) => removeRejectedAssetLayer(document, id));
                }
              : undefined
          }
        />
      ) : saved.status === 'error' ? (
        <div className={styles.alert} role="alert">
          <p>
            Couldn’t save your changes.
            {permissionDenied ? ' Your changes are still on this page.' : ''}
          </p>
          {allowed ? (
            <Button disabled={!!pending} onClick={() => void autosave.flush()}>
              Retry save
            </Button>
          ) : null}
        </div>
      ) : null}
      {writeError &&
      !restore &&
      !(writeError instanceof ApiRequestError && isRevisionConflict(writeError)) ? (
        <p className={styles.alert} role="alert">
          {writeError instanceof Error ? writeError.message : 'The request failed. Try again.'}
        </p>
      ) : null}

      <div className={styles.workbench}>
        <CanvasStage
          stage={stage}
          scene={scene}
          snapshot={snapshot}
          store={store}
          editable={editable && !resources.fontsPending}
          canAdd={editable}
          desktop={desktop}
          inline={desktop && text?.source === 'canvas' ? text : null}
          onAddImage={(trigger) => {
            openImageTool({ mode: 'add' }, trigger);
          }}
          onOpenCrop={openCrop}
          onOpenText={openText}
          onChangeText={(value) => {
            if (currentText.current) setTextDraft({ ...currentText.current, text: value });
          }}
          onCloseText={closeText}
        />
        <EditorPanels
          snapshot={snapshot}
          store={store}
          selected={selected}
          editable={editable}
          desktop={desktop}
          textReady={!resources.fontsPending}
          text={
            text && (!desktop || text.source === 'panel') && text.layer.id === selected?.id
              ? text.text
              : undefined
          }
          candidates={candidates}
          urls={resources.assets}
          brandColours={brandStyle.colours}
          brandFonts={brandStyle.fonts}
          measure={measure}
          prepareFont={resources.prepareFont}
          canCrop={selected?.type === 'image' && resources.images.has(selected.props.asset_id)}
          onOpenCrop={openCrop}
          onReplaceImage={(layerId, trigger) => {
            openImageTool({ mode: 'replace', layerId }, trigger);
          }}
          onTextChange={(value) => {
            if (selected?.type === 'text' && editable)
              setTextDraft({ source: 'panel', layer: selected, text: value });
          }}
          onTextEnd={closeText}
          onOpenText={openText}
          onDelete={deleteSelection}
          aiPanel={
            allowed ? (
              <AskAiPanel
                target={target}
                draft={draft}
                scene={scene}
                store={store}
                autosave={autosave}
                selected={selected}
                desktop={desktop}
                editable={editable}
                textReady={!resources.fontsPending}
                editingText={textChanged ? text.layer.id : undefined}
                captionPath={postPath(brand.slug, target.postId, 'caption')}
                commitText={() => {
                  closeText(true);
                }}
              />
            ) : null
          }
          phoneSaveControls={
            <>
              {history}
              {saveStatus}
              {saveNotice}
            </>
          }
        />
      </div>
      <DesignReviewPanels
        scene={scene}
        resources={resources}
        brandStyle={brandStyle}
        layoutsOpen={layoutsOpen}
        onLayoutsOpen={setLayoutsOpen}
        store={store}
        editable={editable}
      />

      {editable && imageTool && imageTool.mode !== 'crop' ? (
        <ImagePicker
          brandId={target.brandId}
          title={imageTool.mode === 'replace' ? 'Replace image' : 'Add image'}
          onClose={closeImageTool}
          onUnsavedChange={setUsageUnsaved}
          onChoose={(assetId, name) => {
            if (imageTool.mode === 'replace') {
              store.apply((document) => replaceAsset(document, imageTool.layerId, assetId));
            } else {
              const layer = {
                ...createImageLayer(store.getSnapshot().document, assetId),
                name: Array.from(name).slice(0, 80).join(''),
              };
              store.apply((document) => addLayer(document, layer));
              store.setSelection([layer.id]);
            }
            closeImageTool();
          }}
        />
      ) : null}
      {editable && cropLayer && cropImage ? (
        <CropDialog
          key={cropLayer.id}
          layer={cropLayer}
          image={cropImage}
          onClose={closeImageTool}
          onApply={(crop) => {
            store.apply((document) =>
              patchLayerProps(document, cropLayer.id, { type: 'image', props: { crop } }),
            );
            closeImageTool();
          }}
        />
      ) : null}
      {restore ? (
        <Dialog
          title={`Restore version ${String(restore.number)}?`}
          onClose={() => {
            closeRestore();
          }}
          dismissDisabled={!!pending}
        >
          <p>This replaces the current draft with the saved version.</p>
          {writeError ? (
            <p className={styles.alert} role="alert">
              {writeError instanceof Error ? writeError.message : 'Couldn’t restore this version.'}
            </p>
          ) : null}
          {saved.status === 'error' || conflict ? (
            <p role="alert">Close this dialog and resolve the save problem before restoring.</p>
          ) : null}
          <div className={styles.actions}>
            <Button
              disabled={!!pending}
              onClick={() => {
                closeRestore();
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!!pending || conflict || !allowed || !desktop}
              onClick={() => void write('restore', restore)}
            >
              {pending === 'restore' ? 'Restoring…' : 'Restore version'}
            </Button>
          </div>
        </Dialog>
      ) : null}
      <LeaveWithoutSavingDialog
        blocker={blocked}
        onStay={() => {
          focusAfterStay(() => returnTarget(previousFocus.current));
        }}
      >
        {designUnsaved ? <p>Your latest design edits may be lost.</p> : null}
        {usageUnsaved ? <p>Your latest photo usage edits may be lost.</p> : null}
      </LeaveWithoutSavingDialog>
    </div>
  );
}
