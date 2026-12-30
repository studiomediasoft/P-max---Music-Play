import { useEffect, useRef } from 'react';

interface VisualizerCanvasProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  className?: string;
}

export function VisualizerCanvas({ analyser, isPlaying, className = '' }: VisualizerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const barCount = 36;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const smoothed = new Float32Array(barCount);

    const draw = (time: number) => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      if (analyser && freqData && isPlaying) {
        analyser.getByteFrequencyData(freqData);
      }

      const gap = 3;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let target = 0.08;
        if (isPlaying && !prefersReduced) {
          if (analyser && freqData && freqData.length > 0) {
            const idx = Math.floor((i / barCount) * Math.min(freqData.length * 0.65, 96));
            const raw = freqData[idx] / 255;
            target = Math.max(0.08, raw);
          } else {
            // Subtle breathing bar level when audio element cannot attach an analyser
            const wave = Math.sin(time * 0.004 + i * 0.45) * 0.22 + Math.cos(time * 0.0025 + i * 0.9) * 0.14 + 0.36;
            target = Math.max(0.1, Math.min(0.85, wave));
          }
        }

        smoothed[i] += (target - smoothed[i]) * (isPlaying ? 0.22 : 0.12);
        const barH = Math.max(3, smoothed[i] * (h - 6));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;

        ctx.fillStyle = isPlaying
          ? smoothed[i] > 0.55
            ? '#F26D3D'
            : 'rgba(244, 245, 247, 0.72)'
          : 'rgba(255, 255, 255, 0.18)';

        const radius = Math.min(barW / 2, barH / 2, 3);
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, radius);
        ctx.fill();
      }

      ctx.restore();

      if (isPlaying && !prefersReduced) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [analyser, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className={`block w-full ${className}`}
      aria-hidden="true"
    />
  );
}
