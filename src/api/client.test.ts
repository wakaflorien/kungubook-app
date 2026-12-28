import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockServer, kezaOf } from '../../mocks/node';
import { ApiError, UpgradeRequiredError, createApiClient, memoryTokenStore, unwrap, type TokenStore } from './index';

const { server, db, baseUrl } = createMockServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

let tokens: TokenStore;
let onSignedOut: ReturnType<typeof vi.fn<() => void>>;
let onUpgradeRequired: ReturnType<typeof vi.fn<() => void>>;

const makeClient = (appVersion = '0.1.0') =>
  createApiClient({ baseUrl, appVersion, platform: 'ios', tokens, onSignedOut, onUpgradeRequired });

beforeEach(() => {
  db.accessTokens = new Map([['mock-access-1', kezaOf(db).user.id]]);
  db.refreshTokens = new Map([['mock-refresh-1', kezaOf(db).user.id]]);
  tokens = memoryTokenStore({ accessToken: 'mock-access-1', refreshToken: 'mock-refresh-1' });
  onSignedOut = vi.fn<() => void>();
  onUpgradeRequired = vi.fn<() => void>();
});

describe('api client', () => {
  it('sends the bearer token and X-App-Version, and returns typed data', async () => {
    const seen: Request[] = [];
    server.events.on('request:start', ({ request }) => void seen.push(request.clone()));
    const api = makeClient();
    const me = await unwrap(api.GET('/me'));
    server.events.removeAllListeners();

    expect(me.display_name).toBe('Keza Uwase');
    expect(seen[0]!.headers.get('Authorization')).toBe('Bearer mock-access-1');
    expect(seen[0]!.headers.get('X-App-Version')).toBe('0.1.0 (ios)');
  });

  it('does not send the token to /health or /auth routes', async () => {
    let auth: string | null = 'unset';
    server.use(
      http.get(`${baseUrl}/health`, ({ request }) => {
        auth = request.headers.get('Authorization');
        return HttpResponse.json({ status: 'ok' });
      }),
    );
    await unwrap(makeClient().GET('/health'));
    expect(auth).toBeNull();
  });

  it('refreshes once on 401 token_expired, rotates tokens and retries the request', async () => {
    db.accessTokens.clear(); // the stored access token has expired
    const api = makeClient();
    const me = await unwrap(api.GET('/me'));

    expect(me.display_name).toBe('Keza Uwase');
    expect(await tokens.get()).toEqual({ accessToken: 'mock-access-2', refreshToken: 'mock-refresh-2' });
    expect(db.refreshTokens.has('mock-refresh-1')).toBe(false); // rotated
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it('shares one refresh between concurrent requests', async () => {
    db.accessTokens.clear();
    let refreshCalls = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/auth/refresh')) refreshCalls += 1;
    });
    const api = makeClient();
    const results = await Promise.all([unwrap(api.GET('/me')), unwrap(api.GET('/me')), unwrap(api.GET('/me'))]);
    server.events.removeAllListeners();

    expect(results).toHaveLength(3);
    expect(refreshCalls).toBe(1);
  });

  it('replays the body of a change after refreshing', async () => {
    db.accessTokens.clear();
    const me = await unwrap(makeClient().PATCH('/me', { body: { week_starts_on: 0 } }));
    expect(me.week_starts_on).toBe(0);
    expect(kezaOf(db).user.week_starts_on).toBe(0);
  });

  it('signs out when the refresh token is refused', async () => {
    db.accessTokens.clear();
    db.refreshTokens.clear();
    const api = makeClient();

    await expect(unwrap(api.GET('/me'))).rejects.toMatchObject({ code: 'token_expired', status: 401 });
    expect(onSignedOut).toHaveBeenCalledOnce();
    expect(await tokens.get()).toBeNull();
  });

  it('does not retry other 401 codes', async () => {
    await tokens.clear();
    await expect(unwrap(makeClient().GET('/me'))).rejects.toMatchObject({ code: 'unauthorized' });
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it('maps { error: { code, fields } } to a typed ApiError', async () => {
    const api = makeClient();
    const err = await unwrap(
      api.POST('/auth/signup', { body: { email: 'new@example.com', password: 'short', display_name: 'Ama' } }),
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      code: 'validation_failed',
      status: 422,
      fields: { password: 'Use at least 8 characters' },
    });
  });

  it('turns 426 into UpgradeRequiredError and notifies the app', async () => {
    const api = makeClient('0.0.9');
    const err = await unwrap(api.GET('/me')).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(UpgradeRequiredError);
    expect(err).toMatchObject({ code: 'upgrade_required', status: 426 });
    expect(onUpgradeRequired).toHaveBeenCalledOnce();
  });

  it('reports network failures as code "network"', async () => {
    server.use(http.get(`${baseUrl}/me`, () => HttpResponse.error()));
    await expect(unwrap(makeClient().GET('/me'))).rejects.toMatchObject({ code: 'network', status: 0 });
  });
});
