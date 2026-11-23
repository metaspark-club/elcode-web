import { Navigate, useNavigate } from 'react-router';
import { useApiClient } from '../api/ApiProvider';
import { useBrands } from '../api/brands';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { AddBrandForm } from '../features/brands/AddBrandForm';
import { brandPath } from './routes';
import { BrandsError, LoadingBrands, StandalonePage } from './StandalonePage';

export function BrandsHome() {
  const brands = useBrands(useApiClient());
  const navigate = useNavigate();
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
  const first = brands.data[0];
  if (first) return <Navigate to={brandPath(first.slug)} replace />;
  return (
    <StandalonePage title="Add your first brand">
      <PageHeader
        title="Add your first brand"
        description="Each brand has its own strategy package, files and posts."
      />
      <AddBrandForm
        onCreated={(brand) => {
          void navigate(brandPath(brand.slug));
        }}
      />
    </StandalonePage>
  );
}
