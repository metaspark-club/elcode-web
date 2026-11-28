import { DisplayTimeZoneProvider } from '../features/settings/DisplayTimeZone';
import { Outlet, useParams } from 'react-router';
import { useApiClient } from '../api/ApiProvider';
import { useBrands } from '../api/brands';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { ButtonLink } from './ButtonLink';
import { CurrentBrandProvider } from './CurrentBrand';
import { BrandsError, LoadingBrands, StandalonePage } from './StandalonePage';

export function BrandScope() {
  const { brandSlug } = useParams();
  const brands = useBrands(useApiClient());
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
  return (
    <CurrentBrandProvider brand={brand}>
      <DisplayTimeZoneProvider>
        <Outlet />
      </DisplayTimeZoneProvider>
    </CurrentBrandProvider>
  );
}
