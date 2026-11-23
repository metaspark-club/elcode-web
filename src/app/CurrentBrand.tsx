import { createContext, useContext, type JSX, type ReactNode } from 'react';
import type { ApiBrand } from '../api/brands';

const CurrentBrand = createContext<ApiBrand | null>(null);

export function CurrentBrandProvider({
  brand,
  children,
}: {
  brand: ApiBrand;
  children: ReactNode;
}): JSX.Element {
  return <CurrentBrand.Provider value={brand}>{children}</CurrentBrand.Provider>;
}

export function useCurrentBrand(): ApiBrand {
  const brand = useContext(CurrentBrand);
  if (!brand) throw new Error('useCurrentBrand requires a CurrentBrandProvider');
  return brand;
}
