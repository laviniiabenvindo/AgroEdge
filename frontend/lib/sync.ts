import { getPendingDetections, markAsSynced } from './db';
import { authFetch, getApiUrl, getUsername } from './auth';

const API_URL = getApiUrl('/api/sync/');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function syncOfflineData(
  farmId: string | null | undefined,
): Promise<{
  syncedIds: string[];
  errors: string;
}> {
  if (typeof farmId !== 'string' || farmId.trim().length === 0) {
    return { syncedIds: [], errors: '' };
  }

  if (getUsername() !== farmId) {
    throw new Error('A conta autenticada mudou. Entre novamente para sincronizar.');
  }

  const pendingRecords = await getPendingDetections(farmId);

  if (pendingRecords.length === 0) {
    console.log('Nenhum dado pendente para sincronizar.');
    return { syncedIds: [], errors: '' };
  }

  console.log(`Iniciando sincronização de ${pendingRecords.length} registros...`);

  if (getUsername() !== farmId) {
    throw new Error('A conta autenticada mudou. Entre novamente para sincronizar.');
  }

  const response = await authFetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      pendingRecords.map(({ image_data, ...record }) => {
        const hasCoordinates =
          record.latitude !== null &&
          record.longitude !== null &&
          (record.latitude !== 0 || record.longitude !== 0);

        return {
          ...record,
          image: image_data,
          latitude: hasCoordinates
            ? Number(Number(record.latitude).toFixed(6))
            : null,
          longitude: hasCoordinates
            ? Number(Number(record.longitude).toFixed(6))
            : null,
        };
      }),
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