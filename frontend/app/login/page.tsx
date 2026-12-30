'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getApiUrl, saveAuth } from '@/lib/auth';

const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,29}$/;
const PASSWORD_PATTERN = /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])[\s\S]{8,}$/;

type TokenResponse = {
  access: string;
  refresh: string;
};

async function readError(response: Response): Promise<string> {
  const payload: unknown = await response.json().catch(() => null);
  if (typeof payload === 'object' && payload !== null) {
    if ('detail' in payload && typeof payload.detail === 'string') {
      return payload.detail;
    }
    return Object.values(payload).flat().join(' ');
  }
  return `O servidor respondeu com HTTP ${response.status}.`;
}

async function requestTokens(
  username: string,
  password: string,
): Promise<TokenResponse> {
  const response = await fetch(getApiUrl('/api/token/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const payload: unknown = await response.json();
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('access' in payload) ||
    typeof payload.access !== 'string' ||
    !('refresh' in payload) ||
    typeof payload.refresh !== 'string'
  ) {
    throw new Error('O servidor retornou tokens inválidos.');
  }
  return { access: payload.access, refresh: payload.refresh };
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    username?: string;
    password?: string;
  }>({});
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setFieldErrors({});

    const submittedUsername = username.trim();
    const validationErrors: { username?: string; password?: string } = {};
    if (!submittedUsername) {
      validationErrors.username = 'Informe seu nome de usuário.';
    } else if (
      mode === 'register' &&
      !USERNAME_PATTERN.test(submittedUsername)
    ) {
      validationErrors.username =
        'Use de 3 a 30 caracteres: comece com letra ou número e use apenas letras sem acento, números, ponto, hífen ou sublinhado.';
    }
    if (!password) {
      validationErrors.password = 'Informe sua senha.';
    } else if (mode === 'register' && !PASSWORD_PATTERN.test(password)) {
      validationErrors.password =
        'Use pelo menos 8 caracteres, incluindo uma letra maiúscula, uma minúscula e um número.';
    }
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      if (mode === 'register') {
        const registerResponse = await fetch(getApiUrl('/api/register/'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: submittedUsername, password }),
        });
        if (!registerResponse.ok) {
          throw new Error(await readError(registerResponse));
        }
      }

      const tokens = await requestTokens(submittedUsername, password);
      saveAuth(tokens, submittedUsername);
      router.replace('/');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Não foi possível autenticar. Tente novamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-agro-blue-950 px-4 py-8 text-agro-fog">
      <section className="w-full max-w-sm rounded-xl border border-agro-blue-700 bg-agro-blue-900 p-6 shadow-2xl">
        <h1 className="text-center text-2xl font-bold tracking-wide text-agro-silver">
          AgroEdge
        </h1>
        <p className="mt-2 text-center text-sm text-agro-fog">
          {mode === 'login' ? 'Entre para continuar' : 'Crie sua conta'}
        </p>

        <div className="mt-6 grid grid-cols-2 rounded-lg border border-agro-blue-700 p-1">
          {(['login', 'register'] as const).map((nextMode) => (
            <button
              key={nextMode}
              type="button"
              onClick={() => {
                setMode(nextMode);
                setErrorMessage('');
                setFieldErrors({});
              }}
              aria-pressed={mode === nextMode}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                mode === nextMode
                  ? 'bg-agro-lime text-agro-blue-950'
                  : 'text-agro-silver hover:bg-agro-blue-800'
              }`}
            >
              {nextMode === 'login' ? 'Entrar' : 'Criar Conta'}
            </button>
          ))}
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <label className="block text-sm font-medium text-agro-silver">
            Usuário
            <input
              required
              autoComplete="username"
              value={username}
              maxLength={mode === 'register' ? 30 : undefined}
              pattern={
                mode === 'register' ? USERNAME_PATTERN.source : undefined
              }
              title="De 3 a 30 caracteres: letras sem acento, números, ponto, hífen ou sublinhado; comece com letra ou número."
              aria-invalid={fieldErrors.username ? true : undefined}
              aria-describedby={
                [
                  mode === 'register' ? 'username-hint' : '',
                  fieldErrors.username ? 'username-error' : '',
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onChange={(event) => {
                setUsername(event.target.value);
                setFieldErrors((current) => ({
                  ...current,
                  username: undefined,
                }));
              }}
              className="mt-1 w-full rounded-lg border border-agro-blue-700 bg-agro-blue-950 px-3 py-3 text-agro-silver outline-none focus:border-agro-lime focus:ring-2 focus:ring-agro-lime/30"
            />
            {mode === 'register' && (
              <span
                id="username-hint"
                className="mt-1 block text-xs font-normal text-agro-fog"
              >
                3 a 30 caracteres. Comece com letra ou número; use letras sem
                acento, números, ponto, hífen ou sublinhado.
              </span>
            )}
            {fieldErrors.username && (
              <span
                id="username-error"
                className="mt-1 block text-xs font-normal text-agro-orange-bright"
              >
                {fieldErrors.username}
              </span>
            )}
          </label>
          <label className="block text-sm font-medium text-agro-silver">
            Senha
            <input
              required
              type="password"
              autoComplete={
                mode === 'login' ? 'current-password' : 'new-password'
              }
              value={password}
              pattern={
                mode === 'register' ? PASSWORD_PATTERN.source : undefined
              }
              title="Pelo menos 8 caracteres, incluindo uma letra maiúscula, uma minúscula e um número."
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={
                [
                  mode === 'register' ? 'password-hint' : '',
                  fieldErrors.password ? 'password-error' : '',
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onChange={(event) => {
                setPassword(event.target.value);
                setFieldErrors((current) => ({
                  ...current,
                  password: undefined,
                }));
              }}
              className="mt-1 w-full rounded-lg border border-agro-blue-700 bg-agro-blue-950 px-3 py-3 text-agro-silver outline-none focus:border-agro-lime focus:ring-2 focus:ring-agro-lime/30"
            />
            {mode === 'register' && (
              <span
                id="password-hint"
                className="mt-1 block text-xs font-normal text-agro-fog"
              >
                Pelo menos 8 caracteres, com uma maiúscula, uma minúscula e
                um número. Símbolos são opcionais.
              </span>
            )}
            {fieldErrors.password && (
              <span
                id="password-error"
                className="mt-1 block text-xs font-normal text-agro-orange-bright"
              >
                {fieldErrors.password}
              </span>
            )}
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-agro-orange/70 bg-agro-orange/10 px-3 py-2 text-sm text-agro-orange-bright"
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-agro-lime px-4 py-3 font-semibold text-agro-blue-950 transition-colors hover:bg-agro-lime-bright disabled:cursor-wait disabled:bg-agro-blue-800 disabled:text-agro-fog"
          >
            {isSubmitting
              ? 'Aguarde...'
              : mode === 'login'
                ? 'Entrar'
                : 'Criar Conta'}
          </button>
        </form>
      </section>
    </main>
  );
}
