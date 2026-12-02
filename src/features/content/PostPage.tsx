import { Link, useParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { usePost } from '../../api/posts';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, contentStudioPath } from '../../app/routes';
import { NotFound } from '../../app/ScreenPlaceholder';
import { Button } from '../../components/Button/Button';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { BriefEditor } from './BriefEditor';
import styles from './Content.module.css';

const stages = ['Content brief', 'Caption review', 'Editable canvas', 'Final approval'];

/** DS §17.1: the brief is the current stage; the others open in later tasks. */
function StageSequence() {
  return (
    <ol className={styles.stages} aria-label="Post stages">
      {stages.map((stage, index) => (
        <li
          key={stage}
          className={styles.stage}
          aria-current={index === 0 ? 'step' : undefined}
          aria-disabled={index === 0 ? undefined : true}
        >
          <span className={styles.marker} aria-hidden="true">
            {index + 1}
          </span>
          {stage}
        </li>
      ))}
    </ol>
  );
}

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
        description="Brief the post. Captions are written from the saved brief."
      />
      <StageSequence />
      <BriefEditor key={post.data.id} post={post.data} />
    </>
  );
}
