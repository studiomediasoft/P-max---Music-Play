import type { MediaFormat, TrackWithBlob } from '../types/media';
import { pickCoverByIndex } from './covers';

export function detectFormat(fileName: string, mimeType: string): { format: MediaFormat; isVideo: boolean } {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.mp3') || mimeType === 'audio/mpeg' || mimeType === 'audio/mp3') {
    return { format: 'MP3', isVideo: false };
  }
  if (lower.endsWith('.mp4')) {
    const isVideo = mimeType.startsWith('video/') || !mimeType.startsWith('audio/');
    return { format: 'MP4', isVideo };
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

export function isSupportedMediaFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const extOk = ['.mp3', '.mp4', '.m4a', '.wav', '.ogg', '.aac', '.webm'].some((ext) => lower.endsWith(ext));
  const mimeOk = file.type.startsWith('audio/') || file.type === 'video/mp4' || file.type === 'video/webm';
  return extOk || mimeOk;
}

export function parseArtistAndTitle(fileName: string): { artist: string; title: string } {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const parts = withoutExt.split(/\s*[-–—]\s*/);
  if (parts.length >= 2 && parts[0].trim().length > 0 && parts.slice(1).join(' ').trim().length > 0) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(' - ').trim(),
    };
  }
  return {
    artist: 'Artista desconhecido',
    title: withoutExt || 'Sem título',
  };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} GB`;
}

export function extractMediaDuration(file: Blob, isVideo: boolean): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(isVideo ? 'video' : 'audio');
    el.preload = 'metadata';

    let settled = false;
    const finish = (value: number) => {
      if (settled) return;
      settled = true;
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(value) && value > 0 ? value : 0);
    };

    const timer = window.setTimeout(() => finish(0), 3500);
    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(el.duration);
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    el.src = url;
  });
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function fileToTrackWithBlob(file: File, coverSeed: number): Promise<TrackWithBlob> {
  const { format, isVideo } = detectFormat(file.name, file.type);
  const { artist, title } = parseArtistAndTitle(file.name);
  const duration = await extractMediaDuration(file, isVideo);
  const mimeType = file.type || (format === 'MP3' ? 'audio/mpeg' : format === 'MP4' ? 'video/mp4' : 'audio/mpeg');

  return {
    id: generateId('trk'),
    title,
    artist,
    fileName: file.name,
    mimeType,
    format,
    isVideo,
    size: file.size,
    duration,
    coverUrl: pickCoverByIndex(coverSeed),
    createdAt: Date.now(),
    blob: file,
  };
}
