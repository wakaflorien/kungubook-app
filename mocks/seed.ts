/**
 * Demo data for MSW and tests: the fictional user Keza Uwase from design/sample-data.md.
 * The ID matches the examples in the spec, so Prism and MSW agree.
 */
import type { components } from '../src/api';

type User = components['schemas']['User'];

/**
 * Test credentials for the demo user, valid only on the local mock server (`pnpm mock`) and in tests.
 * Fictional, like everything in this file.
 */
export const DEMO_EMAIL = 'keza@example.com';
export const DEMO_PASSWORD = 'kungubook-demo';
/** Reset-link token the mock accepts on POST /auth/password/reset. */
export const DEMO_RESET_TOKEN = 'mock-reset-token';

export const user: User = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  email: 'keza@example.com',
  display_name: 'Keza Uwase',
  country: 'RW',
  base_currency: 'RWF',
  timezone: 'Africa/Kigali',
  week_starts_on: 1,
  currencies: ['USD'],
  sign_in_methods: ['password'],
  email_verified: true,
};
