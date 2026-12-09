import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../../api/ApiProvider';
import { useAssets } from '../../../api/assets';
import { inProgress } from '../../../api/captions';
import { ApiRequestError } from '../../../api/client';
import { useDesignAi, type DesignAiEdit, type DesignAiRun } from '../../../api/designAi';
import type { DesignDraft, DesignTarget } from '../../../api/designs';
import { getSourceUsage } from '../../../api/sourceUsage';
import { Button } from '../../../components/Button/Button';
import { photoAssetId, postPhotoBlock } from '../../assets/postPhotos';
import { patchLayerProps, type DesignLayer, type DesignLayerImage } from '../model';
import { layerLabel } from '../panels/layerLabel';
import panel from '../panels/EditorPanels.module.css';
import type { DesignSceneProps } from '../render/DesignScene';
import type { AutosaveController, CanvasCommand, CanvasStore } from '../store';
import { BackgroundOptions, PatchPreview, RewriteOptions, RunNotes } from './DesignAiResults';
import { getLayer, isOutOfDate, rewriteable } from './designAiEdits';
import styles from './AskAiPanel.module.css';
import { queryKeys } from '../../../api/queryKeys';

type Tool = { kind: 'background' } | { kind: 'rewrite'; layerId: string };

const progress = {
  submitted: 'Waiting for AI.',
  checking: 'Checking the result.',
  accepting: 'Preparing the result for review.',
};
const task = {
  comment: 'Reviewing your comment.',
  background: 'Creating backgrounds.',
  remove_background: 'Removing the background.',
  rewrite: 'Writing options.',
};

function cutoutTarget(layer: DesignLayer | undefined): layer is DesignLayerImage {
  return (
    layer?.type === 'image' && !layer.locked && layer.role !== 'logo' && !layer.props.mask_asset_id
  );
}

function requestError(error: Error) {
  if (error instanceof ApiRequestError) {
    switch (error.code) {
      case 'REVISION_CONFLICT':
        return 'The saved design changed. Reload the latest design and try again.';
      case 'CAPTION_NOT_APPROVED':
        return 'Approve the current caption in Caption review before asking AI to edit the design.';
      case 'DESIGN_IN_PROGRESS':
        return 'AI is already working on this design. Wait for it to finish or cancel it.';
      case 'OPERATION_FINISHED':
        return 'This request already finished. Check the result below.';
      case 'REWRITE_TARGET_INVALID':
        return 'Choose an unlocked headline, subhead, call to action, or tag with text.';
      case 'REMOVE_BACKGROUND_TARGET_INVALID':
        return 'Choose an unlocked image layer with a brand photo approved for use in posts.';
    }
  }
  return error.message;
}

export function AskAiPanel({
  target,
  draft,
  scene,
  store,
  autosave,
  selected,
  desktop,
  editable,
  textReady,
  editingText,
  captionPath,
  commitText,
}: {
  target: DesignTarget;
  draft: DesignDraft;
  scene: DesignSceneProps;
  store: CanvasStore;
  autosave: AutosaveController;
  selected: DesignLayer | undefined;
  desktop: boolean;
  editable: boolean;
  textReady: boolean;
  editingText?: string;
  captionPath: string;
  commitText: () => void;
}) {
  const client = useApiClient();
  const { brandId } = target;
  const { latest, action } = useDesignAi(client, target);
  const photoAsset = cutoutTarget(selected) ? selected.props.asset_id : undefined;
  const files = useAssets(client, brandId, false, !!photoAsset);
  const photo = files.isSuccess
    ? files.data.find((file) => file.kind === 'photo' && photoAssetId(file.id) === photoAsset)
    : undefined;
  const fileId = photo?.id ?? '';
  const revision = photo?.current_revision ?? 0;
  const usage = useQuery({
    queryKey: queryKeys.sourceUsage(brandId, fileId, revision),
    enabled: !!photo && revision > 0,
    queryFn: ({ signal }) => getSourceUsage(client, brandId, fileId, revision, signal),
  });
  const canRemove = !!photo && usage.isSuccess && !postPhotoBlock(brandId, photo, usage.data);
  const canRestore =
    selected?.type === 'image' && !selected.locked && !!selected.props.mask_asset_id;
  const run = latest.data?.run;
  const shownRun = desktop || run?.kind === 'remove_background' ? run : undefined;
  const working = inProgress(run);
  const busy = working || action.isPending;
  const disabled = !editable || busy || latest.isLoadingError || !latest.data;
  const [tool, setTool] = useState<{ operation: string | undefined; value: Tool | null }>();
  const [reviewed, setReviewed] = useState<{ operation: string; message: string }>();
  const [restoredLayer, setRestoredLayer] = useState<string>();
  const justRestored = !!restoredLayer && restoredLayer === selected?.id && !canRestore;
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  function stale(result: DesignAiRun) {
    const saved = autosave.getSnapshot();
    return (
      saved.revision !== result.draft_revision ||
      isOutOfDate(result, draft, store.getSnapshot().document, editingText)
    );
  }

  const outOfDate = !!shownRun && stale(shownRun);
  const reviewMessage =
    reviewed?.operation === shownRun?.operation_id ? reviewed?.message : undefined;
  const result = shownRun?.state === 'succeeded' && !reviewMessage ? shownRun : null;
  const cutout = result?.kind === 'remove_background' ? result.result : null;
  const cutoutLayer = cutout ? getLayer(scene.document, cutout.layer_id) : undefined;
  const routing = result?.kind === 'comment' ? result.result?.routing : undefined;
  const chosenTool = tool?.operation === run?.operation_id ? tool : undefined;
  const routedTool: Tool | null =
    !routing || outOfDate
      ? null
      : routing.target === 'background'
        ? { kind: 'background' }
        : routing.target === 'text_field' && routing.layer_id
          ? { kind: 'rewrite', layerId: routing.layer_id }
          : null;
  const activeTool = chosenTool ? chosenTool.value : routedTool;
  const rewriteLayer =
    activeTool?.kind === 'rewrite' ? getLayer(scene.document, activeTool.layerId) : undefined;
  const isRouted = !chosenTool && !!routedTool;

  function toggleTool(value: Tool) {
    const same =
      activeTool?.kind === value.kind &&
      (value.kind === 'background' ||
        (activeTool.kind === 'rewrite' && activeTool.layerId === value.layerId));
    setTool({ operation: run?.operation_id, value: same ? null : value });
  }

  async function send(edit: DesignAiEdit, source?: DesignAiRun | null) {
    if (disabled) return false;
    setRestoredLayer(undefined);
    try {
      await action.mutateAsync({
        edit,
        save: async () => {
          commitText();
          if (source && stale(source))
            throw new Error('This suggestion is out of date. Ask again.');
          const saved = await autosave.flush();
          if (saved.status !== 'saved')
            throw new Error('Save the design before asking AI. Try again once it’s saved.');
          if (
            edit.kind === 'rewrite' &&
            !rewriteable(getLayer(store.getSnapshot().document, edit.layer_id))
          )
            throw new Error('Choose an unlocked text layer with text to rewrite.');
          if (edit.kind === 'remove_background') {
            const layer = getLayer(store.getSnapshot().document, edit.layer_id);
            if (!canRemove || !cutoutTarget(layer) || layer.props.asset_id !== photoAsset)
              throw new Error(
                'Choose an unlocked image layer with a brand photo approved for use in posts.',
              );
          }
          return saved.revision;
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  function apply(command: CanvasCommand, allow: () => boolean) {
    if (disabled) return false;
    commitText();
    if (!allow()) return false;
    const before = store.getSnapshot().document;
    store.apply(command);
    return store.getSnapshot().document !== before;
  }

  function finishReview(operation: string, message: string) {
    setReviewed({ operation, message });
    heading.current?.focus();
  }

  if (!desktop && !canRemove && !canRestore && !shownRun && !justRestored) return null;

  return (
    <section
      className={[panel.section, styles.panel].join(' ')}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        event.stopPropagation();
      }}
    >
      <h2 id={titleId} ref={heading} tabIndex={-1}>
        Ask AI
      </h2>
      {desktop ? (
        <Prompt
          label="Tell the AI what to change"
          button="Send comment"
          disabled={disabled}
          onSend={(comment) => send({ kind: 'comment', comment })}
        />
      ) : null}
      <div className={panel.actions}>
        {desktop ? (
          <Button
            disabled={disabled}
            aria-expanded={activeTool?.kind === 'background'}
            onClick={() => {
              toggleTool({ kind: 'background' });
            }}
          >
            New background
          </Button>
        ) : null}
        {desktop && rewriteable(selected) ? (
          <Button
            disabled={disabled || !textReady}
            aria-label={`Rewrite ${layerLabel(selected)}`}
            aria-expanded={activeTool?.kind === 'rewrite' && activeTool.layerId === selected.id}
            onClick={() => {
              toggleTool({ kind: 'rewrite', layerId: selected.id });
            }}
          >
            Rewrite
          </Button>
        ) : null}
        {canRemove && selected ? (
          <Button
            disabled={disabled}
            onClick={() => {
              heading.current?.focus();
              void send({ kind: 'remove_background', layer_id: selected.id });
            }}
          >
            Remove background
          </Button>
        ) : null}
        {canRestore ? (
          <Button
            disabled={!editable || busy}
            onClick={() => {
              store.apply((document) =>
                patchLayerProps(document, selected.id, {
                  type: 'image',
                  props: { mask_asset_id: undefined },
                }),
              );
              setRestoredLayer(selected.id);
              heading.current?.focus();
            }}
          >
            Restore background
          </Button>
        ) : null}
      </div>

      {latest.isError ? (
        <div className={styles.result}>
          <p role="alert">Couldn’t check the latest AI request.</p>
          <Button
            disabled={latest.isFetching || action.isPending}
            onClick={() => void latest.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : null}
      <div role="status" aria-atomic="true">
        {action.isPending
          ? action.variables.edit === 'cancel'
            ? 'Cancelling request…'
            : 'Saving the draft and sending your request…'
          : run && working
            ? run.state === 'queued'
              ? 'AI request queued.'
              : run.stage
                ? progress[run.stage]
                : task[run.kind]
            : shownRun?.state === 'cancelled'
              ? 'AI request cancelled.'
              : latest.isPending
                ? 'Checking for an AI request…'
                : justRestored
                  ? 'Background restored.'
                  : (reviewMessage ??
                    (result?.result && !outOfDate ? 'AI suggestion ready for review.' : null))}
      </div>
      {working ? (
        <Button
          disabled={action.isPending}
          onClick={() => {
            action.mutate(
              { edit: 'cancel' },
              {
                onSuccess: () => {
                  heading.current?.focus();
                },
              },
            );
          }}
        >
          Cancel request
        </Button>
      ) : null}
      {action.error ? (
        <p className={styles.error} role="alert">
          {requestError(action.error)}
        </p>
      ) : null}
      {shownRun ? <RunNotes run={shownRun} document={scene.document} /> : null}
      {result && outOfDate && result.kind !== 'background' ? (
        <p role="status">This suggestion is out of date. Ask again for the current design.</p>
      ) : null}

      {routing?.target === 'caption' && !outOfDate ? (
        <div className={styles.result}>
          <p>
            Change the caption in Caption review. Editing it cancels the current caption approval.
          </p>
          <Link to={captionPath}>Open Caption review</Link>
        </div>
      ) : null}
      {routing?.target === 'ambiguous' && !outOfDate ? (
        <div className={styles.result}>
          <p role="status">{routing.clarifying_question || 'What would you like to change?'}</p>
          <p>Send another comment with your answer and the change you want.</p>
        </div>
      ) : null}
      {routing?.target === 'text_field' &&
      !outOfDate &&
      !rewriteable(getLayer(scene.document, routing.layer_id)) ? (
        <p role="status">
          Select an unlocked headline, subhead, call to action, or tag, then choose Rewrite.
        </p>
      ) : null}

      {activeTool?.kind === 'background' ? (
        <Prompt
          key={isRouted ? run?.operation_id : 'background'}
          label="Background instruction"
          button="Generate backgrounds"
          disabled={disabled}
          initial={isRouted ? routing?.constraint_text : undefined}
          hint="Generating options uses an image generation."
          onSend={(instruction) =>
            send({ kind: 'background', instruction }, isRouted ? result : null)
          }
        />
      ) : activeTool?.kind === 'rewrite' && rewriteable(rewriteLayer) ? (
        <Prompt
          key={isRouted ? run?.operation_id : rewriteLayer.id}
          label={`Instructions for ${layerLabel(rewriteLayer)}`}
          button="Write options"
          disabled={disabled || !textReady}
          initial={isRouted ? routing?.constraint_text : undefined}
          onSend={(comment) =>
            send({ kind: 'rewrite', layer_id: rewriteLayer.id, comment }, isRouted ? result : null)
          }
        />
      ) : null}

      {result?.kind === 'comment' && result.result?.routing.target === 'parameter' ? (
        <PatchPreview
          patch={result.result.patch}
          scene={scene}
          disabled={disabled || !textReady}
          stale={outOfDate}
          onApply={(command) => {
            if (apply(command, () => !stale(result)))
              finishReview(result.operation_id, 'Design change applied.');
          }}
          onDiscard={() => {
            finishReview(result.operation_id, 'Suggestion discarded.');
          }}
        />
      ) : null}
      {result?.kind === 'rewrite' && result.result ? (
        <RewriteOptions
          result={result.result}
          scene={scene}
          disabled={disabled || !textReady || outOfDate}
          onApply={(command) => {
            if (apply(command, () => !stale(result)))
              finishReview(result.operation_id, 'Rewrite applied.');
          }}
        />
      ) : null}
      {result?.kind === 'remove_background' && cutout && !outOfDate ? (
        <div className={styles.result} role="group" aria-label="Suggested cutout">
          {cutoutLayer ? <p>Remove the background from {layerLabel(cutoutLayer)}.</p> : null}
          <div className={panel.actions}>
            <Button
              variant="primary"
              disabled={disabled || !cutoutTarget(cutoutLayer)}
              onClick={() => {
                if (
                  apply(
                    (document) =>
                      patchLayerProps(document, cutout.layer_id, {
                        type: 'image',
                        props: { mask_asset_id: cutout.mask_asset_id },
                      }),
                    () =>
                      !stale(result) &&
                      cutoutTarget(getLayer(store.getSnapshot().document, cutout.layer_id)),
                  )
                )
                  finishReview(result.operation_id, 'Background removed.');
              }}
            >
              Apply cutout
            </Button>
            <Button
              onClick={() => {
                finishReview(result.operation_id, 'Suggestion discarded.');
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      ) : null}
      {result?.kind === 'background' && result.result?.asset_ids.length ? (
        <BackgroundOptions
          key={result.operation_id}
          target={target}
          run={result}
          document={scene.document}
          disabled={disabled}
          stale={outOfDate}
          revisionChanged={draft.draft_revision !== autosave.getSnapshot().revision}
          isStale={() => stale(result)}
          store={store}
          onApply={apply}
        />
      ) : result?.kind === 'background' && outOfDate ? (
        <p role="status">These backgrounds are out of date. Ask again for the current design.</p>
      ) : null}
      {result && !result.result ? (
        <p role="status">
          {result.kind === 'remove_background'
            ? 'AI returned no cutout. Try again.'
            : 'AI returned no suggestion. Try a more specific instruction.'}
        </p>
      ) : null}
    </section>
  );
}

function Prompt({
  label,
  button,
  disabled,
  initial,
  hint,
  onSend,
}: {
  label: string;
  button: string;
  disabled: boolean;
  initial?: string;
  hint?: string;
  onSend: (value: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState(initial ?? '');
  const id = useId();
  const unsupported = value.includes('\u0000') || /[\uD800-\uDFFF]/u.test(value);
  const invalid = value.trim().length === 0 || value.trim().length > 500 || unsupported;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && !invalid && (await onSend(value.trim()))) setValue('');
  }

  return (
    <form className={styles.prompt} onSubmit={(event) => void submit(event)}>
      <label className={panel.field}>
        {label}
        <textarea
          rows={3}
          maxLength={500}
          required
          value={value}
          readOnly={disabled}
          aria-invalid={unsupported || undefined}
          aria-describedby={
            [hint ? id : '', unsupported ? `${id}-error` : ''].filter(Boolean).join(' ') ||
            undefined
          }
          onChange={(event) => {
            setValue(event.currentTarget.value);
          }}
        />
      </label>
      {hint ? (
        <p className={panel.hint} id={id}>
          {hint}
        </p>
      ) : null}
      {unsupported ? (
        <p className={styles.error} id={`${id}-error`} role="alert">
          Remove any invalid characters and try again.
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={disabled || invalid}>
        {button}
      </Button>
    </form>
  );
}
