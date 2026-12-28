/**
 * Mock builds only: "Start my book" opens a throwaway account on the mock server, so the first run can be
 * tried without the sign-up form. Goes away when a book lives only on the phone (docs/07, steps 2 and 3).
 */
const DOMAIN = '@book.example.com';

export const quietEmail = (id: string) => `${id}${DOMAIN}`;
export const isQuietBook = (email: string | undefined) => !!email?.endsWith(DOMAIN);

/** The name to start from: blank when the server only made one up from the email address. */
export function typedName(displayName: string | undefined, email: string | undefined): string {
  const name = displayName?.trim() ?? '';
  return name && name === email?.split('@')[0] ? '' : name;
}
