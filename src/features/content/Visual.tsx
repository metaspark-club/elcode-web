import { useQueries, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useAssets } from '../../api/assets';
import { inProgress } from '../../api/captions';
import type { ApiRequestError } from '../../api/client';
import {
  designKey,
  isDesignEditable,
  isDesignWriteForbidden,
  useDesignGeneration,
  useVisualAction,
  type DesignDraft,
  type DesignTarget,
  type GenerateVisual,
} from '../../api/designs';
import { postQueryKey, postsQueryKey, type Post } from '../../api/posts';
import { getSourceUsage, sourceUsageKey } from '../../api/sourceUsage';
import { ButtonLink } from '../../app/ButtonLink';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { postDesignPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { RefreshNotice } from '../../components/RefreshNotice/RefreshNotice';
import { DesignScene } from '../canvas/render';
import { useDesignResources } from '../canvas/render/useDesignResources';
import styles from './Content.module.css';
import visualStyles from './Visual.module.css';

type Mode = NonNullable<GenerateVisual['background_mode']>;
const stages = {
  submitted: 'The visual request has been sent.',
  checking: 'Preparing the background and poster copy.',
  accepting: 'Checking and saving the visual draft.',
};

function inputMessage(item: string) {
  switch (item) {
    case 'selected_asset_ids':
      return 'Choose a photo approved for use in posts, or pick another background.';
    case 'template_preference':
      return 'Choose a different background and try again.';
    case 'approved_caption':
    case 'caption':
      return 'Review and approve the caption before trying again.';
    default:
      return /^[a-z0-9_]+$/u.test(item)
        ? 'Add more detail to the content brief, review the caption and try again.'
        : item;
  }
}

export function Visual({
  post,
  design,
}: {
  post: Post;
  design: UseQueryResult<DesignDraft | null, ApiRequestError>;
}) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const cache = useQueryClient();
  const id = useId();
  const target = { brandId: brand.id, postId: post.id };
  const editable = isDesignEditable(post, design.data, brand);
  const generation = useDesignGeneration(client, target, editable || !!design.data);
  const run = generation.data?.generation;
  const completedId = run?.state === 'succeeded' ? run.operation_id : undefined;
  const { id: postId } = post;
  const brandId = brand.id;
  useEffect(() => {
    if (!completedId) return;
    void cache.invalidateQueries({ queryKey: designKey({ brandId, postId }), exact: true });
    void cache.invalidateQueries({ queryKey: postQueryKey(brandId, postId), exact: true });
    void cache.invalidateQueries({ queryKey: postsQueryKey(brandId), exact: true });
  }, [brandId, cache, completedId, postId]);

  if (!design.data && !run && post.state === 'drafting') return null;
  return (
    <section className={[styles.card, visualStyles.visual].join(' ')} aria-labelledby={id}>
      <h2 id={id}>Visual</h2>
      {design.error ? (
        <RefreshNotice
          subject="the design"
          error={design.error}
          checking={design.isFetching}
          polling={false}
          onRetry={() => void design.refetch()}
        />
      ) : null}
      {design.data ? (
        <VisualPreview
          draft={design.data}
          target={target}
          editorPath={postDesignPath(brand.slug, post.id)}
        />
      ) : design.isPending ? (
        <p role="status">Checking for a visual…</p>
      ) : !design.error && (editable || run) ? (
        <CreateVisual
          target={target}
          generation={generation}
          checkingDesign={design.isFetching}
          writeAllowed={editable}
        />
      ) : !design.error ? (
        <p>No visual is available.</p>
      ) : null}
    </section>
  );
}

function VisualPreview({
  draft,
  target,
  editorPath,
}: {
  draft: DesignDraft;
  target: DesignTarget;
  editorPath: string;
}) {
  const resources = useDesignResources(target.brandId, draft.document);
  return (
    <div className={visualStyles.preview}>
      <div className={visualStyles.thumbnail} role="img" aria-label="Poster preview">
        <DesignScene document={draft.document} images={resources.images} fonts={resources.fonts} />
      </div>
      <div className={visualStyles.previewDetails}>
        {draft.caption_changed ? (
          <p className={styles.note}>The approved caption changed after this visual was created.</p>
        ) : null}
        {resources.failedFonts.length ? (
          <p className={styles.note}>Couldn’t load {resources.failedFonts.join(', ')}.</p>
        ) : null}
        <ButtonLink variant="primary" to={editorPath}>
          Open editor
        </ButtonLink>
      </div>
    </div>
  );
}

function CreateVisual({
  target,
  generation,
  checkingDesign,
  writeAllowed,
}: {
  target: DesignTarget;
  generation: ReturnType<typeof useDesignGeneration>;
  checkingDesign: boolean;
  writeAllowed: boolean;
}) {
  const [mode, setMode] = useState<Mode>('generate');
  const [photo, setPhoto] = useState('');
  const action = useVisualAction(useApiClient(), target);
  const run = generation.data?.generation;
  const running = inProgress(run);
  const needsInput = [...new Set(run?.result?.needs_input.map(inputMessage))];
  const retry = !!run && !running;
  const canWrite =
    writeAllowed &&
    !isDesignWriteForbidden(action.error) &&
    !isDesignWriteForbidden(generation.error);
  const actionMessage = isDesignWriteForbidden(action.error)
    ? 'You only have permission to view this post.'
    : action.error?.code === 'INVALID_DESIGN_ASSET'
      ? 'That photo is no longer approved for posts. Choose another photo and try again.'
      : action.error?.message;

  return (
    <div className={visualStyles.create}>
      {generation.error ? (
        <RefreshNotice
          subject="visual progress"
          error={generation.error}
          checking={generation.isFetching}
          polling={running}
          onRetry={() => void generation.refetch()}
        />
      ) : null}
      {actionMessage ? (
        <p role="alert" className={styles.notice}>
          {actionMessage}
        </p>
      ) : null}
      {running || (action.isPending && action.variables !== 'cancel') ? (
        <div className={styles.actions}>
          <p role="status">
            {run?.stage && running ? stages[run.stage] : 'Waiting to start the visual draft.'}
          </p>
          {running && canWrite ? (
            <Button
              disabled={action.isPending}
              onClick={() => {
                action.mutate('cancel');
              }}
            >
              {action.isPending ? 'Cancelling…' : 'Cancel'}
            </Button>
          ) : null}
        </div>
      ) : null}
      {needsInput.length ? (
        <div className={styles.note} role="alert">
          <p>More information is needed to create the visual.</p>
          <ul>
            {needsInput.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : run?.failure || run?.state === 'failed' ? (
        <p className={styles.notice} role="alert">
          {run.proposal_state === 'stale'
            ? 'The post changed while the visual was being created. Check the caption and try again.'
            : run.failure || 'Couldn’t create the visual. Try again.'}
        </p>
      ) : run?.state === 'cancelled' ? (
        <p role="status">Visual creation was cancelled.</p>
      ) : run?.state === 'succeeded' && !checkingDesign ? (
        <p className={styles.note}>The request ended without a visual draft. Try again.</p>
      ) : null}
      {canWrite && !running ? (
        <form
          className={visualStyles.create}
          onSubmit={(event) => {
            event.preventDefault();
            if (mode === 'asset' && !photo) return;
            action.mutate({
              background_mode: mode,
              selected_asset_ids: mode === 'asset' ? [photo] : [],
            });
          }}
        >
          <fieldset className={visualStyles.options} disabled={action.isPending}>
            <legend>Background</legend>
            <label>
              <input
                type="radio"
                name="background"
                checked={mode === 'generate'}
                onChange={() => {
                  setMode('generate');
                }}
              />{' '}
              Generate a background
            </label>
            <label>
              <input
                type="radio"
                name="background"
                checked={mode === 'asset'}
                onChange={() => {
                  setMode('asset');
                }}
              />{' '}
              Use a library photo
            </label>
            <label>
              <input
                type="radio"
                name="background"
                checked={mode === 'solid'}
                onChange={() => {
                  setMode('solid');
                }}
              />{' '}
              Plain colour
            </label>
          </fieldset>
          {mode === 'asset' ? (
            <LibraryPhoto brandId={target.brandId} value={photo} onChange={setPhoto} />
          ) : null}
          <div className={styles.actions}>
            <Button
              type="submit"
              variant="primary"
              disabled={
                checkingDesign ||
                generation.isPending ||
                generation.isError ||
                action.isPending ||
                (mode === 'asset' && !photo)
              }
            >
              {retry ? 'Try again' : 'Create visual'}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function LibraryPhoto({
  brandId,
  value,
  onChange,
}: {
  brandId: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const client = useApiClient();
  const files = useAssets(client, brandId, false, true);
  const photos =
    files.data?.flatMap((file) =>
      file.kind === 'photo' && !file.archived && file.current_revision !== null
        ? [{ id: file.id, name: file.name, revision: file.current_revision }]
        : [],
    ) ?? [];
  const decisions = useQueries({
    queries: photos.map(({ id, revision }) => ({
      queryKey: sourceUsageKey(brandId, id, revision),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getSourceUsage(client, brandId, id, revision, signal),
    })),
  });
  const eligible = photos.filter((photo, index) => {
    const usage = decisions[index]?.data?.usage;
    return (
      !decisions[index]?.isError &&
      usage?.decision === 'use_in_posts' &&
      usage.brand_id === brandId &&
      usage.file_id === photo.id &&
      usage.source_revision === photo.revision &&
      usage.rights_confirmed &&
      usage.people_consent !== 'unknown' &&
      (usage.people_present === false || usage.people_consent === 'yes')
    );
  });
  const selected = eligible.some(({ id }) => `asset_${id}` === value) ? value : '';
  const loading = files.isPending || decisions.some((decision) => decision.isPending);
  const error = files.isError || decisions.some((decision) => decision.isError);
  useEffect(() => {
    if (!loading && selected !== value) onChange(selected);
  }, [loading, onChange, selected, value]);

  return (
    <div className={styles.field}>
      <label className={visualStyles.photo}>
        Photo approved for posts
        <select
          value={selected}
          disabled={loading || !eligible.length}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
        >
          <option value="">Choose a photo</option>
          {eligible.map(({ id, name }) => (
            <option key={id} value={`asset_${id}`}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {loading ? <p role="status">Checking photo permissions…</p> : null}
      {!loading && !error && !eligible.length ? (
        <p>No library photos are approved for use in posts.</p>
      ) : null}
      {error ? (
        <RefreshNotice
          subject="library photos"
          error={files.error}
          checking={files.isFetching || decisions.some((decision) => decision.isFetching)}
          polling={false}
          onRetry={() => {
            void files.refetch();
            for (const decision of decisions) if (decision.isError) void decision.refetch();
          }}
        />
      ) : null}
    </div>
  );
}
