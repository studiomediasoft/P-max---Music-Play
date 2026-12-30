import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  BluetoothConnected,
  CheckCircle2,
  Download,
  FolderOpen,
  History,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Track, TransferMethod, TransferRecord } from '../types/media';
import {
  canShareFiles,
  connectBLEDevice,
  disconnectBLEDevice,
  downloadTrackFile,
  isWebBluetoothSupported,
  sendFileOverBLE,
  shareTrackViaNativeBluetooth,
  startBLEReceiver,
  type BLEReceiveProgress,
  type BLETransferProgress,
  type ConnectedBLEDevice,
} from '../lib/bluetooth';
import { getTrackBlob } from '../lib/db';
import { formatFileSize, generateId } from '../lib/mediaUtils';
import { CoverImage } from './CoverImage';

interface BluetoothViewProps {
  tracks: Track[];
  preselectedTrackId: string | null;
  transfers: TransferRecord[];
  linkedFolderName: string | null;
  isScanningFolder: boolean;
  onRecordTransfer: (record: TransferRecord) => void;
  onClearTransfers: () => void;
  onImportFiles: (files: FileList | File[]) => void;
  onBLEReceivedFile: (file: File, deviceName: string) => void;
  onLinkFolder: () => void;
  onScanFolder: () => void;
  onUnlinkFolder: () => void;
  onNotify: (message: string, tone?: 'info' | 'error' | 'success') => void;
}

const METHOD_LABEL: Record<TransferMethod, string> = {
  'bluetooth-ble': 'Bluetooth LE',
  'bluetooth-share': 'Partilha Bluetooth',
  export: 'Cópia guardada',
  import: 'Recebido',
};

export function BluetoothView({
  tracks,
  preselectedTrackId,
  transfers,
  linkedFolderName,
  isScanningFolder,
  onRecordTransfer,
  onClearTransfers,
  onImportFiles,
  onBLEReceivedFile,
  onLinkFolder,
  onScanFolder,
  onUnlinkFolder,
  onNotify,
}: BluetoothViewProps) {
  const [selectedId, setSelectedId] = useState<string>(preselectedTrackId ?? tracks[0]?.id ?? '');
  const [connectedDevice, setConnectedDevice] = useState<ConnectedBLEDevice | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<BLETransferProgress | null>(null);
  const [receiveProgress, setReceiveProgress] = useState<BLEReceiveProgress | null>(null);
  const [bleError, setBleError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const receiveInputRef = useRef<HTMLInputElement | null>(null);

  const bleSupported = isWebBluetoothSupported();
  const shareSupported = canShareFiles();
  const folderSyncSupported =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

  useEffect(() => {
    if (preselectedTrackId) {
      setSelectedId(preselectedTrackId);
    } else if (!selectedId && tracks.length > 0) {
      setSelectedId(tracks[0].id);
    } else if (selectedId && !tracks.some((t) => t.id === selectedId)) {
      setSelectedId(tracks[0]?.id ?? '');
    }
  }, [preselectedTrackId, tracks, selectedId]);

  useEffect(() => {
    const dev = connectedDevice?.device;
    if (!dev) return;

    const onDisconnected = () => {
      setConnectedDevice(null);
      setReceiveProgress(null);
      setBleError('O dispositivo Bluetooth foi desligado.');
    };
    dev.addEventListener('gattserverdisconnected', onDisconnected);

    let stopReceiver: (() => void) | null = null;
    if (connectedDevice.notifyChar) {
      void startBLEReceiver(
        connectedDevice,
        (prog) => setReceiveProgress(prog),
        (file, deviceName) => onBLEReceivedFile(file, deviceName)
      ).then((cleanup) => {
        stopReceiver = cleanup;
      });
    }

    return () => {
      dev.removeEventListener('gattserverdisconnected', onDisconnected);
      stopReceiver?.();
    };
  }, [connectedDevice, onBLEReceivedFile]);

  const selectedTrack = tracks.find((t) => t.id === selectedId) ?? null;

  const handleConnectBLE = async () => {
    setBleError(null);
    setConnecting(true);
    try {
      const dev = await connectBLEDevice();
      setConnectedDevice(dev);
      onNotify(`Ligado a ${dev.name}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível ligar ao dispositivo Bluetooth.';
      if (!msg.toLowerCase().includes('cancel')) {
        setBleError(msg);
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectBLE = () => {
    disconnectBLEDevice(connectedDevice);
    setConnectedDevice(null);
    setReceiveProgress(null);
    onNotify('Ligação Bluetooth terminada.', 'info');
  };

  const handleSendBLE = async () => {
    if (!selectedTrack || !connectedDevice) return;
    setBleError(null);
    setSending(true);
    setProgress({ sentBytes: 0, totalBytes: selectedTrack.size, percent: 0, bytesPerSecond: 0 });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const blob = await getTrackBlob(selectedTrack.id);
      if (!blob) throw new Error('Ficheiro não encontrado no armazenamento local.');

      await sendFileOverBLE(connectedDevice, selectedTrack, blob, controller.signal, (p) => {
        setProgress(p);
      });

      onRecordTransfer({
        id: generateId('trf'),
        trackTitle: selectedTrack.title,
        fileName: selectedTrack.fileName,
        format: selectedTrack.format,
        size: selectedTrack.size,
        deviceName: connectedDevice.name,
        method: 'bluetooth-ble',
        direction: 'sent',
        status: 'completed',
        timestamp: Date.now(),
      });
      onNotify(`"${selectedTrack.title}" enviado para ${connectedDevice.name}.`, 'success');
    } catch (err) {
      const isCancelled = err instanceof DOMException && err.name === 'AbortError';
      const msg = err instanceof Error ? err.message : 'Falha na transferência Bluetooth.';
      setBleError(isCancelled ? 'Transferência cancelada.' : msg);

      onRecordTransfer({
        id: generateId('trf'),
        trackTitle: selectedTrack.title,
        fileName: selectedTrack.fileName,
        format: selectedTrack.format,
        size: selectedTrack.size,
        deviceName: connectedDevice.name,
        method: 'bluetooth-ble',
        direction: 'sent',
        status: isCancelled ? 'cancelled' : 'failed',
        timestamp: Date.now(),
        errorMessage: isCancelled ? undefined : msg,
      });
    } finally {
      setSending(false);
      abortRef.current = null;
      setProgress(null);
    }
  };

  const handleNativeShare = async () => {
    if (!selectedTrack) return;
    setBleError(null);
    try {
      const blob = await getTrackBlob(selectedTrack.id);
      if (!blob) throw new Error('Ficheiro não encontrado no armazenamento local.');

      const result = await shareTrackViaNativeBluetooth(selectedTrack, blob);
      if (result === 'shared') {
        onRecordTransfer({
          id: generateId('trf'),
          trackTitle: selectedTrack.title,
          fileName: selectedTrack.fileName,
          format: selectedTrack.format,
          size: selectedTrack.size,
          deviceName: 'Partilha do telemóvel',
          method: 'bluetooth-share',
          direction: 'sent',
          status: 'completed',
          timestamp: Date.now(),
        });
        onNotify(`"${selectedTrack.title}" enviado para partilha Bluetooth.`, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível abrir a partilha nativa.';
      setBleError(msg);
      onNotify(msg, 'error');
    }
  };

  const handleExportCopy = async () => {
    if (!selectedTrack) return;
    const blob = await getTrackBlob(selectedTrack.id);
    if (!blob) {
      onNotify('Ficheiro não encontrado.', 'error');
      return;
    }
    downloadTrackFile(selectedTrack, blob);
    onRecordTransfer({
      id: generateId('trf'),
      trackTitle: selectedTrack.title,
      fileName: selectedTrack.fileName,
      format: selectedTrack.format,
      size: selectedTrack.size,
      deviceName: 'Armazenamento local',
      method: 'export',
      direction: 'sent',
      status: 'completed',
      timestamp: Date.now(),
    });
    onNotify(`Cópia de "${selectedTrack.title}" guardada.`, 'success');
  };

  return (
    <div className="flex flex-col gap-5">
      <input
        ref={receiveInputRef}
        type="file"
        accept=".mp3,.mp4,.m4a,.wav,.ogg,.aac,audio/*,video/mp4"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F4F5F7] sm:text-3xl">
          Bluetooth
        </h1>
        <p className="mt-1 text-sm text-[#949AA6]">
          Envie ficheiros MP3 e MP4 para outros dispositivos. Qualquer ficheiro recebido entra automaticamente na Biblioteca.
        </p>
      </div>

      {/* Track Selector */}
      <section className="rounded-3xl border border-white/[0.07] bg-[#14161A] p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#F4F5F7]">1. Escolha a música a enviar</h2>
          {selectedTrack && (
            <span className="text-xs text-[#949AA6] font-mono-tabular">
              {selectedTrack.format} · {formatFileSize(selectedTrack.size)}
            </span>
          )}
        </div>

        {tracks.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-[#0B0C0E] px-4 py-5 text-sm text-[#949AA6]">
            Adicione primeiro uma música MP3 ou MP4 na Biblioteca para poder transferir por Bluetooth.
          </p>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <label htmlFor="bt-track-select" className="sr-only">
              Música selecionada
            </label>
            <select
              id="bt-track-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-[#F4F5F7] focus:border-[#F26D3D]/70 focus:outline-none"
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#14161A] text-[#F4F5F7]">
                  {t.title} — {t.artist} ({t.format}, {formatFileSize(t.size)})
                </option>
              ))}
            </select>

            {selectedTrack && (
              <div className="flex items-center gap-3 rounded-2xl bg-[#0B0C0E] p-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl">
                  <CoverImage src={selectedTrack.coverUrl} alt={selectedTrack.title} isVideo={selectedTrack.isVideo} className="h-full w-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#F4F5F7]">{selectedTrack.title}</p>
                  <p className="truncate text-xs text-[#949AA6]">{selectedTrack.fileName}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Primary Mobile Transfer Option: Native Share */}
      <section className="rounded-3xl border border-white/[0.07] bg-[#14161A] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F26D3D]/15 text-[#F26D3D]">
            <Share2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[#F4F5F7]">
              Partilhar por Bluetooth do telemóvel
            </h2>
            <p className="mt-1 text-sm text-[#949AA6]">
              Método mais rápido para enviar MP3 e MP4 completos entre telemóveis via Bluetooth, Quick Share ou AirDrop.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            disabled={!selectedTrack || !shareSupported}
            onClick={() => void handleNativeShare()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#F26D3D] px-5 text-sm font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Bluetooth className="h-4 w-4" />
            Partilhar por Bluetooth
          </button>

          <button
            type="button"
            disabled={!selectedTrack}
            onClick={() => void handleExportCopy()}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.09] disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            Guardar ficheiro
          </button>
        </div>

        {!shareSupported && (
          <p className="mt-3 text-xs text-[#949AA6]">
            Este navegador de computador não abre o menu de partilha Bluetooth nativo. Pode guardar o ficheiro ou testar em Chrome/Edge no telemóvel.
          </p>
        )}
      </section>

      {/* Direct Web Bluetooth BLE GATT (Send + Auto-Receive straight to Library) */}
      <section className="rounded-3xl border border-white/[0.07] bg-[#14161A] p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#1D2027] text-[#F4F5F7]">
            {connectedDevice ? (
              <BluetoothConnected className="h-5 w-5 text-[#F26D3D]" />
            ) : (
              <Bluetooth className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[#F4F5F7]">
              Ligação direta Bluetooth LE
            </h2>
            <p className="mt-1 text-sm text-[#949AA6]">
              Envie ou receba automaticamente MP3 e MP4 com um dispositivo BLE compatível; os ficheiros recebidos entram logo na Biblioteca.
            </p>
          </div>
        </div>

        {bleError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 p-3.5 text-sm text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <p className="flex-1">{bleError}</p>
            <button
              type="button"
              onClick={() => setBleError(null)}
              aria-label="Fechar aviso"
              className="text-red-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {connectedDevice && (
          <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#0B0C0E] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[#F4F5F7]">{connectedDevice.name}</p>
                <p className="text-xs text-[#949AA6]">
                  {connectedDevice.writableChar && connectedDevice.notifyChar
                    ? 'Pronto para enviar e receber diretamente na Biblioteca'
                    : connectedDevice.writableChar
                    ? 'Canal de escrita GATT pronto para envio'
                    : connectedDevice.notifyChar
                    ? 'A aguardar ficheiros recebidos para a Biblioteca'
                    : 'Ligado, mas sem canal GATT de ficheiros'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDisconnectBLE}
                className="min-h-[38px] rounded-xl border border-white/10 px-3 text-xs font-medium text-[#C7CBD3] hover:bg-white/[0.08]"
              >
                Desligar
              </button>
            </div>

            {sending && progress && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-[#C7CBD3] font-mono-tabular">
                  <span>A enviar · {progress.percent}%</span>
                  <span>
                    {formatFileSize(progress.sentBytes)} / {formatFileSize(progress.totalBytes)}
                    {progress.bytesPerSecond > 0 ? ` · ${formatFileSize(progress.bytesPerSecond)}/s` : ''}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#F26D3D] transition-all duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {receiveProgress && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-[#C7CBD3] font-mono-tabular">
                  <span className="truncate pr-2">A receber {receiveProgress.fileName}</span>
                  <span>
                    {receiveProgress.percent > 0
                      ? `${receiveProgress.percent}%`
                      : formatFileSize(receiveProgress.receivedBytes)}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#F4F5F7] transition-all duration-150"
                    style={{ width: `${Math.max(5, receiveProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          {!connectedDevice ? (
            <button
              type="button"
              disabled={!bleSupported || connecting}
              onClick={() => void handleConnectBLE()}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-5 text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.11] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Bluetooth className="h-4 w-4" />
              {connecting ? 'A procurar dispositivos...' : 'Procurar dispositivos Bluetooth'}
            </button>
          ) : sending ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-red-500/20 px-5 text-sm font-medium text-red-300 hover:bg-red-500/30"
            >
              Cancelar envio
            </button>
          ) : (
            <button
              type="button"
              disabled={!selectedTrack}
              onClick={() => void handleSendBLE()}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#F4F5F7] px-5 text-sm font-semibold text-[#0B0C0E] hover:opacity-90 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
              Enviar via Bluetooth LE
            </button>
          )}
        </div>

        {!bleSupported && (
          <p className="mt-3 text-xs text-[#949AA6]">
            Web Bluetooth requer Chrome, Edge ou Opera no Android / computador. No iPhone, use "Partilhar por Bluetooth".
          </p>
        )}
      </section>

      {/* Automatic Receive into Library */}
      <section className="flex flex-col gap-4 rounded-3xl border border-white/[0.07] bg-[#14161A] p-5">
        <div>
          <h2 className="text-base font-semibold text-[#F4F5F7]">
            Receção automática na Biblioteca
          </h2>
          <p className="mt-1 text-sm text-[#949AA6]">
            No Android, quando receber um MP3 ou MP4 por Bluetooth, toque em <strong className="text-[#F4F5F7]">Partilhar → P-max</strong> ou <strong className="text-[#F4F5F7]">Abrir com P-max</strong> — o ficheiro é guardado logo na Biblioteca sem duplicados.
          </p>
        </div>

        {linkedFolderName && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#0B0C0E] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5 text-sm text-[#F4F5F7]">
              <FolderOpen className="h-4 w-4 shrink-0 text-[#F26D3D]" />
              <span className="truncate">Pasta ligada: {linkedFolderName}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isScanningFolder}
                onClick={onScanFolder}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 text-xs font-medium text-[#F4F5F7] hover:bg-white/[0.14] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isScanningFolder ? 'animate-spin' : ''}`} />
                Sincronizar
              </button>
              <button
                type="button"
                onClick={onUnlinkFolder}
                className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-[#949AA6] hover:bg-white/[0.06] hover:text-white"
              >
                Desligar
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row">
          {folderSyncSupported && !linkedFolderName && (
            <button
              type="button"
              onClick={onLinkFolder}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.11]"
            >
              <FolderOpen className="h-4 w-4" />
              Associar pasta Bluetooth
            </button>
          )}

          <button
            type="button"
            onClick={() => receiveInputRef.current?.click()}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/[0.11]"
          >
            <Upload className="h-4 w-4" />
            Importar ficheiro recebido
          </button>
        </div>
      </section>

      {/* Transfer History */}
      <section className="rounded-3xl border border-white/[0.07] bg-[#14161A] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#949AA6]" />
            <h2 className="text-sm font-semibold text-[#F4F5F7]">Histórico de transferências</h2>
          </div>
          {transfers.length > 0 && (
            <button
              type="button"
              onClick={onClearTransfers}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#949AA6] hover:bg-white/[0.06] hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar
            </button>
          )}
        </div>

        {transfers.length === 0 ? (
          <p className="mt-4 text-sm text-[#949AA6]">
            Ainda não realizou transferências.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {transfers.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <span className="shrink-0">
                  {item.status === 'completed' ? (
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#F26D3D]" />
                  ) : (
                    <AlertCircle className="h-4.5 w-4.5 text-red-400" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[#F4F5F7]">{item.trackTitle}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#949AA6]">
                    <span>{item.direction === 'received' ? 'Recebido' : 'Enviado'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{METHOD_LABEL[item.method]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.deviceName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatFileSize(item.size)}</span>
                  </p>
                  {item.errorMessage && (
                    <p className="mt-1 text-xs text-red-300">{item.errorMessage}</p>
                  )}
                </div>
                <span className="shrink-0 text-[11px] text-[#717886] font-mono-tabular">
                  {new Date(item.timestamp).toLocaleTimeString('pt-PT', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
