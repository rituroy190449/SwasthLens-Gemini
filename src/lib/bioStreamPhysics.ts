import { getPlainBiomarkerGuide } from './clinicalMath.ts';
import type { BiomarkerCategory, BiomarkerRecord, RiskTier } from './clinicalTypes.ts';

export type BioVisualizerMode = 'stream' | 'orbit';

export interface StreamParticle {
  id: string;
  x: number; // normalized [0, 1]
  y: number; // normalized [0, 1]
  z: number; // depth layer [0.35, 1.0]
  vx: number; // normalized units per second
  vyPhase: number;
  vyAmp: number;
  radius: number;
  rotation: number;
  rotationSpeed: number;
  tier: RiskTier | 'ambient';
  label?: string;
  detail?: string;
}

export interface OrbitSystemNode {
  id: string;
  label: string;
  tier: RiskTier;
  orbitRadiusRatio: number;
  angle: number;
  angularSpeed: number;
  tilt: number;
  markerSummary: string;
  testCount: number;
}

const SHORT_CATEGORY_NAMES: Record<BiomarkerCategory, string> = {
  'Glycemic & Metabolic': 'Blood Sugar',
  'Lipid & Cardiovascular': 'Heart & Fats',
  'Micronutrients & Energy': 'Vitamins',
  'Hepatic (Liver)': 'Liver',
  'Renal & Electrolytes': 'Kidneys',
  'Thyroid & Hormonal': 'Thyroid',
  'Hematology (CBC)': 'Blood Count',
};

function deterministicRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Generates deterministic initial real-time particles combining actual report biomarkers
 * (labeled carriers) and ambient depth-layered red blood cells.
 */
export function createBioStreamParticles(
  biomarkers: BiomarkerRecord[],
  ambientCount = 22,
): StreamParticle[] {
  const particles: StreamParticle[] = [];

  // 1. Foreground biomarker carrier capsules derived from real report tests
  biomarkers.forEach((marker, idx) => {
    const seed = idx + 1;
    const guide = getPlainBiomarkerGuide(marker);
    const shortName =
      marker.code === 'VITAMIN_D'
        ? 'Vitamin D'
        : marker.code === 'VITAMIN_B12'
          ? 'Vitamin B12'
          : marker.code === 'HBA1C'
            ? 'HbA1c'
            : marker.code === 'FASTING_GLUCOSE'
              ? 'Blood Sugar'
              : marker.code === 'TRIGLYCERIDES'
                ? 'Triglycerides'
                : marker.code === 'HDL'
                  ? 'Good HDL'
                  : marker.code === 'LDL'
                    ? 'LDL'
                    : marker.name.split('(')[0].trim();

    particles.push({
      id: `marker-${marker.code}-${idx}`,
      x: ((idx * 0.137 + 0.08) % 0.92) + 0.04,
      y: 0.18 + deterministicRandom(seed * 3) * 0.64,
      z: 0.78 + deterministicRandom(seed * 5) * 0.22,
      vx: 0.055 + deterministicRandom(seed * 7) * 0.035,
      vyPhase: deterministicRandom(seed * 11) * Math.PI * 2,
      vyAmp: 0.025 + deterministicRandom(seed * 13) * 0.025,
      radius: 13 + deterministicRandom(seed * 17) * 3,
      rotation: deterministicRandom(seed * 19) * Math.PI * 2,
      rotationSpeed: (deterministicRandom(seed * 23) - 0.5) * 0.9,
      tier: marker.tier,
      label: `${shortName} · ${marker.value} ${marker.unit}`,
      detail: guide.friendlyName,
    });
  });

  // 2. Ambient oxygenated biconcave cells for depth & organic fluid flow
  for (let i = 0; i < ambientCount; i++) {
    const seed = 100 + i;
    const z = 0.32 + deterministicRandom(seed * 2) * 0.52;
    particles.push({
      id: `cell-${i}`,
      x: deterministicRandom(seed * 3),
      y: 0.1 + deterministicRandom(seed * 5) * 0.8,
      z,
      vx: (0.035 + deterministicRandom(seed * 7) * 0.045) * z,
      vyPhase: deterministicRandom(seed * 11) * Math.PI * 2,
      vyAmp: 0.015 + deterministicRandom(seed * 13) * 0.02,
      radius: 6 + z * 8,
      rotation: deterministicRandom(seed * 17) * Math.PI * 2,
      rotationSpeed: (deterministicRandom(seed * 19) - 0.5) * 1.4,
      tier: 'ambient',
    });
  }

  // Sort back-to-front by z depth so foreground biomarker carriers render crisply on top
  return particles.sort((a, b) => a.z - b.z);
}

/**
 * Advances particle positions in real time with smooth arterial wave drift
 * and gentle pointer deflection when the user interacts with the canvas.
 */
export function stepBioStreamParticles(
  particles: StreamParticle[],
  dtSeconds: number,
  elapsedSeconds: number,
  pointer?: { x: number; y: number; active: boolean },
): StreamParticle[] {
  const clampedDt = Math.min(Math.max(dtSeconds, 0), 0.06);

  return particles.map((p) => {
    // Heartbeat velocity modulation (gentle systolic surge every ~1.25s)
    const beatPulse = 1 + 0.18 * Math.pow(Math.max(0, Math.sin(elapsedSeconds * 2.5)), 4);
    let nextX = p.x + p.vx * beatPulse * clampedDt;
    if (nextX > 1.08) {
      nextX = -0.08;
    }

    const waveDrift =
      Math.sin(elapsedSeconds * 1.35 + p.vyPhase) * p.vyAmp * clampedDt * 1.8;
    let nextY = p.y + waveDrift;

    // Gentle fluid pointer deflection
    if (pointer?.active) {
      const dx = nextX - pointer.x;
      const dy = nextY - pointer.y;
      const distSq = dx * dx + dy * dy;
      const influenceRadius = 0.18;
      if (distSq > 0.0001 && distSq < influenceRadius * influenceRadius) {
        const dist = Math.sqrt(distSq);
        const push = ((influenceRadius - dist) / influenceRadius) * 0.16 * clampedDt;
        nextX += (dx / dist) * push * 0.45;
        nextY += (dy / dist) * push;
      }
    }

    // Soft elastic boundary containment vertically
    if (nextY < 0.1) nextY = 0.1 + (0.1 - nextY) * 0.5;
    if (nextY > 0.9) nextY = 0.9 - (nextY - 0.9) * 0.5;

    return {
      ...p,
      x: nextX,
      y: nextY,
      rotation: p.rotation + p.rotationSpeed * clampedDt,
    };
  });
}

/**
 * Samples a smooth, realistic arterial PPG / ECG vitality waveform y-offset in [-1, 1]
 * for a given normalized horizontal coordinate x in [0, 1] and time phase.
 */
export function sampleVitalPulseWave(xNormalized: number, elapsedSeconds: number): number {
  // Traveling wave coordinate
  const cycle = ((xNormalized * 2.4 - elapsedSeconds * 0.85) % 1 + 1) % 1;

  // Systolic peak + dicrotic notch profile (smooth physiological arterial pulse)
  const systolic = Math.exp(-Math.pow((cycle - 0.28) / 0.055, 2)) * 0.92;
  const baselineDip = -Math.exp(-Math.pow((cycle - 0.19) / 0.035, 2)) * 0.28;
  const dicrotic = Math.exp(-Math.pow((cycle - 0.43) / 0.07, 2)) * 0.34;
  const gentleBreath = Math.sin((xNormalized + elapsedSeconds * 0.25) * Math.PI * 2) * 0.06;

  return Math.max(-1, Math.min(1, systolic + baselineDip + dicrotic + gentleBreath));
}

/**
 * Builds real-time orbiting body-system nodes grouped from the active report's biomarkers.
 */
export function buildOrbitSystemNodes(biomarkers: BiomarkerRecord[]): OrbitSystemNode[] {
  const byCat = new Map<BiomarkerCategory, BiomarkerRecord[]>();
  for (const m of biomarkers) {
    const existing = byCat.get(m.category) || [];
    existing.push(m);
    byCat.set(m.category, existing);
  }

  const entries = Array.from(byCat.entries());
  return entries.map(([cat, items], idx) => {
    const hasConsult = items.some((i) => i.tier === 'doctor_consult');
    const hasDrift = items.some((i) => i.tier === 'lifestyle_drift');
    const tier: RiskTier = hasConsult
      ? 'doctor_consult'
      : hasDrift
        ? 'lifestyle_drift'
        : 'optimal';

    const ringIndex = idx % 3;
    const orbitRadiusRatio = 0.44 + ringIndex * 0.21;
    const baseAngle = (idx / Math.max(entries.length, 1)) * Math.PI * 2;
    const direction = idx % 2 === 0 ? 1 : -1;

    return {
      id: cat,
      label: SHORT_CATEGORY_NAMES[cat] || cat,
      tier,
      orbitRadiusRatio,
      angle: baseAngle,
      angularSpeed: direction * (0.28 + (2 - ringIndex) * 0.08),
      tilt: 0.54 + ringIndex * 0.07,
      markerSummary: `${items[0].name.split('(')[0].trim()} ${items[0].value} ${items[0].unit}`,
      testCount: items.length,
    };
  });
}

export function stepOrbitSystemNodes(
  nodes: OrbitSystemNode[],
  dtSeconds: number,
): OrbitSystemNode[] {
  const clampedDt = Math.min(Math.max(dtSeconds, 0), 0.06);
  return nodes.map((node) => ({
    ...node,
    angle: (node.angle + node.angularSpeed * clampedDt) % (Math.PI * 2),
  }));
}
