import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useBrands } from '../../api/brands';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { brandPath, dashboardPath } from '../../app/routes';
import { Dialog } from '../../components/Dialog/Dialog';
import { AddBrandForm } from './AddBrandForm';
import { brandInitials } from './brandInitials';
import styles from './BrandsDialog.module.css';

export function BrandsDialog({
  open,
  onClose,
  activePath,
}: {
  open: boolean;
  onClose: () => void;
  activePath: string | undefined;
}) {
  const current = useCurrentBrand();
  const brands = useBrands(useApiClient());
  const navigate = useNavigate();
  const [opening, setOpening] = useState({ open, count: 0 });
  if (opening.open !== open) setOpening({ open, count: opening.count + (open ? 1 : 0) });
  return (
    <Dialog open={open} title="Brands" onClose={onClose}>
      <section className={styles.section}>
        <h3>Switch brand</h3>
        <ul className={styles.list}>
          {brands.data?.map((brand) => (
            <li key={brand.id}>
              <Link
                to={brandPath(brand.slug, activePath ?? dashboardPath)}
                aria-current={brand.id === current.id ? 'true' : undefined}
                onClick={onClose}
                className={styles.row}
              >
                <span className={styles.avatar} aria-hidden="true">
                  {brandInitials(brand.name)}
                </span>
                <span className={styles.name} translate="no">
                  {brand.name}
                </span>
                {brand.id === current.id ? <span className={styles.current}>Current</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.section}>
        <h3>Add a brand</h3>
        <AddBrandForm
          key={opening.count}
          onCreated={(brand) => {
            onClose();
            void navigate(brandPath(brand.slug));
          }}
        />
      </section>
    </Dialog>
  );
}
