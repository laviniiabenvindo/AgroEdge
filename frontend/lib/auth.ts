export type AuthTokens = {
  access: string;
  refresh: string;
};

const ACCESS_TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';
const USERNAME_KEY = 'username';
export const AUTH_EXPIRED_EVENT = 'agroedge:auth-expired';
export const AUTH_CLEARED_EVENT = 'agroedge:auth-cleared';

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL ?? '';
const API_BASE_URL =
  !configuredApiUrl || /localhost|127\.0\.0\.1/i.test(configuredApiUrl)
    ? ''
    : configuredApiUrl
        .replace(/\/api\/sync\/?$/i, '')
        .replace(/\/+$/, '');

export function getApiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function saveAuth(
  tokens: AuthTokens,
  username: string,
): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access);
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh);
  localStorage.setItem(USERNAME_KEY, username);
}

export function saveAccessToken(accessToken: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getUsername(): string | null {
  return localStorage.getItem(USERNAME_KEY);
}

export function clearAuth(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USERNAME_KEY);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CLEARED_EVENT));
  }
}

function redirectToLogin(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
}

async function refreshAccessToken(refreshToken: string): Promise<string> {
  const response = await fetch(getApiUrl('/api/token/refresh/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: refreshToken }),
  });

  if (response.status === 401) {
    clearAuth();
    redirectToLogin();
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  if (!response.ok) {
    throw new Error(`Não foi possível renovar a sessão (HTTP ${response.status}).`);
  }

  const payload: unknown = await response.json();
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('access' in payload) ||
    typeof payload.access !== 'string'
  ) {
    throw new Error('O servidor retornou um token de acesso inválido.');
  }

  saveAccessToken(payload.access);
  return payload.access;
}

export async function authFetch(
  input: RequestInfo | URL,
  options: RequestInit = {},
): Promise<Response> {
  const send = (accessToken: string | null) => {
    const headers = new Headers(options.headers);
    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }

    return fetch(input, { ...options, headers });
  };

  const response = await send(getAccessToken());
  if (response.status !== 401) {
    return response;
  }

  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    clearAuth();
    redirectToLogin();
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  const accessToken = await refreshAccessToken(refreshToken);
  const retryResponse = await send(accessToken);

  if (retryResponse.status === 401) {
    clearAuth();
    redirectToLogin();
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  return retryResponse;
}
