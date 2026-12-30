import { useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  Film,
  MoreVertical,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { Track } from '../types/media';
import type { StorageStatus } from '../lib/db';
import { formatDuration, formatFileSize } from '../lib/mediaUtils';
import { CoverImage } from './CoverImage';

interface LibraryViewProps {
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  isImporting: boolean;
  storageInfo: StorageStatus;
  onAddFiles: (files: FileList | File[]) => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onTogglePlay: () => void;
  onOpenTrackActions: (track: Track) => void;
  onQuickBluetooth: (track: Track) => void;
  showSearch?: boolean;
}

type FormatFilter = 'all' | 'mp3' | 'mp4';

export function LibraryView({
  tracks,
  currentTrackId,
  isPlaying,
  isImporting,
  storageInfo,
  onAddFiles,
  onPlayTrack,
  onTogglePlay,
  onOpenTrackActions,
  onQuickBluetooth,
  showSearch = true,
}: LibraryViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [isDragging, setIsDragging] = useState(false);

  const filteredTracks = useMemo(() => {
    const q = showSearch ? query.trim().toLowerCase() : '';
    return tracks.filter((t) => {
      if (formatFilter === 'mp3' && t.format !== 'MP3') return false;
      if (formatFilter === 'mp4' && t.format !== 'MP4' && !t.isVideo) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.fileName.toLowerCase().includes(q)
      );
    });
  }, [tracks, query, formatFilter, showSearch]);

  const totalBytes = useMemo(() => tracks.reduce((sum, t) => sum + t.size, 0), [tracks]);
  const mp3Count = useMemo(() => tracks.filter((t) => t.format === 'MP3').length, [tracks]);
  const mp4Count = useMemo(() => tracks.filter((t) => t.format === 'MP4' || t.isVideo).length, [tracks]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      className="flex flex-col gap-5"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Hidden multi-file picker */}
      <input
        ref={inputRef}
        type="file"
        accept=".mp3,.mp4,.m4a,.wav,.ogg,.aac,audio/*,video/mp4"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F4F5F7] sm:text-3xl">
            Biblioteca
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#949AA6] font-mono-tabular">
            <span>{tracks.length} {tracks.length === 1 ? 'faixa' : 'faixas'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatFileSize(totalBytes)} / {formatFileSize(storageInfo.targetBytes)}</span>
            {tracks.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{mp3Count} MP3</span>
                <span aria-hidden="true">·</span>
                <span>{mp4Count} MP4</span>
              </>
            )}
          </p>
          {storageInfo.quotaBytes !== null && storageInfo.quotaBytes < storageInfo.targetBytes && (
            <p className="mt-1 text-[11px] text-[#949AA6] font-mono-tabular">
              Quota atual do dispositivo: {formatFileSize(storageInfo.quotaBytes)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isImporting}
          className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#F26D3D] px-4 text-sm font-semibold text-[#0B0C0E] transition-all hover:opacity-92 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26D3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0C0E]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.4} />
          {isImporting ? 'A importar...' : 'Adicionar MP3/MP4'}
        </button>
      </div>

      {/* Drag highlight overlay on desktop */}
      {isDragging && (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-dashed border-[#F26D3D] bg-[#F26D3D]/10 px-6 py-8 text-sm font-medium text-[#F4F5F7]">
          <Upload className="h-5 w-5 text-[#F26D3D]" />
          Solte aqui os ficheiros MP3 ou MP4 para adicionar à biblioteca
        </div>
      )}

      {/* Search & Filter Toolbar */}
      {tracks.length > 0 && (
        <div
          className={`flex flex-col gap-3 sm:flex-row sm:items-center ${
            showSearch ? 'sm:justify-between' : 'sm:justify-end'
          }`}
        >
          {showSearch && (
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#717886]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Procurar música ou artista"
                className="min-h-[44px] w-full rounded-xl border border-white/[0.08] bg-[#14161A] pl-10 pr-10 text-sm text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/60 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpar pesquisa"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#949AA6] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          <div
            className="grid grid-cols-3 rounded-xl bg-[#14161A] p-1 sm:w-auto sm:inline-flex"
            role="tablist"
            aria-label="Filtrar por formato"
          >
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'mp3', label: 'MP3' },
                { id: 'mp4', label: 'MP4' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={formatFilter === opt.id}
                onClick={() => setFormatFilter(opt.id)}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-4 text-xs font-medium transition-colors ${
                  formatFilter === opt.id
                    ? 'bg-[#23262E] text-[#F4F5F7]'
                    : 'text-[#949AA6] hover:text-[#F4F5F7]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty Library State */}
      {tracks.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-white/[0.08] bg-[#14161A] px-6 py-12 text-center sm:py-16">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1D2027] text-[#F26D3D]">
            <Music className="h-8 w-8" strokeWidth={1.7} />
          </div>
          <h2 className="mt-5 text-xl font-semibold text-[#F4F5F7]">
            A sua biblioteca está vazia
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[#949AA6]">
            Adicione músicas e vídeos MP3 ou MP4 diretamente do telemóvel. Tudo fica guardado offline neste dispositivo.
          </p>
          <div className="mt-7 flex w-full max-w-xs justify-center sm:max-w-none">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#F26D3D] px-6 text-sm font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              <Upload className="h-4 w-4" />
              Escolher ficheiros MP3 / MP4
            </button>
          </div>
        </div>
      )}

      {/* No search match */}
      {tracks.length > 0 && filteredTracks.length === 0 && (
        <div className="rounded-2xl border border-white/[0.06] bg-[#14161A] px-6 py-10 text-center">
          <p className="text-sm text-[#949AA6]">Nenhuma música encontrada para este filtro.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFormatFilter('all');
            }}
            className="mt-3 min-h-[40px] text-sm font-medium text-[#F26D3D] hover:underline"
          >
            Limpar filtros
          </button>
        </div>
      )}

      {/* Track List */}
      {filteredTracks.length > 0 && (
        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#14161A]">
          {filteredTracks.map((track) => {
            const active = track.id === currentTrackId;
            return (
              <li
                key={track.id}
                className={`group flex items-center gap-3 px-3 py-2.5 transition-colors sm:px-4 ${
                  active ? 'bg-[#1D2027]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (active) onTogglePlay();
                    else onPlayTrack(track, filteredTracks);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26D3D] rounded-xl"
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#0B0C0E]">
                    <CoverImage
                      src={track.coverUrl}
                      alt={track.title}
                      isVideo={track.isVideo}
                      className="h-full w-full"
                    />
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {active && isPlaying ? (
                        <Pause className="h-5 w-5 fill-white text-white" />
                      ) : (
                        <Play className="h-5 w-5 translate-x-0.5 fill-white text-white" />
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-semibold sm:text-[15px] ${
                        active ? 'text-[#F26D3D]' : 'text-[#F4F5F7]'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[#949AA6]">
                      <span className="truncate">{track.artist}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular shrink-0">
                        {track.isVideo && <Film className="h-3 w-3" aria-hidden="true" />}
                        {track.format}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular shrink-0">
                        {track.duration > 0 ? formatDuration(track.duration) : formatFileSize(track.size)}
                      </span>
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onQuickBluetooth(track)}
                  title="Enviar por Bluetooth"
                  aria-label={`Enviar ${track.title} por Bluetooth`}
                  className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#949AA6] transition-colors hover:bg-white/[0.08] hover:text-[#F4F5F7] sm:flex"
                >
                  <Bluetooth className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTrackActions(track)}
                  aria-label={`Opções para ${track.title}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#949AA6] transition-colors hover:bg-white/[0.08] hover:text-[#F4F5F7]"
                >
                  <MoreVertical className="h-5 w-5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
