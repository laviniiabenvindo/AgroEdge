import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { v4 as uuidv4 } from 'uuid';

interface AgroEdgeDB extends DBSchema {
  pest_detections: {
    key: string; 
    value: {
      id: string;
      farm_id: string;
      pest_class: string;
      confidence: number;
      latitude: number | null;
      longitude: number | null;
      image_data: string; 
      created_at: string;
      sync_status: 'pending' | 'synced';
    };
    indexes: { 'by-status': string }; 
  };
}

const DB_NAME = 'agroedge-db';
const STORE_NAME = 'pest_detections';

export async function initDB(): Promise<IDBPDatabase<AgroEdgeDB>> {
  return openDB<AgroEdgeDB>(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by-status', 'sync_status');
      }
    },
  });
}

export async function insertDetection(
  detectionData: Omit<AgroEdgeDB['pest_detections']['value'], 'id' | 'created_at' | 'sync_status'>
): Promise<string> {
  const db = await initDB();
  const id = uuidv4();
  
  const payload = {
    ...detectionData,
    id,
    created_at: new Date().toISOString(),
    sync_status: 'pending' as const,
  };

  await db.add(STORE_NAME, payload);
  return id;
}

export async function getPendingDetections(
  farmId: string | null | undefined,
): Promise<AgroEdgeDB['pest_detections']['value'][]> {
  if (typeof farmId !== 'string' || farmId.trim().length === 0) {
    return [];
  }

  const db = await initDB();
  const pendingRecords = await db.getAllFromIndex(
    STORE_NAME,
    'by-status',
    'pending',
  );
  return pendingRecords.filter((record) => record.farm_id === farmId);
}

export async function markAsSynced(id: string): Promise<void> {
  const db = await initDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  
  const record = await store.get(id);
  if (record) {
    record.sync_status = 'synced';
    await store.put(record);
  }
  await tx.done;
}