'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { insertDetection, getPendingDetections } from '../lib/db';
import { syncOfflineData } from '../lib/sync';
import { predictPest } from '../lib/ml'; 

export default function Home() {
  const isMounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false); 
  const [lastGpsStatus, setLastGpsStatus] = useState<string>('GPS ainda não utilizado');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const stopCamera = useCallback(() => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  const getCoordinates = async (): Promise<{ latitude: number; longitude: number }> => {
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
              `GPS obtido: ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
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
          }
        );
      });
    } catch {
      setLastGpsStatus('GPS indisponível - salvo com 0.0');
      return fallbackCoordinates;
    }
  };

  const refreshCount = async () => {
    try {
      const records = await getPendingDetections();
      setPendingCount(records.length);
    } catch (error) {
      console.error('Erro ao ler banco local:', error);
    }
  };

  useEffect(() => {
    getPendingDetections()
      .then((records) => setPendingCount(records.length))
      .catch((error) => console.error('Erro ao ler banco local:', error));
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsCameraActive(true);
    } catch (err) {
      console.error('Erro ao acessar a câmera:', err);
      alert('Não foi possível acessar a câmera. Verifique as permissões.');
    }
  };

  const handleCapture = async () => {
    if (!videoRef.current || !canvasRef.current) return;

    setIsAnalyzing(true); 

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');

    if (context) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const coordinatesPromise = getCoordinates();
      const { pest_class, confidence } = await predictPest(canvas);

      const imageData = canvas.toDataURL('image/jpeg', 0.8);
      const coordinates = await coordinatesPromise;

      await insertDetection({
        farm_id: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
        pest_class,
        confidence,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        image_data: imageData,
      });

      await refreshCount();
      stopCamera();
    }

    setIsAnalyzing(false); 
  };

  const handleSync = async () => {
    if (pendingCount === 0) return;

    setIsSyncing(true);
    await syncOfflineData();
    await refreshCount();
    setIsSyncing(false);
  };

  if (!isMounted) {
    return <main className="min-h-screen bg-[#000000]"></main>;
  }

  return (
    <main className="min-h-screen bg-[#000000] text-[#BDBDBD] p-6 flex flex-col items-center justify-center font-sans">
      <div className="w-full max-w-md bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl p-6 shadow-2xl flex flex-col items-center">
        <h1 className="text-2xl font-bold text-white mb-4 tracking-wide">
          AgroEdge
        </h1>

        <div
          className="w-full bg-[#000000] rounded-lg overflow-hidden border border-[#424242] mb-6 flex flex-col items-center justify-center relative"
          style={{ minHeight: '250px' }}
        >
          {isCameraActive ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-[#757575] flex flex-col items-center">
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

        <div className="mb-6 flex flex-col items-center w-full bg-[#2A2A2A] rounded-lg p-3">
          <p className="text-white font-medium">
            Fila de Envio:{' '}
            <span
              className={
                pendingCount > 0 ? 'text-orange-400' : 'text-green-400'
              }
            >
              {pendingCount}
            </span>
          </p>
        </div>
        <p className="w-full -mt-4 mb-6 text-center text-xs text-[#757575]" aria-live="polite">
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
