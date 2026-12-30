import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type UpdateCheckState = 'idle' | 'checking' | 'downloading' | 'updated' | 'available';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isElectronApp, setIsElectronApp] = useState(false);
  const [desktopVersion, setDesktopVersion] = useState<string>('');
  const [isInIframe, setIsInIframe] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateCheckState>('idle');
  const [desktopUpdateReady, setDesktopUpdateReady] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const hasDesktopBridge =
    typeof window !== 'undefined' && Boolean(window.pmaxDesktop?.isDesktopApp);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: !hasDesktopBridge,
    onRegisteredSW(_swUrl, registration) {
      if (hasDesktopBridge) return;
      if (registration) {
        registrationRef.current = registration;
        void registration.update().catch(() => {});
      }
    },
    onNeedRefresh() {
      if (!hasDesktopBridge) {
        setUpdateState('available');
      }
    },
  });

  const checkForUpdates = useCallback(async () => {
    setUpdateState('checking');

    if (window.pmaxDesktop?.isDesktopApp) {
      try {
        const res = await window.pmaxDesktop.checkForUpdates();
        if (res.status === 'available') {
          setDesktopUpdateReady(true);
          setUpdateState('available');
          return true;
        }
        if (res.status === 'downloading') {
          setUpdateState('downloading');
          return true;
        }
        setUpdateState(res.status === 'updated' ? 'updated' : 'idle');
        window.setTimeout(() => {
          setUpdateState((prev) => (prev === 'updated' ? 'idle' : prev));
        }, 2800);
        return false;
      } catch {
        setUpdateState('idle');
        return false;
      }
    }

    try {
      const reg =
        registrationRef.current ??
        ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined);

      if (reg) {
        registrationRef.current = reg;
        await reg.update();
        if (reg.waiting) {
          setNeedRefresh(true);
          setUpdateState('available');
          return true;
        }
      }
      setUpdateState(needRefresh ? 'available' : 'updated');
      window.setTimeout(() => {
        setUpdateState((prev) => (prev === 'updated' ? 'idle' : prev));
      }, 2800);
      return false;
    } catch {
      setUpdateState('idle');
      return false;
    }
  }, [needRefresh, setNeedRefresh]);

  const applyUpdate = useCallback(async () => {
    if (window.pmaxDesktop?.isDesktopApp) {
      try {
        await window.pmaxDesktop.installUpdate();
      } catch {
        // silent
      }
      return;
    }

    try {
      await updateServiceWorker(true);
    } catch {
      window.location.reload();
    }
  }, [updateServiceWorker]);

  useEffect(() => {
    const desktopBridge = window.pmaxDesktop;
    if (desktopBridge?.isDesktopApp) {
      setIsElectronApp(true);
      setIsInstalled(true);

      void desktopBridge
        .getInfo()
        .then((info) => {
          setDesktopVersion(info.version || '');
          if (info.updateDownloaded) {
            setDesktopUpdateReady(true);
            setUpdateState('available');
          }
        })
        .catch(() => {});

      const unsubscribe = desktopBridge.onUpdateStatus((event) => {
        if (event.status === 'available') {
          setDesktopUpdateReady(true);
          setUpdateState('available');
        } else if (event.status === 'updated') {
          setUpdateState('updated');
          window.setTimeout(() => {
            setUpdateState((prev) => (prev === 'updated' ? 'idle' : prev));
          }, 2800);
        } else {
          setUpdateState(event.status);
        }
      });

      return unsubscribe;
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void registrationRef.current?.update().catch(() => {});
      }
    };

    const handleOnline = () => {
      void registrationRef.current?.update().catch(() => {});
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Periodic background check so installed PC and Android apps detect new releases automatically
    const intervalId = window.setInterval(() => {
      void registrationRef.current?.update().catch(() => {});
    }, 5 * 60 * 1000);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isElectronApp,
    desktopVersion,
    isIOS,
    isAndroid,
    isInIframe,
    needRefresh: needRefresh || desktopUpdateReady,
    updateState,
    buildId: typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev',
    buildTime: typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : '',
    install,
    checkForUpdates,
    applyUpdate,
  };
}
