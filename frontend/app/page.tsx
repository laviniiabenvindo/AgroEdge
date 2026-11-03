'use client';

import { useEffect, useState } from 'react';
import { insertDetection, getPendingDetections } from '../lib/db';
import { syncOfflineData } from '../lib/sync';

export default function Home() {
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const refreshCount = async () => {
    try {
      const records = await getPendingDetections();
      setPendingCount(records.length);
    } catch (error) {
      console.error('Erro ao ler banco local:', error);
    }
  };

  useEffect(() => {
    refreshCount();
  }, []);

  // Simula o processamento da IA gerando um dado falso
  const handleSimulate = async () => {
    await insertDetection({
      farm_id: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      pest_class: 'ferrugem_asiatica',
      confidence: 0.98,
      latitude: -9.6659,
      longitude: -35.7350,
      image_data: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAAAAAA...', // Base64 simulado
    });
    refreshCount();
  };

  const handleSync = async () => {
    if (pendingCount === 0) return;
    
    setIsSyncing(true);
    await syncOfflineData();
    await refreshCount();
    setIsSyncing(false);
  };

  return (
    <main className="min-h-screen bg-[#000000] text-[#BDBDBD] p-6 flex flex-col items-center justify-center font-sans">
      <div className="w-full max-w-md bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl p-8 shadow-2xl flex flex-col items-center">
        
        <h1 className="text-2xl font-bold text-white mb-6 tracking-wide">
          AgroEdge <span className="text-[#757575] text-sm">MVP</span>
        </h1>

        {/* Indicador de Status */}
        <div className="mb-8 flex flex-col items-center">
          <div className={`w-24 h-24 rounded-full flex items-center justify-center mb-4 border-4 ${pendingCount > 0 ? 'border-orange-500/50 text-orange-500' : 'border-green-500/50 text-green-500'}`}>
            <span className="text-4xl font-bold">{pendingCount}</span>
          </div>
          <p className="text-[#9E9E9E] text-center">
            {pendingCount > 0 
              ? 'Registros aguardando conexão' 
              : 'Tudo sincronizado com a nuvem'}
          </p>
        </div>

        {/* Botões de Ação */}
        <div className="w-full flex flex-col gap-4">
          <button 
            onClick={handleSimulate}
            className="w-full py-3 px-4 bg-[#2A2A2A] hover:bg-[#424242] text-white rounded-lg transition-colors font-medium border border-[#424242]"
          >
            Simular Detecção (Offline)
          </button>

          <button 
            onClick={handleSync}
            disabled={isSyncing || pendingCount === 0}
            className="w-full py-3 px-4 bg-green-700 hover:bg-green-600 disabled:bg-[#2A2A2A] disabled:text-[#757575] text-white rounded-lg transition-colors font-medium"
          >
            {isSyncing ? 'Sincronizando...' : 'Forçar Sincronização'}
          </button>
        </div>

      </div>
    </main>
  );
}