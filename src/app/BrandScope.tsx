import { DisplayTimeZoneProvider } from '../features/settings/DisplayTimeZone';
import { Outlet, useParams } from 'react-router';
import { useApiClient } from '../api/ApiProvider';
import { useBrands } from '../api/brands';
import { useWorkspaceSettings } from '../api/settings';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { ButtonLink } from '../components/Button/ButtonLink';
import { CurrentBrandProvider } from './CurrentBrand';
import {
  BrandsError,
  LoadError,
  LoadingBrands,
  LoadingPage,
  StandalonePage,
} from './StandalonePage';

export function BrandScope() {
  const { brandSlug } = useParams();
  const client = useApiClient();
  const brands = useBrands(client);
  // Dates on every brand screen use the workspace timezone, so the screens wait for it (D-40).
  // Both requests start together.
  const settings = useWorkspaceSettings(client);
  if (brands.isPending) return <LoadingBrands />;
  // A failed background refresh keeps the brands already loaded.
  if (brands.isLoadingError)
    return (
      <BrandsError
        message={brands.error.message}
        onRetry={() => {
          void brands.refetch();
        }}
      />
    );
  const brand = brands.data.find(({ slug }) => slug === brandSlug);
  if (!brand)
    return (
      <StandalonePage title="Brand not found">
        <PageHeader
          title="Brand not found"
          description="There’s no brand at this address."
          actions={
            <ButtonLink to="/" variant="primary">
              Choose a brand
            </ButtonLink>
          }
        />
      </StandalonePage>
    );
  if (settings.isPending)
    return <LoadingPage title={brand.name} message="Loading workspace settings…" />;
  // A failed background refresh keeps the settings already loaded.
  if (settings.isLoadingError)
    return (
      <LoadError
        title="Couldn’t load workspace settings"
        message={settings.error.message}
        onRetry={() => {
          void settings.refetch();
        }}
      />
    );
  return (
    <CurrentBrandProvider brand={brand}>
      <DisplayTimeZoneProvider timeZone={settings.data.timezone}>
        <Outlet />
      </DisplayTimeZoneProvider>
    </CurrentBrandProvider>
  );
}
