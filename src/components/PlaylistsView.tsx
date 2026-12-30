import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ListMusic,
  Pause,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { Playlist, Track } from '../types/media';
import { formatDuration } from '../lib/mediaUtils';
import { CoverImage } from './CoverImage';

interface PlaylistsViewProps {
  playlists: Playlist[];
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onCreatePlaylist: () => void;
  onEditPlaylist: (playlist: Playlist) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onPlayTrack: (track: Track, queue: Track[]) => void;
  onPlayPlaylist: (playlist: Playlist, shuffle: boolean) => void;
  onTogglePlay: () => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onReorderPlaylist: (playlistId: string, fromIndex: number, toIndex: number) => void;
}

export function PlaylistsView({
  playlists,
  tracks,
  currentTrackId,
  isPlaying,
  onCreatePlaylist,
  onEditPlaylist,
  onDeletePlaylist,
  onPlayTrack,
  onPlayPlaylist,
  onTogglePlay,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onReorderPlaylist,
}: PlaylistsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedId) ?? null,
    [playlists, selectedId]
  );

  if (activePlaylist) {
    const plTracks = activePlaylist.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const totalDuration = plTracks.reduce((sum, t) => sum + t.duration, 0);
    const availableToAdd = tracks.filter((t) => !activePlaylist.trackIds.includes(t.id));

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setConfirmDeleteId(null);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl pr-3 text-sm font-medium text-[#C7CBD3] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Playlists
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEditPlaylist(activePlaylist)}
              aria-label="Editar playlist"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-white"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteId(activePlaylist.id)}
              aria-label="Apagar playlist"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#949AA6] hover:bg-red-500/15 hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Inline delete confirmation */}
        {confirmDeleteId === activePlaylist.id && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/25 bg-red-500/10 p-4">
            <p className="text-sm text-[#F4F5F7]">
              Apagar a playlist <strong>{activePlaylist.name}</strong>? As músicas continuam na biblioteca.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[40px] rounded-xl px-4 text-xs font-medium text-[#C7CBD3] hover:bg-white/[0.08]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeletePlaylist(activePlaylist.id);
                  setConfirmDeleteId(null);
                  setSelectedId(null);
                }}
                className="min-h-[40px] rounded-xl bg-red-500 px-4 text-xs font-semibold text-white hover:bg-red-600"
              >
                Apagar
              </button>
            </div>
          </div>
        )}

        {/* Playlist Hero */}
        <div className="flex flex-col gap-5 rounded-3xl border border-white/[0.07] bg-[#14161A] p-5 sm:flex-row sm:items-end">
          <div className="h-32 w-32 shrink-0 overflow-hidden rounded-2xl bg-[#0B0C0E] sm:h-36 sm:w-36">
            <CoverImage
              src={activePlaylist.coverUrl}
              alt={activePlaylist.name}
              className="h-full w-full"
            />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight text-[#F4F5F7] sm:text-3xl">
              {activePlaylist.name}
            </h1>
            {activePlaylist.description && (
              <p className="mt-1 text-sm text-[#949AA6]">{activePlaylist.description}</p>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#949AA6] font-mono-tabular">
              <span>{plTracks.length} {plTracks.length === 1 ? 'música' : 'músicas'}</span>
              {totalDuration > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(totalDuration)}</span>
                </>
              )}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={plTracks.length === 0}
                onClick={() => onPlayPlaylist(activePlaylist, false)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F26D3D] px-5 text-sm font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Play className="h-4 w-4 fill-current" />
                Reproduzir
              </button>
              <button
                type="button"
                disabled={plTracks.length < 2}
                onClick={() => onPlayPlaylist(activePlaylist, true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.09] disabled:opacity-40"
              >
                <Shuffle className="h-4 w-4" />
                Aleatório
              </button>
              <button
                type="button"
                onClick={() => setShowAddPicker(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.09]"
              >
                <Plus className="h-4 w-4" />
                Adicionar
              </button>
            </div>
          </div>
        </div>

        {/* Track list inside playlist */}
        {plTracks.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.07] bg-[#14161A] px-6 py-10 text-center">
            <p className="text-sm text-[#949AA6]">
              Esta playlist ainda não tem músicas.
            </p>
            <button
              type="button"
              onClick={() => setShowAddPicker(true)}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/[0.08] px-5 text-sm font-medium text-white hover:bg-white/[0.14]"
            >
              <Plus className="h-4 w-4" />
              Adicionar da biblioteca
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#14161A]">
            {plTracks.map((track, idx) => {
              const active = track.id === currentTrackId;
              return (
                <li key={track.id} className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
                  <button
                    type="button"
                    onClick={() => {
                      if (active) onTogglePlay();
                      else onPlayTrack(track, plTracks);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="w-5 shrink-0 text-center text-xs text-[#717886] font-mono-tabular">
                      {active && isPlaying ? (
                        <Pause className="mx-auto h-3.5 w-3.5 text-[#F26D3D]" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#0B0C0E]">
                      <CoverImage src={track.coverUrl} alt={track.title} isVideo={track.isVideo} className="h-full w-full" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm font-semibold ${active ? 'text-[#F26D3D]' : 'text-[#F4F5F7]'}`}>
                        {track.title}
                      </p>
                      <p className="truncate text-xs text-[#949AA6]">
                        {track.artist} · {track.format}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onReorderPlaylist(activePlaylist.id, idx, idx - 1)}
                      aria-label={`Mover ${track.title} para cima`}
                      className="flex h-10 w-9 items-center justify-center rounded-lg text-[#717886] hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === plTracks.length - 1}
                      onClick={() => onReorderPlaylist(activePlaylist.id, idx, idx + 1)}
                      aria-label={`Mover ${track.title} para baixo`}
                      className="flex h-10 w-9 items-center justify-center rounded-lg text-[#717886] hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveTrackFromPlaylist(activePlaylist.id, track.id)}
                      aria-label={`Remover ${track.title} da playlist`}
                      className="flex h-10 w-9 items-center justify-center rounded-lg text-[#717886] hover:bg-red-500/15 hover:text-red-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Modal picker to add library tracks to this playlist */}
        {showAddPicker && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Adicionar músicas à playlist"
            onClick={() => setShowAddPicker(false)}
          >
            <div
              className="flex max-h-[82vh] w-full max-w-md flex-col rounded-t-3xl border border-white/10 bg-[#14161A] sm:rounded-3xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto my-2.5 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
              <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
                <h3 className="text-base font-semibold text-[#F4F5F7]">Adicionar músicas</h3>
                <button
                  type="button"
                  onClick={() => setShowAddPicker(false)}
                  aria-label="Fechar"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="overflow-y-auto p-3">
                {availableToAdd.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#949AA6]">
                    {tracks.length === 0
                      ? 'Adicione ficheiros MP3/MP4 na Biblioteca primeiro.'
                      : 'Todas as músicas da biblioteca já estão nesta playlist.'}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {availableToAdd.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => onAddTrackToPlaylist(activePlaylist.id, t.id)}
                          className="flex min-h-[56px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/[0.06]"
                        >
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#0B0C0E]">
                            <CoverImage src={t.coverUrl} alt={t.title} isVideo={t.isVideo} className="h-full w-full" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-[#F4F5F7]">{t.title}</p>
                            <p className="truncate text-xs text-[#949AA6]">{t.artist} · {t.format}</p>
                          </div>
                          <Plus className="h-5 w-5 shrink-0 text-[#F26D3D]" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F4F5F7] sm:text-3xl">
            Playlists
          </h1>
          <p className="mt-1 text-xs text-[#949AA6] font-mono-tabular">
            {playlists.length} {playlists.length === 1 ? 'playlist criada' : 'playlists criadas'}
          </p>
        </div>

        <button
          type="button"
          onClick={onCreatePlaylist}
          className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#F26D3D] px-4 text-sm font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.4} />
          Nova playlist
        </button>
      </div>

      {playlists.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-white/[0.08] bg-[#14161A] px-6 py-12 text-center sm:py-16">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1D2027] text-[#F26D3D]">
            <ListMusic className="h-8 w-8" strokeWidth={1.7} />
          </div>
          <h2 className="mt-5 text-xl font-semibold text-[#F4F5F7]">
            Organize a sua música
          </h2>
          <p className="mt-2 max-w-md text-sm text-[#949AA6]">
            Crie playlists personalizadas para viagens, treino ou descanso e adicione faixas MP3 e MP4 em qualquer ordem.
          </p>
          <button
            type="button"
            onClick={onCreatePlaylist}
            className="mt-7 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#F26D3D] px-6 text-sm font-semibold text-[#0B0C0E] hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Criar primeira playlist
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:gap-4">
          {playlists.map((pl) => {
            const count = pl.trackIds.filter((id) => trackMap.has(id)).length;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => setSelectedId(pl.id)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#14161A] p-3 text-left transition-colors hover:border-white/15 hover:bg-[#191C22] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26D3D]"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#0B0C0E]">
                  <CoverImage
                    src={pl.coverUrl}
                    alt={pl.name}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <p className="mt-3 truncate text-sm font-semibold text-[#F4F5F7]">{pl.name}</p>
                <p className="mt-0.5 text-xs text-[#949AA6] font-mono-tabular">
                  {count} {count === 1 ? 'música' : 'músicas'}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
