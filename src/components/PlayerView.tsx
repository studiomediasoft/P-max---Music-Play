import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Disc3,
  ListPlus,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RepeatMode, Track } from '../types/media';
import { formatDuration } from '../lib/mediaUtils';
import { CoverImage } from './CoverImage';
import { VisualizerCanvas } from './VisualizerCanvas';

interface PlayerViewProps {
  currentTrack: Track | null;
  mediaUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  queue: Track[];
  compact?: boolean;
  autoFullscreenVideo?: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onCycleSpeed: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onPlayFromQueue: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onBluetoothTransfer: (track: Track) => void;
  onGoToLibrary?: () => void;
}

export function PlayerView({
  currentTrack,
  mediaUrl,
  videoRef,
  analyser,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  playbackRate,
  shuffle,
  repeatMode,
  queue,
  compact = false,
  autoFullscreenVideo = false,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onCycleSpeed,
  onToggleShuffle,
  onCycleRepeat,
  onPlayFromQueue,
  onAddToPlaylist,
  onBluetoothTransfer,
  onGoToLibrary,
}: PlayerViewProps) {
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const [manualFullscreen, setManualFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  const isVideoTrack = Boolean(currentTrack?.isVideo && mediaUrl);
  const isFullscreenActive = isVideoTrack && (autoFullscreenVideo || manualFullscreen);

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (isFullscreenActive && isPlaying) {
      hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3000);
    }
  }, [isFullscreenActive, isPlaying]);

  useEffect(() => {
    if (!isFullscreenActive) {
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setControlsVisible(true);
    scheduleHideControls();
    return () => {
      document.body.style.overflow = prevOverflow;
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isFullscreenActive, isPlaying, scheduleHideControls]);

  // Reset manual fullscreen if track stops being a video
  useEffect(() => {
    if (!isVideoTrack) setManualFullscreen(false);
  }, [isVideoTrack]);

  // Sync browser native fullscreen exit (e.g. pressing back/Esc on Android)
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && manualFullscreen && !autoFullscreenVideo) {
        setManualFullscreen(false);
        try {
          const orient = screen.orientation as ScreenOrientation & { unlock?: () => void };
          orient?.unlock?.();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [manualFullscreen, autoFullscreenVideo]);

  const enterFullscreen = async () => {
    setManualFullscreen(true);
    setControlsVisible(true);
    try {
      const container = videoContainerRef.current;
      if (container && container.requestFullscreen && !document.fullscreenElement) {
        await container.requestFullscreen();
      }
      const orient = screen.orientation as ScreenOrientation & {
        lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
      };
      if (orient?.lock) {
        await orient.lock('landscape').catch(() => {});
      }
    } catch {
      // Fallback CSS fixed fullscreen overlay stays active automatically
    }
  };

  const exitFullscreen = async () => {
    setManualFullscreen(false);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
      const orient = screen.orientation as ScreenOrientation & { unlock?: () => void };
      orient?.unlock?.();
    } catch {
      // ignore
    }
  };

  const handleVideoSurfaceTap = () => {
    if (isFullscreenActive) {
      if (!controlsVisible) {
        setControlsVisible(true);
        scheduleHideControls();
      } else {
        setControlsVisible(false);
      }
    } else {
      onTogglePlay();
    }
  };

  if (!currentTrack) {
    return (
      <div className={`flex flex-col items-center justify-center rounded-3xl border border-white/[0.07] bg-[#14161A] px-6 text-center ${compact ? 'py-12' : 'min-h-[60vh] py-16'}`}>
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1D2027] text-[#949AA6]">
          <Disc3 className="h-8 w-8" strokeWidth={1.5} />
        </div>
        <h2 className="mt-5 text-lg font-semibold text-[#F4F5F7]">Nada em reprodução</h2>
        <p className="mt-2 max-w-xs text-sm text-[#949AA6]">
          Escolha uma música MP3 ou vídeo MP4 na sua biblioteca para começar a ouvir.
        </p>
        {onGoToLibrary && (
          <button
            type="button"
            onClick={onGoToLibrary}
            className="mt-6 min-h-[44px] rounded-xl bg-[#F26D3D] px-5 text-sm font-semibold text-[#0B0C0E] hover:opacity-90"
          >
            Abrir biblioteca
          </button>
        )}
      </div>
    );
  }

  const effectiveDuration = duration > 0 ? duration : currentTrack.duration;
  const progressPct = effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  const upNext = (() => {
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (idx === -1) return queue.slice(0, 4);
    return queue.slice(idx + 1, idx + 5);
  })();

  return (
    <div className={`flex flex-col ${compact ? 'gap-4' : 'gap-6'}`}>
      <div className={`flex flex-col rounded-3xl border border-white/[0.07] bg-[#14161A] ${compact ? 'p-5' : 'p-5 sm:p-7'}`}>
        {/* Artwork or Live MP4 Video Viewport (auto-expands full-viewport when phone rotates to landscape) */}
        {isVideoTrack && mediaUrl ? (
          <div
            ref={videoContainerRef}
            className={
              isFullscreenActive
                ? 'fixed inset-0 z-[60] flex h-[100dvh] w-screen items-center justify-center bg-black'
                : 'relative aspect-video w-full overflow-hidden rounded-2xl bg-black'
            }
          >
            <video
              ref={videoRef}
              src={mediaUrl}
              playsInline
              onClick={handleVideoSurfaceTap}
              className={`h-full w-full cursor-pointer object-contain ${
                isFullscreenActive ? 'max-h-[100dvh] max-w-[100vw]' : ''
              }`}
            />

            {/* Inline portrait fullscreen button */}
            {!isFullscreenActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void enterFullscreen();
                }}
                aria-label="Abrir vídeo em ecrã inteiro"
                title="Ecrã inteiro"
                className="absolute bottom-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
              >
                <Maximize2 className="h-4.5 w-4.5" />
              </button>
            )}

            {/* Fullscreen landscape overlay controls (auto-hides while playing) */}
            {isFullscreenActive && (
              <div
                onClick={handleVideoSurfaceTap}
                className={`absolute inset-0 flex flex-col justify-between transition-opacity duration-200 ${
                  controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Top bar */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between gap-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-5 pb-6 pt-4 pt-safe"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-white">{currentTrack.title}</p>
                    <p className="truncate text-xs text-white/75">{currentTrack.artist} · {currentTrack.format}</p>
                  </div>
                  {manualFullscreen && (
                    <button
                      type="button"
                      onClick={() => void exitFullscreen()}
                      aria-label="Sair de ecrã inteiro"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/45 text-white hover:bg-black/70"
                    >
                      <Minimize2 className="h-5 w-5" />
                    </button>
                  )}
                </div>

                {/* Center transport buttons */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mx-auto flex items-center gap-6"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onPrev();
                      scheduleHideControls();
                    }}
                    aria-label="Faixa anterior"
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm active:scale-95"
                  >
                    <SkipBack className="h-6 w-6 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onTogglePlay();
                      scheduleHideControls();
                    }}
                    aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F26D3D] text-[#0B0C0E] shadow-lg active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause className="h-7 w-7 fill-current" />
                    ) : (
                      <Play className="h-7 w-7 translate-x-0.5 fill-current" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNext();
                      scheduleHideControls();
                    }}
                    aria-label="Próxima faixa"
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm active:scale-95"
                  >
                    <SkipForward className="h-6 w-6 fill-current" />
                  </button>
                </div>

                {/* Bottom seek bar */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-gradient-to-t from-black/85 via-black/45 to-transparent px-5 pb-4 pb-safe pt-8"
                >
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, effectiveDuration)}
                    step={0.1}
                    value={Math.min(currentTime, Math.max(1, effectiveDuration))}
                    onChange={(e) => {
                      onSeek(Number(e.target.value));
                      scheduleHideControls();
                    }}
                    aria-label="Posição do vídeo"
                    className="sona-slider w-full"
                    style={{
                      background: `linear-gradient(to right, #F26D3D 0%, #F26D3D ${progressPct}%, rgba(255,255,255,0.28) ${progressPct}%, rgba(255,255,255,0.28) 100%)`,
                      height: '4px',
                      borderRadius: '9999px',
                    }}
                  />
                  <div className="mt-2 flex items-center justify-between text-xs text-white/85 font-mono-tabular">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(effectiveDuration)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="relative mx-auto w-full max-w-[300px] overflow-hidden rounded-2xl bg-[#0B0C0E] aspect-square">
            <CoverImage
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              isVideo={false}
              className="h-full w-full"
            />
          </div>
        )}

        {/* Track Title & Quick Actions */}
        <div className="mt-5 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold tracking-tight text-[#F4F5F7]">
              {currentTrack.title}
            </h2>
            <p className="mt-1 truncate text-sm text-[#949AA6]">
              {currentTrack.artist} · {currentTrack.format}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onAddToPlaylist(currentTrack)}
              aria-label="Adicionar à playlist"
              title="Adicionar à playlist"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-white"
            >
              <ListPlus className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => onBluetoothTransfer(currentTrack)}
              aria-label="Transferir via Bluetooth"
              title="Transferir via Bluetooth"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-[#F26D3D]"
            >
              <Bluetooth className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Live Frequency Visualizer (for audio tracks) */}
        {!currentTrack.isVideo && (
          <div className="mt-4">
            <VisualizerCanvas analyser={analyser} isPlaying={isPlaying} className="h-12" />
          </div>
        )}

        {/* Seek Bar */}
        <div className="mt-4">
          <input
            type="range"
            min={0}
            max={Math.max(1, effectiveDuration)}
            step={0.1}
            value={Math.min(currentTime, Math.max(1, effectiveDuration))}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Posição da reprodução"
            className="sona-slider w-full"
            style={{
              background: `linear-gradient(to right, #F26D3D 0%, #F26D3D ${progressPct}%, rgba(255,255,255,0.14) ${progressPct}%, rgba(255,255,255,0.14) 100%)`,
              height: '4px',
              borderRadius: '9999px',
            }}
          />
          <div className="mt-2 flex items-center justify-between text-xs text-[#949AA6] font-mono-tabular">
            <span>{formatDuration(currentTime)}</span>
            <span>{formatDuration(effectiveDuration)}</span>
          </div>
        </div>

        {/* Primary Transport Controls */}
        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Alternar aleatório"
            aria-pressed={shuffle}
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
              shuffle ? 'text-[#F26D3D] bg-[#F26D3D]/12' : 'text-[#949AA6] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Shuffle className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            aria-label="Faixa anterior"
            className="flex h-12 w-12 items-center justify-center rounded-full text-[#F4F5F7] transition-colors hover:bg-white/[0.08] active:scale-95"
          >
            <SkipBack className="h-6 w-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F26D3D] text-[#0B0C0E] shadow-lg shadow-[#F26D3D]/20 transition-transform hover:scale-[1.03] active:scale-95"
          >
            {isPlaying ? (
              <Pause className="h-7 w-7 fill-current" />
            ) : (
              <Play className="h-7 w-7 translate-x-0.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Próxima faixa"
            className="flex h-12 w-12 items-center justify-center rounded-full text-[#F4F5F7] transition-colors hover:bg-white/[0.08] active:scale-95"
          >
            <SkipForward className="h-6 w-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repetição: ${repeatMode === 'off' ? 'desligada' : repeatMode === 'all' ? 'todas' : 'uma'}`}
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
              repeatMode !== 'off' ? 'text-[#F26D3D] bg-[#F26D3D]/12' : 'text-[#949AA6] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {repeatMode === 'one' ? <Repeat1 className="h-5 w-5" /> : <Repeat className="h-5 w-5" />}
          </button>
        </div>

        {/* Volume & Playback Speed */}
        <div className="mt-5 flex items-center justify-between gap-4 border-t border-white/[0.07] pt-4">
          <div className="flex flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted || volume === 0 ? 'Ativar som' : 'Silenciar'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-white"
            >
              {isMuted || volume === 0 ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="sona-slider w-full max-w-[160px]"
              style={{
                background: `linear-gradient(to right, #F4F5F7 0%, #F4F5F7 ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.14) ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.14) 100%)`,
                height: '4px',
                borderRadius: '9999px',
              }}
            />
          </div>

          <button
            type="button"
            onClick={onCycleSpeed}
            aria-label="Velocidade de reprodução"
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-[#C7CBD3] font-mono-tabular hover:bg-white/[0.09] hover:text-white"
          >
            {String(playbackRate).replace('.', ',')}x
          </button>
        </div>
      </div>

      {/* Queue Preview */}
      {upNext.length > 0 && (
        <div className="rounded-2xl border border-white/[0.07] bg-[#14161A] p-4">
          <h3 className="text-xs font-semibold text-[#949AA6]">A seguir na fila</h3>
          <ul className="mt-3 divide-y divide-white/[0.05]">
            {upNext.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onPlayFromQueue(t)}
                  className="flex min-h-[52px] w-full items-center gap-3 py-1.5 text-left transition-colors hover:opacity-85"
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#0B0C0E]">
                    <CoverImage src={t.coverUrl} alt={t.title} isVideo={t.isVideo} className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#F4F5F7]">{t.title}</p>
                    <p className="truncate text-xs text-[#949AA6]">{t.artist}</p>
                  </div>
                  <span className="shrink-0 text-xs text-[#717886] font-mono-tabular">
                    {t.format}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
