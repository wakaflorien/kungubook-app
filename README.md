# KunguBook · mobile app

[![CI](https://github.com/wakaflorien/kungubook-app/actions/workflows/ci.yml/badge.svg)](https://github.com/wakaflorien/kungubook-app/actions/workflows/ci.yml)

KunguBook is a personal finance app for Rwanda (RWF by default, other currencies allowed). This repo is the app for iPhone and Android, built with Expo SDK 58, Expo Router and strict TypeScript.

The ledger lives only on the phone: accounts, payments and balances are saved and worked out in an encrypted database, with no server. Nobody needs an account: _Start my book_ goes straight to setup, and the name, main currency and PIN stay on the phone. The sign-in, push and API code is kept for premium, against a **mock** API, but no screen leads to it.

```
my-finance/                  parent folder (not a repo)
├─ docs/                     PRD, TRD, app flow, design system, openapi.yaml (shared by every repo)
├─ design/                   tokens.json, kit.css, screens, sample-data.md (shared)
├─ kungubook-app/            ← this repo
└─ (later) kungubook-api/, kungubook-web/
```

## Status

| Milestone                           | State                                                                                                                                                                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M0 · Foundations**                | Done. Tab shell and + sheet, UI kit, theme, API client, mocks and CI are in. Home shows the accounts total from the mock. Checked on the iOS simulator.                                                                                                             |
| **M1 · Auth, onboarding, accounts** | Done against the mock. Sign-up/in (email, Apple, Google code paths), password reset, onboarding steps 2–6, PIN + biometrics, auto-lock, encrypted cache, device registration, accounts list/detail/add/edit. Checked on the iOS simulator and the Android emulator. |
| **M2 · Transactions & sync**        | Done, on the phone only. SQLite ledger, Activity (search, filters, day groups), quick add (expense, income, transfer), detail, split, delete, Home recent list.                                                                                                     |
| M2–M8                               | See `../docs/06-implementation-plan.md`                                                                                                                                                                                                                             |

## Prerequisites

- Node 22+ and pnpm 9 (`corepack enable`).
- For iOS: Xcode with an iOS simulator. The first `pnpm ios` downloads Expo Go for SDK 58 (about 156 MB) and installs it on the simulator.
- For Android: Android Studio with an emulator.

## Quick start

```bash
pnpm install
pnpm mock          # terminal 1: mock API on http://localhost:4010
pnpm ios           # terminal 2: or `pnpm start`, then press i / a
```

The app opens on Welcome. **Start my book** runs the setup (4 steps) and needs no server, so `pnpm mock` is only for work on the account screens. Open those with a link while there is no book yet, for example `kungubook://sign-in`.
The seeded demo user is `keza@example.com` / `kungubook-demo` (fictional, mock only). Signing in doesn't download any accounts, because the ledger isn't on the server.

### The mock API

`pnpm mock` runs two layers (scripts/mock-server.ts):

| Port | What answers                                                                                                                                                                                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4010 | **Stateful** MSW handlers from `mocks/handlers.ts`: auth (sign-up, sign-in, Apple/Google, refresh with rotation, logout, password reset, verify password), `/me` and `/me/devices`. New users and edits are remembered until the server stops. It has no accounts or transactions. |
| 4011 | Prism on `src/api/openapi.yaml` for the few routes left (`/health`, removing a device), returning the spec's examples.                                                                                                                                                             |

Mock-only test values: the password-reset link token is `mock-reset-token` (open `kungubook://reset-password?token=mock-reset-token`); Apple and Google tokens are accepted as-is. `pnpm mock:prism` runs plain Prism on 4010 instead.

### Insomnia collection

Run `pnpm api:insomnia` to write `api-collections/insomnia.json`: every route in the spec (15 requests, one folder per tag). The file stays on your machine (git ignores it). In Insomnia, choose **Import** and pick the file, then select an environment:

- **Mock (localhost)**: `http://localhost:4010`.
- **Mock (Android emulator)**: `http://10.0.2.2:4010`.
- **Staging (not live yet)**: a placeholder for the real API.

Start `pnpm mock`, then send any request. You don't need to sign in first: `access_token` runs **Auth → Sign in** with the demo user (`keza@example.com` / `kungubook-demo`, set in the base environment) and runs it again once the token is 14 minutes old. Path IDs (`device_id`) are environment variables. Query parameters are listed but turned off.

The collection is generated from `src/api/openapi.yaml`; don't edit the file by hand. When the backend publishes its spec, run `pnpm api:sync` and then `pnpm api:insomnia`, and re-import the file: it replaces this collection. Edits you make inside Insomnia are lost when you re-import.

## The ledger on the phone

Screens read and write the local database (`src/db`) through the repositories, never the API. This is the only copy of the ledger.

- **Balances** are worked out on every read: the opening balance plus the confirmed transactions, with the rules in `src/lib/ledger`. Transfers are two legs that move balances but never income or spending; split parts replace their parent in totals; items in Review count nowhere.
- **Other currencies** are left out of the total, income and spending while there are no exchange rates (M6). The app says when an account is left out.
- **Categories**: a new book starts with the 20 in `src/db/categories.ts`.
- **Upgrades** are numbered steps in `src/db/driver.ts`, each in one transaction: if one fails, the ledger stays as it was. Step 3 converts a book from the version that synced. Every account keeps the balance it showed, including changes that hadn't been sent. Step 4 moves every row from JSON into real columns.
- **Nothing syncs.** `sync_outbox` is there for later and stays empty. The row types are in `src/db/types.ts`, not in the API.

## Security model (M1)

- **Tokens** live in the Keychain / Keystore (`expo-secure-store`, this device only). Every request carries the bearer token; on `401 token_expired` the client refreshes once (refresh tokens rotate) and retries; if the refresh is refused the app forgets the tokens and keeps the ledger.
- **PIN**: 4 digits, stored only as a salted, iterated SHA-256 hash (native digest, ~0.6–0.8 s to set or check in debug builds) in secure storage. 5 wrong PINs → 30 s wait, doubling after every 5 more, up to an hour. Wrong PINs never delete anything or close the book for good. Biometrics (Face ID / fingerprint) can unlock instead.
- **Forgot PIN**: Face ID or a fingerprint, if it already opens the book, then a new PIN. Otherwise the only way on is to erase and start again, until backups exist. The new PIN screen refuses to work without that check, also when a link opens it.
- **Auto-lock** after 1 minute in the background and on every cold start; the app-switcher snapshot is covered on iPhone and left out by the system on Android (`plugins/withHiddenRecentsPreview.js`). On Android 12 and older that also blocks screenshots in the app.
- **Local cache**: SQLite encrypted with SQLCipher, key in secure storage. _Erase this book_ (Home › account button) deletes the database, its key, the PIN and the tokens.

## Scripts

| Script                             | What it does                                                                                                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm start` / `ios` / `android`   | Expo dev server                                                                                                                                                        |
| `pnpm mock`                        | Mock API on port 4010 (stateful handlers, Prism for the rest)                                                                                                          |
| `pnpm lint` · `typecheck` · `test` | ESLint, `tsc --noEmit`, Vitest                                                                                                                                         |
| `pnpm format` / `format:check`     | Prettier                                                                                                                                                               |
| `pnpm api:sync`                    | Copies the account routes of the spec (`SPEC_PATH`, default `../docs/openapi.yaml`, or `API_SPEC_URL`) to `src/api/openapi.yaml` and regenerates `src/api/schema.d.ts` |
| `pnpm api:sync --check`            | Fails if `schema.d.ts` is out of date (CI)                                                                                                                             |
| `pnpm api:insomnia`                | Builds a local Insomnia collection, `api-collections/insomnia.json`, from the spec (not committed)                                                                     |
| `pnpm tokens`                      | `../design/tokens.json` (or `TOKENS_PATH`) → `src/theme/tokens.ts`                                                                                                     |
| `pnpm doctor`                      | `expo-doctor`: checks dependency versions against the SDK                                                                                                              |

The generated files (`src/api/openapi.yaml`, `src/api/schema.d.ts` and `src/theme/tokens.ts`) are committed, so this repo builds without the parent folder. Re-run `pnpm api:sync` (then `pnpm api:insomnia`) or `pnpm tokens` after changing `../docs/openapi.yaml` or `../design/tokens.json`, then commit the result.

## Environments

`APP_ENV` picks which API the app talks to (see `app.config.ts`). The EAS build profiles set it.

| APP_ENV          | API                                                    | EAS profile |
| ---------------- | ------------------------------------------------------ | ----------- |
| `mock` (default) | `http://localhost:4010` (Android emulator: `10.0.2.2`) | development |
| `staging`        | `https://staging-api.kungubook.app/v1`                 | preview     |
| `production`     | `https://api.kungubook.app/v1`                         | production  |

In development a `localhost` mock URL is rewritten to the computer running Metro (the address Expo Go loads the app from), so a physical phone on the same Wi-Fi reaches `pnpm mock` with no setup. `EXPO_PUBLIC_API_URL` overrides the URL, for example:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.10:4010 pnpm start
```

## Layout

```
src/app/            routes (native tabs + native stack headers; see docs/04 §4.1): (auth) welcome·sign-in·sign-up·forgot/reset password · (onboarding) setup/* ·
                    (locked) lock·forgot-pin·new-pin · (app) tabs, + sheet, accounts/*
src/ui/             design-system components (colours only via useTheme(); hex literals fail lint);
                    Switch/Segmented/Select/Slider/ProgressBar have .ios/.android files using native
                    SwiftUI / Jetpack Compose controls (@expo/ui); nativeHeader.tsx = header options + toolbar
src/theme/          generated tokens + ThemeProvider/useTheme(); brandMark.ts/.json = logo shape and colours
assets/             app icon (app.icon for iOS, android-icon-*), splash, notification icon and favicon. Generated by
                    `pnpm brand` from design/brand; in screens use <Logo> or <LogoTile> from src/ui
src/lib/            pure TS, unit-tested: money, ledger (balances, totals, days), auth, security (PIN lock, auto-lock), id
src/db/             local-first data: SQLite schema + upgrades, default categories, repositories (tests run on node:sqlite)
src/api/            spec copy, generated types, openapi-fetch wrapper (auth, refresh, X-App-Version, errors, 426)
src/platform/       native adapters: secure store, biometrics, encrypted SQLite cache, push, Apple/Google sign-in
src/state/          session state machine (signedOut → onboarding → locked ⇄ ready)
src/config/         env (APP_ENV → base URL), the app's services (API client, auth, PIN lock) and data (the ledger)
src/features/       screens' building blocks and hooks: accounts, transactions, ledger, auth, me, security
mocks/              seed (Keza Uwase) + stateful MSW handlers (tests and `pnpm mock`)
scripts/            api-sync, insomnia, tokens, mock-server
api-collections/    local Insomnia collection from pnpm api:insomnia (git-ignored)
```

`src/lib`, `src/theme/tokens.ts` and `src/api` import nothing from React Native, so they can move into a shared package when the web repo starts.

## Rules

- **Money** is stored as integer minor units, and RWF has no decimals. Amounts are shown only through `<Amount>`, which calls `formatMoney()`.
- **IDs** are UUID v7, generated on the client (`newId()` in `src/lib/id.ts`).
- **UI:**
  - text is at least 12px and touch targets at least 44px;
  - the tab bar and its active capsule are fully rounded;
  - components take their colours from `useTheme()`, never from hex literals.
- **API:** screens never call `fetch` directly. Go through `src/api` (`unwrap(api.GET(...))` with TanStack Query).
- **Sample data** is always the fictional Keza Uwase (`keza@example.com`). Never use real names or emails.
- **Commits and PRs** contain no AI tags or attribution lines.

## CI

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

- **checks:** `format:check`, `lint`, `typecheck`, `test`.
- **contract:**
  - `api:sync --check` confirms the generated client matches the committed spec.
  - `oasdiff breaking` compares the committed spec with the API's live spec. This step is skipped until the repository variable `API_SPEC_URL` is set.

## Manual steps

These need your accounts or a real device, so they weren't done here:

- **Development build** (needed for SQLCipher, Google sign-in, push and Face ID prompts in your own app identity): `eas build --profile development --platform ios` (simulator) or `--platform android`, then `pnpm start` and open it. Expo Go works for everything else. The database isn't encrypted in Expo Go, so use sample data only; an installed build without SQLCipher refuses to open.
- **Sign in with Apple**: enable the _Sign in with Apple_ capability for `app.kungubook.mobile` in your Apple Developer account (EAS can do it on the first build). In Expo Go it signs in with Expo Go's identity, so the API must accept that audience only in development.
- **Sign in with Google**: create OAuth client IDs in Google Cloud (iOS + Web; Android uses the SHA-1 of the signing key), then set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `GOOGLE_IOS_URL_SCHEME` (the reversed iOS client ID) as EAS environment variables. Until then the Google button says it isn't set up.
- **Push notifications**: on a physical phone with a dev build, allow notifications for the app in the phone's Settings (the app will ask when someone adds their first loan or due date); it registers its Expo push token with `POST /me/devices`. Simulators and Expo Go on Android register the device without a token.
- **Automatic recording on iPhone**: needs a development or store build, because Expo Go can't include the _Record message_ Shortcuts action (`native/ios/RecordMessageIntent.swift`, added by `plugins/withRecordMessageIntent.js`). On a real iPhone, follow **+ › Record automatically**, then receive a payment message and open the app. On iOS 27 the screen can offer a ready-made shortcut: share one from the Shortcuts app as an iCloud link and set `SHORTCUT_URL` when building. A link only works with the app ID whose action it uses, so each ID needs its own. Without one, the screen lists the steps. The simulator can run the action by hand, but it can't receive an SMS.
- **Screenshots and PDF statements**: need a development or store build, for the text reader in `modules/text-reader` (Vision and PDFKit on iPhone, ML Kit and PDFBox on Android). It works offline and nothing is uploaded. CSV and Excel statements also work in Expo Go.
- **Automatic recording on Android**: also needs a development or store build, for the SMS receiver (`native/android/PaymentSmsReceiver.kt`, added by `plugins/withPaymentSmsReceiver.js`). Turn it on in **+ › Record automatically**. To test on the emulator, run `adb emu sms send 5551 "<message>"`; messages from full phone numbers are ignored, because providers send from a name or short code. Google Play must approve the `RECEIVE_SMS` permission: declare it in Play Console under _SMS-based money management_, with a video of that screen.
- **Device test**: run the M1 done-check on a real iPhone and Android phone (sign up, add 3 accounts, set a PIN, kill the app, unlock) and time the unlock (see Known issues).

- **EAS:** the project is linked: [@wakaflorien/kungubook](https://expo.dev/accounts/wakaflorien/projects/kungubook), with `owner` and `extra.eas.projectId` set in `app.config.ts`. Because the config is dynamic (`app.config.ts`), `eas init` can't write the ID itself; it lives in the `EAS_PROJECT_ID` constant. To build, run `eas build --profile development` (iOS simulator build against the mock).
- **CI contract check:** once the backend publishes its spec, set the repository variable `API_SPEC_URL`.

## Known issues

- **Expo Go shows the full native look** on the iOS 27 simulator, including the Liquid Glass tab bar with + as a separate prominent item. Older iOS versions show a standard tab bar with + as the 5th tab.
- **Expo Go on Android** occasionally fails its first cold start with `Cannot find native module 'ExpoCrypto'`. Force-stop Expo Go and open the project again; it doesn't happen in development builds.
- **Dev-only navigation notice** (`ROUTE_NAMES_CHANGED … not handled`) can appear when a protected group mounts after sign-in or unlock. Each group routes itself once mounted; the notice doesn't exist in production builds.

## Troubleshooting

- **"Can't reach KunguBook"**: the mock isn't running, or the phone can't reach it. Start it with `pnpm mock`. On a physical iPhone, keep it on the same Wi-Fi as the Mac and allow **Settings › Expo Go › Local Network**; then reload the app.
- **Android emulator can't reach the mock**: the app already rewrites `localhost` to `10.0.2.2` on Android. Check that port 4010 is free.
- **Generated types look stale**: run `pnpm api:sync`, then `pnpm typecheck`.
