import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  Disc3,
  HardDrive,
  Library,
  ListMusic,
  Pause,
  Play,
  SkipForward,
  WifiOff,
} from 'lucide-react';
import type { Playlist, RepeatMode, TabId, Track, TransferRecord } from './types/media';
import {
  clearTransfers,
  deletePlaylist,
  deleteTrack,
  estimateStorageUsage,
  getAllPlaylists,
  getAllTracks,
  getAllTransfers,
  getBluetoothFolderHandle,
  getTrackBlob,
  removeBluetoothFolderHandle,
  requestPersistentStorage,
  saveBluetoothFolderHandle,
  savePlaylist,
  saveTrack,
  saveTransfer,
  STORAGE_CAPACITY_BYTES,
  type StorageStatus,
  updateTrackMetadata,
} from './lib/db';
import { COVER_OPTIONS } from './lib/covers';
import {
  fileToTrackWithBlob,
  formatFileSize,
  generateId,
  isSupportedMediaFile,
} from './lib/mediaUtils';
import { downloadTrackFile } from './lib/bluetooth';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { CoverImage } from './components/CoverImage';
import { LibraryView } from './components/LibraryView';
import { PlaylistsView } from './components/PlaylistsView';
import { PlayerView } from './components/PlayerView';
import { BluetoothView } from './components/BluetoothView';
import {
  EditTrackSheet,
  PlaylistFormSheet,
  PlaylistPickerSheet,
  TrackActionsSheet,
} from './components/BottomSheets';
import { PWAInstallButton } from './components/PWAInstallButton';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2];

export default function App() {
  const isOnline = useOnlineStatus();
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 1024px) and (min-height: 601px)').matches
      : false
  );
  const [isMobileLandscape, setIsMobileLandscape] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(orientation: landscape) and (max-height: 600px)').matches
      : false
  );

  useEffect(() => {
    const desktopMq = window.matchMedia('(min-width: 1024px) and (min-height: 601px)');
    const landscapeMq = window.matchMedia('(orientation: landscape) and (max-height: 600px)');
    const sync = () => {
      setIsDesktop(desktopMq.matches);
      setIsMobileLandscape(landscapeMq.matches);
    };
    sync();
    desktopMq.addEventListener('change', sync);
    landscapeMq.addEventListener('change', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      desktopMq.removeEventListener('change', sync);
      landscapeMq.removeEventListener('change', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  const [tab, setTab] = useState<TabId>(() => {
    if (typeof window === 'undefined') return 'biblioteca';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'biblioteca' || param === 'playlists' || param === 'reprodutor' || param === 'bluetooth') {
      return param;
    }
    return 'biblioteca';
  });
  const [loading, setLoading] = useState(true);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [storageInfo, setStorageInfo] = useState<StorageStatus>({
    usedBytes: 0,
    quotaBytes: null,
    targetBytes: STORAGE_CAPACITY_BYTES,
    isPersisted: false,
  });

  // Playback state
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [activeMedia, setActiveMedia] = useState<{ trackId: string; url: string } | null>(null);
  const mediaUrl = activeMedia && activeMedia.trackId === currentTrackId ? activeMedia.url : null;
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  // Sheet / Modal state
  const [actionsTrack, setActionsTrack] = useState<Track | null>(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<Track | null>(null);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [playlistFormOpen, setPlaylistFormOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [btPreselectedTrackId, setBtPreselectedTrackId] = useState<string | null>(null);
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [isScanningFolder, setIsScanningFolder] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceConnectedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const pendingAutoplayTrackIdRef = useRef<string | null>(null);
  const playNextTrackRef = useRef<() => void>(() => {});

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) ?? null,
    [tracks, currentTrackId]
  );

  const notify = useCallback((message: string, tone: ToastState['tone'] = 'info') => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshStorage = useCallback(async () => {
    const est = await estimateStorageUsage();
    setStorageInfo(est);
  }, []);

  const reloadLibraryFromDB = useCallback(async () => {
    try {
      const [loadedTracks, loadedPlaylists, loadedTransfers] = await Promise.all([
        getAllTracks(),
        getAllPlaylists(),
        getAllTransfers(),
      ]);
      setTracks(loadedTracks);
      setPlaylists(loadedPlaylists);
      setTransfers(loadedTransfers);
      setQueue((prev) => (prev.length === 0 ? loadedTracks : prev));
      void refreshStorage();
      return loadedTracks;
    } catch {
      return null;
    }
  }, [refreshStorage]);

  // Load persisted data from IndexedDB on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [loadedTracks, loadedPlaylists, loadedTransfers, folderHandle] = await Promise.all([
          getAllTracks(),
          getAllPlaylists(),
          getAllTransfers(),
          getBluetoothFolderHandle(),
        ]);
        if (!active) return;
        setTracks(loadedTracks);
        setPlaylists(loadedPlaylists);
        setTransfers(loadedTransfers);
        setQueue(loadedTracks);
        if (folderHandle) setLinkedFolderName(folderHandle.name);
        void requestPersistentStorage().then(() => void refreshStorage());

        // Surface feedback if launched directly from Android Share Target after receiving a Bluetooth file
        const params = new URLSearchParams(window.location.search);
        const receivedParam = params.get('received');
        if (receivedParam !== null) {
          const count = Number(receivedParam);
          if (count > 0) {
            notify(
              count === 1
                ? '1 música recebida via Bluetooth adicionada à Biblioteca.'
                : `${count} músicas recebidas via Bluetooth adicionadas à Biblioteca.`,
              'success'
            );
          }
          params.delete('received');
          const nextSearch = params.toString();
          const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', cleanUrl);
        }
      } catch {
        if (active) notify('Não foi possível ler a biblioteca local.', 'error');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [notify, refreshStorage]);

  // Keep object URL atomically paired with its trackId so a previous track's URL is never reused
  useEffect(() => {
    let revoked = false;
    let createdUrl: string | null = null;

    if (!currentTrackId) {
      setActiveMedia(null);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
      return;
    }

    setCurrentTime(0);
    setDuration(0);

    (async () => {
      const blob = await getTrackBlob(currentTrackId);
      if (revoked) return;
      if (!blob) {
        notify('Ficheiro de áudio/vídeo não encontrado.', 'error');
        pendingAutoplayTrackIdRef.current = null;
        setActiveMedia(null);
        setIsPlaying(false);
        return;
      }
      createdUrl = URL.createObjectURL(blob);
      setActiveMedia({ trackId: currentTrackId, url: createdUrl });
    })();

    return () => {
      revoked = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [currentTrackId, notify]);

  const getActiveMediaEl = useCallback((): HTMLMediaElement | null => {
    if (currentTrack?.isVideo) {
      return videoRef.current;
    }
    return audioRef.current;
  }, [currentTrack?.isVideo]);

  const ensureAudioAnalyser = useCallback(() => {
    if (currentTrack?.isVideo) return;
    const audioEl = audioRef.current;
    if (!audioEl || audioSourceConnectedRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);
      const node = ctx.createAnalyser();
      node.fftSize = 256;
      node.smoothingTimeConstant = 0.8;
      source.connect(node);
      node.connect(ctx.destination);
      audioCtxRef.current = ctx;
      audioSourceConnectedRef.current = true;
      setAnalyser(node);
    } catch {
      // Visualizer gracefully degrades to breathing bars
    }
  }, [currentTrack?.isVideo]);

  const playNextTrack = useCallback(() => {
    const activeQueue = queue.length > 0 ? queue : tracks;
    if (activeQueue.length === 0) {
      setIsPlaying(false);
      return;
    }

    const idx = activeQueue.findIndex((t) => t.id === currentTrackId);

    if (repeatMode === 'one') {
      const el = getActiveMediaEl();
      if (el) {
        el.currentTime = 0;
        void el.play().catch(() => {});
      }
      return;
    }

    let nextTrack: Track | null = null;
    if (shuffle && activeQueue.length > 1) {
      const candidates = activeQueue.filter((t) => t.id !== currentTrackId);
      nextTrack = candidates[Math.floor(Math.random() * candidates.length)];
    } else if (idx >= 0 && idx < activeQueue.length - 1) {
      nextTrack = activeQueue[idx + 1];
    } else if (idx === -1 && activeQueue.length > 0) {
      nextTrack = activeQueue[0];
    } else if (repeatMode === 'all' && activeQueue.length > 0) {
      nextTrack = activeQueue[0];
    }

    if (nextTrack) {
      if (nextTrack.id === currentTrackId) {
        const el = getActiveMediaEl();
        if (el) {
          el.currentTime = 0;
          void el.play().catch(() => {});
        }
        return;
      }
      pendingAutoplayTrackIdRef.current = nextTrack.id;
      if (nextTrack.isVideo && !isDesktop) {
        setTab('reprodutor');
      }
      setCurrentTrackId(nextTrack.id);
    } else {
      setIsPlaying(false);
    }
  }, [queue, tracks, currentTrackId, repeatMode, shuffle, getActiveMediaEl, isDesktop]);

  useEffect(() => {
    playNextTrackRef.current = playNextTrack;
  }, [playNextTrack]);

  const playPrevTrack = useCallback(() => {
    const el = getActiveMediaEl();
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const activeQueue = queue.length > 0 ? queue : tracks;
    if (activeQueue.length === 0) return;
    const idx = activeQueue.findIndex((t) => t.id === currentTrackId);
    const prevIdx = idx > 0 ? idx - 1 : activeQueue.length - 1;
    const prevTrack = activeQueue[prevIdx];
    pendingAutoplayTrackIdRef.current = prevTrack.id;
    if (prevTrack.isVideo && !isDesktop) {
      setTab('reprodutor');
    }
    setCurrentTrackId(prevTrack.id);
  }, [queue, tracks, currentTrackId, getActiveMediaEl, isDesktop]);

  // Attach listeners to active HTMLMediaElement (audio or video) and trigger autoplay only when matching mediaUrl is ready
  useEffect(() => {
    const el = getActiveMediaEl();
    if (!el || !mediaUrl || !currentTrackId) return;

    // Pause inactive element when switching between MP3 audio and MP4 video
    if (currentTrack?.isVideo && audioRef.current) {
      audioRef.current.pause();
    } else if (!currentTrack?.isVideo && videoRef.current) {
      videoRef.current.pause();
    }

    const handleTime = () => setCurrentTime(el.currentTime);
    const handleMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
        if (currentTrack && (!currentTrack.duration || Math.abs(currentTrack.duration - el.duration) > 1)) {
          const updated = { ...currentTrack, duration: el.duration };
          setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          void updateTrackMetadata(updated);
        }
      }
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => {
      playNextTrackRef.current();
    };

    let cancelled = false;
    let retryOnCanPlay: (() => void) | null = null;

    const startPlayback = () => {
      if (cancelled) return;
      ensureAudioAnalyser();
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (cancelled) return;
          const errName = err instanceof DOMException ? err.name : '';
          if (errName === 'AbortError' || errName === 'NotSupportedError' || el.readyState < 2) {
            if (!retryOnCanPlay) {
              retryOnCanPlay = () => {
                if (!cancelled) {
                  void el.play().catch(() => {
                    if (!cancelled) setIsPlaying(false);
                  });
                }
              };
              el.addEventListener('canplay', retryOnCanPlay, { once: true });
            }
          } else {
            setIsPlaying(false);
          }
        });
      }
    };

    el.addEventListener('timeupdate', handleTime);
    el.addEventListener('loadedmetadata', handleMeta);
    el.addEventListener('play', handlePlay);
    el.addEventListener('pause', handlePause);
    el.addEventListener('ended', handleEnded);

    if (pendingAutoplayTrackIdRef.current === currentTrackId) {
      pendingAutoplayTrackIdRef.current = null;
      startPlayback();
    }

    return () => {
      cancelled = true;
      if (retryOnCanPlay) {
        el.removeEventListener('canplay', retryOnCanPlay);
      }
      el.removeEventListener('timeupdate', handleTime);
      el.removeEventListener('loadedmetadata', handleMeta);
      el.removeEventListener('play', handlePlay);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('ended', handleEnded);
    };
  }, [mediaUrl, currentTrackId, currentTrack, getActiveMediaEl, ensureAudioAnalyser]);

  // Sync volume & playback rate live
  useEffect(() => {
    const el = getActiveMediaEl();
    if (!el) return;
    el.volume = isMuted ? 0 : volume;
    el.playbackRate = playbackRate;
  }, [volume, isMuted, playbackRate, mediaUrl, getActiveMediaEl]);

  const handleTogglePlay = useCallback(() => {
    const el = getActiveMediaEl();
    if (!el || !mediaUrl) return;
    if (el.paused) {
      ensureAudioAnalyser();
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      void el.play().catch(() => notify('Não foi possível reproduzir este ficheiro.', 'error'));
    } else {
      el.pause();
    }
  }, [getActiveMediaEl, mediaUrl, ensureAudioAnalyser, notify]);

  // Smartphone lock-screen & Bluetooth headset Media Session integration
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: 'P-max',
        artwork: currentTrack.coverUrl
          ? [{ src: currentTrack.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
      navigator.mediaSession.setActionHandler('play', handleTogglePlay);
      navigator.mediaSession.setActionHandler('pause', handleTogglePlay);
      navigator.mediaSession.setActionHandler('previoustrack', playPrevTrack);
      navigator.mediaSession.setActionHandler('nexttrack', playNextTrack);
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        const el = getActiveMediaEl();
        if (el && typeof details.seekTime === 'number') {
          el.currentTime = details.seekTime;
          setCurrentTime(details.seekTime);
        }
      });
    } catch {
      // ignore unsupported mediaSession actions
    }
  }, [currentTrack, handleTogglePlay, playPrevTrack, playNextTrack, getActiveMediaEl]);

  const handlePlayTrack = useCallback((track: Track, nextQueue?: Track[]) => {
    if (nextQueue && nextQueue.length > 0) {
      setQueue(nextQueue);
    } else if (!queue.some((t) => t.id === track.id)) {
      setQueue((prev) => [track, ...prev]);
    }
    pendingAutoplayTrackIdRef.current = track.id;
    setCurrentTrackId(track.id);
    if (track.isVideo) {
      setTab('reprodutor');
    }
  }, [queue]);

  const handleSeek = useCallback((time: number) => {
    const el = getActiveMediaEl();
    if (!el) return;
    el.currentTime = time;
    setCurrentTime(time);
  }, [getActiveMediaEl]);

  const handleAddFiles = useCallback(
    async (
      files: FileList | File[],
      source: 'library' | 'import' | 'ble' | 'share' | 'folder' = 'library',
      deviceName?: string,
      silentIfEmpty = false
    ) => {
      const list = Array.from(files);
      const valid = list.filter(isSupportedMediaFile);
      if (valid.length === 0) {
        if (!silentIfEmpty) {
          notify('Selecione ficheiros de áudio ou vídeo suportados (MP3, MP4, M4A, WAV, OGG).', 'error');
        }
        return 0;
      }

      setIsImporting(true);
      let addedCount = 0;

      try {
        const current = await getAllTracks();
        const known = new Set(current.map((t) => `${t.fileName.toLowerCase()}::${t.size}`));
        const currentBytes = current.reduce((sum, t) => sum + t.size, 0);
        const est = await estimateStorageUsage();
        let projectedTotal = currentBytes;
        const deviceFreeBytes =
          est.quotaBytes !== null ? Math.max(0, est.quotaBytes - est.usedBytes) : null;
        let projectedAdded = 0;

        const newTracks: Track[] = [];
        const newTransfers: TransferRecord[] = [];
        let skippedForSpace = 0;

        for (let i = 0; i < valid.length; i++) {
          const file = valid[i];
          const signature = `${file.name.toLowerCase()}::${file.size}`;
          if (known.has(signature)) continue;

          if (projectedTotal + file.size > STORAGE_CAPACITY_BYTES) {
            skippedForSpace++;
            continue;
          }
          if (deviceFreeBytes !== null && projectedAdded + file.size > deviceFreeBytes) {
            skippedForSpace++;
            continue;
          }

          known.add(signature);
          const entry = await fileToTrackWithBlob(file, current.length + i);
          const saved = await saveTrack(entry);
          projectedTotal += saved.size;
          projectedAdded += saved.size;
          newTracks.push(saved);
          addedCount++;

          if (source !== 'library') {
            const trf: TransferRecord = {
              id: generateId('trf'),
              trackTitle: saved.title,
              fileName: saved.fileName,
              format: saved.format,
              size: saved.size,
              deviceName:
                deviceName ??
                (source === 'folder'
                  ? 'Pasta Bluetooth'
                  : source === 'share'
                  ? 'Bluetooth / Partilha Android'
                  : source === 'ble'
                  ? 'Bluetooth LE'
                  : 'Ficheiro recebido'),
              method: source === 'ble' ? 'bluetooth-ble' : source === 'share' ? 'bluetooth-share' : 'import',
              direction: 'received',
              status: 'completed',
              timestamp: Date.now() + i,
            };
            await saveTransfer(trf);
            newTransfers.push(trf);
          }
        }

        if (newTracks.length > 0) {
          const ordered = [...newTracks].reverse();
          setTracks((prev) => {
            const existingIds = new Set(prev.map((t) => t.id));
            return [...ordered.filter((t) => !existingIds.has(t.id)), ...prev];
          });
          setQueue((prev) => (prev.length === 0 ? ordered : prev));
          if (newTransfers.length > 0) {
            setTransfers((prev) => [...newTransfers.reverse(), ...prev]);
          }
          void refreshStorage();

          const label =
            skippedForSpace > 0
              ? `${addedCount} adicionado(s). ${skippedForSpace} ignorado(s) por falta de espaço (limite 20 GB / espaço livre do dispositivo).`
              : source === 'ble' || source === 'share' || source === 'folder'
              ? addedCount === 1
                ? `"${newTracks[0].title}" recebido via Bluetooth e disponível na Biblioteca.`
                : `${addedCount} músicas recebidas via Bluetooth adicionadas à Biblioteca.`
              : addedCount === 1
              ? `"${newTracks[0].title}" adicionado à Biblioteca.`
              : `${addedCount} ficheiros adicionados à Biblioteca.`;
          notify(label, skippedForSpace > 0 ? 'info' : 'success');
        } else if (skippedForSpace > 0 && !silentIfEmpty) {
          notify('Espaço insuficiente (limite de 20 GB ou memória livre do dispositivo atingida).', 'error');
        } else if (!silentIfEmpty) {
          notify('Os ficheiros selecionados já existem na Biblioteca.', 'info');
        }

        return addedCount;
      } catch (err) {
        if (!silentIfEmpty) {
          const isQuota =
            err instanceof DOMException &&
            (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
          notify(
            isQuota
              ? 'Memória do telemóvel cheia. Apague algumas faixas para libertar espaço.'
              : 'Ocorreu um erro ao guardar os ficheiros no telemóvel.',
            'error'
          );
        }
        return 0;
      } finally {
        setIsImporting(false);
      }
    },
    [notify, refreshStorage]
  );

  // Scan an optionally linked Bluetooth downloads folder for newly received MP3/MP4 files
  const scanLinkedBluetoothFolder = useCallback(
    async (interactive: boolean) => {
      const handle = await getBluetoothFolderHandle();
      if (!handle) return;

      type PermissionHandle = FileSystemDirectoryHandle & {
        queryPermission?: (opts: { mode: 'read' }) => Promise<'granted' | 'denied' | 'prompt'>;
        requestPermission?: (opts: { mode: 'read' }) => Promise<'granted' | 'denied' | 'prompt'>;
        values: () => AsyncIterable<FileSystemHandle>;
      };

      const permHandle = handle as PermissionHandle;
      let status: 'granted' | 'denied' | 'prompt' = 'granted';
      if (permHandle.queryPermission) {
        status = await permHandle.queryPermission({ mode: 'read' });
      }
      if (status !== 'granted') {
        if (!interactive || !permHandle.requestPermission) return;
        status = await permHandle.requestPermission({ mode: 'read' });
        if (status !== 'granted') return;
      }

      setIsScanningFolder(true);
      try {
        const files: File[] = [];
        for await (const entry of permHandle.values()) {
          if (entry.kind === 'file') {
            const fileHandle = entry as FileSystemFileHandle;
            const file = await fileHandle.getFile();
            if (isSupportedMediaFile(file)) files.push(file);
          }
        }
        const added = await handleAddFiles(files, 'folder', handle.name, !interactive);
        if (interactive && added === 0) {
          notify(`Pasta "${handle.name}" verificada — sem novos ficheiros.`, 'info');
        }
      } catch {
        if (interactive) notify('Não foi possível ler a pasta associada.', 'error');
      } finally {
        setIsScanningFolder(false);
      }
    },
    [handleAddFiles, notify]
  );

  const handleLinkBluetoothFolder = useCallback(async () => {
    const picker = (window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    if (!picker) {
      notify('O seu navegador não suporta leitura automática de pastas. Use "Partilhar → P-max".', 'info');
      return;
    }
    try {
      const handle = await picker({ mode: 'read' });
      await saveBluetoothFolderHandle(handle);
      setLinkedFolderName(handle.name);
      await scanLinkedBluetoothFolder(true);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        notify('Não foi possível associar a pasta Bluetooth.', 'error');
      }
    }
  }, [notify, scanLinkedBluetoothFolder]);

  const handleUnlinkBluetoothFolder = useCallback(async () => {
    await removeBluetoothFolderHandle();
    setLinkedFolderName(null);
    notify('Pasta Bluetooth desassociada.', 'info');
  }, [notify]);

  // Real-time sync when Service Worker saves a Bluetooth-shared MP3/MP4 via Web Share Target
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('pmax_media_channel');
    channel.onmessage = (event) => {
      if (event.data?.type === 'MEDIA_RECEIVED') {
        const count = Number(event.data.count ?? 0);
        void reloadLibraryFromDB();
        setTab('biblioteca');
        notify(
          count === 1
            ? '1 música recebida via Bluetooth adicionada à Biblioteca.'
            : `${count} músicas recebidas via Bluetooth adicionadas à Biblioteca.`,
          'success'
        );
      }
    };
    return () => channel.close();
  }, [reloadLibraryFromDB, notify]);

  // Support Android/Chromium File Handlers ("Abrir com P-max" on Bluetooth .mp3/.mp4 files)
  useEffect(() => {
    type LaunchQueueWindow = Window & {
      launchQueue?: {
        setConsumer: (consumer: (params: { files?: FileSystemFileHandle[] }) => void | Promise<void>) => void;
      };
    };
    const lq = (window as LaunchQueueWindow).launchQueue;
    if (!lq) return;

    lq.setConsumer(async (params) => {
      if (!params.files || params.files.length === 0) return;
      const files: File[] = [];
      for (const fh of params.files) {
        try {
          files.push(await fh.getFile());
        } catch {
          // ignore unreadable handle
        }
      }
      if (files.length > 0) {
        await handleAddFiles(files, 'share', 'Bluetooth / Ficheiros');
        setTab('biblioteca');
      }
    });
  }, [handleAddFiles]);

  // Auto-refresh Library and scan linked Bluetooth folder whenever P-max returns to foreground
  useEffect(() => {
    const onForeground = () => {
      if (document.visibilityState === 'visible') {
        void reloadLibraryFromDB();
        void scanLinkedBluetoothFolder(false);
      }
    };
    window.addEventListener('focus', onForeground);
    document.addEventListener('visibilitychange', onForeground);
    return () => {
      window.removeEventListener('focus', onForeground);
      document.removeEventListener('visibilitychange', onForeground);
    };
  }, [reloadLibraryFromDB, scanLinkedBluetoothFolder]);

  const handleDeleteTrack = useCallback(
    async (track: Track) => {
      try {
        await deleteTrack(track.id);
        setTracks((prev) => prev.filter((t) => t.id !== track.id));
        setPlaylists((prev) =>
          prev.map((p) => ({
            ...p,
            trackIds: p.trackIds.filter((id) => id !== track.id),
          }))
        );
        setQueue((prev) => prev.filter((t) => t.id !== track.id));

        if (currentTrackId === track.id) {
          audioRef.current?.pause();
          videoRef.current?.pause();
          setCurrentTrackId(null);
          setIsPlaying(false);
          setCurrentTime(0);
          setDuration(0);
        }

        void refreshStorage();
        notify(`"${track.title}" apagada.`, 'info');
      } catch {
        notify('Erro ao apagar a música.', 'error');
      }
    },
    [currentTrackId, notify, refreshStorage]
  );

  const handleEditTrackSave = useCallback(
    async (track: Track, title: string, artist: string) => {
      const updated = { ...track, title, artist };
      await updateTrackMetadata(updated);
      setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setQueue((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      notify('Informações atualizadas.', 'success');
    },
    [notify]
  );

  const handleDownloadTrack = useCallback(
    async (track: Track) => {
      const blob = await getTrackBlob(track.id);
      if (!blob) {
        notify('Ficheiro não encontrado.', 'error');
        return;
      }
      downloadTrackFile(track, blob);
      const record: TransferRecord = {
        id: generateId('trf'),
        trackTitle: track.title,
        fileName: track.fileName,
        format: track.format,
        size: track.size,
        deviceName: 'Armazenamento local',
        method: 'export',
        direction: 'sent',
        status: 'completed',
        timestamp: Date.now(),
      };
      await saveTransfer(record);
      setTransfers((prev) => [record, ...prev]);
      notify(`Cópia de "${track.title}" guardada.`, 'success');
    },
    [notify]
  );

  const handleSavePlaylistForm = useCallback(
    async (data: { name: string; description: string; coverUrl: string }) => {
      if (editingPlaylist) {
        const updated: Playlist = {
          ...editingPlaylist,
          ...data,
          updatedAt: Date.now(),
        };
        await savePlaylist(updated);
        setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        notify('Playlist atualizada.', 'success');
      } else {
        const created: Playlist = {
          id: generateId('pl'),
          name: data.name,
          description: data.description,
          coverUrl: data.coverUrl,
          trackIds: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await savePlaylist(created);
        setPlaylists((prev) => [created, ...prev]);
        notify(`Playlist "${created.name}" criada.`, 'success');
      }
      setEditingPlaylist(null);
    },
    [editingPlaylist, notify]
  );

  const handleDeletePlaylist = useCallback(
    async (playlistId: string) => {
      await deletePlaylist(playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      notify('Playlist apagada.', 'info');
    },
    [notify]
  );

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl || pl.trackIds.includes(trackId)) return;
      const updated: Playlist = {
        ...pl,
        trackIds: [...pl.trackIds, trackId],
        updatedAt: Date.now(),
      };
      await savePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      notify(`Adicionada a "${pl.name}".`, 'success');
    },
    [playlists, notify]
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl) return;
      const updated: Playlist = {
        ...pl,
        trackIds: pl.trackIds.filter((id) => id !== trackId),
        updatedAt: Date.now(),
      };
      await savePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    },
    [playlists]
  );

  const handleToggleTrackInPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl) return;
      if (pl.trackIds.includes(trackId)) {
        await handleRemoveTrackFromPlaylist(playlistId, trackId);
      } else {
        await handleAddTrackToPlaylist(playlistId, trackId);
      }
    },
    [playlists, handleAddTrackToPlaylist, handleRemoveTrackFromPlaylist]
  );

  const handleQuickCreatePlaylist = useCallback(
    async (name: string, initialTrackId: string) => {
      const created: Playlist = {
        id: generateId('pl'),
        name,
        description: '',
        coverUrl: COVER_OPTIONS[playlists.length % COVER_OPTIONS.length].url,
        trackIds: [initialTrackId],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await savePlaylist(created);
      setPlaylists((prev) => [created, ...prev]);
      notify(`Playlist "${name}" criada.`, 'success');
    },
    [playlists.length, notify]
  );

  const handleReorderPlaylist = useCallback(
    async (playlistId: string, fromIndex: number, toIndex: number) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl) return;
      const next = [...pl.trackIds];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      const updated: Playlist = { ...pl, trackIds: next, updatedAt: Date.now() };
      await savePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    },
    [playlists]
  );

  const handlePlayPlaylist = useCallback(
    (playlist: Playlist, shouldShuffle: boolean) => {
      const trackMap = new Map(tracks.map((t) => [t.id, t]));
      let list = playlist.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
      if (list.length === 0) return;

      if (shouldShuffle) {
        list = [...list].sort(() => Math.random() - 0.5);
        setShuffle(true);
      }
      setQueue(list);
      pendingAutoplayTrackIdRef.current = list[0].id;
      if (list[0].id === currentTrackId) {
        const el = getActiveMediaEl();
        if (el) {
          el.currentTime = 0;
          void el.play().catch(() => {});
        }
      } else {
        setCurrentTrackId(list[0].id);
      }
      if (list[0].isVideo && !isDesktop) setTab('reprodutor');
      notify(`A reproduzir "${playlist.name}".`, 'info');
    },
    [tracks, notify, currentTrackId, getActiveMediaEl, isDesktop]
  );

  const handleRecordTransfer = useCallback(async (record: TransferRecord) => {
    await saveTransfer(record);
    setTransfers((prev) => [record, ...prev]);
  }, []);

  const handleClearTransfers = useCallback(async () => {
    await clearTransfers();
    setTransfers([]);
    notify('Histórico limpo.', 'info');
  }, [notify]);

  const handleOpenBluetoothForTrack = useCallback((track: Track) => {
    setBtPreselectedTrackId(track.id);
    setTab('bluetooth');
  }, []);

  const desktopNavItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'biblioteca', label: 'Biblioteca', icon: <Library className="h-5 w-5" /> },
    { id: 'playlists', label: 'Playlists', icon: <ListMusic className="h-5 w-5" /> },
    { id: 'bluetooth', label: 'Bluetooth', icon: <Bluetooth className="h-5 w-5" /> },
  ];

  const mobileNavItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'biblioteca', label: 'Biblioteca', icon: <Library className="h-[22px] w-[22px]" /> },
    { id: 'playlists', label: 'Playlists', icon: <ListMusic className="h-[22px] w-[22px]" /> },
    { id: 'reprodutor', label: 'Reprodutor', icon: <Disc3 className="h-[22px] w-[22px]" /> },
    { id: 'bluetooth', label: 'Bluetooth', icon: <Bluetooth className="h-[22px] w-[22px]" /> },
  ];

  const miniProgressPct =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-[#F4F5F7]">
      {/* Hidden persistent audio element for MP3/M4A/WAV/OGG playback */}
      <audio
        ref={audioRef}
        src={currentTrack && !currentTrack.isVideo && mediaUrl ? mediaUrl : undefined}
        preload="metadata"
      />

      {/* Desktop 3-column studio layout / Mobile single-column thumb layout */}
      <div className="mx-auto flex min-h-screen w-full max-w-[1600px]">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-white/[0.07] lg:px-5 lg:py-6 lg:sticky lg:top-0 lg:h-screen">
          <div>
            <div className="flex items-center gap-2.5 px-2">
              <img src={`/pwa-192x192.png?v=${__APP_BUILD_ID__}`} alt="P-max" className="h-9 w-9 object-contain" />
              <span className="font-display text-xl font-bold tracking-tight text-[#F4F5F7]">
                P-max
              </span>
            </div>

            <nav className="mt-8 space-y-1" aria-label="Navegação principal">
              {desktopNavItems.map((item) => {
                const active = tab === item.id || (tab === 'reprodutor' && item.id === 'biblioteca');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#1D2027] text-[#F4F5F7]'
                        : 'text-[#949AA6] hover:bg-white/[0.04] hover:text-[#F4F5F7]'
                    }`}
                  >
                    <span className={active ? 'text-[#F26D3D]' : ''}>{item.icon}</span>
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-4">
            <PWAInstallButton variant="desktop" />

            <div className="rounded-2xl border border-white/[0.06] bg-[#14161A] p-4">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#C7CBD3]">
                <span className="flex items-center gap-2">
                  <HardDrive className="h-3.5 w-3.5 text-[#949AA6]" />
                  Armazenamento
                </span>
                <span className="font-mono-tabular text-[#949AA6]">20 GB</span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[#F26D3D] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, (storageInfo.usedBytes / storageInfo.targetBytes) * 100)}%`,
                  }}
                />
              </div>
              <p className="mt-2 text-xs text-[#949AA6] font-mono-tabular">
                {formatFileSize(storageInfo.usedBytes)} / 20,0 GB
              </p>
              {storageInfo.quotaBytes !== null && storageInfo.quotaBytes < storageInfo.targetBytes && (
                <p className="mt-1 text-[11px] text-[#717886] font-mono-tabular">
                  Quota do dispositivo: {formatFileSize(storageInfo.quotaBytes)}
                </p>
              )}
              {!storageInfo.isPersisted && (
                <button
                  type="button"
                  onClick={() =>
                    void requestPersistentStorage().then((ok) => {
                      void refreshStorage();
                      notify(
                        ok
                          ? 'Armazenamento protegido contra limpeza automática.'
                          : 'O navegador controla automaticamente a quota disponível.',
                        ok ? 'success' : 'info'
                      );
                    })
                  }
                  className="mt-2.5 min-h-[34px] w-full rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-medium text-[#C7CBD3] hover:bg-white/[0.09]"
                >
                  Proteger armazenamento
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Main Center Content */}
        <main className="flex min-w-0 flex-1 flex-col px-4 pt-4 sm:px-6 lg:px-8 lg:py-7">
          {/* Mobile non-sticky compact brand header (keeps sticky chrome <= 15%) */}
          <header className="mb-5 flex items-center justify-between gap-3 pt-safe lg:hidden">
            <div className="flex items-center gap-2.5">
              <img src={`/pwa-192x192.png?v=${__APP_BUILD_ID__}`} alt="P-max" className="h-8 w-8 object-contain" />
              <span className="font-display text-lg font-bold tracking-tight text-[#F4F5F7]">
                P-max
              </span>
            </div>
            <PWAInstallButton variant="mobile" />
          </header>

          {/* Subtle Offline Banner */}
          {!isOnline && (
            <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Modo offline — a biblioteca local continua disponível.</span>
            </div>
          )}

          {loading ? (
            <div className="flex flex-1 items-center justify-center py-24 text-sm text-[#949AA6]">
              A carregar biblioteca...
            </div>
          ) : (
            <div className={currentTrack && tab !== 'reprodutor' ? 'pb-[132px] lg:pb-8' : 'pb-[84px] lg:pb-8'}>
              {(tab === 'biblioteca' || (tab === 'reprodutor' && isDesktop)) && (
                <LibraryView
                  tracks={tracks}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  isImporting={isImporting}
                  storageInfo={storageInfo}
                  onAddFiles={(files) => void handleAddFiles(files, 'library')}
                  onPlayTrack={handlePlayTrack}
                  onTogglePlay={handleTogglePlay}
                  onOpenTrackActions={setActionsTrack}
                  onQuickBluetooth={handleOpenBluetoothForTrack}
                  showSearch={tab === 'biblioteca'}
                />
              )}

              {tab === 'playlists' && (
                <PlaylistsView
                  playlists={playlists}
                  tracks={tracks}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  onCreatePlaylist={() => {
                    setEditingPlaylist(null);
                    setPlaylistFormOpen(true);
                  }}
                  onEditPlaylist={(pl) => {
                    setEditingPlaylist(pl);
                    setPlaylistFormOpen(true);
                  }}
                  onDeletePlaylist={(id) => void handleDeletePlaylist(id)}
                  onPlayTrack={(t, q) => handlePlayTrack(t, q)}
                  onPlayPlaylist={handlePlayPlaylist}
                  onTogglePlay={handleTogglePlay}
                  onAddTrackToPlaylist={(plId, trkId) => void handleAddTrackToPlaylist(plId, trkId)}
                  onRemoveTrackFromPlaylist={(plId, trkId) => void handleRemoveTrackFromPlaylist(plId, trkId)}
                  onReorderPlaylist={(plId, from, to) => void handleReorderPlaylist(plId, from, to)}
                />
              )}

              {(tab === 'reprodutor' || (isMobileLandscape && currentTrack?.isVideo)) && !isDesktop && (
                <div>
                  <PlayerView
                    currentTrack={currentTrack}
                    mediaUrl={mediaUrl}
                    videoRef={videoRef}
                    analyser={analyser}
                    isPlaying={isPlaying}
                    currentTime={currentTime}
                    duration={duration}
                    volume={volume}
                    isMuted={isMuted}
                    playbackRate={playbackRate}
                    shuffle={shuffle}
                    repeatMode={repeatMode}
                    queue={queue}
                    autoFullscreenVideo={isMobileLandscape && Boolean(currentTrack?.isVideo)}
                    onTogglePlay={handleTogglePlay}
                    onPrev={playPrevTrack}
                    onNext={playNextTrack}
                    onSeek={handleSeek}
                    onVolumeChange={(v) => {
                      setVolume(v);
                      setIsMuted(v === 0);
                    }}
                    onToggleMute={() => setIsMuted((m) => !m)}
                    onCycleSpeed={() => {
                      const idx = SPEED_OPTIONS.indexOf(playbackRate);
                      setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
                    }}
                    onToggleShuffle={() => setShuffle((s) => !s)}
                    onCycleRepeat={() =>
                      setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
                    }
                    onPlayFromQueue={(t) => handlePlayTrack(t)}
                    onAddToPlaylist={setPlaylistPickerTrack}
                    onBluetoothTransfer={handleOpenBluetoothForTrack}
                    onGoToLibrary={() => setTab('biblioteca')}
                  />
                </div>
              )}

              {tab === 'bluetooth' && (
                <BluetoothView
                  tracks={tracks}
                  preselectedTrackId={btPreselectedTrackId}
                  transfers={transfers}
                  linkedFolderName={linkedFolderName}
                  isScanningFolder={isScanningFolder}
                  onRecordTransfer={(rec) => void handleRecordTransfer(rec)}
                  onClearTransfers={() => void handleClearTransfers()}
                  onImportFiles={(files) => void handleAddFiles(files, 'import')}
                  onBLEReceivedFile={(file, deviceName) => void handleAddFiles([file], 'ble', deviceName)}
                  onLinkFolder={() => void handleLinkBluetoothFolder()}
                  onScanFolder={() => void scanLinkedBluetoothFolder(true)}
                  onUnlinkFolder={() => void handleUnlinkBluetoothFolder()}
                  onNotify={notify}
                />
              )}
            </div>
          )}
        </main>

        {/* Desktop Right Persistent Now Playing Panel */}
        {isDesktop && (
        <aside className="w-[360px] shrink-0 border-l border-white/[0.07] p-6 sticky top-0 h-screen overflow-y-auto">
          <div className="mb-4 text-xs font-semibold text-[#949AA6]">A reproduzir</div>
          <PlayerView
            currentTrack={currentTrack}
            mediaUrl={mediaUrl}
            videoRef={videoRef}
            analyser={analyser}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            playbackRate={playbackRate}
            shuffle={shuffle}
            repeatMode={repeatMode}
            queue={queue}
            compact
            onTogglePlay={handleTogglePlay}
            onPrev={playPrevTrack}
            onNext={playNextTrack}
            onSeek={handleSeek}
            onVolumeChange={(v) => {
              setVolume(v);
              setIsMuted(v === 0);
            }}
            onToggleMute={() => setIsMuted((m) => !m)}
            onCycleSpeed={() => {
              const idx = SPEED_OPTIONS.indexOf(playbackRate);
              setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
            }}
            onToggleShuffle={() => setShuffle((s) => !s)}
            onCycleRepeat={() =>
              setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
            }
            onPlayFromQueue={(t) => handlePlayTrack(t)}
            onAddToPlaylist={setPlaylistPickerTrack}
            onBluetoothTransfer={handleOpenBluetoothForTrack}
          />
        </aside>
        )}
      </div>

      {/* Mobile Fixed Chrome (mini-player 54px + bottom tab bar 60px = 114px <= 15% of mobile viewport) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 lg:hidden">
        {currentTrack && tab !== 'reprodutor' && (
          <div className="relative border-t border-white/[0.08] bg-[#14161A]/95 backdrop-blur-md">
            <div className="flex h-[54px] items-center gap-3 px-3">
              <button
                type="button"
                onClick={() => setTab('reprodutor')}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[#0B0C0E]">
                  <CoverImage
                    src={currentTrack.coverUrl}
                    alt={currentTrack.title}
                    isVideo={currentTrack.isVideo}
                    className="h-full w-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[#F4F5F7]">
                    {currentTrack.title}
                  </p>
                  <p className="truncate text-[11px] text-[#949AA6]">
                    {currentTrack.artist}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#F4F5F7]"
              >
                {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
              </button>
              <button
                type="button"
                onClick={playNextTrack}
                aria-label="Próxima faixa"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#949AA6]"
              >
                <SkipForward className="h-5 w-5" />
              </button>
            </div>
            <div className="h-[2px] w-full bg-white/[0.08]">
              <div
                className="h-full bg-[#F26D3D] transition-all duration-150"
                style={{ width: `${miniProgressPct}%` }}
              />
            </div>
          </div>
        )}

        <nav
          className="grid h-[60px] grid-cols-4 items-center border-t border-white/[0.08] bg-[#0B0C0E]/95 pb-safe backdrop-blur-md"
          aria-label="Navegação inferior"
        >
          {mobileNavItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#F26D3D]' : 'text-[#949AA6]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Sheets & Modals */}
      <TrackActionsSheet
        track={actionsTrack}
        onClose={() => setActionsTrack(null)}
        onPlay={(t) => handlePlayTrack(t)}
        onAddToPlaylist={setPlaylistPickerTrack}
        onBluetoothTransfer={handleOpenBluetoothForTrack}
        onEdit={setEditingTrack}
        onDownload={(t) => void handleDownloadTrack(t)}
        onDelete={(t) => void handleDeleteTrack(t)}
      />

      <PlaylistPickerSheet
        track={playlistPickerTrack}
        playlists={playlists}
        onClose={() => setPlaylistPickerTrack(null)}
        onToggleTrack={(plId, trkId) => void handleToggleTrackInPlaylist(plId, trkId)}
        onQuickCreatePlaylist={(name, trkId) => void handleQuickCreatePlaylist(name, trkId)}
      />

      <EditTrackSheet
        track={editingTrack}
        onClose={() => setEditingTrack(null)}
        onSave={(t, title, artist) => void handleEditTrackSave(t, title, artist)}
      />

      <PlaylistFormSheet
        open={playlistFormOpen}
        editing={editingPlaylist}
        onClose={() => {
          setPlaylistFormOpen(false);
          setEditingPlaylist(null);
        }}
        onSave={(data) => void handleSavePlaylistForm(data)}
      />

      {/* Transient Toast Notification */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 top-4 z-50 mx-auto max-w-sm rounded-2xl border px-4 py-3 text-center text-sm font-medium shadow-xl backdrop-blur-md lg:bottom-6 lg:left-auto lg:right-6 lg:top-auto ${
            toast.tone === 'error'
              ? 'border-red-500/30 bg-[#1D1214]/95 text-red-200'
              : toast.tone === 'success'
              ? 'border-[#F26D3D]/35 bg-[#1B1715]/95 text-[#F4F5F7]'
              : 'border-white/12 bg-[#14161A]/95 text-[#F4F5F7]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
