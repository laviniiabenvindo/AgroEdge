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
  latitude: number;
  longitude: number;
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
  }> => {
    const fallbackCoordinates = { latitude: 0.0, longitude: 0.0 };

    try {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setLastGpsStatus('GPS indisponível - salvo com 0.0');
        return fallbackCoordinates;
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
            setLastGpsStatus('GPS indisponível - salvo com 0.0');
            resolve(fallbackCoordinates);
          },
          {
            enableHighAccuracy: true,
            timeout: 5000,
            maximumAge: 0,
          },
        );
      });
    } catch {
      setLastGpsStatus('GPS indisponível - salvo com 0.0');
      return fallbackCoordinates;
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
      const roundedCoordinates = {
        latitude: Number(Number(coordinates.latitude).toFixed(6)),
        longitude: Number(Number(coordinates.longitude).toFixed(6)),
      };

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
    return <main className="min-h-screen bg-[#000000]"></main>;
  }
  if (!isAuthReady) {
    return <main className="min-h-screen bg-[#000000]"></main>;
  }

  return (
    <main className="min-h-screen bg-[#000000] text-[#BDBDBD] p-6 flex flex-col items-center justify-center font-sans">
      <div className="w-full max-w-md bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl p-6 shadow-2xl flex flex-col items-center">
        <header className="mb-4 flex w-full items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-wide text-white">
            AgroEdge
          </h1>
          <Link
            href="/mapa"
            prefetch={false}
            className="rounded-md px-2 py-1 text-right text-xs font-medium text-green-300 transition-colors hover:text-green-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-400"
          >
            Ver Mapa de Incidência
          </Link>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#9E9E9E]">{username}</span>
            <button
              type="button"
              onClick={() => {
                clearInMemoryState();
                clearAuth();
                router.replace('/login');
              }}
              className="rounded border border-[#424242] px-2 py-1 text-[#BDBDBD] transition-colors hover:border-red-700 hover:text-red-300"
            >
              Sair
            </button>
          </div>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="w-full mb-4 rounded-lg border border-red-700 bg-red-950 px-4 py-3 text-sm text-red-200"
          >
            {errorMessage}
          </div>
        )}

        <div
          className="w-full bg-[#000000] rounded-lg overflow-hidden border border-[#424242] mb-6 flex flex-col items-center justify-center relative"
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
            <div className="absolute inset-0 text-[#757575] flex flex-col items-center justify-center">
              <span className="text-4xl mb-2">📸</span>
              <p>Câmera Inativa</p>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />

          {isAnalyzing && (
            <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center">
              <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-2"></div>
              <p className="text-white font-medium">Analisando imagem...</p>
            </div>
          )}
        </div>

        {ultimoResultado && (
          <section className="w-full mb-6 rounded-lg border border-[#424242] bg-[#2A2A2A] p-4">
            <h2 className="mb-3 text-lg font-semibold text-white">
              Último Diagnóstico
            </h2>
            <div className="flex items-center justify-between gap-3">
              <span
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  ultimoResultado.pest_class === 'saudavel'
                    ? 'bg-green-900 text-green-200'
                    : ultimoResultado.pest_class === 'requeima'
                      ? 'bg-amber-900 text-amber-200'
                      : 'bg-red-900 text-red-200'
                }`}
              >
                {formatClassName(ultimoResultado.pest_class)}
              </span>
              <span className="text-sm text-white">
                {(ultimoResultado.confidence * 100).toFixed(1)}% confiança
              </span>
            </div>
            <p className="mt-3 text-sm text-[#BDBDBD]">
              GPS: {ultimoResultado.latitude.toFixed(5)},{' '}
              {ultimoResultado.longitude.toFixed(5)}
            </p>
            <p
              className={`mt-1 text-sm ${
                ultimoResultado.syncStatus === 'synced'
                  ? 'text-green-400'
                  : 'text-orange-300'
              }`}
            >
              {ultimoResultado.syncStatus === 'synced'
                ? 'Sincronizado'
                : 'Aguardando sincronização'}
            </p>
          </section>
        )}

        <section className="mb-6 w-full rounded-lg bg-[#2A2A2A] p-4">
          <h2 className="mb-3 font-medium text-white">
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
                  className="rounded-md border border-[#424242] p-3 text-sm"
                >
                  <p className="font-medium text-white">
                    {formatClassName(detection.pest_class)}
                  </p>
                  <p className="mt-1">
                    Confiança: {(detection.confidence * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs text-[#9E9E9E]">
                    {new Date(detection.created_at).toLocaleString('pt-BR')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
        {syncMessage && (
          <p
            className="w-full -mt-4 mb-6 text-center text-sm text-green-300"
            role="status"
          >
            {syncMessage}
          </p>
        )}
        <p
          className="w-full -mt-4 mb-6 text-center text-xs text-[#757575]"
          aria-live="polite"
        >
          {lastGpsStatus}
        </p>

        <div className="w-full flex flex-col gap-3">
          {!isCameraActive ? (
            <button
              onClick={startCamera}
              className="w-full py-3 px-4 bg-[#2A2A2A] hover:bg-[#424242] text-white rounded-lg transition-colors font-medium border border-[#424242]"
            >
              Ativar Câmera
            </button>
          ) : (
            <button
              onClick={handleCapture}
              disabled={isAnalyzing}
              className="w-full py-3 px-4 bg-blue-700 hover:bg-blue-600 disabled:bg-blue-900 text-white rounded-lg transition-colors font-medium shadow-lg shadow-blue-900/50 flex justify-center items-center"
            >
              {isAnalyzing ? 'Processando IA...' : 'Capturar Folha'}
            </button>
          )}

          <button
            onClick={handleSync}
            disabled={isSyncing || pendingCount === 0 || isCameraActive}
            className="w-full py-3 px-4 bg-green-700 hover:bg-green-600 disabled:bg-[#2A2A2A] disabled:text-[#757575] text-white rounded-lg transition-colors font-medium"
          >
            {isSyncing ? 'Sincronizando...' : 'Forçar Sincronização'}
          </button>
        </div>
      </div>
    </main>
  );
}
