import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useDesign } from '../../api/designs';
import { usePost, type Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import {
  brandPath,
  contentStudioPath,
  parsePostStage,
  postStages,
  type PostStage,
} from '../../app/routes';
import { NotFound } from '../../app/NotFound';
import { Button } from '../../components/Button/Button';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { UnsavedChangesScope } from '../../components/UnsavedChanges/UnsavedChanges';
import { BriefEditor } from './BriefEditor';
import { Captions } from './Captions';
import { FinalApproval } from './FinalApproval';
import { Visual } from './Visual';
import styles from './Content.module.css';

const stageLabels: Record<PostStage, string> = {
  brief: 'Content brief',
  caption: 'Caption review',
  canvas: 'Editable canvas',
  approval: 'Final approval',
};

export function PostPage() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const { postId = '' } = useParams();
  const post = usePost(client, brand.id, postId);
  const back = (
    <Link className={styles.back} to={brandPath(brand.slug, contentStudioPath)}>
      All posts
    </Link>
  );
  if (post.error?.status === 404 || post.error?.status === 400) return <NotFound />;
  if (post.error && !post.data)
    return (
      <>
        {back}
        <PageHeader
          title="Couldn’t load the post"
          description={post.error.message}
          actions={
            <Button
              variant="primary"
              onClick={() => {
                void post.refetch();
              }}
            >
              Try again
            </Button>
          }
        />
      </>
    );
  if (!post.data)
    return (
      <>
        {back}
        <PageHeader title="Content studio" />
        <p role="status">Loading post…</p>
      </>
    );
  return (
    <>
      {back}
      <PageHeader
        title={post.data.name}
        description="Set the content brief, review the caption and visual, then approve the post."
      />
      <PostStages key={post.data.id} post={post.data} />
    </>
  );
}

/**
 * The stage lives in `?stage=` (FIX-13), so reload, Back and shared links keep it. Changing
 * it is query-only navigation, which the unsaved-changes guard ignores (D-42): the brief
 * stays mounted and the caption editor stays mounted once opened, so edits survive.
 */
function PostStages({ post }: { post: Post }) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const design = useDesign(client, { brandId: brand.id, postId: post.id });
  const [search, setSearch] = useSearchParams();
  const canvasAvailable = post.state !== 'drafting' || !!design.data;
  const requested = parsePostStage(search.get('stage'));
  // A link to the canvas of a draft without a design opens the brief, once that is known.
  const stage =
    requested === 'canvas' && !canvasAvailable && !design.isPending ? 'brief' : requested;
  const [visitedCaptions, setVisitedCaptions] = useState(stage === 'caption');
  if (stage === 'caption' && !visitedCaptions) setVisitedCaptions(true);
  const captionStep = useRef<HTMLButtonElement>(null);
  const canvasStep = useRef<HTMLButtonElement>(null);

  function openStage(next: PostStage) {
    // Compared with the URL, so the brief clears a canvas link that fell back to it.
    if (next === requested) return;
    const params = new URLSearchParams(search);
    if (next === 'brief') params.delete('stage');
    else params.set('stage', next);
    setSearch(params);
  }

  function goToCaptions() {
    openStage('caption');
    captionStep.current?.focus();
  }

  return (
    <UnsavedChangesScope>
      <ol className={styles.stages} aria-label="Post stages">
        {postStages.map((id, index) => (
          <li key={id}>
            <button
              ref={id === 'caption' ? captionStep : id === 'canvas' ? canvasStep : undefined}
              type="button"
              className={styles.stage}
              aria-current={id === stage ? 'step' : undefined}
              disabled={id === 'canvas' && !canvasAvailable}
              onClick={() => {
                openStage(id);
              }}
            >
              <span className={styles.marker} aria-hidden="true">
                {index + 1}
              </span>
              {stageLabels[id]}
            </button>
          </li>
        ))}
      </ol>
      <div hidden={stage !== 'brief'}>
        <BriefEditor post={post} onContinue={goToCaptions} />
      </div>
      {visitedCaptions ? (
        <div hidden={stage !== 'caption'}>
          <Captions post={post} />
        </div>
      ) : null}
      {stage === 'canvas' ? <Visual post={post} design={design} /> : null}
      {stage === 'approval' ? (
        <FinalApproval
          post={post}
          hasDesign={!!design.data}
          openCaptions={goToCaptions}
          openCanvas={
            canvasAvailable
              ? () => {
                  openStage('canvas');
                  canvasStep.current?.focus();
                }
              : undefined
          }
        />
      ) : null}
    </UnsavedChangesScope>
  );
}
