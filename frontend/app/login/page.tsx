'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getApiUrl, saveAuth } from '@/lib/auth';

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
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      if (mode === 'register') {
        const registerResponse = await fetch(getApiUrl('/api/register/'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        if (!registerResponse.ok) {
          throw new Error(await readError(registerResponse));
        }
      }

      const tokens = await requestTokens(username, password);
      saveAuth(tokens, username);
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
    <main className="flex min-h-screen items-center justify-center bg-black px-4 py-8 text-[#BDBDBD]">
      <section className="w-full max-w-sm rounded-xl border border-[#424242] bg-[#1A1A1A] p-6 shadow-2xl">
        <h1 className="text-center text-2xl font-bold tracking-wide text-white">
          AgroEdge
        </h1>
        <p className="mt-2 text-center text-sm text-[#9E9E9E]">
          {mode === 'login' ? 'Entre para continuar' : 'Crie sua conta'}
        </p>

        <div className="mt-6 grid grid-cols-2 rounded-lg border border-[#424242] p-1">
          {(['login', 'register'] as const).map((nextMode) => (
            <button
              key={nextMode}
              type="button"
              onClick={() => {
                setMode(nextMode);
                setErrorMessage('');
              }}
              aria-pressed={mode === nextMode}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                mode === nextMode
                  ? 'bg-green-800 text-white'
                  : 'text-[#BDBDBD] hover:bg-[#2A2A2A]'
              }`}
            >
              {nextMode === 'login' ? 'Entrar' : 'Criar Conta'}
            </button>
          ))}
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-white">
            Usuário
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-1 w-full rounded-lg border border-[#555] bg-black px-3 py-3 text-white outline-none focus:border-green-500 focus:ring-2 focus:ring-green-800"
            />
          </label>
          <label className="block text-sm font-medium text-white">
            Senha
            <input
              required
              type="password"
              autoComplete={
                mode === 'login' ? 'current-password' : 'new-password'
              }
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-[#555] bg-black px-3 py-3 text-white outline-none focus:border-green-500 focus:ring-2 focus:ring-green-800"
            />
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200"
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-green-700 px-4 py-3 font-semibold text-white transition-colors hover:bg-green-600 disabled:cursor-wait disabled:bg-green-950"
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
