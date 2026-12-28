/** Whose book this is and how it counts, saved on this phone. */
export interface Profile {
  name: string;
  /** ISO 3166 code, e.g. "RW". */
  country: string;
  /** The main currency: totals use it. */
  currency: string;
  /** 0 is Sunday. */
  weekStartsOn: number;
}

export const NEW_PROFILE: Profile = { name: '', country: 'RW', currency: 'RWF', weekStartsOn: 1 };

/** A saved profile with anything missing filled in: before the book lived on the phone, only the name was saved here. */
export function readProfile(saved: Partial<Profile> | null): Profile | null {
  if (!saved) return null;
  return {
    name: saved.name ?? NEW_PROFILE.name,
    country: saved.country ?? NEW_PROFILE.country,
    currency: saved.currency ?? NEW_PROFILE.currency,
    weekStartsOn: saved.weekStartsOn ?? NEW_PROFILE.weekStartsOn,
  };
}
