// Singleton QueryClient shared by Providers and the router's route guards.
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 1000 * 60 * 60,
      retry: 1,
    },
  },
});