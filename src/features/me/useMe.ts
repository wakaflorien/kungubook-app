/** The account's own data. No screen uses it until accounts come back with premium: a book's profile is on the phone. */
import { useMutation, useQuery } from '@tanstack/react-query';
import { unwrap, type components } from '../../api';
import { api, queryClient } from '../../config/api';

type UserInput = components['schemas']['UserInput'];

/** GET /me: the signed-in user (name, base currency, …). */
export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => unwrap(api.GET('/me')) });
}

export function useUpdateMe() {
  return useMutation({
    mutationFn: (body: UserInput) => unwrap(api.PATCH('/me', { body })),
    onSuccess: (user) => queryClient.setQueryData(['me'], user),
  });
}
