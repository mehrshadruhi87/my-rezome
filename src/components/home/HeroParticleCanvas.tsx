import React, { useEffect, useRef } from "react";
import { useUserPreferences } from "../../context/UserPreferencesContext";

interface ParticleNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  useSecondary: boolean;
}

function parseRgbTriplet(raw: string, fallback: [number, number, number]): [number, number, number] {
  const cleaned = raw.trim().replace(/,/g, " ");
  const parts = cleaned
    .split(/\s+/)
    .map((n) => Number.parseInt(n, 10))
    .filter((n) => Number.isFinite(n));
  if (parts.length >= 3) {
    return [parts[0], parts[1], parts[2]];
  }
  return fallback;
}

export function HeroParticleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { prefs } = useUserPreferences();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId = 0;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let particles: ParticleNode[] = [];

    const mouse = {
      x: -9999,
      y: -9999,
      active: false,
    };

    const readThemeAccents = () => {
      const style = window.getComputedStyle(document.documentElement);
      const primary = parseRgbTriplet(
        style.getPropertyValue("--accent-rgb"),
        [59, 130, 246]
      );
      const secondary = parseRgbTriplet(
        style.getPropertyValue("--accent-secondary-rgb"),
        [56, 189, 248]
      );
      const isDark = document.documentElement.classList.contains("dark");
      return { primary, secondary, isDark };
    };

    const createParticles = (w: number, h: number) => {
      const area = Math.max(1, w * h);
      const targetCount = Math.min(64, Math.max(28, Math.floor(area / 22000)));
      const speedScale =
        prefs.motionSpeed === "off"
          ? 0
          : prefs.motionSpeed === "slow"
            ? 0.65
            : prefs.motionSpeed === "fast"
              ? 1.35
              : 1;

      const list: ParticleNode[] = [];
      for (let i = 0; i < targetCount; i += 1) {
        const angle = (Math.PI * 2 * i) / targetCount + (i % 5) * 0.43;
        const speed = (0.28 + (i % 4) * 0.11) * speedScale;
        list.push({
          x: ((i * 137.5) % Math.max(1, w - 40)) + 20,
          y: ((i * 293.7) % Math.max(1, h - 40)) + 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.8 + (i % 3) * 0.85,
          alpha: 0.45 + (i % 4) * 0.14,
          useSecondary: i % 2 === 1,
        });
      }
      particles = list;
    };

    const syncDimensions = () => {
      const parent = canvas.parentElement;
      const nextWidth = Math.max(
        320,
        Math.floor(canvas.clientWidth || parent?.clientWidth || window.innerWidth)
      );
      const nextHeight = Math.max(
        420,
        Math.floor(canvas.clientHeight || parent?.clientHeight || 680)
      );
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (nextWidth !== width || nextHeight !== height || canvas.width === 0 || canvas.height === 0) {
        width = nextWidth;
        height = nextHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        createParticles(width, height);
      }
    };

    syncDimensions();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        syncDimensions();
      });
      resizeObserver.observe(canvas);
      if (canvas.parentElement) {
        resizeObserver.observe(canvas.parentElement);
      }
    }

    const handleWindowResize = () => {
      syncDimensions();
    };

    const handlePointerMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        mouse.x = e.clientX - rect.left;
        mouse.y = e.clientY - rect.top;
        mouse.active = true;
      } else {
        mouse.active = false;
      }
    };

    const handlePointerLeave = () => {
      mouse.active = false;
    };

    window.addEventListener("resize", handleWindowResize, { passive: true });
    window.addEventListener("mousemove", handlePointerMove, { passive: true });
    window.addEventListener("mouseout", handlePointerLeave, { passive: true });

    const connectionDistance = 155;
    const mouseConnectionDistance = 195;

    const renderFrame = () => {
      if (width === 0 || height === 0) {
        syncDimensions();
      }

      ctx.clearRect(0, 0, width, height);
      const { primary, secondary, isDark } = readThemeAccents();
      const baseAlphaBoost = isDark ? 1 : 0.85;
      const isMotionDisabled = prefs.motionSpeed === "off";

      // Update positions & draw nodes
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];

        if (!isMotionDisabled) {
          p.x += p.vx;
          p.y += p.vy;

          if (p.x <= 8 || p.x >= width - 8) p.vx *= -1;
          if (p.y <= 8 || p.y >= height - 8) p.vy *= -1;

          // Subtle mouse attraction within radius
          if (mouse.active) {
            const dx = mouse.x - p.x;
            const dy = mouse.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 12 && dist < mouseConnectionDistance) {
              const pull = (1 - dist / mouseConnectionDistance) * 0.018;
              p.x += dx * pull;
              p.y += dy * pull;
            }
          }
        }

        const rgb = p.useSecondary ? secondary : primary;
        const nodeAlpha = Math.min(0.95, p.alpha * baseAlphaBoost);

        // Soft outer atomic halo
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(nodeAlpha * 0.22).toFixed(3)})`;
        ctx.fill();

        // Crisp glowing core
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${nodeAlpha.toFixed(3)})`;
        ctx.fill();
      }

      // Draw inter-particle constellation lines
      for (let i = 0; i < particles.length; i += 1) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j += 1) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);

          if (dist < connectionDistance) {
            const ratio = 1 - dist / connectionDistance;
            const lineAlpha = ratio * (isDark ? 0.34 : 0.26);
            const rgb = a.useSecondary ? secondary : primary;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Draw mouse-interactive constellation lines
        if (mouse.active) {
          const mdx = mouse.x - a.x;
          const mdy = mouse.y - a.y;
          const mDist = Math.hypot(mdx, mdy);
          if (mDist < mouseConnectionDistance) {
            const ratio = 1 - mDist / mouseConnectionDistance;
            const lineAlpha = ratio * (isDark ? 0.55 : 0.42);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(${secondary[0]}, ${secondary[1]}, ${secondary[2]}, ${lineAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        }
      }

      if (!isMotionDisabled) {
        animationFrameId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      window.removeEventListener("resize", handleWindowResize);
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("mouseout", handlePointerLeave);
    };
  }, [prefs.motionSpeed, prefs.accent, prefs.mode]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="hero-particle-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
    />
  );
}
