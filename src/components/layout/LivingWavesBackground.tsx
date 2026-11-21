import React, { useEffect, useRef } from "react";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  blendRgb,
  formatRgba,
  readDocumentThemePalette,
  type ThemeCanvasPalette,
} from "../../utils/themeCanvasPalette";

interface WaveConfig {
  yRatio: number;
  amplitude: number;
  frequency: number;
  speed: number;
  phase: number;
  colorMix: number; // 0 = primary, 1 = secondary
}

interface RidingParticle {
  waveIndex: number;
  progress: number; // 0..1 along x
  speed: number;
  radius: number;
  opacity: number; // 0.15..0.45
  yOffset: number;
}

const WAVE_RIBBONS: readonly WaveConfig[] = [
  { yRatio: 0.17, amplitude: 28, frequency: 0.0021, speed: 0.0055, phase: 0.3, colorMix: 0.0 },
  { yRatio: 0.34, amplitude: 36, frequency: 0.0017, speed: -0.0043, phase: 1.7, colorMix: 0.32 },
  { yRatio: 0.52, amplitude: 32, frequency: 0.0023, speed: 0.0052, phase: 3.1, colorMix: 0.55 },
  { yRatio: 0.70, amplitude: 38, frequency: 0.0016, speed: -0.0040, phase: 4.4, colorMix: 0.78 },
  { yRatio: 0.86, amplitude: 25, frequency: 0.0022, speed: 0.0046, phase: 5.5, colorMix: 1.0 },
];

// Soft decaying outer/mid/inner shadow-glow bands (60px, 32px, 14px) around a bright center-lit 2.75px core
const RIBBON_PASSES = [
  { lineWidth: 60, darkAlpha: 0.045, lightAlpha: 0.032, isCore: false },
  { lineWidth: 32, darkAlpha: 0.095, lightAlpha: 0.068, isCore: false },
  { lineWidth: 14, darkAlpha: 0.2, lightAlpha: 0.145, isCore: false },
  { lineWidth: 2.75, darkAlpha: 0.64, lightAlpha: 0.58, isCore: true },
] as const;

export function LivingWavesBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { particleSpeed, isReducedMotion } = useUserPreferences();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let time = 0;
    let lastAccentKey = "";
    let palette: ThemeCanvasPalette = readDocumentThemePalette();

    const pointer = {
      targetX: width * 0.5,
      targetY: height * 0.5,
      x: width * 0.5,
      y: height * 0.5,
      active: false,
      influence: 0,
    };

    const syncPalette = () => {
      palette = readDocumentThemePalette();
      if (palette.accentKey !== lastAccentKey) {
        lastAccentKey = palette.accentKey;
        canvas.dataset.accentRgb = palette.primaryRgb.join(" ");
        canvas.dataset.themeMode = palette.isDark ? "dark" : "light";
      }
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    syncPalette();

    // Deterministic riding particles distributed across the 5 sine waves (slower ~38% drift)
    const ridingParticles: RidingParticle[] = Array.from({ length: 28 }, (_, i) => ({
      waveIndex: i % WAVE_RIBBONS.length,
      progress: ((i * 37.3) % 100) / 100,
      speed: (0.00014 + (i % 5) * 0.000055) * (i % 2 === 0 ? 1 : -1),
      radius: 1.5 + (i % 3) * 0.65,
      opacity: 0.18 + ((i * 7) % 10) * 0.028,
      yOffset: ((i % 3) - 1) * 3.5,
    }));

    const computeWaveY = (wave: WaveConfig, x: number, t: number): number => {
      const baseY = height * wave.yRatio;
      const primarySine = Math.sin(x * wave.frequency + t * wave.speed + wave.phase);
      const harmonic = Math.cos(x * wave.frequency * 0.52 - t * wave.speed * 0.7 + wave.phase * 0.6);
      let y = baseY + (primarySine * 0.72 + harmonic * 0.28) * wave.amplitude;

      if (pointer.influence > 0.005) {
        const dx = x - pointer.x;
        const dy = baseY - pointer.y;
        const distSq = dx * dx + dy * dy;
        const radiusSq = 280 * 280;
        if (distSq < radiusSq) {
          const falloff = 1 - distSq / radiusSq;
          const push = (dy >= 0 ? 1 : -1) * falloff * falloff * 24 * pointer.influence;
          y += push;
        }
      }

      return y;
    };

    const drawFrame = (animate: boolean) => {
      syncPalette();
      const { primaryRgb, secondaryRgb, glowRgb, isDark } = palette;

      if (animate && particleSpeed > 0) {
        time += 1.0 * particleSpeed;
      }

      // Smoothly lerp pointer influence
      const targetInfluence = pointer.active ? 1 : 0;
      pointer.influence += (targetInfluence - pointer.influence) * 0.06;
      pointer.x += (pointer.targetX - pointer.x) * 0.07;
      pointer.y += (pointer.targetY - pointer.y) * 0.07;

      ctx.clearRect(0, 0, width, height);

      // Subtle ambient radial glows synced to active theme
      const glowScale = isDark ? 1 : 0.72;
      const drawAmbientGlow = (
        cx: number,
        cy: number,
        radius: number,
        rgb: [number, number, number],
        alpha: number
      ) => {
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        grad.addColorStop(0, formatRgba(rgb, alpha * glowScale));
        grad.addColorStop(0.55, formatRgba(rgb, alpha * 0.35 * glowScale));
        grad.addColorStop(1, formatRgba(rgb, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      };

      drawAmbientGlow(width * 0.16, height * 0.22, Math.max(width, height) * 0.42, glowRgb, 0.07);
      drawAmbientGlow(width * 0.84, height * 0.68, Math.max(width, height) * 0.44, secondaryRgb, 0.06);

      const step = Math.max(18, Math.floor(width / 72));
      const highlightTarget: [number, number, number] = isDark
        ? [255, 255, 255]
        : [248, 250, 252];

      // Draw 5 thick, center-lit sine-wave ribbons with decaying 60px -> 32px -> 14px glow bands
      for (let wIdx = 0; wIdx < WAVE_RIBBONS.length; wIdx++) {
        const wave = WAVE_RIBBONS[wIdx];
        const waveRgb = blendRgb(primaryRgb, secondaryRgb, wave.colorMix);
        const coreRgb = blendRgb(waveRgb, highlightTarget, isDark ? 0.36 : 0.14);

        ctx.beginPath();
        for (let x = -step; x <= width + step; x += step) {
          const y = computeWaveY(wave, x, time);
          if (x === -step) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }

        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        for (let pIdx = 0; pIdx < RIBBON_PASSES.length; pIdx++) {
          const pass = RIBBON_PASSES[pIdx];
          const alpha = isDark ? pass.darkAlpha : pass.lightAlpha;
          ctx.strokeStyle = formatRgba(pass.isCore ? coreRgb : waveRgb, alpha);
          ctx.lineWidth = pass.lineWidth;
          ctx.stroke();
        }
      }

      // Draw subtle riding particles moving cleanly along the sine waves
      for (let i = 0; i < ridingParticles.length; i++) {
        const pt = ridingParticles[i];
        if (animate && particleSpeed > 0) {
          pt.progress += pt.speed * particleSpeed;
          if (pt.progress > 1.02) pt.progress = -0.02;
          if (pt.progress < -0.02) pt.progress = 1.02;
        }

        const wave = WAVE_RIBBONS[pt.waveIndex];
        const px = pt.progress * width;
        const py = computeWaveY(wave, px, time) + pt.yOffset;
        const ptRgb = blendRgb(primaryRgb, secondaryRgb, wave.colorMix);
        const alpha = Math.min(0.45, Math.max(0.15, pt.opacity * (isDark ? 1 : 0.85)));

        // Faint halo
        ctx.fillStyle = formatRgba(ptRgb, alpha * 0.25);
        ctx.beginPath();
        ctx.arc(px, py, pt.radius * 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Crisp dot
        ctx.fillStyle = formatRgba(ptRgb, alpha);
        ctx.beginPath();
        ctx.arc(px, py, pt.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = true;
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const isStaticMode = isReducedMotion || prefersReduced || particleSpeed === 0;

    const observer = new MutationObserver(() => {
      if (isStaticMode) {
        drawFrame(false);
      } else {
        syncPalette();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class", "data-theme-accent", "data-theme-mode"],
    });

    const handleResize = () => {
      resize();
      if (isStaticMode) drawFrame(false);
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", handlePointerLeave);

    if (isStaticMode) {
      drawFrame(false);
    } else {
      const loop = () => {
        drawFrame(true);
        animId = window.requestAnimationFrame(loop);
      };
      animId = window.requestAnimationFrame(loop);
    }

    return () => {
      observer.disconnect();
      if (animId) window.cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", handlePointerLeave);
    };
  }, [particleSpeed, isReducedMotion]);

  return (
    <div
      data-testid="living-waves-underlay"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[var(--site-bg)] transition-colors duration-300"
    >
      <canvas
        ref={canvasRef}
        data-testid="living-waves-canvas"
        className="h-full w-full block"
      />
    </div>
  );
}
