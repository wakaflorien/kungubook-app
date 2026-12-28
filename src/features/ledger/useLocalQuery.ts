import { useMutation, useQuery } from '@tanstack/react-query';
import { LOCAL } from '../../config/data';

/**
 * Reads from the local database. It re-runs whenever anything is written, so screens never go stale and never wait
 * for the network.
 */
export function useLocalQuery<T>(key: readonly unknown[], read: () => Promise<T>) {
  return useQuery({ queryKey: [LOCAL, ...key], queryFn: read, staleTime: Infinity, networkMode: 'always' });
}

export function useLocalMutation<A, R>(write: (args: A) => Promise<R>) {
  return useMutation({ mutationFn: write, networkMode: 'always' });
}
