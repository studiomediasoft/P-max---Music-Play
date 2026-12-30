/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const DB_NAME = 'sona_music_db';
const DB_VERSION = 2;
const STORE_TRACKS = 'tracks';
const STORE_BLOBS = 'blobs';
const STORE_PLAYLISTS = 'playlists';
const STORE_TRANSFERS = 'transfers';
const STORE_SETTINGS = 'settings';

const COVERS = [
  '/src/assets/images/album_cover_default_1798564494327.jpg',
  '/src/assets/images/playlist_cover_acoustic_1798564495337.jpg',
  '/src/assets/images/playlist_cover_night_1798564493713.jpg',
  '/src/assets/images/playlist_cover_drive_1798564494537.jpg',
];

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Cache Google Fonts stylesheets and font binaries
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

function detectFormat(fileName: string, mimeType: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.mp3') || mimeType === 'audio/mpeg' || mimeType === 'audio/mp3') {
    return { format: 'MP3', isVideo: false };
  }
  if (lower.endsWith('.mp4')) {
    return { format: 'MP4', isVideo: mimeType.startsWith('video/') || !mimeType.startsWith('audio/') };
  }
  if (lower.endsWith('.m4a') || mimeType === 'audio/mp4' || mimeType === 'audio/x-m4a') {
    return { format: 'M4A', isVideo: false };
  }
  if (lower.endsWith('.wav') || mimeType.includes('wav')) {
    return { format: 'WAV', isVideo: false };
  }
  if (lower.endsWith('.ogg') || mimeType.includes('ogg')) {
    return { format: 'OGG', isVideo: false };
  }
  return { format: mimeType.startsWith('video/') ? 'MP4' : 'AUDIO', isVideo: mimeType.startsWith('video/') };
}

function isSupportedMedia(file: File): boolean {
  const lower = file.name.toLowerCase();
  const extOk = ['.mp3', '.mp4', '.m4a', '.wav', '.ogg', '.aac', '.webm'].some((ext) => lower.endsWith(ext));
  const mimeOk = file.type.startsWith('audio/') || file.type === 'video/mp4' || file.type === 'video/webm';
  return extOk || mimeOk;
}

function parseArtistAndTitle(fileName: string) {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const parts = withoutExt.split(/\s*[-–—]\s*/);
  if (parts.length >= 2 && parts[0].trim() && parts.slice(1).join(' ').trim()) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  }
  return { artist: 'Artista desconhecido', title: withoutExt || 'Sem título' };
}

function makeId(prefix: string): string {
  if (self.crypto && typeof self.crypto.randomUUID === 'function') {
    return `${prefix}_${self.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function openMediaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TRACKS)) db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_TRANSFERS)) db.createObjectStore(STORE_TRANSFERS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) db.createObjectStore(STORE_SETTINGS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveReceivedMediaFiles(files: File[]): Promise<number> {
  const valid = files.filter(isSupportedMedia);
  if (valid.length === 0) return 0;

  const db = await openMediaDB();
  const existingTracks: Array<{ fileName: string; size: number }> = await new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TRACKS], 'readonly');
    const req = tx.objectStore(STORE_TRACKS).getAll();
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });

  const STORAGE_CAPACITY_BYTES = 20 * 1024 * 1024 * 1024;
  const known = new Set(existingTracks.map((t) => `${t.fileName.toLowerCase()}::${t.size}`));
  let projectedTotal = existingTracks.reduce((sum, t) => sum + (t.size || 0), 0);
  let added = 0;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_TRACKS, STORE_BLOBS, STORE_TRANSFERS], 'readwrite');
    const trackStore = tx.objectStore(STORE_TRACKS);
    const blobStore = tx.objectStore(STORE_BLOBS);
    const transferStore = tx.objectStore(STORE_TRANSFERS);

    for (let i = 0; i < valid.length; i++) {
      const file = valid[i];
      const signature = `${file.name.toLowerCase()}::${file.size}`;
      if (known.has(signature)) continue;
      if (projectedTotal + file.size > STORAGE_CAPACITY_BYTES) continue;
      known.add(signature);
      projectedTotal += file.size;

      const { format, isVideo } = detectFormat(file.name, file.type);
      const { artist, title } = parseArtistAndTitle(file.name);
      const id = makeId('trk');
      const now = Date.now() + i;

      trackStore.put({
        id,
        title,
        artist,
        fileName: file.name,
        mimeType: file.type || (format === 'MP3' ? 'audio/mpeg' : 'video/mp4'),
        format,
        isVideo,
        size: file.size,
        duration: 0,
        coverUrl: COVERS[(existingTracks.length + i) % COVERS.length],
        createdAt: now,
      });

      blobStore.put(file, id);

      transferStore.put({
        id: makeId('trf'),
        trackTitle: title,
        fileName: file.name,
        format,
        size: file.size,
        deviceName: 'Bluetooth / Partilha Android',
        method: 'bluetooth-share',
        direction: 'received',
        status: 'completed',
        timestamp: now,
      });

      added++;
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

  db.close();

  if (added > 0 && typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('pmax_media_channel');
    channel.postMessage({ type: 'MEDIA_RECEIVED', count: added });
    channel.close();
  }

  return added;
}

// Intercept Android Web Share Target POSTs (e.g. "Partilhar -> P-max" from Bluetooth notifications / Files)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/downloads/')) {
    return;
  }
  if (event.request.method === 'POST' && url.pathname === '/share-receive') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const rawItems = formData.getAll('media');
          const files = rawItems.filter((item): item is File => item instanceof File);
          const count = await saveReceivedMediaFiles(files);
          return Response.redirect(`/?tab=biblioteca&received=${count}`, 303);
        } catch {
          return Response.redirect('/?tab=biblioteca&received=0', 303);
        }
      })()
    );
  }
});

// Support manual update trigger message from client
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});
