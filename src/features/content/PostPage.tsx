import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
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
import { Visual } from './Visual';
import styles from './Content.module.css';

const stages = ['Content brief', 'Caption review', 'Editable canvas', 'Final approval'];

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
        description="Set the content brief, approve a caption and create the visual."
      />
      <PostStages key={post.data.id} post={post.data} />
    </>
  );
}

function PostStages({ post }: { post: Post }) {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const design = useDesign(client, { brandId: brand.id, postId: post.id });
  const [stage, setStage] = useState(0);
  const [visitedCaptions, setVisitedCaptions] = useState(false);
  const captionStep = useRef<HTMLButtonElement>(null);

  function openCaptions() {
    setVisitedCaptions(true);
    setStage(1);
  }

  return (
    <UnsavedChangesScope>
      <ol className={styles.stages} aria-label="Post stages">
        {stages.map((label, index) => (
          <li key={label}>
            <button
              ref={index === 1 ? captionStep : undefined}
              type="button"
              className={styles.stage}
              aria-current={index === stage ? 'step' : undefined}
              disabled={index === 3 || (index === 2 && post.state === 'drafting' && !design.data)}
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
        <BriefEditor
          post={post}
          onContinue={() => {
            openCaptions();
            captionStep.current?.focus();
          }}
        />
      </div>
      {visitedCaptions ? (
        <div hidden={stage !== 1}>
          <Captions post={post} />
        </div>
      ) : null}
      <Visual post={post} design={design} />
    </UnsavedChangesScope>
  );
}
