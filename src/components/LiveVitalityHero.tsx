import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import {
  buildOrbitSystemNodes,
  createBioStreamParticles,
  sampleVitalPulseWave,
  stepBioStreamParticles,
  stepOrbitSystemNodes,
  type BioVisualizerMode,
  type OrbitSystemNode,
  type StreamParticle,
} from '../lib/bioStreamPhysics.ts';
import type { BiomarkerRecord, RiskTier } from '../lib/clinicalTypes.ts';

interface LiveVitalityHeroProps {
  biomarkers: BiomarkerRecord[];
  reportDate: string;
  isSample?: boolean;
  isMotionPaused: boolean;
  onToggleMotion: () => void;
  onFocusUpload: () => void;
  onOpenSimulator: () => void;
}

function getTierPalette(tier: RiskTier | 'ambient') {
  if (tier === 'optimal') {
    return {
      core: '#10B981',
      glow: 'rgba(16, 185, 129, 0.34)',
      rim: '#6EE7B7',
    };
  }
  if (tier === 'lifestyle_drift') {
    return {
      core: '#F59E0B',
      glow: 'rgba(245, 158, 11, 0.36)',
      rim: '#FDE68A',
    };
  }
  if (tier === 'doctor_consult') {
    return {
      core: '#F43F5E',
      glow: 'rgba(244, 63, 94, 0.38)',
      rim: '#FDA4AF',
    };
  }
  return {
    core: '#3B82F6',
    glow: 'rgba(59, 130, 246, 0.18)',
    rim: '#93C5FD',
  };
}

export function LiveVitalityHero({
  biomarkers,
  reportDate,
  isSample,
  isMotionPaused,
  onToggleMotion,
  onFocusUpload,
  onOpenSimulator,
}: LiveVitalityHeroProps) {
  const [mode, setMode] = useState<BioVisualizerMode>('stream');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Keep live simulation state in refs so 60fps canvas never triggers React re-renders
  const particlesRef = useRef<StreamParticle[]>(createBioStreamParticles(biomarkers, 22));
  const orbitNodesRef = useRef<OrbitSystemNode[]>(buildOrbitSystemNodes(biomarkers));
  const modeRef = useRef<BioVisualizerMode>(mode);
  const pausedRef = useRef<boolean>(isMotionPaused);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0.5,
    y: 0.5,
    active: false,
  });
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 680,
    height: 270,
    dpr: 1,
  });
  const isInViewportRef = useRef<boolean>(true);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    pausedRef.current = isMotionPaused;
  }, [isMotionPaused]);

  useEffect(() => {
    particlesRef.current = createBioStreamParticles(biomarkers, 22);
    orbitNodesRef.current = buildOrbitSystemNodes(biomarkers);
  }, [biomarkers]);

  const counts = useMemo(() => {
    let optimal = 0;
    let drift = 0;
    let consult = 0;
    for (const m of biomarkers) {
      if (m.tier === 'optimal') optimal++;
      else if (m.tier === 'lifestyle_drift') drift++;
      else consult++;
    }
    return { optimal, drift, consult };
  }, [biomarkers]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isUnmounted = false;
    let resizeRafId = 0;

    const updateCanvasBounds = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(280, Math.floor(rect.width));
      const height = Math.max(235, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetWidth = Math.round(width * dpr);
      const targetHeight = Math.round(height * dpr);

      if (
        canvas.width === targetWidth &&
        canvas.height === targetHeight &&
        sizeRef.current.width === width &&
        sizeRef.current.height === height &&
        sizeRef.current.dpr === dpr
      ) {
        return;
      }

      canvas.width = targetWidth;
      canvas.height = targetHeight;
      sizeRef.current = { width, height, dpr };
    };

    updateCanvasBounds();
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (resizeRafId) {
              window.cancelAnimationFrame(resizeRafId);
            }
            resizeRafId = window.requestAnimationFrame(() => {
              resizeRafId = 0;
              if (!isUnmounted) {
                updateCanvasBounds();
              }
            });
          })
        : null;
    resizeObserver?.observe(container);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries[0]) {
                isInViewportRef.current = entries[0].isIntersecting;
              }
            },
            { threshold: 0.05 },
          )
        : null;
    intersectionObserver?.observe(container);

    let rafId = 0;
    let frameTimerId: ReturnType<typeof setTimeout> | null = null;
    let lastTimestamp = performance.now();
    let elapsedSeconds = 0;

    const drawStreamFrame = (w: number, h: number, elapsed: number) => {
      // Subtle radial arterial illumination
      const bgGrad = ctx.createRadialGradient(
        w * 0.52,
        h * 0.48,
        18,
        w * 0.52,
        h * 0.48,
        Math.max(w, h) * 0.72,
      );
      bgGrad.addColorStop(0, 'rgba(30, 64, 138, 0.34)');
      bgGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.18)');
      bgGrad.addColorStop(1, 'rgba(7, 12, 24, 0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Delicate optical instrument grid hairlines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 48; gx < w; gx += 64) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 44; gy < h; gy += 56) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Soft flowing vascular guide ribbons
      for (let ribbon = 0; ribbon < 2; ribbon++) {
        ctx.beginPath();
        const baseY = h * (ribbon === 0 ? 0.38 : 0.62);
        for (let px = 0; px <= w; px += 12) {
          const nx = px / w;
          const ry =
            baseY +
            Math.sin(nx * Math.PI * 2.2 - elapsed * (0.9 + ribbon * 0.25) + ribbon) * 18;
          if (px === 0) ctx.moveTo(px, ry);
          else ctx.lineTo(px, ry);
        }
        ctx.strokeStyle =
          ribbon === 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(99, 102, 241, 0.12)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Pointer interactive fluid ripple ring
      if (pointerRef.current.active) {
        const px = pointerRef.current.x * w;
        const py = pointerRef.current.y * h;
        const rippleR = 26 + Math.sin(elapsed * 4) * 4;
        ctx.beginPath();
        ctx.arc(px, py, rippleR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Pass 1: Draw depth-sorted biconcave cells & glowing biomarker carrier spheres
      const labelCandidates: Array<{
        label: string;
        boxX: number;
        boxY: number;
        anchorX: number;
        anchorY: number;
      }> = [];
      const maxReadableLabels = w < 440 ? 4 : 6;

      for (const p of particlesRef.current) {
        const cx = p.x * w;
        const cy = p.y * h;
        const palette = getTierPalette(p.tier);

        if (p.tier === 'ambient') {
          // Biconcave oxygenated cell disc with 3D tilt shading
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(p.rotation);
          const rx = p.radius * 1.18;
          const ry = p.radius * (0.58 + 0.22 * Math.abs(Math.cos(p.rotation * 0.7)));

          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(225, 29, 72, ${0.14 + p.z * 0.24})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(251, 113, 133, ${0.18 + p.z * 0.25})`;
          ctx.lineWidth = 1;
          ctx.stroke();

          // Inner biconcave dimple
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 0.48, ry * 0.45, 0, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(136, 19, 55, ${0.18 + p.z * 0.2})`;
          ctx.fill();
          ctx.restore();
        } else {
          // Foreground glowing biomarker carrier
          const pulseScale = 1 + 0.08 * Math.sin(elapsed * 3.1 + p.vyPhase);
          const r = p.radius * pulseScale;

          // Outer glow halo
          const halo = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.85);
          halo.addColorStop(0, palette.glow);
          halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.beginPath();
          ctx.arc(cx, cy, r * 1.85, 0, Math.PI * 2);
          ctx.fillStyle = halo;
          ctx.fill();

          // Carrier sphere
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
          ctx.fillStyle = palette.core;
          ctx.fill();
          ctx.strokeStyle = palette.rim;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Specular highlight
          ctx.beginPath();
          ctx.arc(cx - r * 0.2, cy - r * 0.2, r * 0.16, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.fill();

          if (p.label && cx > 36 && cx < w - 145 && cy > 50 && cy < h - 50) {
            labelCandidates.push({
              label: p.label,
              boxX: cx + r * 0.85,
              boxY: cy - 10.5,
              anchorX: cx,
              anchorY: cy,
            });
          }
        }
      }

      // Pass 2: Draw non-overlapping floating readout labels cleanly above all spheres
      ctx.font = '600 12px Calibri, Carlito, "Public Sans", sans-serif';
      ctx.textBaseline = 'middle';
      const placedRects: Array<{ x: number; y: number; w: number; h: number }> = [];

      for (const cand of labelCandidates) {
        if (placedRects.length >= maxReadableLabels) break;
        const textWidth = ctx.measureText(cand.label).width;
        const boxW = textWidth + 14;
        const boxH = 22;

        // Skip if colliding with an already placed label or another foreground marker center
        const overlapsPlaced = placedRects.some(
          (r) =>
            cand.boxX < r.x + r.w + 8 &&
            cand.boxX + boxW + 8 > r.x &&
            cand.boxY < r.y + r.h + 6 &&
            cand.boxY + boxH + 6 > r.y,
        );
        if (overlapsPlaced) continue;

        placedRects.push({ x: cand.boxX, y: cand.boxY, w: boxW, h: boxH });

        ctx.fillStyle = 'rgba(9, 16, 32, 0.88)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cand.boxX, cand.boxY, boxW, boxH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(cand.label, cand.boxX + 7, cand.boxY + boxH / 2 + 0.5);
      }

      // Live Sweeping Arterial Vitality Pulse Wave along bottom stage
      const waveBaseY = h - 30;
      const waveAmp = 20;
      ctx.beginPath();
      for (let px = 0; px <= w; px += 3) {
        const nx = px / w;
        const sample = sampleVitalPulseWave(nx, elapsed);
        const wy = waveBaseY - sample * waveAmp;
        if (px === 0) ctx.moveTo(px, wy);
        else ctx.lineTo(px, wy);
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Leading luminous scan head on the pulse wave
      const headNx = (elapsed * 0.24) % 1;
      const headX = headNx * w;
      const headY = waveBaseY - sampleVitalPulseWave(headNx, elapsed) * waveAmp;
      ctx.beginPath();
      ctx.arc(headX, headY, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#38BDF8';
      ctx.fill();
    };

    const drawOrbitFrame = (w: number, h: number, elapsed: number) => {
      const centerX = w * 0.5;
      const centerY = h * 0.54;
      const maxR = Math.min(w * 0.42, h * 0.41);

      // Ambient radial glow
      const coreGlow = ctx.createRadialGradient(
        centerX,
        centerY,
        8,
        centerX,
        centerY,
        maxR * 1.25,
      );
      coreGlow.addColorStop(0, 'rgba(37, 99, 235, 0.36)');
      coreGlow.addColorStop(0.55, 'rgba(15, 23, 42, 0.2)');
      coreGlow.addColorStop(1, 'rgba(7, 12, 24, 0)');
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, w, h);

      // Draw 3 tilted elliptical orbital rings
      const rings = [0.44, 0.65, 0.86];
      rings.forEach((ratio, idx) => {
        const rx = maxR * ratio * 1.28;
        const ry = maxR * ratio * (0.54 + idx * 0.07);
        ctx.beginPath();
        ctx.ellipse(centerX, centerY, rx, ry, -0.08, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      // Breathing central Vitality Core
      const breath = 1 + 0.09 * Math.sin(elapsed * 2.4);
      const coreR = 20 * breath;
      ctx.beginPath();
      ctx.arc(centerX, centerY, coreR * 1.55, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(centerX, centerY, coreR, 0, Math.PI * 2);
      ctx.fillStyle = '#2563EB';
      ctx.fill();
      ctx.strokeStyle = '#93C5FD';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10px Calibri, Carlito, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BODY', centerX, centerY);
      ctx.textAlign = 'start';

      // Draw orbiting organ-system satellites sorted by screen Y (pseudo-3D depth)
      const projected = orbitNodesRef.current
        .map((node) => {
          const rx = maxR * node.orbitRadiusRatio * 1.28;
          const ry = maxR * node.orbitRadiusRatio * node.tilt;
          const rawX = Math.cos(node.angle) * rx;
          const rawY = Math.sin(node.angle) * ry;
          // Apply -0.08 rad tilt
          const cosT = Math.cos(-0.08);
          const sinT = Math.sin(-0.08);
          const sx = centerX + rawX * cosT - rawY * sinT;
          const sy = centerY + rawX * sinT + rawY * cosT;
          const depthScale = 0.84 + ((Math.sin(node.angle) + 1) / 2) * 0.34;
          return { node, sx, sy, depthScale };
        })
        .sort((a, b) => a.sy - b.sy);

      // Pass 1: Spokes & Satellite Spheres
      for (const item of projected) {
        const palette = getTierPalette(item.node.tier);
        const nr = 8.5 * item.depthScale;

        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(item.sx, item.sy);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(item.sx, item.sy, nr * 1.75, 0, Math.PI * 2);
        ctx.fillStyle = palette.glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(item.sx, item.sy, nr, 0, Math.PI * 2);
        ctx.fillStyle = palette.core;
        ctx.fill();
        ctx.strokeStyle = palette.rim;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Pass 2: Readable Body-Area Labels Above All Spokes & Satellites
      ctx.font = '600 11px Calibri, Carlito, "Public Sans", sans-serif';
      ctx.textBaseline = 'middle';
      const orbitLabelRects: Array<{ x: number; y: number; w: number; h: number }> = [];

      for (const item of projected) {
        const nr = 8.5 * item.depthScale;
        const tw = ctx.measureText(item.node.label).width;
        const boxW = tw + 12;
        const boxH = 19;
        const lx = Math.min(Math.max(8, item.sx - boxW / 2), w - boxW - 8);
        const ly = Math.min(item.sy + nr + 5, h - boxH - 6);

        const collides = orbitLabelRects.some(
          (r) =>
            lx < r.x + r.w + 4 &&
            lx + boxW + 4 > r.x &&
            ly < r.y + r.h + 3 &&
            ly + boxH + 3 > r.y,
        );
        if (collides) continue;

        orbitLabelRects.push({ x: lx, y: ly, w: boxW, h: boxH });

        ctx.fillStyle = 'rgba(9, 16, 32, 0.88)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(lx, ly, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(item.node.label, lx + 6, ly + boxH / 2 + 0.5);
      }
    };

    const renderLoop = (now: number) => {
      const dt = Math.min((now - lastTimestamp) / 1000, 0.06);
      lastTimestamp = now;

      const isActiveAndVisible = !pausedRef.current && !document.hidden && isInViewportRef.current;

      if (isActiveAndVisible) {
        elapsedSeconds += dt;
        if (modeRef.current === 'stream') {
          particlesRef.current = stepBioStreamParticles(
            particlesRef.current,
            dt,
            elapsedSeconds,
            pointerRef.current,
          );
        } else {
          orbitNodesRef.current = stepOrbitSystemNodes(orbitNodesRef.current, dt);
        }
      }

      if (isInViewportRef.current && !document.hidden) {
        const { width, height, dpr } = sizeRef.current;
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        if (modeRef.current === 'stream') {
          drawStreamFrame(width, height, elapsedSeconds);
        } else {
          drawOrbitFrame(width, height, elapsedSeconds);
        }

        ctx.restore();
      }

      if (!isUnmounted) {
        const delayMs = isActiveAndVisible ? 34 : 220;
        frameTimerId = setTimeout(() => {
          if (!isUnmounted) {
            rafId = window.requestAnimationFrame(renderLoop);
          }
        }, delayMs);
      }
    };

    rafId = window.requestAnimationFrame(renderLoop);

    return () => {
      isUnmounted = true;
      if (frameTimerId !== null) {
        clearTimeout(frameTimerId);
      }
      if (resizeRafId) {
        window.cancelAnimationFrame(resizeRafId);
      }
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerRef.current = {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
      active: true,
    };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { ...pointerRef.current, active: false };
  };

  return (
    <section
      aria-label="Live Body Vitality Overview"
      className="no-print mb-6 rounded-2xl overflow-hidden border border-slate-800/90 bg-gradient-to-br from-[#091224] via-[#0E1C36] to-[#0A162B] text-white shadow-sm"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left: Inviting Plain-English Editorial Focal Anchor */}
        <div className="lg:col-span-5 p-6 sm:p-7 flex flex-col justify-between gap-5 border-b lg:border-b-0 lg:border-r border-slate-800/80">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-sky-300/90">
              <span>Plain-English Blood Report Guide</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {isSample ? `Sample Report (${reportDate})` : `Report ${reportDate}`}
              </span>
            </div>

            <h2 className="text-2xl sm:text-[27px] font-bold tracking-tight text-white leading-snug">
              Understand Your Annual Blood Test Without Medical Jargon
            </h2>

            <p className="text-sm text-slate-300 leading-relaxed">
              Watch your key health markers in real time, spot early borderline changes before they
              grow, and get simple food swaps tailored to what you eat at home.
            </p>
          </div>

          <div className="space-y-4">
            {/* Clean Unboxed Status Legend Matching the Live Canvas */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300 pt-3 border-t border-slate-800/90">
              <span className="tabular-nums">
                <strong className="text-emerald-400 font-semibold">● {counts.optimal}</strong> Healthy
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="tabular-nums">
                <strong className="text-amber-400 font-semibold">▲ {counts.drift}</strong> Early Shifts
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="tabular-nums">
                <strong className="text-rose-400 font-semibold">✖ {counts.consult}</strong> Ask Doctor
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onFocusUpload}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                Upload Your PDF Report
              </button>
              <button
                type="button"
                onClick={onOpenSimulator}
                className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                12-Week Habit Simulator
              </button>
            </div>
          </div>
        </div>

        {/* Right: Real-Time Interactive Dynamic Bio-Stream & Vitality Orbit Canvas */}
        <div
          ref={containerRef}
          data-motion-state={isMotionPaused ? 'paused' : 'running'}
          data-visualizer-mode={mode}
          className="lg:col-span-7 relative min-h-[245px] sm:min-h-[275px] overflow-hidden bg-[#070E1D]"
        >
          <canvas
            ref={canvasRef}
            data-testid="live-biostream-canvas"
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            aria-label="Real-time animated visualization of your blood test markers and body systems"
            className="absolute inset-0 block w-full h-full cursor-crosshair"
          />

          {/* Top Controls Overlay: Mode Switch + Play/Pause */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <span className="text-[11px] text-slate-300/90 bg-slate-950/75 border border-slate-800/90 px-2.5 py-1 rounded-md">
              {mode === 'stream'
                ? 'Live Blood & Nutrient Stream (move cursor to interact)'
                : 'Live Body Areas Orbit'}
            </span>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              <div
                role="group"
                aria-label="Choose live visual mode"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950/85 border border-slate-800"
              >
                <button
                  type="button"
                  aria-pressed={mode === 'stream'}
                  onClick={() => setMode('stream')}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'stream'
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Blood Stream
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'orbit'}
                  onClick={() => setMode('orbit')}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'orbit'
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Body Orbit
                </button>
              </div>

              <button
                type="button"
                aria-pressed={isMotionPaused}
                aria-label={isMotionPaused ? 'Resume live animation' : 'Pause live animation'}
                onClick={onToggleMotion}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-950/85 hover:bg-slate-900 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isMotionPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    Play
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    Pause
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
