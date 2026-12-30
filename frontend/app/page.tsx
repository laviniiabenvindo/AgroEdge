'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { insertDetection, getPendingDetections } from '../lib/db';
import { syncOfflineData } from '../lib/sync';
import { predictPest, preloadPestModel } from '../lib/ml';
import {
  AUTH_EXPIRED_EVENT,
  clearAuth,
  getAccessToken,
  getRefreshToken,
  getUsername,
} from '../lib/auth';

type PendingDetection = Awaited<ReturnType<typeof getPendingDetections>>[number];

type DiagnosisResult = {
  id: string;
  pest_class: string;
  confidence: number;
  latitude: number | null;
  longitude: number | null;
  syncStatus: 'pending' | 'synced';
};

const formatClassName = (pestClass: string) => {
  const classNames: Record<string, string> = {
    mancha_bacteriana: 'Mancha Bacteriana',
    pinta_preta: 'Pinta Preta',
    requeima: 'Requeima',
    saudavel: 'Folha Saudável',
  };

  return classNames[pestClass] ?? pestClass.replaceAll('_', ' ');
};

export default function Home() {
  const router = useRouter();
  const isMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [pendingDetections, setPendingDetections] = useState<
    PendingDetection[]
  >([]);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [username, setUsername] = useState('');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [lastGpsStatus, setLastGpsStatus] = useState<string>(
    'GPS ainda não utilizado',
  );
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [syncMessage, setSyncMessage] = useState<string>('');
  const [ultimoResultado, setUltimoResultado] =
    useState<DiagnosisResult | null>(null);

  const pendingCount = pendingDetections.length;

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const preloadModel = async () => {
      try {
        await preloadPestModel();
      } catch (error) {
        console.warn('Falha no pré-carregamento do modelo de pragas:', error);
      }
    };

    void preloadModel();
  }, []);

  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    setStream(null);
    setIsCameraActive(false);
  }, [stream]);

  const clearInMemoryState = useCallback(() => {
    stopCamera();
    setPendingDetections([]);
    setIsAuthReady(false);
    setUsername('');
    setIsSyncing(false);
    setIsAnalyzing(false);
    setLastGpsStatus('GPS ainda não utilizado');
    setErrorMessage('');
    setSyncMessage('');
    setUltimoResultado(null);
  }, [stopCamera]);

  const getCoordinates = async (): Promise<{
    latitude: number;
    longitude: number;
  } | null> => {
    const unavailableMessage =
      'GPS indisponível — a detecção será salva sem localização.';

    try {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setLastGpsStatus(unavailableMessage);
        return null;
      }

      return await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            setLastGpsStatus(
              `GPS obtido: ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
            );
            resolve({
              latitude: coords.latitude,
              longitude: coords.longitude,
            });
          },
          () => {
            setLastGpsStatus(unavailableMessage);
            resolve(null);
          },
          {
            enableHighAccuracy: true,
            timeout: 5000,
            maximumAge: 0,
          },
        );
      });
    } catch {
      setLastGpsStatus(unavailableMessage);
      return null;
    }
  };

  const refreshPendingDetections = async () => {
    const farmId = username;
    const records = await getPendingDetections(farmId);
    if (getUsername() === farmId) {
      setPendingDetections(records);
    }
    return records;
  };

  useEffect(() => {
    const handleAuthExpired = () => {
      clearInMemoryState();
      router.replace('/login');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);

    if (!getAccessToken() || !getRefreshToken()) {
      router.replace('/login');
    } else {
      void Promise.resolve().then(() => {
        setUsername(getUsername() ?? '');
        setIsAuthReady(true);
      });
    }

    return () =>
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
  }, [clearInMemoryState, router]);

  useEffect(() => {
    if (!isAuthReady) return;
    let cancelled = false;
    const farmId = username;
    getPendingDetections(farmId)
      .then((records) => {
        if (!cancelled && getUsername() === farmId) {
          setPendingDetections(records);
        }
      })
      .catch((error) => console.error('Erro ao ler banco local:', error));

    return () => {
      cancelled = true;
    };
  }, [isAuthReady, username]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    let cancelled = false;

    const playVideo = async () => {
      try {
        await video.play();
      } catch (error) {
        if (cancelled) return;
        console.error('Erro ao iniciar reprodução da câmera:', error);
        setErrorMessage('Não foi possível iniciar a reprodução da câmera.');
        stream.getTracks().forEach((track) => track.stop());
        setStream(null);
        setIsCameraActive(false);
      }
    };

    void playVideo();

    return () => {
      cancelled = true;
      video.pause();
      if (video.srcObject === stream) {
        video.srcObject = null;
      }
      stream.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  const startCamera = async () => {
    setErrorMessage('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!stream || stream.getVideoTracks().length === 0) {
        stream?.getTracks().forEach((track) => track.stop());
        throw new Error('Nenhuma câmera disponível foi encontrada.');
      }
      setStream(stream);
      setIsCameraActive(true);
    } catch (error) {
      console.error('Erro ao acessar a câmera:', error);
      const message =
        error instanceof Error
          ? `Erro ao acessar a câmera: ${error.message}`
          : 'Não foi possível acessar a câmera. Verifique as permissões.';
      setErrorMessage(message);
    }
  };

  const handleCapture = async () => {
    setErrorMessage('');
    setIsAnalyzing(true);

    try {
      if (!videoRef.current || !canvasRef.current) {
        throw new Error(
          'Os elementos de câmera ou captura não estão disponíveis.',
        );
      }

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error(
          'Não foi possível inicializar o contexto de captura da imagem.',
        );
      }
      if (
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        throw new Error('A câmera ainda não forneceu uma imagem válida.');
      }

      const size = Math.min(video.videoWidth, video.videoHeight);
      const sx = (video.videoWidth - size) / 2;
      const sy = (video.videoHeight - size) / 2;
      canvas.width = size;
      canvas.height = size;
      context.drawImage(video, sx, sy, size, size, 0, 0, size, size);

      const coordinatesPromise = getCoordinates();
      const { pest_class, confidence } = await predictPest(canvas);

      const imageData = canvas.toDataURL('image/jpeg', 0.8);
      const coordinates = await coordinatesPromise;
      const roundedCoordinates = coordinates
        ? {
            latitude: Number(Number(coordinates.latitude).toFixed(6)),
            longitude: Number(Number(coordinates.longitude).toFixed(6)),
          }
        : { latitude: null, longitude: null };

      const id = await insertDetection({
        farm_id: username,
        pest_class,
        confidence,
        latitude: roundedCoordinates.latitude,
        longitude: roundedCoordinates.longitude,
        image_data: imageData,
      });

      setUltimoResultado({
        id,
        pest_class,
        confidence,
        latitude: roundedCoordinates.latitude,
        longitude: roundedCoordinates.longitude,
        syncStatus: 'pending',
      });
      setSyncMessage('');
      await refreshPendingDetections();
      stopCamera();
    } catch (error) {
      console.error('Erro durante captura ou análise:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Ocorreu um erro inesperado durante a captura e análise.';
      setErrorMessage(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSync = async () => {
    if (pendingCount === 0) return;

    setIsSyncing(true);
    setErrorMessage('');
    setSyncMessage('');

    try {
      const { syncedIds, errors } = await syncOfflineData(username);
      const remainingRecords = await refreshPendingDetections();

      if (ultimoResultado && syncedIds.includes(ultimoResultado.id)) {
        setUltimoResultado({ ...ultimoResultado, syncStatus: 'synced' });
      }

      if (errors) {
        setErrorMessage(
          `Falha de validação no servidor para alguns itens: ${errors}`,
        );
      }

      setSyncMessage(
        remainingRecords.length === 0
          ? 'Sincronização concluída: fila zerada.'
          : `Sincronização parcial: ${remainingRecords.length} ${
              remainingRecords.length === 1
                ? 'item permanece'
                : 'itens permanecem'
            } na fila.`,
      );
    } catch (error) {
      console.error('Erro ao sincronizar dados:', error);
      const details =
        error instanceof Error ? ` ${error.message}` : '';
      setErrorMessage(
        `Não foi possível concluir a sincronização. Os itens continuam salvos localmente.${details}`,
      );
    } finally {
      setIsSyncing(false);
    }
  };

  if (!isMounted) {
    return <main className="min-h-screen bg-agro-blue-950"></main>;
  }
  if (!isAuthReady) {
    return <main className="min-h-screen bg-agro-blue-950"></main>;
  }

  return (
    <main className="min-h-screen bg-agro-blue-950 p-6 font-sans text-agro-fog flex flex-col items-center justify-center">
      <div className="w-full max-w-md rounded-xl border border-agro-blue-700 bg-agro-blue-900 p-6 shadow-2xl flex flex-col items-center">
        <header className="mb-4 flex w-full items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-wide text-agro-silver">
            AgroEdge
          </h1>
          <Link
            href="/mapa"
            prefetch={false}
            className="rounded-md px-2 py-1 text-right text-xs font-medium text-agro-lime transition-colors hover:text-agro-lime-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agro-lime"
          >
            Ver Mapa de Incidência
          </Link>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-agro-fog">{username}</span>
            <button
              type="button"
              onClick={() => {
                clearInMemoryState();
                clearAuth();
                router.replace('/login');
              }}
              className="rounded border border-agro-blue-700 px-2 py-1 text-agro-silver transition-colors hover:border-agro-orange hover:text-agro-orange-bright"
            >
              Sair
            </button>
          </div>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 w-full rounded-lg border border-agro-orange/70 bg-agro-orange/10 px-4 py-3 text-sm text-agro-orange-bright"
          >
            {errorMessage}
          </div>
        )}

        <div
          className="relative mb-6 flex w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-agro-blue-700 bg-agro-blue-950"
          style={{ minHeight: '250px' }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover ${
              isCameraActive ? '' : 'opacity-0 pointer-events-none'
            }`}
          />
          {!isCameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-agro-fog">
              <span className="text-4xl mb-2">📸</span>
              <p>Câmera Inativa</p>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />

          {isAnalyzing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-agro-blue-950/80">
              <div className="mb-2 h-8 w-8 animate-spin rounded-full border-4 border-agro-lime border-t-transparent"></div>
              <p className="font-medium text-agro-silver">Analisando imagem...</p>
            </div>
          )}
        </div>

        {ultimoResultado && (
          <section className="mb-6 w-full rounded-lg border border-agro-blue-700 bg-agro-blue-800 p-4">
            <h2 className="mb-3 text-lg font-semibold text-agro-silver">
              Último Diagnóstico
            </h2>
            <div className="flex items-center justify-between gap-3">
              <span
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  ultimoResultado.pest_class === 'saudavel'
                    ? 'bg-agro-lime/15 text-agro-lime'
                    : ultimoResultado.pest_class === 'requeima'
                      ? 'bg-agro-orange/15 text-agro-orange-bright'
                      : 'bg-agro-orange/15 text-agro-orange-bright'
                }`}
              >
                {formatClassName(ultimoResultado.pest_class)}
              </span>
              <span className="text-sm text-agro-silver">
                {(ultimoResultado.confidence * 100).toFixed(1)}% confiança
              </span>
            </div>
            {ultimoResultado.latitude !== null &&
            ultimoResultado.longitude !== null ? (
              <p className="mt-3 text-sm text-agro-fog">
                GPS: {ultimoResultado.latitude.toFixed(5)},{' '}
                {ultimoResultado.longitude.toFixed(5)}
              </p>
            ) : (
              <p className="mt-3 text-sm text-agro-orange-bright">
                Localização indisponível; a detecção foi salva sem coordenadas.
              </p>
            )}
            <p
              className={`mt-1 text-sm ${
                ultimoResultado.syncStatus === 'synced'
                  ? 'text-agro-lime'
                  : 'text-agro-orange-bright'
              }`}
            >
              {ultimoResultado.syncStatus === 'synced'
                ? 'Sincronizado'
                : 'Aguardando sincronização'}
            </p>
          </section>
        )}

        <section className="mb-6 w-full rounded-lg bg-agro-blue-800 p-4">
          <h2 className="mb-3 font-medium text-agro-silver">
            {pendingCount > 0
              ? `Fila de Envio: ${pendingCount} ${
                  pendingCount === 1 ? 'pendente' : 'pendentes'
                }`
              : 'Nenhum item pendente'}
          </h2>
          {pendingDetections.length > 0 && (
            <ul className="space-y-3">
              {pendingDetections.map((detection) => (
                <li
                  key={detection.id}
                  className="rounded-md border border-agro-blue-700 p-3 text-sm"
                >
                  <p className="font-medium text-agro-silver">
                    {formatClassName(detection.pest_class)}
                  </p>
                  <p className="mt-1">
                    Confiança: {(detection.confidence * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs text-agro-fog">
                    {new Date(detection.created_at).toLocaleString('pt-BR')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
        {syncMessage && (
          <p
            className="mb-6 w-full -mt-4 text-center text-sm text-agro-lime"
            role="status"
          >
            {syncMessage}
          </p>
        )}
        <p
          className="mb-6 w-full -mt-4 text-center text-xs text-agro-fog"
          aria-live="polite"
        >
          {lastGpsStatus}
        </p>

        <div className="w-full flex flex-col gap-3">
          {!isCameraActive ? (
            <button
              onClick={startCamera}
              className="w-full rounded-lg border border-agro-blue-700 bg-agro-blue-800 px-4 py-3 font-medium text-agro-silver transition-colors hover:bg-agro-blue-700"
            >
              Ativar Câmera
            </button>
          ) : (
            <button
              onClick={handleCapture}
              disabled={isAnalyzing}
              className="flex w-full items-center justify-center rounded-lg bg-agro-lime px-4 py-3 font-medium text-agro-blue-950 shadow-lg shadow-agro-blue-950/50 transition-colors hover:bg-agro-lime-bright disabled:bg-agro-blue-700 disabled:text-agro-fog"
            >
              {isAnalyzing ? 'Processando IA...' : 'Capturar Folha'}
            </button>
          )}

          <button
            onClick={handleSync}
            disabled={isSyncing || pendingCount === 0 || isCameraActive}
            className="w-full rounded-lg bg-agro-orange px-4 py-3 font-medium text-agro-blue-950 transition-colors hover:bg-agro-orange-bright disabled:bg-agro-blue-800 disabled:text-agro-fog"
          >
            {isSyncing ? 'Sincronizando...' : 'Forçar Sincronização'}
          </button>
        </div>
      </div>
    </main>
  );
}
