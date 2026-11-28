import { createContext, useContext, type ReactNode } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { useWorkspaceSettings } from '../../api/settings';
import { defaultTimeZone } from './settings';
const DisplayTimeZone = createContext<string>(defaultTimeZone);
export function DisplayTimeZoneProvider({ children }: { children: ReactNode }) {
  const { data } = useWorkspaceSettings(useApiClient());
  return (
    <DisplayTimeZone.Provider value={data?.timezone ?? defaultTimeZone}>
      {children}
    </DisplayTimeZone.Provider>
  );
}
export function useDisplayTimeZone(): string {
  return useContext(DisplayTimeZone);
}
