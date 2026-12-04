import crypto from 'node:crypto';
import http from 'node:http';
import {
  renderAuthCallbackPage,
  validateOAuthCallbackUrl
} from './callbackPage.js';
import type { ProviderAuthInteraction } from './contracts.js';
import type { ProviderCredentialStore, StoredOAuthCredentials } from './credentialStore.js';

const OPENAI_DISCOVERY_URL = 'https://auth.openai.com/.well-known/openid-configuration';
const OPENAI_RESOURCE = 'https://api.openai.com/v1';
const REQUIRED_SCOPE = 'chatgpt.tokens.use.direct';

interface OpenIdDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  revocation_endpoint?: string;
}

interface TokenEndpointResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  token_type: string;
  expires_in: number;
  scope: string;
}

function base64UrlRandom(bytes: number): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function sha256Base64Url(input: string): string {
  return crypto.createHash('sha256').update(input).digest('base64url');
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split('.');
  if (parts.length < 2) throw new Error('Malformed JWT identity token.');
  const json = Buffer.from(parts[1]!, 'base64url').toString('utf8');
  return JSON.parse(json) as Record<string, unknown>;
}

let cachedDiscovery: OpenIdDiscovery | null = null;

async function discoverOpenAiOAuth(discoveryUrl = OPENAI_DISCOVERY_URL): Promise<OpenIdDiscovery> {
  if (cachedDiscovery && discoveryUrl === OPENAI_DISCOVERY_URL) return cachedDiscovery;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(discoveryUrl, { signal: controller.signal });
    if (!res.ok) {
      throw new Error('Could not reach ChatGPT sign-in discovery endpoint.');
    }
    const data = (await res.json()) as OpenIdDiscovery;
    if (
      discoveryUrl === OPENAI_DISCOVERY_URL &&
      (data.issuer !== 'https://auth.openai.com' ||
        [data.authorization_endpoint, data.token_endpoint, data.jwks_uri].some(
          (u) => new URL(u).origin !== data.issuer
        ))
    ) {
      throw new Error('ChatGPT sign-in configuration could not be verified.');
    }
    if (discoveryUrl === OPENAI_DISCOVERY_URL) cachedDiscovery = data;
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export interface ActiveCodexOAuthSession {
  flowId: string;
  authorizationUrl: string;
  redirectUri: string;
  state: string;
  completeFromCallbackUrl: (rawCallbackUrl: string) => Promise<void>;
  cancel: () => void;
  finished: Promise<StoredOAuthCredentials>;
}

/**
 * Full ChatGPT OAuth 2.0 + PKCE S256 loopback authentication flow extracted directly
 * from T3 Code's `CodexChatGptAuth.ts`.
 */
export async function startCodexChatGptOAuthFlow(opts: {
  flowId: string;
  credentialStore: ProviderCredentialStore;
  returnUrl?: string;
  discoveryUrl?: string;
  onInteraction: (interaction: ProviderAuthInteraction) => void;
  onVerifying: () => void;
}): Promise<ActiveCodexOAuthSession> {
  const endpoints = await discoverOpenAiOAuth(opts.discoveryUrl);
  const state = base64UrlRandom(32);
  const nonce = base64UrlRandom(32);
  const verifier = base64UrlRandom(64);
  const codeChallenge = sha256Base64Url(verifier);
  const pageNonce = base64UrlRandom(24);
  const hostId = `urn:uuid:${crypto.randomUUID()}`;

  const meta = opts.credentialStore.readMetadata('codex');
  const savedProfile = meta.registrationProfiles?.find((p) => p.clientId === meta.lastClientId);
  const registeredClientId = savedProfile?.clientId;

  let used = false;
  let cancelled = false;
  let resolveCallback!: (val: { url: URL; res?: http.ServerResponse }) => void;
  let rejectCallback!: (err: Error) => void;
  const callbackPromise = new Promise<{ url: URL; res?: http.ServerResponse }>((res, rej) => {
    resolveCallback = res;
    rejectCallback = rej;
  });

  // Start ephemeral loopback HTTP listener on 127.0.0.1:0
  const server = http.createServer((req, res) => {
    const addr = server.address();
    const port = addr && typeof addr !== 'string' ? addr.port : 0;
    const expectedRedirect = `http://127.0.0.1:${port}/auth/callback`;
    const reqUrl = new URL(req.url ?? '/', expectedRedirect);

    if (req.method !== 'GET' || reqUrl.pathname !== '/auth/callback') {
      res.writeHead(404).end();
      return;
    }
    if (used) {
      res.writeHead(410, { 'Content-Type': 'text/plain' }).end('Sign-in is no longer active.');
      return;
    }
    try {
      const validated = validateOAuthCallbackUrl(reqUrl.toString(), expectedRedirect, state);
      used = true;
      resolveCallback({ url: validated, res });
    } catch {
      res
        .writeHead(400, { 'Content-Type': 'text/plain' })
        .end('This response does not belong to the active sign-in.');
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    server.close();
    throw new Error('Could not bind local loopback OAuth callback server.');
  }
  const redirectUri = `http://127.0.0.1:${addr.port}/auth/callback`;

  const authUrl = new URL(endpoints.authorization_endpoint);
  authUrl.search = new URLSearchParams({
    client_id: registeredClientId ?? 'dynamic_agent_client',
    ...(registeredClientId
      ? {
          ...(savedProfile?.email ? { login_hint: savedProfile.email } : {})
        }
      : { agent_name_hint: 'framecraft' }),
    ext_agent_host_id: hostId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: `openid profile email offline_access resource.invoke ${REQUIRED_SCOPE}`,
    resource: OPENAI_RESOURCE,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge
  }).toString();

  const closeServer = () => {
    try {
      server.closeAllConnections?.();
      server.close();
    } catch {
      // ignore
    }
  };

  opts.onInteraction({
    type: 'browser',
    id: opts.flowId,
    url: authUrl.toString(),
    requiresConsent: false,
    acceptsCallback: true
  });

  const finished = (async (): Promise<StoredOAuthCredentials> => {
    let responseRef: http.ServerResponse | undefined;
    try {
      const received = await callbackPromise;
      responseRef = received.res;
      const returned = received.url;

      if (returned.searchParams.has('error')) {
        const errCode = returned.searchParams.get('error');
        throw new Error(
          errCode === 'access_denied'
            ? 'ChatGPT sign-in was declined.'
            : `ChatGPT sign-in failed (${errCode}).`
        );
      }

      const code = returned.searchParams.get('code');
      const clientId = registeredClientId ?? returned.searchParams.get('client_id');
      if (!code || !clientId || !/^oaiapp_[\w-]+$/u.test(clientId)) {
        throw new Error('ChatGPT registration callback is incomplete. Start sign-in again.');
      }

      opts.onVerifying();

      const tokenRes = await fetch(endpoints.token_endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
          resource: OPENAI_RESOURCE
        }).toString()
      });

      if (!tokenRes.ok) {
        const errBody = await tokenRes.text().catch(() => '');
        throw new Error(`ChatGPT token exchange failed (${tokenRes.status}): ${errBody.slice(0, 200)}`);
      }

      const tokens = (await tokenRes.json()) as TokenEndpointResponse;
      if (!tokens.access_token || tokens.token_type?.toLowerCase() !== 'bearer') {
        throw new Error('ChatGPT returned an unsupported token response.');
      }

      let subject = 'chatgpt-user';
      let email: string | null = null;
      if (tokens.id_token) {
        const claims = decodeJwtPayload(tokens.id_token);
        if (claims.nonce && claims.nonce !== nonce) {
          throw new Error('ChatGPT ID token nonce mismatch.');
        }
        if (typeof claims.sub === 'string') subject = claims.sub;
        if (typeof claims.email === 'string') email = claims.email;
      }

      const scopes = (tokens.scope ?? '').split(/\s+/).filter(Boolean);
      const stored: StoredOAuthCredentials = {
        providerId: 'codex',
        clientId,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token ?? null,
        idToken: tokens.id_token,
        issuer: endpoints.issuer,
        expiresAt: Date.now() + Math.max(60, tokens.expires_in) * 1000,
        scopes,
        subject,
        email,
        planLabel: 'ChatGPT OAuth (PKCE)',
        updatedAt: new Date().toISOString()
      };

      opts.credentialStore.writeCredentials(stored);
      const prevProfiles = meta.registrationProfiles ?? [];
      const nextProfiles = [
        ...prevProfiles.filter((p) => p.clientId !== clientId),
        {
          clientId,
          subject,
          email,
          redirectUri,
          sharingEnabled: scopes.includes(REQUIRED_SCOPE)
        }
      ];
      opts.credentialStore.updateMetadata('codex', {
        connected: true,
        lastClientId: clientId,
        registrationProfiles: nextProfiles
      });

      if (responseRef && !responseRef.destroyed) {
        const html = renderAuthCallbackPage(true, opts.returnUrl, pageNonce, 'OpenAI Codex');
        responseRef.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${pageNonce}'`
        });
        responseRef.end(html);
      }

      return stored;
    } catch (err) {
      if (responseRef && !responseRef.destroyed) {
        const html = renderAuthCallbackPage(false, opts.returnUrl, pageNonce, 'OpenAI Codex');
        responseRef.writeHead(400, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${pageNonce}'`
        });
        responseRef.end(html);
      }
      throw err;
    } finally {
      closeServer();
    }
  })();

  return {
    flowId: opts.flowId,
    authorizationUrl: authUrl.toString(),
    redirectUri,
    state,
    completeFromCallbackUrl: async (rawCallbackUrl: string) => {
      if (used || cancelled) {
        throw new Error('This ChatGPT sign-in flow is no longer active.');
      }
      const validated = validateOAuthCallbackUrl(rawCallbackUrl, redirectUri, state);
      used = true;
      resolveCallback({ url: validated });
      await finished;
    },
    cancel: () => {
      if (cancelled || used) return;
      cancelled = true;
      closeServer();
      rejectCallback(new Error('Sign-in was cancelled.'));
    },
    finished
  };
}

/**
 * Revokes stored ChatGPT OAuth refresh/access tokens on sign-out (best-effort).
 */
export async function revokeCodexChatGptCredentials(
  credentialStore: ProviderCredentialStore
): Promise<void> {
  const creds = credentialStore.readCredentials('codex');
  credentialStore.clearCredentials('codex');
  if (!creds?.clientId) return;
  try {
    const endpoints = await discoverOpenAiOAuth();
    if (!endpoints.revocation_endpoint) return;
    const tokenToRevoke = creds.refreshToken || creds.accessToken;
    await fetch(endpoints.revocation_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: creds.clientId,
        token: tokenToRevoke
      }).toString()
    });
  } catch {
    // Best-effort revocation; local credentials are already cleared
  }
}
