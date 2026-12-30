export type MediaFormat = 'MP3' | 'MP4' | 'M4A' | 'WAV' | 'OGG' | 'AUDIO';

export type TabId = 'biblioteca' | 'playlists' | 'reprodutor' | 'bluetooth';

export type RepeatMode = 'off' | 'all' | 'one';

export interface Track {
  id: string;
  title: string;
  artist: string;
  fileName: string;
  mimeType: string;
  format: MediaFormat;
  isVideo: boolean;
  size: number;
  duration: number;
  coverUrl: string;
  createdAt: number;
  lastPlayedAt?: number;
}

export interface TrackWithBlob extends Track {
  blob: Blob;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type TransferMethod = 'bluetooth-ble' | 'bluetooth-share' | 'export' | 'import';
export type TransferDirection = 'sent' | 'received';
export type TransferStatus = 'completed' | 'cancelled' | 'failed';

export interface TransferRecord {
  id: string;
  trackTitle: string;
  fileName: string;
  format: MediaFormat;
  size: number;
  deviceName: string;
  method: TransferMethod;
  direction: TransferDirection;
  status: TransferStatus;
  timestamp: number;
  errorMessage?: string;
}
