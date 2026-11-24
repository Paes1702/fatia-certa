import { randomBytes } from 'crypto';
import { SourceCredentialsModel } from '../../models/SourceCredentials';
import { getOrCreateSourceCredentials } from '../../services/sourceCredentialsService';

const pendingStates = new Map<string, { createdAt: number }>();
const STATE_TTL_MS = 10 * 60 * 1000;

function getApiPublicUrl(): string {
  return process.env.API_PUBLIC_URL ?? 'http://localhost:4000';
}

export function getWebPublicUrl(): string {
  return process.env.WEB_PUBLIC_URL ?? 'http://localhost:5173';
}

function getRedirectUri(): string {
  return `${getApiPublicUrl()}/api/auth/mercado-livre/callback`;
}

export function createState(): string {
  const state = randomBytes(16).toString('hex');
  pendingStates.set(state, { createdAt: Date.now() });
  return state;
}

export function consumeState(state: string): boolean {
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!entry) return false;
  return Date.now() - entry.createdAt < STATE_TTL_MS;
}

export function buildAuthorizationUrl(clientId: string, state: string): string {
  const url = new URL('https://auth.mercadolivre.com.br/authorization');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', getRedirectUri());
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeCodeForTokens(
  code: string,
  clientId: string,
  clientSecret: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number } | null> {
  try {
    const res = await fetch('https://api.mercadolibre.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getRedirectUri(),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
    return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresIn: data.expires_in };
  } catch (error) {
    return null;
  }
}

export async function ensureFreshAccessToken(): Promise<string | null> {
  const credentials = await getOrCreateSourceCredentials();
  const ml = credentials.mercadoLivre;
  if (!ml?.accessToken || !ml.refreshToken || !ml.clientId || !ml.clientSecret) return null;

  const expiresAt = ml.tokenExpiresAt?.getTime() ?? 0;
  if (expiresAt > Date.now() + 60_000) return ml.accessToken;

  try {
    const res = await fetch('https://api.mercadolibre.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: ml.clientId,
        client_secret: ml.clientSecret,
        refresh_token: ml.refreshToken,
      }),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
    await SourceCredentialsModel.findByIdAndUpdate('singleton', {
      $set: {
        'mercadoLivre.accessToken': data.access_token,
        'mercadoLivre.refreshToken': data.refresh_token,
        'mercadoLivre.tokenExpiresAt': new Date(Date.now() + data.expires_in * 1000),
      },
    });
    return data.access_token;
  } catch (error) {
    return null;
  }
}
