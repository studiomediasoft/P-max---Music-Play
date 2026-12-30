import type { Track } from '../types/media';

// Standard UART-style BLE serial / file-transfer service UUIDs used by common BLE receivers
export const SONA_BLE_SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb';
export const SONA_BLE_CHAR_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb';
const NORDIC_UART_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NORDIC_UART_RX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const NORDIC_UART_TX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

interface BluetoothRemoteGATTCharacteristicLike {
  uuid: string;
  value?: DataView;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    read: boolean;
  };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue: (value: BufferSource) => Promise<void>;
  startNotifications?: () => Promise<BluetoothRemoteGATTCharacteristicLike>;
  stopNotifications?: () => Promise<BluetoothRemoteGATTCharacteristicLike>;
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
}

interface BluetoothRemoteGATTServiceLike {
  uuid: string;
  getCharacteristics: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

interface BluetoothRemoteGATTServerLike {
  connected: boolean;
  connect: () => Promise<BluetoothRemoteGATTServerLike>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<BluetoothRemoteGATTServiceLike[]>;
}

export interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: BluetoothRemoteGATTServerLike;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

interface NavigatorBluetooth {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ services?: string[]; namePrefix?: string }>;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceLike>;
    getAvailability?: () => Promise<boolean>;
  };
}

export interface ConnectedBLEDevice {
  device: BluetoothDeviceLike;
  name: string;
  id: string;
  writableChar: BluetoothRemoteGATTCharacteristicLike | null;
  notifyChar: BluetoothRemoteGATTCharacteristicLike | null;
  serviceUuid: string | null;
  characteristicUuid: string | null;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as unknown as NavigatorBluetooth).bluetooth);
}

export async function isBluetoothAvailable(): Promise<boolean | null> {
  const nav = navigator as unknown as NavigatorBluetooth;
  if (!nav.bluetooth?.getAvailability) return null;
  try {
    return await nav.bluetooth.getAvailability();
  } catch {
    return null;
  }
}

export function canShareFiles(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    const testFile = new File(['test'], 'test.mp3', { type: 'audio/mpeg' });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

export async function connectBLEDevice(): Promise<ConnectedBLEDevice> {
  const nav = navigator as unknown as NavigatorBluetooth;
  if (!nav.bluetooth) {
    throw new Error('Este navegador não suporta Web Bluetooth API. Use a Partilha por Bluetooth do telemóvel.');
  }

  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      SONA_BLE_SERVICE_UUID,
      NORDIC_UART_SERVICE_UUID,
      'battery_service',
      'device_information',
      'generic_access',
    ],
  });

  if (!device.gatt) {
    throw new Error('O dispositivo selecionado não disponibiliza ligação GATT.');
  }

  const server = await device.gatt.connect();
  let writableChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  let notifyChar: BluetoothRemoteGATTCharacteristicLike | null = null;
  let serviceUuid: string | null = null;
  let characteristicUuid: string | null = null;

  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      const chars = await service.getCharacteristics();

      const preferredWrite = chars.find(
        (c) =>
          (c.uuid.toLowerCase() === SONA_BLE_CHAR_UUID || c.uuid.toLowerCase() === NORDIC_UART_RX_CHAR_UUID) &&
          (c.properties.write || c.properties.writeWithoutResponse)
      );
      if (preferredWrite && !writableChar) {
        writableChar = preferredWrite;
        serviceUuid = service.uuid;
        characteristicUuid = preferredWrite.uuid;
      }

      const preferredNotify = chars.find(
        (c) =>
          (c.uuid.toLowerCase() === SONA_BLE_CHAR_UUID || c.uuid.toLowerCase() === NORDIC_UART_TX_CHAR_UUID) &&
          c.properties.notify
      );
      if (preferredNotify && !notifyChar) {
        notifyChar = preferredNotify;
      }

      if (!writableChar) {
        const fallbackWrite = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
        if (fallbackWrite) {
          writableChar = fallbackWrite;
          serviceUuid = service.uuid;
          characteristicUuid = fallbackWrite.uuid;
        }
      }
      if (!notifyChar) {
        const fallbackNotify = chars.find((c) => c.properties.notify);
        if (fallbackNotify) {
          notifyChar = fallbackNotify;
        }
      }
    }
  } catch {
    // Some BLE devices hide primary services unless explicitly listed; connection remains active
  }

  return {
    device,
    name: device.name?.trim() || 'Dispositivo Bluetooth',
    id: device.id,
    writableChar,
    notifyChar,
    serviceUuid,
    characteristicUuid,
  };
}

export function disconnectBLEDevice(connected: ConnectedBLEDevice | null): void {
  if (!connected?.device?.gatt?.connected) return;
  try {
    connected.device.gatt.disconnect();
  } catch {
    // ignore disconnect errors
  }
}

export interface BLETransferProgress {
  sentBytes: number;
  totalBytes: number;
  percent: number;
  bytesPerSecond: number;
}

export interface BLEReceiveProgress {
  fileName: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
}

/**
 * Listens for incoming SONA_FILE transfers over a BLE notify characteristic
 * and reconstructs real MP3/MP4 File objects to add straight to the Library.
 */
export async function startBLEReceiver(
  connected: ConnectedBLEDevice,
  onProgress: (progress: BLEReceiveProgress | null) => void,
  onFileReceived: (file: File, deviceName: string) => void
): Promise<() => void> {
  const char = connected.notifyChar;
  if (!char || !char.startNotifications || !char.addEventListener) {
    return () => {};
  }

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const eofMarker = encoder.encode('\nSONA_EOF\n');

  let headerMeta: { name: string; format?: string; size?: number } | null = null;
  let chunks: Uint8Array[] = [];
  let receivedBytes = 0;
  let headerBuffer = '';

  const reset = () => {
    headerMeta = null;
    chunks = [];
    receivedBytes = 0;
    headerBuffer = '';
    onProgress(null);
  };

  const endsWithEOF = (tail: Uint8Array) => {
    if (tail.length < eofMarker.length) return false;
    const offset = tail.length - eofMarker.length;
    for (let i = 0; i < eofMarker.length; i++) {
      if (tail[offset + i] !== eofMarker[i]) return false;
    }
    return true;
  };

  const finalize = () => {
    if (!headerMeta) return;
    const combined = new Uint8Array(receivedBytes);
    let pos = 0;
    for (const c of chunks) {
      combined.set(c, pos);
      pos += c.length;
    }
    const cleanBytes = endsWithEOF(combined)
      ? combined.subarray(0, combined.length - eofMarker.length)
      : combined;

    const lower = headerMeta.name.toLowerCase();
    const mime = lower.endsWith('.mp4') ? 'video/mp4' : lower.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg';
    const file = new File([cleanBytes], headerMeta.name, { type: mime });
    onFileReceived(file, connected.name);
    reset();
  };

  const handleValueChanged = (event: Event) => {
    const target = event.target as unknown as BluetoothRemoteGATTCharacteristicLike;
    if (!target.value) return;
    const bytes = new Uint8Array(target.value.buffer, target.value.byteOffset, target.value.byteLength);

    if (!headerMeta) {
      headerBuffer += decoder.decode(bytes, { stream: true });
      const nlIdx = headerBuffer.indexOf('\n');
      if (nlIdx !== -1) {
        const line = headerBuffer.slice(0, nlIdx).trim();
        const remainder = headerBuffer.slice(nlIdx + 1);
        try {
          const parsed = JSON.parse(line) as { type?: string; name?: string; format?: string; size?: number };
          if (parsed.type === 'SONA_FILE' && parsed.name) {
            headerMeta = { name: parsed.name, format: parsed.format, size: parsed.size };
            headerBuffer = '';
            if (remainder.length > 0) {
              const remBytes = encoder.encode(remainder);
              chunks.push(remBytes);
              receivedBytes += remBytes.length;
            }
            onProgress({
              fileName: headerMeta.name,
              receivedBytes,
              totalBytes: headerMeta.size ?? 0,
              percent: headerMeta.size ? Math.min(99, Math.round((receivedBytes / headerMeta.size) * 100)) : 0,
            });
          } else {
            headerBuffer = '';
          }
        } catch {
          headerBuffer = '';
        }
      }
      return;
    }

    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    chunks.push(copy);
    receivedBytes += copy.length;

    const totalBytes = headerMeta.size ?? 0;
    onProgress({
      fileName: headerMeta.name,
      receivedBytes,
      totalBytes,
      percent: totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0,
    });

    // Check trailing buffer for EOF marker
    const checkWindow = new Uint8Array(Math.min(receivedBytes, eofMarker.length + 4));
    let remaining = checkWindow.length;
    for (let i = chunks.length - 1; i >= 0 && remaining > 0; i--) {
      const c = chunks[i];
      const take = Math.min(c.length, remaining);
      checkWindow.set(c.subarray(c.length - take), remaining - take);
      remaining -= take;
    }

    if (endsWithEOF(checkWindow) || (totalBytes > 0 && receivedBytes >= totalBytes)) {
      finalize();
    }
  };

  try {
    char.addEventListener('characteristicvaluechanged', handleValueChanged);
    await char.startNotifications();
  } catch {
    char.removeEventListener?.('characteristicvaluechanged', handleValueChanged);
    return () => {};
  }

  return () => {
    char.removeEventListener?.('characteristicvaluechanged', handleValueChanged);
    void char.stopNotifications?.().catch(() => {});
  };
}

/**
 * Streams a real audio/video Blob over a connected BLE writable GATT characteristic.
 * Protocol header: JSON line with file metadata, followed by raw binary chunks, ending with EOF marker.
 */
export async function sendFileOverBLE(
  connected: ConnectedBLEDevice,
  track: Track,
  blob: Blob,
  signal: AbortSignal,
  onProgress: (progress: BLETransferProgress) => void
): Promise<void> {
  if (!connected.device.gatt?.connected) {
    throw new Error('A ligação Bluetooth foi perdida. Volte a ligar o dispositivo.');
  }
  if (!connected.writableChar) {
    throw new Error(
      'Este dispositivo Bluetooth não expõe um canal GATT de escrita de ficheiros. Para enviar músicas completas para outro telemóvel, use "Partilhar por Bluetooth".'
    );
  }

  const char = connected.writableChar;
  const writeChunk = async (data: Uint8Array) => {
    const copy = new Uint8Array(data);
    if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) {
      await char.writeValueWithoutResponse(copy);
    } else if (char.writeValueWithResponse) {
      await char.writeValueWithResponse(copy);
    } else {
      await char.writeValue(copy);
    }
  };

  const encoder = new TextEncoder();
  const header = JSON.stringify({
    type: 'SONA_FILE',
    name: track.fileName,
    title: track.title,
    format: track.format,
    size: blob.size,
  });
  await writeChunk(encoder.encode(`${header}\n`));

  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 180; // safe BLE ATT payload size across Android/iOS/ESP32
  const totalBytes = bytes.length;
  const startTime = performance.now();

  let offset = 0;
  while (offset < totalBytes) {
    if (signal.aborted) {
      throw new DOMException('Transferência cancelada pelo utilizador.', 'AbortError');
    }

    const end = Math.min(offset + chunkSize, totalBytes);
    await writeChunk(bytes.subarray(offset, end));
    offset = end;

    const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
    onProgress({
      sentBytes: offset,
      totalBytes,
      percent: Math.min(100, Math.round((offset / totalBytes) * 100)),
      bytesPerSecond: Math.round(offset / elapsedSec),
    });

    if ((offset / chunkSize) % 4 === 0) {
      await new Promise((r) => window.setTimeout(r, 4));
    }
  }

  await writeChunk(encoder.encode('\nSONA_EOF\n'));
}

export async function shareTrackViaNativeBluetooth(track: Track, blob: Blob): Promise<'shared' | 'cancelled'> {
  if (!navigator.share) {
    throw new Error('A partilha nativa não está disponível neste navegador.');
  }

  const file = new File([blob], track.fileName, {
    type: track.mimeType || (track.format === 'MP3' ? 'audio/mpeg' : 'video/mp4'),
  });

  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    throw new Error('Este navegador não permite partilhar ficheiros de áudio/vídeo diretamente.');
  }

  try {
    await navigator.share({
      title: track.title,
      text: `${track.title} — ${track.artist}`,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    throw err;
  }
}

export function downloadTrackFile(track: Track, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = track.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
