import { EmptyState } from '../components/EmptyState/EmptyState';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { ButtonLink } from './ButtonLink';
import { dashboardPath, notFoundTitle } from './routes';

interface ScreenPlaceholderProps {
  title: string;
  emptyTitle: string;
  description: string;
}

export function ScreenPlaceholder({ title, emptyTitle, description }: ScreenPlaceholderProps) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState title={emptyTitle}>{description}</EmptyState>
    </>
  );
}

export function NotFound() {
  return (
    <PageHeader
      title={notFoundTitle}
      description="We couldn’t find the page you requested."
      actions={
        <ButtonLink to={dashboardPath} variant="primary">
          Back to dashboard
        </ButtonLink>
      }
    />
  );
}
