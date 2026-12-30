import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Link2, Pencil, QrCode, RotateCcw } from 'lucide-react';

interface QRCodeCardProps {
  defaultUrl: string;
  requiresPublishedUrl?: boolean;
  caption?: string;
}

const STORAGE_KEY = 'pmax_custom_install_url';

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function QRCodeCard({
  defaultUrl,
  requiresPublishedUrl = false,
  caption,
}: QRCodeCardProps) {
  const [customUrl, setCustomUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeUrl = customUrl || (requiresPublishedUrl ? '' : defaultUrl);

  useEffect(() => {
    if (!activeUrl) {
      setDataUrl(null);
      return;
    }

    let cancelled = false;
    QRCode.toDataURL(activeUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0B0C0E',
        light: '#FFFFFF',
      },
    })
      .then((generated) => {
        if (!cancelled) setDataUrl(generated);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeUrl]);

  const handleCopy = async () => {
    if (!activeUrl) return;
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const next = normalizeUrl(draft);
    if (!next) return;
    setCustomUrl(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    setDraft('');
    setEditing(false);
  };

  const handleReset = () => {
    setCustomUrl('');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setEditing(false);
  };

  // When running inside AI Studio preview and no published URL has been pasted yet,
  // avoid showing a broken 403/404 QR code and let the user paste the published link.
  if (!activeUrl) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/25 bg-[#0B0C0E] p-4">
        <div className="flex items-start gap-2.5 text-left">
          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F26D3D]" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#F4F5F7]">
              Publique primeiro a P-max para gerar o QR Code funcional
            </p>
            <p className="text-xs leading-relaxed text-[#949AA6]">
              Os links de pré-visualização bloqueiam o telemóvel (erro 403/404). Depois de publicar a app no AI Studio, cole aqui o endereço público gerado:
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveCustom} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="https://..."
            required
            className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-[#14161A] px-3 text-xs text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="min-h-[42px] shrink-0 rounded-xl bg-[#F26D3D] px-4 text-xs font-semibold text-[#0B0C0E] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            Gerar QR
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#0B0C0E] p-4">
      <div className="flex h-44 w-44 items-center justify-center overflow-hidden rounded-xl bg-white p-2">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Código QR para abrir ${activeUrl}`}
            className="h-full w-full object-contain"
          />
        ) : (
          <QrCode className="h-12 w-12 text-[#0B0C0E]/30" />
        )}
      </div>

      {caption && (
        <p className="text-center text-xs text-[#949AA6]">{caption}</p>
      )}

      {editing ? (
        <form onSubmit={handleSaveCustom} className="flex w-full flex-col gap-2">
          <input
            type="url"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="https://endereco-publico-da-app"
            autoFocus
            className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#14161A] px-3 text-xs text-[#F4F5F7] placeholder:text-[#717886] focus:border-[#F26D3D]/70 focus:outline-none"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="min-h-[36px] flex-1 rounded-lg bg-white/[0.06] text-xs font-medium text-[#C7CBD3] hover:bg-white/[0.12]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!draft.trim()}
              className="min-h-[36px] flex-1 rounded-lg bg-[#F26D3D] text-xs font-semibold text-[#0B0C0E] disabled:opacity-40"
            >
              Atualizar QR
            </button>
          </div>
        </form>
      ) : (
        <div className="flex w-full flex-col gap-2">
          <div className="flex w-full items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#14161A] p-1.5 pl-3">
            <span className="min-w-0 flex-1 truncate text-xs text-[#C7CBD3] font-mono-tabular">
              {activeUrl}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 text-xs font-medium text-[#F4F5F7] transition-colors hover:bg-white/[0.14]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#F26D3D]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiado' : 'Copiar link'}
            </button>
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setDraft(activeUrl);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#949AA6] hover:text-[#F4F5F7]"
            >
              <Pencil className="h-3 w-3" />
              Alterar link do QR
            </button>
            {customUrl && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#949AA6] hover:text-[#F4F5F7]"
              >
                <RotateCcw className="h-3 w-3" />
                Repor
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
