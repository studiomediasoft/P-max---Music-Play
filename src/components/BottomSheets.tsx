import { useEffect, useState } from 'react';
import {
  Bluetooth,
  Check,
  Download,
  ListPlus,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Playlist, Track } from '../types/media';
import { COVER_OPTIONS } from '../lib/covers';
import { formatFileSize } from '../lib/mediaUtils';
import { CoverImage } from './CoverImage';

interface TrackActionsSheetProps {
  track: Track | null;
  onClose: () => void;
  onPlay: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onBluetoothTransfer: (track: Track) => void;
  onEdit: (track: Track) => void;
  onDownload: (track: Track) => void;
  onDelete: (track: Track) => void;
}

export function TrackActionsSheet({
  track,
  onClose,
  onPlay,
  onAddToPlaylist,
  onBluetoothTransfer,
  onEdit,
  onDownload,
  onDelete,
}: TrackActionsSheetProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [track?.id]);

  if (!track) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Ações para ${track.title}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#14161A] pb-safe sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto my-2.5 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />

        <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#0B0C0E]">
            <CoverImage src={track.coverUrl} alt={track.title} isVideo={track.isVideo} className="h-full w-full" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-semibold text-[#F4F5F7]">{track.title}</h3>
            <p className="truncate text-xs text-[#949AA6]">
              {track.artist} · {track.format} · {formatFileSize(track.size)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-2.5">
          {confirmingDelete ? (
            <div className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4">
              <p className="text-sm font-medium text-[#F4F5F7]">
                Apagar permanentemente <span className="font-semibold">{track.title}</span> do dispositivo?
              </p>
              <p className="mt-1 text-xs text-[#C7CBD3]">
                Esta ação remove o ficheiro {track.format} e retira a faixa de todas as playlists.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-[44px] rounded-xl bg-white/[0.08] text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.14]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(track);
                    onClose();
                  }}
                  className="min-h-[44px] rounded-xl bg-red-500 text-sm font-semibold text-white hover:bg-red-600"
                >
                  Apagar música
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              <ActionRow
                icon={<Play className="h-4.5 w-4.5" />}
                label="Reproduzir agora"
                onClick={() => {
                  onPlay(track);
                  onClose();
                }}
              />
              <ActionRow
                icon={<ListPlus className="h-4.5 w-4.5" />}
                label="Adicionar a playlist"
                onClick={() => {
                  onClose();
                  onAddToPlaylist(track);
                }}
              />
              <ActionRow
                icon={<Bluetooth className="h-4.5 w-4.5 text-[#F26D3D]" />}
                label="Transferir via Bluetooth"
                onClick={() => {
                  onClose();
                  onBluetoothTransfer(track);
                }}
              />
              <ActionRow
                icon={<Pencil className="h-4.5 w-4.5" />}
                label="Editar título e artista"
                onClick={() => {
                  onClose();
                  onEdit(track);
                }}
              />
              <ActionRow
                icon={<Download className="h-4.5 w-4.5" />}
                label="Guardar cópia do ficheiro"
                onClick={() => {
                  onDownload(track);
                  onClose();
                }}
              />
              <div className="my-1.5 border-t border-white/[0.07]" />
              <ActionRow
                icon={<Trash2 className="h-4.5 w-4.5" />}
                label="Apagar música"
                danger
                onClick={() => setConfirmingDelete(true)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ActionRow({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[48px] w-full items-center gap-3.5 rounded-xl px-4 text-left text-sm font-medium transition-colors ${
        danger
          ? 'text-red-400 hover:bg-red-500/12'
          : 'text-[#F4F5F7] hover:bg-white/[0.06]'
      }`}
    >
      <span className={danger ? 'text-red-400' : 'text-[#949AA6]'}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

interface PlaylistPickerSheetProps {
  track: Track | null;
  playlists: Playlist[];
  onClose: () => void;
  onToggleTrack: (playlistId: string, trackId: string) => void;
  onQuickCreatePlaylist: (name: string, initialTrackId: string) => void;
}

export function PlaylistPickerSheet({
  track,
  playlists,
  onClose,
  onToggleTrack,
  onQuickCreatePlaylist,
}: PlaylistPickerSheetProps) {
  const [newName, setNewName] = useState('');

  if (!track) return null;

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onQuickCreatePlaylist(trimmed, track.id);
    setNewName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Escolher playlist"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#14161A] pb-safe sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto my-2.5 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#F4F5F7]">Adicionar a playlist</h3>
            <p className="truncate text-xs text-[#949AA6]">{track.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleQuickCreate} className="flex gap-2 border-b border-white/[0.07] p-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome da nova playlist..."
            className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#F26D3D] px-4 text-sm font-semibold text-[#0B0C0E] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            Criar
          </button>
        </form>

        <div className="max-h-72 overflow-y-auto p-3">
          {playlists.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#949AA6]">
              Ainda não criou nenhuma playlist. Use o campo acima para criar uma.
            </p>
          ) : (
            <ul className="space-y-1">
              {playlists.map((pl) => {
                const included = pl.trackIds.includes(track.id);
                return (
                  <li key={pl.id}>
                    <button
                      type="button"
                      onClick={() => onToggleTrack(pl.id, track.id)}
                      className="flex min-h-[54px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/[0.06]"
                    >
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#0B0C0E]">
                        <CoverImage src={pl.coverUrl} alt={pl.name} className="h-full w-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#F4F5F7]">{pl.name}</p>
                        <p className="text-xs text-[#949AA6] font-mono-tabular">
                          {pl.trackIds.length} {pl.trackIds.length === 1 ? 'música' : 'músicas'}
                        </p>
                      </div>
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-lg border ${
                          included
                            ? 'border-[#F26D3D] bg-[#F26D3D] text-[#0B0C0E]'
                            : 'border-white/20 text-transparent'
                        }`}
                      >
                        <Check className="h-4 w-4" strokeWidth={2.8} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

interface PlaylistFormSheetProps {
  open: boolean;
  editing: Playlist | null;
  onClose: () => void;
  onSave: (data: { name: string; description: string; coverUrl: string }) => void;
}

export function PlaylistFormSheet({ open, editing, onClose, onSave }: PlaylistFormSheetProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState<string>(COVER_OPTIONS[0].url);

  useEffect(() => {
    if (open) {
      setName(editing?.name ?? '');
      setDescription(editing?.description ?? '');
      setCoverUrl(editing?.coverUrl ?? COVER_OPTIONS[Math.floor(Math.random() * COVER_OPTIONS.length)].url);
    }
  }, [open, editing]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave({ name: trimmed, description: description.trim(), coverUrl });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Editar playlist' : 'Nova playlist'}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#14161A] p-5 pb-safe sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-[#F4F5F7]">
            {editing ? 'Editar playlist' : 'Nova playlist'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="pl-name" className="block text-xs font-medium text-[#C7CBD3]">
              Nome
            </label>
            <input
              id="pl-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Viagem de fim de semana"
              autoFocus
              required
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/70 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pl-desc" className="block text-xs font-medium text-[#C7CBD3]">
              Descrição (opcional)
            </label>
            <input
              id="pl-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: MP3 para ouvir offline"
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/70 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#C7CBD3]">Capa</span>
            <div className="mt-2 grid grid-cols-4 gap-2.5">
              {COVER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCoverUrl(opt.url)}
                  className={`group flex flex-col gap-1.5 rounded-xl p-1 transition-all ${
                    coverUrl === opt.url
                      ? 'ring-2 ring-[#F26D3D] bg-[#F26D3D]/10'
                      : 'hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="aspect-square w-full overflow-hidden rounded-lg bg-[#0B0C0E]">
                    <CoverImage src={opt.url} alt={opt.label} className="h-full w-full" />
                  </div>
                  <span className="text-[11px] text-[#949AA6]">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex gap-2.5 pb-4 sm:pb-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] flex-1 rounded-xl border border-white/10 text-sm font-medium text-[#C7CBD3] hover:bg-white/[0.06]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="min-h-[46px] flex-1 rounded-xl bg-[#F26D3D] text-sm font-semibold text-[#0B0C0E] hover:opacity-90 disabled:opacity-40"
          >
            {editing ? 'Guardar' : 'Criar playlist'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface EditTrackSheetProps {
  track: Track | null;
  onClose: () => void;
  onSave: (track: Track, title: string, artist: string) => void;
}

export function EditTrackSheet({ track, onClose, onSave }: EditTrackSheetProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');

  useEffect(() => {
    if (track) {
      setTitle(track.title);
      setArtist(track.artist);
    }
  }, [track]);

  if (!track) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave(track, title.trim(), artist.trim() || 'Artista desconhecido');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editar música"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#14161A] p-5 pb-safe sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-[#F4F5F7]">Editar informações</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="trk-title" className="block text-xs font-medium text-[#C7CBD3]">
              Título
            </label>
            <input
              id="trk-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-[#F4F5F7] focus:border-[#F26D3D]/70 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="trk-artist" className="block text-xs font-medium text-[#C7CBD3]">
              Artista
            </label>
            <input
              id="trk-artist"
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-[#F4F5F7] focus:border-[#F26D3D]/70 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-6 flex gap-2.5 pb-4 sm:pb-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] flex-1 rounded-xl border border-white/10 text-sm font-medium text-[#C7CBD3]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!title.trim()}
            className="min-h-[46px] flex-1 rounded-xl bg-[#F26D3D] text-sm font-semibold text-[#0B0C0E] disabled:opacity-40"
          >
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}
