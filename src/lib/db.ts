import type { Playlist, Track, TrackWithBlob, TransferRecord } from '../types/media';

const DB_NAME = 'sona_music_db';
const DB_VERSION = 2;

const STORE_TRACKS = 'tracks';
const STORE_BLOBS = 'blobs';
const STORE_PLAYLISTS = 'playlists';
const STORE_TRANSFERS = 'transfers';
const STORE_SETTINGS = 'settings';
const KEY_BT_FOLDER = 'bluetooth_folder_handle';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TRACKS)) {
        db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TRANSFERS)) {
        db.createObjectStore(STORE_TRANSFERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Não foi possível abrir a base de dados local.'));
    };
  });

  return dbPromise;
}

function runTx<T>(
  storeNames: string[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => Promise<T>
): Promise<T> {
  return openDB().then((db) => {
    const tx = db.transaction(storeNames, mode);
    return executor(tx);
  });
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Operação cancelada.'));
  });
}

export async function getAllTracks(): Promise<Track[]> {
  return runTx([STORE_TRACKS], 'readonly', async (tx) => {
    const list = await reqToPromise<Track[]>(tx.objectStore(STORE_TRACKS).getAll());
    return list.sort((a, b) => b.createdAt - a.createdAt);
  });
}

export async function getTrackBlob(trackId: string): Promise<Blob | null> {
  return runTx([STORE_BLOBS], 'readonly', async (tx) => {
    const blob = await reqToPromise<Blob | undefined>(tx.objectStore(STORE_BLOBS).get(trackId));
    return blob ?? null;
  });
}

export async function saveTrack(entry: TrackWithBlob): Promise<Track> {
  const { blob, ...metadata } = entry;
  await runTx([STORE_TRACKS, STORE_BLOBS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_TRACKS).put(metadata);
    tx.objectStore(STORE_BLOBS).put(blob, metadata.id);
    await txDone(tx);
  });
  return metadata;
}

export async function updateTrackMetadata(track: Track): Promise<Track> {
  await runTx([STORE_TRACKS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_TRACKS).put(track);
    await txDone(tx);
  });
  return track;
}

export async function deleteTrack(trackId: string): Promise<void> {
  await runTx([STORE_TRACKS, STORE_BLOBS, STORE_PLAYLISTS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_TRACKS).delete(trackId);
    tx.objectStore(STORE_BLOBS).delete(trackId);

    const playlistsStore = tx.objectStore(STORE_PLAYLISTS);
    const playlists = await reqToPromise<Playlist[]>(playlistsStore.getAll());
    for (const pl of playlists) {
      if (pl.trackIds.includes(trackId)) {
        playlistsStore.put({
          ...pl,
          trackIds: pl.trackIds.filter((id) => id !== trackId),
          updatedAt: Date.now(),
        });
      }
    }
    await txDone(tx);
  });
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  return runTx([STORE_PLAYLISTS], 'readonly', async (tx) => {
    const list = await reqToPromise<Playlist[]>(tx.objectStore(STORE_PLAYLISTS).getAll());
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

export async function savePlaylist(playlist: Playlist): Promise<Playlist> {
  await runTx([STORE_PLAYLISTS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_PLAYLISTS).put(playlist);
    await txDone(tx);
  });
  return playlist;
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  await runTx([STORE_PLAYLISTS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_PLAYLISTS).delete(playlistId);
    await txDone(tx);
  });
}

export async function getAllTransfers(): Promise<TransferRecord[]> {
  return runTx([STORE_TRANSFERS], 'readonly', async (tx) => {
    const list = await reqToPromise<TransferRecord[]>(tx.objectStore(STORE_TRANSFERS).getAll());
    return list.sort((a, b) => b.timestamp - a.timestamp);
  });
}

export async function saveTransfer(record: TransferRecord): Promise<TransferRecord> {
  await runTx([STORE_TRANSFERS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_TRANSFERS).put(record);
    await txDone(tx);
  });
  return record;
}

export async function clearTransfers(): Promise<void> {
  await runTx([STORE_TRANSFERS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_TRANSFERS).clear();
    await txDone(tx);
  });
}

export async function saveBluetoothFolderHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  await runTx([STORE_SETTINGS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_SETTINGS).put(handle, KEY_BT_FOLDER);
    await txDone(tx);
  });
}

export async function getBluetoothFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await runTx([STORE_SETTINGS], 'readonly', async (tx) => {
      const handle = await reqToPromise<FileSystemDirectoryHandle | undefined>(
        tx.objectStore(STORE_SETTINGS).get(KEY_BT_FOLDER)
      );
      return handle ?? null;
    });
  } catch {
    return null;
  }
}

export async function removeBluetoothFolderHandle(): Promise<void> {
  await runTx([STORE_SETTINGS], 'readwrite', async (tx) => {
    tx.objectStore(STORE_SETTINGS).delete(KEY_BT_FOLDER);
    await txDone(tx);
  });
}

export const STORAGE_CAPACITY_BYTES = 20 * 1024 * 1024 * 1024; // 20 GB

export interface StorageStatus {
  usedBytes: number;
  quotaBytes: number | null;
  targetBytes: number;
  isPersisted: boolean;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore unsupported persistent storage requests
  }
  return false;
}

export async function estimateStorageUsage(): Promise<StorageStatus> {
  let usedBytes = 0;
  let quotaBytes: number | null = null;
  let isPersisted = false;

  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usedBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? null;
    }
    if (navigator.storage && typeof navigator.storage.persisted === 'function') {
      isPersisted = await navigator.storage.persisted();
    }
  } catch {
    // ignore storage estimate errors
  }

  return {
    usedBytes,
    quotaBytes,
    targetBytes: STORAGE_CAPACITY_BYTES,
    isPersisted,
  };
}
