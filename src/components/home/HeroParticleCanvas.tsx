import React, { useEffect, useRef } from "react";
import { useUserPreferences } from "../../context/UserPreferencesContext";
import {
  blendRgb,
  formatRgba,
  readDocumentThemePalette,
  type RgbTuple,
} from "../../utils/themeCanvasPalette";

interface AtomicNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseSpeed: number;
  radius: number;
  coreAlpha: number;
  colorMix: number;
  capturedDuration: number;
  maxCaptureDuration: number;
  releaseCooldown: number;
}

const DESKTOP_PARTICLE_COUNT = 44;
const MOBILE_PARTICLE_COUNT = 22;
const OUTER_BOUNDARY_MARGIN = 40;
const NODE_CONNECTION_DISTANCE = 135;
const CURSOR_ATTRACTION_RADIUS = 190;
const CURSOR_TIP_CAPTURE_RADIUS = 14;
const RELEASE_COOLDOWN_SECONDS = 3.5;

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
    let nodes: AtomicNode[] = [];
    let lastTimestamp = performance.now();

    const mouse = {
      x: -9999,
      y: -9999,
      inside: false,
    };

    const getSpeedMultiplier = () => {
      if (prefs.motionSpeed === "off") return 0;
      if (prefs.motionSpeed === "slow") return 0.68;
      if (prefs.motionSpeed === "fast") return 1.32;
      return 1;
    };

    /**
     * Spawns or recycles a particle from one of the 4 corners of the Hero canvas
     * with a staggered inward trajectory toward the interior so particles disperse smoothly.
     */
    const createCornerParticle = (
      index: number,
      totalCount: number,
      w: number,
      h: number,
      isInitialSpawn: boolean
    ): AtomicNode => {
      const cornerIndex = index % 4;
      const tier = Math.floor(index / 4);
      const totalTiers = Math.max(1, Math.ceil(totalCount / 4));
      const speedMult = getSpeedMultiplier();

      const cornerX = cornerIndex === 0 || cornerIndex === 2 ? 0 : w;
      const cornerY = cornerIndex === 0 || cornerIndex === 1 ? 0 : h;

      // Target an interior waypoint across the canvas so trajectories fan out cleanly without clumping
      const spreadX = 0.18 + ((index * 37 + 11) % 64) / 100;
      const spreadY = 0.18 + ((index * 53 + 23) % 64) / 100;
      const targetX = w * spreadX;
      const targetY = h * spreadY;

      const dirX = targetX - cornerX;
      const dirY = targetY - cornerY;
      const dirLen = Math.max(1, Math.hypot(dirX, dirY));
      const normX = dirX / dirLen;
      const normY = dirY / dirLen;

      // Calm, steady drift speed (0.45 to 0.85 px per 16ms frame)
      const baseSpeed = 0.48 + ((index * 19) % 20) * 0.019;
      const effectiveSpeed = baseSpeed * speedMult;

      // On initial page load, stagger particles from the 4 corners inward along their ray
      // so they are emerging from the 4 corners and dispersing across the Hero cleanly
      const staggerFraction = isInitialSpawn
        ? 0.04 + (tier / totalTiers) * 0.58 + ((index % 4) * 0.03)
        : 0.01 + (Math.random() * 0.04);

      const startDistance = dirLen * staggerFraction;
      const lateralOffset = ((index % 2 === 0 ? 1 : -1) * (8 + (tier % 4) * 11));
      const perpX = -normY;
      const perpY = normX;

      const x = cornerX + normX * startDistance + perpX * lateralOffset;
      const y = cornerY + normY * startDistance + perpY * lateralOffset;

      // Randomized capture duration between 1.6s and 2.4s
      const maxCaptureDuration = 1.6 + ((index * 29) % 81) * 0.01;

      return {
        x,
        y,
        vx: normX * effectiveSpeed,
        vy: normY * effectiveSpeed,
        baseSpeed,
        radius: 1.5 + ((index * 17) % 14) * 0.1,
        coreAlpha: 0.68 + ((index * 13) % 24) * 0.01,
        colorMix: (index % 5) / 4,
        capturedDuration: 0,
        maxCaptureDuration,
        releaseCooldown: 0,
      };
    };

    const spawnAllFromCorners = (w: number, h: number) => {
      const isMobile = w < 768;
      const count = isMobile ? MOBILE_PARTICLE_COUNT : DESKTOP_PARTICLE_COUNT;
      const list: AtomicNode[] = [];
      for (let i = 0; i < count; i += 1) {
        list.push(createCornerParticle(i, count, w, h, true));
      }
      nodes = list;
    };

    const respawnNodeFromCorner = (node: AtomicNode, index: number) => {
      const cornerSeed = index + Math.floor(performance.now() / 120);
      const fresh = createCornerParticle(
        cornerSeed,
        nodes.length || DESKTOP_PARTICLE_COUNT,
        width,
        height,
        false
      );
      node.x = fresh.x;
      node.y = fresh.y;
      node.vx = fresh.vx;
      node.vy = fresh.vy;
      node.baseSpeed = fresh.baseSpeed;
      node.capturedDuration = 0;
      node.maxCaptureDuration = 1.6 + Math.random() * 0.8;
      node.releaseCooldown = 0;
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
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

      if (
        nextWidth !== width ||
        nextHeight !== height ||
        nextDpr !== dpr ||
        canvas.width === 0 ||
        canvas.height === 0
      ) {
        const prevIsMobile = width > 0 && width < 768;
        const nextIsMobile = nextWidth < 768;
        const wasEmpty = nodes.length === 0;

        width = nextWidth;
        height = nextHeight;
        dpr = nextDpr;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (wasEmpty || prevIsMobile !== nextIsMobile) {
          spawnAllFromCorners(width, height);
        }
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

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x >= 0 && x <= rect.width && y >= 0 && y <= rect.height) {
        mouse.x = x;
        mouse.y = y;
        mouse.inside = true;
      } else {
        mouse.inside = false;
      }
    };

    const handleMouseLeave = () => {
      mouse.inside = false;
    };

    window.addEventListener("resize", handleWindowResize, { passive: true });
    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("mouseout", handleMouseLeave, { passive: true });

    const brightenRgb = (rgb: RgbTuple, amount: number): RgbTuple => [
      Math.min(255, Math.round(rgb[0] + (255 - rgb[0]) * amount)),
      Math.min(255, Math.round(rgb[1] + (255 - rgb[1]) * amount)),
      Math.min(255, Math.round(rgb[2] + (255 - rgb[2]) * amount)),
    ];

    const renderFrame = (now: number) => {
      if (width === 0 || height === 0) {
        syncDimensions();
      }

      const dtSeconds = Math.min(0.05, Math.max(0.004, (now - lastTimestamp) / 1000));
      const frameScale = dtSeconds * 60;
      lastTimestamp = now;

      ctx.clearRect(0, 0, width, height);

      const palette = readDocumentThemePalette();
      const isMotionOff = prefs.motionSpeed === "off";
      const speedMult = getSpeedMultiplier();

      let connectedToCursorCount = 0;

      // 1. Update particle positions: 4-corner outward drift, magnetic cursor-tip convergence, timed auto-release & corner respawn
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];

        if (!isMotionOff) {
          if (node.releaseCooldown > 0) {
            node.releaseCooldown = Math.max(0, node.releaseCooldown - dtSeconds);
          }

          let attractedToCursor = false;

          if (mouse.inside && node.releaseCooldown <= 0) {
            const dx = mouse.x - node.x;
            const dy = mouse.y - node.y;
            const dist = Math.hypot(dx, dy);

            if (dist < CURSOR_ATTRACTION_RADIUS) {
              attractedToCursor = true;
              connectedToCursorCount += 1;

              // High-speed magnetic pull directly onto the exact cursor tip (0px - 4px)
              const pullFactor = 1 - dist / CURSOR_ATTRACTION_RADIUS;
              const tipAngle = (i * 1.6180339) * Math.PI * 2;
              const microOffset = (i % 4) * 0.9; // 0px to 2.7px around exact tip
              const targetTipX = mouse.x + Math.cos(tipAngle) * microOffset;
              const targetTipY = mouse.y + Math.sin(tipAngle) * microOffset;

              const tipDx = targetTipX - node.x;
              const tipDy = targetTipY - node.y;
              const tipDist = Math.hypot(tipDx, tipDy);

              if (tipDist > 0.5) {
                const snapStrength = (0.11 + pullFactor * 0.24) * frameScale;
                node.vx = node.vx * 0.72 + (tipDx / tipDist) * Math.min(tipDist, 7.5) * snapStrength;
                node.vy = node.vy * 0.72 + (tipDy / tipDist) * Math.min(tipDist, 7.5) * snapStrength;
              } else {
                node.vx *= 0.45;
                node.vy *= 0.45;
              }

              // Track capturedDuration once particle reaches the cursor tip (< 14px)
              if (dist < CURSOR_TIP_CAPTURE_RADIUS) {
                node.capturedDuration += dtSeconds;

                if (node.capturedDuration >= node.maxCaptureDuration) {
                  // Auto-detach / release with a smooth outward velocity burst & 3.5s releaseCooldown
                  const releaseAngle =
                    ((i * 137.5 + now * 0.08) % 360) * (Math.PI / 180);
                  const burstSpeed = (1.65 + (i % 5) * 0.22) * Math.max(0.75, speedMult);
                  node.vx = Math.cos(releaseAngle) * burstSpeed;
                  node.vy = Math.sin(releaseAngle) * burstSpeed;
                  node.capturedDuration = 0;
                  node.maxCaptureDuration = 1.6 + Math.random() * 0.8;
                  node.releaseCooldown = RELEASE_COOLDOWN_SECONDS;
                }
              }
            }
          }

          if (!attractedToCursor) {
            node.capturedDuration = Math.max(0, node.capturedDuration - dtSeconds * 1.5);
            // Smoothly normalize velocity back toward steady drift speed so released particles glide outward naturally
            const currentSpeed = Math.hypot(node.vx, node.vy);
            const targetSpeed = node.baseSpeed * speedMult;
            if (currentSpeed > targetSpeed * 1.05 && currentSpeed > 0.001) {
              const damp = 1 - Math.min(0.06, 0.025 * frameScale);
              node.vx *= damp;
              node.vy *= damp;
            } else if (currentSpeed < targetSpeed * 0.85 && currentSpeed > 0.001) {
              const boost = 1 + Math.min(0.05, 0.02 * frameScale);
              node.vx *= boost;
              node.vy *= boost;
            }
          }

          node.x += node.vx * frameScale;
          node.y += node.vy * frameScale;

          // Never bounce off walls — once a particle travels past the outer Hero boundary (margin = 40px), respawn from one of the 4 corners
          if (
            node.x < -OUTER_BOUNDARY_MARGIN ||
            node.x > width + OUTER_BOUNDARY_MARGIN ||
            node.y < -OUTER_BOUNDARY_MARGIN ||
            node.y > height + OUTER_BOUNDARY_MARGIN
          ) {
            respawnNodeFromCorner(node, i);
          }
        }
      }

      // 2. Draw subtle inter-atom background constellation lines (0.8px, max alpha 0.16)
      ctx.lineWidth = 0.8;
      ctx.lineCap = "round";
      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);

          if (dist < NODE_CONNECTION_DISTANCE) {
            const proximity = 1 - dist / NODE_CONNECTION_DISTANCE;
            const alpha = proximity * (palette.isDark ? 0.16 : 0.13);
            const lineRgb = blendRgb(
              palette.primaryRgb,
              palette.secondaryRgb,
              (a.colorMix + b.colorMix) * 0.5
            );
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = formatRgba(lineRgb, alpha);
            ctx.stroke();
          }
        }
      }

      // 3. Draw vibrant, multi-layered glowing energy filaments to cursor + radial glow pulse at cursor tip
      if (mouse.inside) {
        const tipHighlightRgb = brightenRgb(palette.secondaryRgb, 0.45);

        for (let i = 0; i < nodes.length; i += 1) {
          const node = nodes[i];
          if (node.releaseCooldown > 0) continue;

          const dx = mouse.x - node.x;
          const dy = mouse.y - node.y;
          const dist = Math.hypot(dx, dy);

          if (dist < CURSOR_ATTRACTION_RADIUS) {
            const proximity = 1 - dist / CURSOR_ATTRACTION_RADIUS;
            const atomRgb = blendRgb(
              palette.primaryRgb,
              palette.secondaryRgb,
              node.colorMix
            );

            // Outer soft glowing aura stroke (lineWidth: 3, alpha up to 0.22)
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.lineWidth = 3;
            ctx.strokeStyle = formatRgba(
              palette.secondaryRgb,
              (0.08 + proximity * 0.14) * (palette.isDark ? 1 : 0.85)
            );
            ctx.stroke();

            // Inner vibrant core filament (lineWidth: 1.4) with linear gradient from atom color to bright highlight at cursor tip
            if (dist > 1) {
              const grad = ctx.createLinearGradient(
                node.x,
                node.y,
                mouse.x,
                mouse.y
              );
              grad.addColorStop(
                0,
                formatRgba(atomRgb, 0.22 + proximity * 0.38)
              );
              grad.addColorStop(
                0.65,
                formatRgba(palette.secondaryRgb, 0.35 + proximity * 0.45)
              );
              grad.addColorStop(
                1,
                formatRgba(tipHighlightRgb, 0.55 + proximity * 0.4)
              );

              ctx.beginPath();
              ctx.moveTo(node.x, node.y);
              ctx.lineTo(mouse.x, mouse.y);
              ctx.lineWidth = 1.4;
              ctx.strokeStyle = grad;
              ctx.stroke();
            }
          }
        }

        // Subtle radial glow pulse at the cursor tip whenever atoms are connected
        if (connectedToCursorCount > 0) {
          const pulseWave = 0.85 + 0.15 * Math.sin(now * 0.006);
          const pulseRadius =
            (18 + Math.min(18, connectedToCursorCount * 2.2)) * pulseWave;
          const tipGlow = ctx.createRadialGradient(
            mouse.x,
            mouse.y,
            1,
            mouse.x,
            mouse.y,
            pulseRadius
          );
          tipGlow.addColorStop(
            0,
            formatRgba(tipHighlightRgb, palette.isDark ? 0.42 : 0.32)
          );
          tipGlow.addColorStop(
            0.45,
            formatRgba(palette.secondaryRgb, palette.isDark ? 0.18 : 0.14)
          );
          tipGlow.addColorStop(1, formatRgba(palette.primaryRgb, 0));

          ctx.beginPath();
          ctx.arc(mouse.x, mouse.y, pulseRadius, 0, Math.PI * 2);
          ctx.fillStyle = tipGlow;
          ctx.fill();
        }
      }

      // 4. Draw each atom: soft radial glow halo (alpha ~0.25) + crisp tiny core (1.5px to 2.8px)
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const atomRgb = blendRgb(
          palette.primaryRgb,
          palette.secondaryRgb,
          node.colorMix
        );

        const haloRadius = node.radius * 3.1;
        const haloGradient = ctx.createRadialGradient(
          node.x,
          node.y,
          node.radius * 0.2,
          node.x,
          node.y,
          haloRadius
        );
        haloGradient.addColorStop(
          0,
          formatRgba(atomRgb, palette.isDark ? 0.25 : 0.2)
        );
        haloGradient.addColorStop(1, formatRgba(atomRgb, 0));

        ctx.beginPath();
        ctx.arc(node.x, node.y, haloRadius, 0, Math.PI * 2);
        ctx.fillStyle = haloGradient;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = formatRgba(
          atomRgb,
          palette.isDark ? node.coreAlpha : node.coreAlpha * 0.88
        );
        ctx.fill();
      }

      if (!isMotionOff) {
        animationFrameId = window.requestAnimationFrame(renderFrame);
      }
    };

    animationFrameId = window.requestAnimationFrame(renderFrame);

    return () => {
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      window.removeEventListener("resize", handleWindowResize);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseout", handleMouseLeave);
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
