import { getPendingDetections, markAsSynced } from './db';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000/api/sync/';

export async function syncOfflineData(): Promise<void> {
  try {
    const pendingRecords = await getPendingDetections();

    if (pendingRecords.length === 0) {
      console.log('Nenhum dado pendente para sincronizar.');
      return;
    }

    console.log(`Iniciando sincronização de ${pendingRecords.length} registros...`);

    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(pendingRecords),
    });

    if (response.ok || response.status === 207) {
      const data = await response.json();
      const syncedIds: string[] = data.synced || [];

      for (const id of syncedIds) {
        await markAsSynced(id);
        console.log(`Registro ${id} sincronizado com sucesso!`);
      }

      if (data.errors && data.errors.length > 0) {
        console.error('Falha de validação no servidor para alguns itens:', data.errors);
      }
    } else {
      console.error(`Falha no servidor. HTTP Status: ${response.status}`);
    }
  } catch (error) {
    console.warn('Sem conexão com o servidor. Os dados continuam seguros offline.', error);
  }
}