import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useDesign } from '../../api/designs';
import { usePost, type Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, contentStudioPath } from '../../app/routes';
import { NotFound } from '../../app/ScreenPlaceholder';
import { Button } from '../../components/Button/Button';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { UnsavedChangesScope } from '../../components/UnsavedChanges/UnsavedChanges';
import { BriefEditor } from './BriefEditor';
import { Captions } from './Captions';
import { FinalApproval } from './FinalApproval';
import { Visual } from './Visual';
import styles from './Content.module.css';

const stages = ['Content brief', 'Caption review', 'Editable canvas', 'Final approval'];

export function PostPage() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const { postId = '' } = useParams();
  const [search] = useSearchParams();
  const openCaption = search.get('stage') === 'caption';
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
      <PostStages
        key={`${post.data.id}:${String(openCaption)}`}
        post={post.data}
        openCaption={openCaption}
      />
    </>
  );
}

function PostStages({ post, openCaption }: { post: Post; openCaption: boolean }) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const design = useDesign(client, { brandId: brand.id, postId: post.id });
  const [stage, setStage] = useState(openCaption ? 1 : 0);
  const [visitedCaptions, setVisitedCaptions] = useState(openCaption);
  const captionStep = useRef<HTMLButtonElement>(null);
  const canvasStep = useRef<HTMLButtonElement>(null);
  const canvasAvailable = post.state !== 'drafting' || !!design.data;

  function openCaptions() {
    setVisitedCaptions(true);
    setStage(1);
  }

  function goToCaptions() {
    openCaptions();
    captionStep.current?.focus();
  }

  return (
    <UnsavedChangesScope>
      <ol className={styles.stages} aria-label="Post stages">
        {stages.map((label, index) => (
          <li key={label}>
            <button
              ref={index === 1 ? captionStep : index === 2 ? canvasStep : undefined}
              type="button"
              className={styles.stage}
              aria-current={index === stage ? 'step' : undefined}
              disabled={index === 2 && !canvasAvailable}
              onClick={
                index === 1
                  ? openCaptions
                  : () => {
                      setStage(index);
                    }
              }
            >
              <span className={styles.marker} aria-hidden="true">
                {index + 1}
              </span>
              {label}
            </button>
          </li>
        ))}
      </ol>
      <div hidden={stage !== 0}>
        <BriefEditor post={post} onContinue={goToCaptions} />
      </div>
      {visitedCaptions ? (
        <div hidden={stage !== 1}>
          <Captions post={post} />
        </div>
      ) : null}
      {stage === 2 ? <Visual post={post} design={design} /> : null}
      {stage === 3 ? (
        <FinalApproval
          post={post}
          hasDesign={!!design.data}
          openCaptions={goToCaptions}
          openCanvas={
            canvasAvailable
              ? () => {
                  setStage(2);
                  canvasStep.current?.focus();
                }
              : undefined
          }
        />
      ) : null}
    </UnsavedChangesScope>
  );
}
