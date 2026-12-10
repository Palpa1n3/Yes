import { cancelFrame, nextFrame } from '@renderer/lib/frame';
import '@shared/space-backdrops.css';
import '@shared/flat-backdrops.css';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { paintSpace } from '@renderer/components/core/spaceArt';
import { startBgMotion } from '@renderer/components/core/bgMotion';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@renderer/hooks/useReducedMotion';

const PARTICLES = 48;
const FRAME_MS = 1000 / 20; // slow drift reads fine at 20fps; keeps idle CPU low

/** Grid + vignette (CSS) and a sparse drifting particle field (canvas). Paused when hidden. */
export function Background({
  scanlines,
  particles = true,
}: {
  scanlines: boolean;
  particles?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reduced || !particles) {
      ctx?.clearRect(0, 0, canvas?.width ?? 0, canvas?.height ?? 0);
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const resize = (): void => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    resize();
    window.addEventListener('resize', resize);

    const ps = Array.from({ length: PARTICLES }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00012,
      vy: -0.00004 - Math.random() * 0.0001,
      r: 0.5 + Math.random() * 1.2,
      a: 0.15 + Math.random() * 0.35,
    }));

    let accent = '63 208 255';
    let raf = 0;
    let last = 0;
    let frame = 0;
    const draw = (t: number): void => {
      raf = nextFrame(draw);
      if (t - last < FRAME_MS - 12) return;
      last = t;
      if (frame++ % 60 === 0) {
        accent =
          getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || accent;
      }
      const { width: W, height: H } = canvas;
      ctx.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.x = (p.x + p.vx + 1) % 1;
        p.y = (p.y + p.vy + 1) % 1;
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, p.r * dpr, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${accent} / ${p.a})`;
        ctx.fill();
      }
    };
    const start = (): void => {
      cancelFrame(raf);
      if (!document.hidden) raf = nextFrame(draw);
    };
    document.addEventListener('visibilitychange', start);
    start();
    return () => {
      cancelFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', start);
    };
  }, [reduced, particles]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(rgb(var(--accent) / 0.045) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--accent) / 0.045) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          backgroundPosition: 'center center',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 55% at 50% 45%, rgb(var(--accent) / 0.07), transparent 70%), radial-gradient(ellipse at center, transparent 50%, rgb(var(--bg-void) / 0.85) 100%)',
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {scanlines && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgb(255 255 255 / 0.03) 0 1px, transparent 1px 3px)',
          }}
        />
      )}
    </div>
  );
}

/** The chosen space background (Settings › Appearance › Space background). */
export function SpaceBackdropLayer() {
  const backdrop = useSettingsStore((s) => s.settings.backdrop);
  const ui = useSettingsStore((s) => s.settings.uiStyle);
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const motionRef = useRef<HTMLCanvasElement>(null);
  const level = reduced || ui.motion === 'off' ? 'off' : ui.bgMotion;
  useEffect(() => {
    const c = motionRef.current;
    if (!c || backdrop === 'none') return;
    return startBgMotion(c, backdrop, {
      level,
      shooting: ui.shooting,
      parallax: ui.parallax,
      accent: () =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--accent')
          .trim()
          .split(/\s+/)
          .join(',') || '63,208,255',
    });
  }, [backdrop, level, ui.shooting, ui.parallax]);
  useEffect(() => {
    const el = ref.current;
    if (!el || backdrop === 'none') return;
    paintSpace(el, backdrop);
    let t: ReturnType<typeof setTimeout> | undefined;
    const onResize = (): void => {
      clearTimeout(t);
      t = setTimeout(() => paintSpace(el, backdrop), 400);
    };
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
    };
  }, [backdrop]);
  if (backdrop === 'none') return null;
  return (
    <>
      <div ref={ref} className="space-bd" data-bg={backdrop} aria-hidden="true" />
      {level !== 'off' && <canvas ref={motionRef} className="space-bd-motion" aria-hidden="true" />}
    </>
  );
}

/** A small preview of a space background (Settings › Appearance). */
export function SpaceTileArt({ id }: { id: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) paintSpace(ref.current, id, 260);
  }, [id]);
  return <span ref={ref} className="bg-art" data-bg={id} aria-hidden />;
}
