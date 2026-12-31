import { useCallback, useEffect, useState } from 'react';
import {
  Apple,
  Download,
  ExternalLink,
  Laptop,
  Monitor,
  RefreshCw,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatFileSize } from '../lib/mediaUtils';
import { QRCodeCard } from './QRCodeCard';

interface PWAInstallButtonProps {
  variant?: 'desktop' | 'mobile';
}

interface InstallerAsset {
  fileName: string;
  url: string;
  size: number;
  isExternal?: boolean;
}

interface DownloadsManifest {
  version: string;
  buildId: string;
  buildTime: string;
  githubRepo?: string;
  installers: {
    windows: InstallerAsset | null;
    mac: InstallerAsset | null;
    linux: InstallerAsset | null;
  };
}

interface GitHubReleaseState {
  tagName: string;
  releaseUrl: string;
  windowsSetup: InstallerAsset | null;
  windowsPortable: InstallerAsset | null;
  macDmg: InstallerAsset | null;
  linuxAppImage: InstallerAsset | null;
}

type GuideTab = 'pc' | 'mobile';
type DesktopOS = 'windows' | 'mac' | 'linux';

const GITHUB_REPO_KEY = 'pmax_github_sync_repo';

function normalizeRepo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/|$)/i);
  if (urlMatch) return `${urlMatch[1]}/${urlMatch[2]}`;
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) return `${shortMatch[1]}/${shortMatch[2].replace(/\.git$/i, '')}`;
  return '';
}

function isSafeHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function loadSavedRepo(): string {
  try {
    return normalizeRepo(localStorage.getItem(GITHUB_REPO_KEY) ?? '');
  } catch {
    return '';
  }
}

export function PWAInstallButton({ variant = 'mobile' }: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isElectronApp,
    desktopVersion,
    isIOS,
    isAndroid,
    needRefresh,
    updateState,
    buildId,
    buildTime,
    install,
    checkForUpdates,
    applyUpdate,
  } = usePWAInstall();

  const [showGuide, setShowGuide] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab>(variant === 'desktop' ? 'pc' : 'mobile');
  const [manifest, setManifest] = useState<DownloadsManifest | null>(null);
  const [savedRepo, setSavedRepo] = useState<string>(() => loadSavedRepo());
  const [repoDraft, setRepoDraft] = useState<string>(() => loadSavedRepo());
  const [editingRepo, setEditingRepo] = useState(false);
  const [ghRelease, setGhRelease] = useState<GitHubReleaseState | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [downloadingOS, setDownloadingOS] = useState<DesktopOS | null>(null);

  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isPreviewHost = rawOrigin.includes('://ais-dev-') || rawOrigin.includes('://ais-pre-');
  const publicInstallUrl = isPreviewHost || isElectronApp ? '' : rawOrigin;

  const activeRepo = savedRepo || normalizeRepo(manifest?.githubRepo ?? '');

  const formattedBuildDate = (() => {
    if (!buildTime) return '';
    try {
      return new Date(buildTime).toLocaleString('pt-PT', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  })();

  const syncFromGitHub = useCallback(async (repo: string) => {
    const clean = normalizeRepo(repo);
    if (!clean) {
      setGhRelease(null);
      return;
    }

    setLoading(true);
    setSyncError(null);
    try {
      const res = await fetch(`https://api.github.com/repos/${clean}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (res.status === 404) {
        setGhRelease(null);
        setSyncError(
          'Ainda não há executáveis públicos neste repositório. Verifique no GitHub: (1) se o repositório é público, (2) se o workflow em "Actions" já concluiu com sucesso, e (3) se existe uma Release em "Releases".'
        );
        return;
      }
      if (!res.ok) {
        setGhRelease(null);
        setSyncError('Não foi possível sincronizar com o GitHub agora.');
        return;
      }

      const data = (await res.json()) as {
        tag_name?: string;
        html_url?: string;
        assets?: Array<{
          name?: string;
          browser_download_url?: string;
          size?: number;
        }>;
      };

      const assets = (data.assets ?? [])
        .filter(
          (a): a is { name: string; browser_download_url: string; size: number } =>
            typeof a.name === 'string' &&
            typeof a.browser_download_url === 'string' &&
            isSafeHttpsUrl(a.browser_download_url) &&
            typeof a.size === 'number'
        )
        .map((a) => ({
          fileName: a.name,
          url: a.browser_download_url,
          size: a.size,
          isExternal: true,
        }));

      const windowsSetup =
        assets.find((a) => /\.exe$/i.test(a.fileName) && /setup|installer/i.test(a.fileName)) ??
        assets.find((a) => /\.exe$/i.test(a.fileName) && !/portable/i.test(a.fileName)) ??
        null;
      const windowsPortable =
        assets.find((a) => /\.exe$/i.test(a.fileName) && /portable/i.test(a.fileName)) ?? null;
      const macDmg = assets.find((a) => /\.dmg$/i.test(a.fileName)) ?? null;
      const linuxAppImage = assets.find((a) => /\.AppImage$/i.test(a.fileName)) ?? null;

      setGhRelease({
        tagName: data.tag_name || '',
        releaseUrl:
          data.html_url && isSafeHttpsUrl(data.html_url)
            ? data.html_url
            : `https://github.com/${clean}/releases/latest`,
        windowsSetup,
        windowsPortable,
        macDmg,
        linuxAppImage,
      });
    } catch {
      setGhRelease(null);
      setSyncError('Erro de ligação ao sincronizar com o GitHub.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!showGuide || guideTab !== 'pc') return;
    let cancelled = false;
    setLoading(true);
    setSyncError(null);

    fetch(`/downloads/manifest.json?v=${encodeURIComponent(buildId)}`, { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<DownloadsManifest>) : null))
      .then((data) => {
        if (cancelled) return;
        setManifest(data);
        const repoToUse = savedRepo || normalizeRepo(data?.githubRepo ?? '');
        if (repoToUse) {
          void syncFromGitHub(repoToUse);
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (savedRepo) {
          void syncFromGitHub(savedRepo);
        } else {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showGuide, guideTab, buildId, savedRepo, syncFromGitHub]);

  const isDesktopVariant = variant === 'desktop';

  if (needRefresh) {
    return (
      <button
        type="button"
        onClick={() => void applyUpdate()}
        className={`inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#F26D3D] px-3.5 text-xs font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26D3D] ${
          isDesktopVariant ? 'w-full' : ''
        }`}
      >
        <RefreshCw className="h-3.5 w-3.5 shrink-0" />
        Atualizar P-max
      </button>
    );
  }

  if (isInstalled && !isDesktopVariant) return null;

  const handleSaveRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRepo(repoDraft);
    if (!clean) {
      setSyncError('Use o formato utilizador/repositorio ou o link do repositório GitHub.');
      return;
    }
    try {
      localStorage.setItem(GITHUB_REPO_KEY, clean);
    } catch {
      // ignore storage errors
    }
    setSavedRepo(clean);
    setRepoDraft(clean);
    setEditingRepo(false);
    setSyncError(null);
  };

  const handleRemoveRepo = () => {
    try {
      localStorage.removeItem(GITHUB_REPO_KEY);
    } catch {
      // ignore storage errors
    }
    setSavedRepo('');
    setRepoDraft('');
    setGhRelease(null);
    setSyncError(null);
    setEditingRepo(false);
  };

  const handleDownloadLocal = async (os: DesktopOS, asset: InstallerAsset) => {
    setSyncError(null);
    setDownloadingOS(os);
    try {
      const separator = asset.url.includes('?') ? '&' : '?';
      const res = await fetch(`${asset.url}${separator}v=${encodeURIComponent(buildId)}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error(`Não foi possível transferir (${res.status}).`);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw new Error('Ficheiro executável não disponível neste servidor.');
      }
      const buf = await res.arrayBuffer();
      const blob = new Blob([buf], { type: 'application/octet-stream' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = asset.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Erro ao transferir o ficheiro.');
    } finally {
      setDownloadingOS(null);
    }
  };

  const handleClick = () => {
    if (!isDesktopVariant && isInstallable) {
      void install();
      return;
    }
    setSyncError(null);
    setEditingRepo(false);
    setRepoDraft(activeRepo);
    setGuideTab(isDesktopVariant ? 'pc' : 'mobile');
    setShowGuide(true);
  };

  const buttonLabel = isDesktopVariant
    ? 'Instalar no PC'
    : isInstallable
    ? 'Instalar no telemóvel'
    : isIOS
    ? 'Instalar'
    : 'Instalar Android';

  const platforms: Array<{
    id: DesktopOS;
    name: string;
    subtitle: string;
    ext: string;
    icon: React.ReactNode;
    asset: InstallerAsset | null;
    extraAsset?: InstallerAsset | null;
  }> = [
    {
      id: 'windows',
      name: 'Windows',
      subtitle: 'Instalador de 1 clique (64-bit)',
      ext: '.exe',
      icon: <Laptop className="h-5 w-5" />,
      asset: manifest?.installers?.windows ?? ghRelease?.windowsSetup ?? null,
      extraAsset: ghRelease?.windowsPortable ?? null,
    },
    {
      id: 'mac',
      name: 'macOS',
      subtitle: 'Imagem de disco para Mac',
      ext: '.dmg',
      icon: <Apple className="h-5 w-5" />,
      asset: manifest?.installers?.mac ?? ghRelease?.macDmg ?? null,
    },
    {
      id: 'linux',
      name: 'Linux',
      subtitle: 'Aplicação portátil executável',
      ext: '.AppImage',
      icon: <Terminal className="h-5 w-5" />,
      asset: manifest?.installers?.linux ?? ghRelease?.linuxAppImage ?? null,
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F26D3D] ${
          isDesktopVariant ? 'w-full' : ''
        } ${
          isInstallable
            ? 'bg-[#F26D3D] font-semibold text-[#0B0C0E] hover:opacity-90'
            : 'border border-white/12 bg-white/[0.06] text-[#F4F5F7] hover:bg-white/[0.12]'
        }`}
      >
        {isDesktopVariant ? (
          <Monitor className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Download className="h-3.5 w-3.5 shrink-0" />
        )}
        {buttonLabel}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Instalar o P-max - Music Play"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#14161A] p-6 pb-safe shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B0C0E] p-1">
                  <img
                    src={`/pwa-192x192.png?v=${buildId}`}
                    alt="P-max"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#F4F5F7]">
                    {guideTab === 'pc'
                      ? 'Instalar no PC'
                      : isIOS
                      ? 'Instalar no iPhone ou iPad'
                      : 'Instalar no Android'}
                  </h3>
                  <p className="text-xs text-[#949AA6] font-mono-tabular">
                    {ghRelease?.tagName
                      ? `GitHub ${ghRelease.tagName}`
                      : manifest?.version
                      ? `Versão ${manifest.version}`
                      : desktopVersion
                      ? `Versão ${desktopVersion}`
                      : formattedBuildDate
                      ? `Atualizado a ${formattedBuildDate}`
                      : 'Atualização automática ativa'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#949AA6] hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Platform Switcher */}
            <div
              className="mt-4 grid grid-cols-2 rounded-xl bg-[#0B0C0E] p-1"
              role="tablist"
              aria-label="Plataforma de instalação"
            >
              <button
                type="button"
                role="tab"
                aria-selected={guideTab === 'pc'}
                onClick={() => setGuideTab('pc')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors ${
                  guideTab === 'pc'
                    ? 'bg-[#23262E] text-[#F4F5F7]'
                    : 'text-[#949AA6] hover:text-[#F4F5F7]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                PC / Desktop
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={guideTab === 'mobile'}
                onClick={() => setGuideTab('mobile')}
                className={`inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors ${
                  guideTab === 'mobile'
                    ? 'bg-[#23262E] text-[#F4F5F7]'
                    : 'text-[#949AA6] hover:text-[#F4F5F7]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Telemóvel
              </button>
            </div>

            {guideTab === 'pc' ? (
              <div className="mt-4 space-y-3">
                {/* GitHub Sync Status Header */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B0C0E] px-3.5 py-2.5 text-xs">
                  <span className="truncate text-[#C7CBD3]">
                    {activeRepo ? (
                      <>
                        GitHub: <strong className="font-mono text-[#F4F5F7]">{activeRepo}</strong>
                      </>
                    ) : (
                      'Sincronização GitHub por configurar'
                    )}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRepoDraft(activeRepo);
                        setSyncError(null);
                        setEditingRepo((v) => !v);
                      }}
                      className="font-medium text-[#F26D3D] hover:underline"
                    >
                      {editingRepo ? 'Cancelar' : activeRepo ? 'Alterar' : 'Configurar'}
                    </button>
                    {activeRepo && !editingRepo && (
                      <button
                        type="button"
                        onClick={() => void syncFromGitHub(activeRepo)}
                        disabled={loading}
                        aria-label="Sincronizar novamente"
                        className="text-[#949AA6] hover:text-white disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                      </button>
                    )}
                  </div>
                </div>

                {editingRepo && (
                  <form
                    onSubmit={handleSaveRepo}
                    className="space-y-2.5 rounded-2xl border border-[#F26D3D]/30 bg-[#0B0C0E] p-3.5"
                  >
                    <label
                      htmlFor="pmax-gh-sync-input"
                      className="block text-[11px] font-medium text-[#C7CBD3]"
                    >
                      Repositório GitHub sincronizado
                    </label>
                    <input
                      id="pmax-gh-sync-input"
                      type="text"
                      value={repoDraft}
                      onChange={(e) => {
                        setRepoDraft(e.target.value);
                        setSyncError(null);
                      }}
                      placeholder="utilizador/p-max-music-play"
                      className="min-h-[38px] w-full rounded-xl border border-white/12 bg-[#14161A] px-3 text-xs text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/60 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="min-h-[38px] flex-1 rounded-xl bg-[#F26D3D] px-4 text-xs font-semibold text-[#0B0C0E] hover:opacity-90"
                      >
                        Guardar
                      </button>
                      {savedRepo && (
                        <button
                          type="button"
                          onClick={handleRemoveRepo}
                          className="min-h-[38px] rounded-xl border border-white/12 px-3 text-xs text-[#C7CBD3] hover:bg-white/[0.06]"
                        >
                          Limpar
                        </button>
                      )}
                    </div>
                  </form>
                )}

                {loading ? (
                  <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0B0C0E] py-8 text-xs text-[#949AA6]">
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    A sincronizar executáveis com o GitHub...
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {platforms.map((platform) => {
                      const isBusy = downloadingOS === platform.id;
                      const asset = platform.asset;
                      const available = asset !== null;
                      return (
                        <div
                          key={platform.id}
                          className="rounded-2xl border border-white/[0.08] bg-[#0B0C0E] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <div
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                  available
                                    ? 'bg-[#F26D3D]/15 text-[#F26D3D]'
                                    : 'bg-white/[0.05] text-[#717886]'
                                }`}
                              >
                                {platform.icon}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#F4F5F7]">
                                  {platform.name}{' '}
                                  <span className="font-mono text-[11px] font-normal text-[#949AA6]">
                                    ({platform.ext})
                                  </span>
                                </p>
                                <p className="truncate text-[11px] text-[#949AA6]">
                                  {available && asset && asset.size > 0
                                    ? `${platform.subtitle} · ${formatFileSize(asset.size)}`
                                    : platform.subtitle}
                                </p>
                              </div>
                            </div>

                            {available && asset && asset.isExternal ? (
                              <a
                                href={asset.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#F26D3D] px-3.5 text-xs font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Baixar
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={!available || downloadingOS !== null}
                                onClick={() => {
                                  if (asset) void handleDownloadLocal(platform.id, asset);
                                }}
                                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                                  available
                                    ? 'bg-[#F26D3D] text-[#0B0C0E] hover:opacity-90 disabled:opacity-60'
                                    : 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-[#717886]'
                                }`}
                              >
                                {isBusy ? (
                                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                {available ? (isBusy ? 'A baixar...' : 'Baixar') : 'Aguardar'}
                              </button>
                            )}
                          </div>

                          {platform.extraAsset && (
                            <a
                              href={platform.extraAsset.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2.5 flex min-h-[34px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[11px] font-medium text-[#C7CBD3] hover:bg-white/[0.09]"
                            >
                              <span>Versão portátil (.exe)</span>
                              <span className="font-mono-tabular text-[#949AA6]">
                                {formatFileSize(platform.extraAsset.size)}
                              </span>
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {ghRelease?.releaseUrl && (
                  <a
                    href={ghRelease.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-1.5 text-[11px] text-[#949AA6] hover:text-white"
                  >
                    Ver versões no GitHub
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}

                {syncError && (
                  <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {syncError}
                  </p>
                )}

                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-4 text-xs font-medium text-[#F4F5F7] hover:bg-white/[0.12]"
                  >
                    <Monitor className="h-4 w-4 shrink-0" />
                    Instalar já neste PC (Chrome / Edge)
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mt-4">
                  <QRCodeCard
                    defaultUrl={publicInstallUrl}
                    requiresPublishedUrl={isPreviewHost || isElectronApp}
                    caption={
                      isIOS
                        ? 'Aponte a câmara do iPhone para abrir no Safari'
                        : 'Aponte a câmara do telemóvel Android para abrir e instalar'
                    }
                  />
                </div>

                {isIOS ? (
                  <ol className="mt-4 space-y-2.5 text-sm text-[#C7CBD3]">
                    <li>1. Abra o link da app no <strong className="text-white">Safari</strong>.</li>
                    <li>2. Toque em <strong className="text-white">Partilhar</strong> na barra inferior.</li>
                    <li>3. Escolha <strong className="text-white">Adicionar ao ecrã principal</strong> e confirme em <strong className="text-white">Adicionar</strong>.</li>
                  </ol>
                ) : (
                  <div className="mt-4 space-y-3">
                    <ol className="space-y-2 text-sm text-[#C7CBD3]">
                      <li>
                        1. Leia o QR Code acima ou abra o link no <strong className="text-white">Google Chrome</strong>.
                      </li>
                      <li>
                        2. Toque no menu <strong className="text-white">⋮</strong> e escolha <strong className="text-white">Instalar aplicação</strong>.
                      </li>
                      <li>
                        3. Confirme em <strong className="text-white">Instalar</strong> — novas alterações atualizam automaticamente.
                      </li>
                    </ol>

                    {!isAndroid && (
                      <p className="text-xs text-[#949AA6]">
                        No Android, também inclui atalhos rápidos ao premir o ícone (Biblioteca, Playlists e Bluetooth).
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Manual update check */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0C0E] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-xs text-[#C7CBD3]">
                {guideTab === 'pc' ? (
                  <Monitor className="h-3.5 w-3.5 shrink-0 text-[#949AA6]" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#949AA6]" />
                )}
                <span className="truncate">
                  {updateState === 'checking'
                    ? 'A verificar nova versão...'
                    : updateState === 'downloading'
                    ? 'A transferir atualização...'
                    : updateState === 'updated'
                    ? 'Já está na versão mais recente'
                    : updateState === 'available'
                    ? 'Nova versão pronta a instalar'
                    : 'Atualização automática ativa'}
                </span>
              </div>
              <button
                type="button"
                disabled={updateState === 'checking' || updateState === 'downloading'}
                onClick={() => void checkForUpdates()}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 text-xs font-medium text-[#F4F5F7] hover:bg-white/[0.14] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    updateState === 'checking' || updateState === 'downloading' ? 'animate-spin' : ''
                  }`}
                />
                Verificar
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 min-h-[46px] w-full rounded-xl bg-white/[0.08] px-4 text-sm font-medium text-[#F4F5F7] transition-colors hover:bg-white/[0.14]"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
