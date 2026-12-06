import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { usePost, type Post } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, contentStudioPath } from '../../app/routes';
import { NotFound } from '../../app/ScreenPlaceholder';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { BriefEditor } from './BriefEditor';
import { Captions } from './Captions';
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
        description="Set the content brief, then review and approve a caption."
      />
      <PostStages key={post.data.id} post={post.data} />
    </>
  );
}

function PostStages({ post }: { post: Post }) {
  const [stage, setStage] = useState(0);
  const [visitedCaptions, setVisitedCaptions] = useState(false);
  const captionStep = useRef<HTMLButtonElement>(null);
  const [briefWarning, setBriefWarning] = useState<string | null>(null);
  const [captionWarning, setCaptionWarning] = useState<string | null>(null);
  const shouldBlock = Boolean(briefWarning || captionWarning);
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (!shouldBlock) return;
    function preventUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', preventUnload);
    return () => {
      window.removeEventListener('beforeunload', preventUnload);
    };
  }, [shouldBlock]);

  function openCaptions() {
    setVisitedCaptions(true);
    setStage(1);
  }

  return (
    <>
      <ol className={styles.stages} aria-label="Post stages">
        {stages.map((label, index) => (
          <li key={label}>
            <button
              ref={index === 1 ? captionStep : undefined}
              type="button"
              className={styles.stage}
              aria-current={index === stage ? 'step' : undefined}
              disabled={index > 1}
              onClick={
                index === 1
                  ? openCaptions
                  : () => {
                      setStage(0);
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
          onNavigationWarning={setBriefWarning}
          onContinue={() => {
            openCaptions();
            captionStep.current?.focus();
          }}
        />
      </div>
      {visitedCaptions ? (
        <div hidden={stage !== 1}>
          <Captions post={post} onNavigationWarning={setCaptionWarning} />
        </div>
      ) : null}
      {blocker.state === 'blocked' ? (
        <Dialog open title="Leave without saving?" onClose={blocker.reset}>
          <div className={styles.dialogBody}>
            {briefWarning ? <p>{briefWarning}</p> : null}
            {captionWarning ? <p>{captionWarning}</p> : null}
          </div>
          <div className={styles.dialogActions}>
            <Button onClick={blocker.reset}>Stay</Button>
            <Button variant="primary" onClick={blocker.proceed}>
              Leave without saving
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
