import { useState } from 'react';
import { useCurrentBrand } from '../../app/CurrentBrand';
import styles from '../../app/Sidebar.module.css';
import { BrandsDialog } from './BrandsDialog';
import { brandInitials } from './brandInitials';

export function BrandSwitcher({ activePath }: { activePath: string | undefined }) {
  const brand = useCurrentBrand();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={styles.workspace}
        onClick={() => {
          setOpen(true);
        }}
      >
        <span className={styles.avatar} aria-hidden="true">
          {brandInitials(brand.name)}
        </span>
        <span className={[styles.label, styles.workspaceCopy].join(' ')}>
          <strong translate="no">{brand.name}</strong>
          <small className={styles.workspaceSubtitle}>Switch brand</small>
        </span>
      </button>
      {open ? (
        <BrandsDialog
          activePath={activePath}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
