import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useMemo, useState, type JSX, type ReactNode } from 'react';
import { createApiClient, type ApiClient } from './client';
import { readApiConfig } from './config';

const ApiContext = createContext<{
  client: ApiClient;
  config: ReturnType<typeof readApiConfig>;
} | null>(null);

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
}

export function ApiProvider({
  children,
  client,
  queryClient,
}: {
  children?: ReactNode;
  client?: ApiClient;
  queryClient?: QueryClient;
}): JSX.Element {
  const [config] = useState(() => readApiConfig());
  const [defaultClient] = useState(() => createApiClient(config.baseUrl));
  const [defaultQueryClient] = useState(createQueryClient);
  const value = useMemo(
    () => ({ client: client ?? defaultClient, config }),
    [client, defaultClient, config],
  );
  return (
    <QueryClientProvider client={queryClient ?? defaultQueryClient}>
      <ApiContext.Provider value={value}>{children}</ApiContext.Provider>
    </QueryClientProvider>
  );
}

export function useApiClient(): ApiClient {
  const value = useContext(ApiContext);
  if (!value) throw new Error('useApiClient requires an ApiProvider');
  return value.client;
}

export function useApiConfig(): { baseUrl: string; systemCheckBrandId: string } {
  const value = useContext(ApiContext);
  if (!value) throw new Error('useApiConfig requires an ApiProvider');
  return value.config;
}
