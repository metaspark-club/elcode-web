import { useState } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { usePosts, type Post } from '../../api/posts';
import { useStrategyVersions } from '../../api/strategy';
import { ButtonLink } from '../../components/Button/ButtonLink';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, postPath, strategyPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { Icon } from '../../components/Icon/Icon';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { formatAddedDate } from '../../lib/dates';
import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { BriefStatusBadge } from './BriefStatus';
import { NewPostDialog } from './NewPostDialog';
import styles from './Content.module.css';

const title = 'Content studio';
const description = 'Brief a post from a published strategy version, then review its captions.';

export function PostList() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const posts = usePosts(client, brand.id);
  const versions = useStrategyVersions(client, brand.id);
  const [creating, setCreating] = useState(false);
  const canCreate = Boolean(versions.data?.length);
  const newPost = (
    <Button
      variant="primary"
      icon={<Icon name="plus" />}
      disabled={!canCreate}
      onClick={() => {
        setCreating(true);
      }}
    >
      New post
    </Button>
  );
  const error = posts.error ?? versions.error;
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={canCreate && posts.data?.length ? newPost : null}
      />
      {error ? (
        <EmptyState
          title="Couldn’t load the posts"
          action={
            <Button
              variant="primary"
              onClick={() => {
                void posts.refetch();
                void versions.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          <p role="alert">{error.message}</p>
        </EmptyState>
      ) : !posts.data || !versions.data ? (
        <p role="status">Loading posts…</p>
      ) : posts.data.length === 0 && !canCreate ? (
        <EmptyState
          title="Publish a strategy version first"
          action={
            <ButtonLink variant="primary" to={brandPath(brand.slug, strategyPath)}>
              Open Brand strategy
            </ButtonLink>
          }
        >
          <p>
            A post’s brief chooses its objective, audience and pillar from a published version of
            the brand strategy.
          </p>
        </EmptyState>
      ) : posts.data.length === 0 ? (
        <EmptyState title="No posts yet" action={newPost}>
          <p>Start a post, then fill in its brief: what it’s for, who it’s for and its pillar.</p>
        </EmptyState>
      ) : (
        <ul className={styles.posts} aria-label="Posts">
          {posts.data.map((post) => (
            <PostRow key={post.id} post={post} slug={brand.slug} />
          ))}
        </ul>
      )}
      {creating && versions.data ? (
        <NewPostDialog
          brandId={brand.id}
          slug={brand.slug}
          versions={versions.data}
          onClose={() => {
            setCreating(false);
          }}
        />
      ) : null}
    </>
  );
}

const stateLabels: Record<Post['state'], string> = {
  drafting: 'Drafting',
  caption_approved: 'Caption approved',
  design_editing: 'Design editing',
  final_review: 'Final review',
  approved: 'Approved',
};

function PostRow({ post, slug }: { post: Post; slug: string }) {
  const timeZone = useDisplayTimeZone();
  return (
    <li className={styles.post}>
      <h2 className={styles.postName}>
        <Link to={postPath(slug, post.id)}>{post.name}</Link>
      </h2>
      <p className={styles.meta}>
        <span>{stateLabels[post.state]}</span>
        <span>Strategy version {String(post.brief.package_version.number)}</span>
        <span>Started {formatAddedDate(post.created_at, timeZone)}</span>
      </p>
      <span className={styles.postStatus}>
        <BriefStatusBadge brief={post.brief} />
      </span>
    </li>
  );
}
