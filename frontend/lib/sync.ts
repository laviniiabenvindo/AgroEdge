import { getPendingDetections, markAsSynced } from './db';

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL ?? '';
const API_BASE_URL =
  !configuredApiUrl || /localhost|127\.0\.0\.1/i.test(configuredApiUrl)
    ? ''
    : configuredApiUrl
        .replace(/\/api\/sync\/?$/i, '')
        .replace(/\/+$/, '');
const API_URL = `${API_BASE_URL}/api/sync/`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function syncOfflineData(): Promise<{
  syncedIds: string[];
  errors: string;
}> {
  const pendingRecords = await getPendingDetections();

  if (pendingRecords.length === 0) {
    console.log('Nenhum dado pendente para sincronizar.');
    return { syncedIds: [], errors: '' };
  }

  console.log(`Iniciando sincronização de ${pendingRecords.length} registros...`);

  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      pendingRecords.map((record) => ({
        ...record,
        latitude: Number(Number(record.latitude).toFixed(6)),
        longitude: Number(Number(record.longitude).toFixed(6)),
      })),
    ),
  });

  const responseText = await response.text();
  let responseData: unknown = responseText;
  try {
    responseData = responseText ? JSON.parse(responseText) : {};
  } catch {
    // Keep non-JSON response bodies available for the error message below.
  }

  if (!response.ok && response.status !== 207) {
    const details =
      typeof responseData === 'string'
        ? responseData
        : JSON.stringify(responseData);
    throw new Error(
      `O servidor respondeu com HTTP ${response.status}.${details ? ` ${details}` : ''}`,
    );
  }

  const data = isRecord(responseData) ? responseData : {};
  const syncedIds: string[] = Array.isArray(data.synced)
    ? data.synced.filter((id): id is string => typeof id === 'string')
    : [];

  for (const id of syncedIds) {
    await markAsSynced(id);
    console.log(`Registro ${id} sincronizado com sucesso!`);
  }

  const hasErrors = Array.isArray(data.errors)
    ? data.errors.length > 0
    : Boolean(data.errors);
  const errors = hasErrors
    ? typeof data.errors === 'string'
      ? data.errors
      : JSON.stringify(data.errors)
    : '';

  if (errors) {
    console.error('Falha de validação no servidor para alguns itens:', data.errors);
  }

  return { syncedIds, errors };
}