'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { PestDetection } from '@/components/PestMap';
import {
  AUTH_CLEARED_EVENT,
  AUTH_EXPIRED_EVENT,
  authFetch,
  getAccessToken,
  getApiUrl,
  getRefreshToken,
} from '@/lib/auth';

const PestMap = dynamic(() => import('@/components/PestMap'), {
  ssr: false,
  loading: () => (
    <div
      className="flex h-[65vh] min-h-[420px] items-center justify-center rounded-xl border border-agro-blue-700 bg-agro-blue-950 text-sm text-agro-fog"
      role="status"
    >
      Preparando o mapa...
    </div>
  ),
});

const API_URL = getApiUrl('/api/detections/');

const FILTERS = [
  { value: 'all', label: 'Todas' },
  { value: 'pinta_preta', label: 'Pinta Preta' },
  { value: 'requeima', label: 'Requeima' },
  { value: 'mancha_bacteriana', label: 'Mancha Bacteriana' },
  { value: 'saudavel', label: 'Saudável' },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseDetections(payload: unknown): PestDetection[] {
  if (!Array.isArray(payload)) {
    throw new Error('O servidor retornou uma resposta em formato inválido.');
  }

  return payload.flatMap((item): PestDetection[] => {
    if (!isRecord(item)) return [];
    if (item.latitude == null || item.longitude == null) return [];

    const latitude = Number(item.latitude);
    const longitude = Number(item.longitude);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180 ||
      (latitude === 0 && longitude === 0) ||
      typeof item.id !== 'string' ||
      typeof item.pest_class !== 'string' ||
      typeof item.created_at !== 'string'
    ) {
      return [];
    }

    const confidence = Number(item.confidence);
    return [
      {
        id: item.id,
        pest_class: item.pest_class,
        confidence: Number.isFinite(confidence) ? confidence : 0,
        latitude,
        longitude,
        created_at: item.created_at,
        image_url: typeof item.image_url === 'string' ? item.image_url : null,
      },
    ];
  });
}

export default function MapaPage() {
  const router = useRouter();
  const { bfcacheId } = router;
  const [detections, setDetections] = useState<PestDetection[]>([]);
  const [selectedFilter, setSelectedFilter] =
    useState<(typeof FILTERS)[number]['value']>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const clearAccountData = () => {
      controller.abort();
      setDetections([]);
      setIsLoading(false);
      setErrorMessage('');
    };
    const handleAuthExpired = () => {
      clearAccountData();
      router.replace('/login');
    };
    const handleAuthCleared = () => {
      clearAccountData();
      router.replace('/login');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    window.addEventListener(AUTH_CLEARED_EVENT, handleAuthCleared);

    if (!getAccessToken() || !getRefreshToken()) {
      router.replace('/login');
      return () => {
        controller.abort();
        window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
        window.removeEventListener(AUTH_CLEARED_EVENT, handleAuthCleared);
      };
    }

    async function loadDetections() {
      setIsLoading(true);
      setErrorMessage('');

      try {
        const response = await authFetch(API_URL, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`O servidor respondeu com HTTP ${response.status}.`);
        }

        const payload: unknown = await response.json();
        setDetections(parseDetections(payload));
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Erro ao carregar as detecções para o mapa:', error);
        setErrorMessage(
          error instanceof Error
            ? `Não foi possível carregar as detecções. Verifique se o servidor está online. ${error.message}`
            : 'Não foi possível carregar as detecções. Verifique se o servidor está online.',
        );
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadDetections();
    return () => {
      controller.abort();
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
      window.removeEventListener(AUTH_CLEARED_EVENT, handleAuthCleared);
    };
  }, [bfcacheId, retryCount, router]);

  const filteredDetections =
    selectedFilter === 'all'
      ? detections
      : detections.filter((item) => item.pest_class === selectedFilter);

  return (
    <main className="min-h-screen bg-agro-blue-950 px-4 py-6 text-agro-fog sm:px-6">
      <div className="mx-auto w-full max-w-6xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-wide text-agro-silver sm:text-3xl">
              Mapa de Incidência de Pragas
            </h1>
            <p className="mt-1 text-sm text-agro-fog">
              Suas detecções com coordenadas, visíveis apenas para esta conta.
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-agro-blue-700 px-4 py-2 text-sm font-medium text-agro-silver transition-colors hover:bg-agro-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agro-lime"
          >
            Voltar à captura
          </Link>
        </header>

        <section className="rounded-xl border border-agro-blue-700 bg-agro-blue-900 p-4 shadow-xl sm:p-6">
          <div className="mb-4 flex flex-wrap gap-2" aria-label="Filtros de pragas">
            {FILTERS.map((filter) => {
              const count =
                filter.value === 'all'
                  ? detections.length
                  : detections.filter(
                      (item) => item.pest_class === filter.value,
                    ).length;

              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={selectedFilter === filter.value}
                  onClick={() => setSelectedFilter(filter.value)}
                  className={`rounded-full border px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agro-lime ${
                    selectedFilter === filter.value
                      ? 'border-agro-lime bg-agro-lime text-agro-blue-950'
                      : 'border-agro-blue-700 text-agro-silver hover:bg-agro-blue-800'
                  }`}
                >
                  {filter.label} <span className="ml-1">{count}</span>
                </button>
              );
            })}
          </div>

          {isLoading ? (
            <div
              className="flex h-[65vh] min-h-[420px] flex-col items-center justify-center gap-3 rounded-xl border border-agro-blue-700 bg-agro-blue-950 px-6 text-center"
              role="status"
              aria-live="polite"
            >
              <span className="h-8 w-8 animate-spin rounded-full border-4 border-agro-lime border-t-transparent" />
              <p className="font-medium text-agro-silver">
                Carregando detecções...
              </p>
              <p className="max-w-lg text-sm text-agro-fog">
                Se o servidor Render estava hibernando, ele pode levar cerca de
                50 segundos para responder. Aguarde um momento.
              </p>
            </div>
          ) : errorMessage ? (
            <div
              className="flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-xl border border-agro-orange/70 bg-agro-orange/10 px-6 text-center"
              role="alert"
            >
              <p className="max-w-2xl text-sm text-agro-orange-bright">{errorMessage}</p>
              <button
                type="button"
                  onClick={() => {
                    setDetections([]);
                    setIsLoading(true);
                    setRetryCount((count) => count + 1);
                  }}
                className="rounded-lg border border-agro-orange px-4 py-2 text-sm font-medium text-agro-orange-bright transition-colors hover:bg-agro-orange/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agro-orange"
              >
                Tentar novamente
              </button>
            </div>
          ) : (
            <>
              {detections.length === 0 && (
                <p className="mb-3 text-sm text-agro-fog" role="status">
                  Nenhuma detecção com coordenadas foi encontrada.
                </p>
              )}
              {detections.length > 0 && filteredDetections.length === 0 && (
                <p className="mb-3 text-sm text-agro-fog" role="status">
                  Nenhuma detecção nesta categoria.
                </p>
              )}
              <PestMap detections={filteredDetections} />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
