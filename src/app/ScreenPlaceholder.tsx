import { EmptyState } from '../components/EmptyState/EmptyState';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { ButtonLink } from './ButtonLink';
import { brandPath, dashboardPath, notFoundTitle } from './routes';
import { useCurrentBrand } from './CurrentBrand';
import { StandalonePage } from './StandalonePage';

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
  const brand = useCurrentBrand();
  return (
    <PageHeader
      title={notFoundTitle}
      description="We couldn’t find the page you requested."
      actions={
        <ButtonLink to={brandPath(brand.slug, dashboardPath)} variant="primary">
          Back to dashboard
        </ButtonLink>
      }
    />
  );
}

export function StandaloneNotFound() {
  return (
    <StandalonePage title="Page not found">
      <PageHeader
        title="Page not found"
        description="We couldn’t find the page you requested."
        actions={
          <ButtonLink to="/" variant="primary">
            Go to your brands
          </ButtonLink>
        }
      />
    </StandalonePage>
  );
}
