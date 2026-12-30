/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_BUILD_ID__: string;
declare const __APP_BUILD_TIME__: string;

interface PmaxDesktopUpdateEvent {
  status: 'idle' | 'checking' | 'downloading' | 'updated' | 'available';
  version?: string;
}

interface PmaxDesktopBridge {
  isDesktopApp: boolean;
  platform: string;
  getInfo: () => Promise<{
    version: string;
    buildId: string;
    buildTime: string;
    platform: string;
    updateState: PmaxDesktopUpdateEvent['status'];
    updateDownloaded: boolean;
    isPackaged: boolean;
  }>;
  checkForUpdates: () => Promise<{
    status: PmaxDesktopUpdateEvent['status'];
    available: boolean;
    version?: string;
  }>;
  installUpdate: () => Promise<boolean>;
  onUpdateStatus: (callback: (data: PmaxDesktopUpdateEvent) => void) => () => void;
}

interface Window {
  pmaxDesktop?: PmaxDesktopBridge;
}
