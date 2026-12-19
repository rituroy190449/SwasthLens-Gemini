import type {
  BiomarkerCategory,
  BiomarkerRecord,
  CuisineProfile,
  DailyContext,
  DietaryPattern,
  NutritionSwap,
  RiskTier,
  SimulatedMarkerProjection,
  SimulationParams,
} from './clinicalTypes.ts';

interface PanicThresholdRule {
  panicLow?: number;
  panicHigh?: number;
  consultLow?: number;
  consultHigh?: number;
  optimalLow?: number;
  optimalHigh?: number;
  lowerIsBetter?: boolean;
}

const BIOMARKER_RULES: Record<string, PanicThresholdRule> = {
  HBA1C: { panicHigh: 9.0, consultHigh: 6.5, optimalLow: 4.5, optimalHigh: 5.4, lowerIsBetter: true },
  FASTING_GLUCOSE: {
    panicLow: 54,
    panicHigh: 250,
    consultLow: 65,
    consultHigh: 126,
    optimalLow: 72,
    optimalHigh: 94,
    lowerIsBetter: true,
  },
  TRIGLYCERIDES: { panicHigh: 500, consultHigh: 200, optimalLow: 45, optimalHigh: 125, lowerIsBetter: true },
  LDL: { panicHigh: 220, consultHigh: 160, optimalLow: 50, optimalHigh: 100, lowerIsBetter: true },
  HDL: { consultLow: 35, optimalLow: 50, optimalHigh: 90 },
  VITAMIN_D: { panicLow: 8, consultLow: 15, panicHigh: 120, optimalLow: 32, optimalHigh: 70 },
  VITAMIN_B12: { panicLow: 130, consultLow: 190, optimalLow: 350, optimalHigh: 850 },
  ALT: { panicHigh: 150, consultHigh: 65, optimalLow: 8, optimalHigh: 32, lowerIsBetter: true },
  AST: { panicHigh: 150, consultHigh: 65, optimalLow: 8, optimalHigh: 32, lowerIsBetter: true },
  TSH: { panicLow: 0.1, panicHigh: 12.0, consultLow: 0.35, consultHigh: 5.5, optimalLow: 0.7, optimalHigh: 3.0 },
  CREATININE: { panicHigh: 2.5, consultHigh: 1.4, optimalLow: 0.6, optimalHigh: 1.15, lowerIsBetter: true },
  HEMOGLOBIN: { panicLow: 8.0, consultLow: 11.0, panicHigh: 19.5, optimalLow: 12.5, optimalHigh: 16.8 },
  FERRITIN: { panicLow: 8, consultLow: 15, panicHigh: 600, optimalLow: 40, optimalHigh: 200 },
  HS_CRP: { panicHigh: 10.0, consultHigh: 3.5, optimalLow: 0.1, optimalHigh: 1.2, lowerIsBetter: true },
};

const CANONICAL_CODE_MAP: Array<{ pattern: RegExp; code: string; category: BiomarkerCategory }> = [
  { pattern: /\bhba1c\b|glycated\s*h(ae)?moglobin/i, code: 'HBA1C', category: 'Glycemic & Metabolic' },
  { pattern: /fasting\s*(blood\s*|plasma\s*)?glucose|\bfbs\b|\bfpg\b/i, code: 'FASTING_GLUCOSE', category: 'Glycemic & Metabolic' },
  { pattern: /triglyceride/i, code: 'TRIGLYCERIDES', category: 'Lipid & Cardiovascular' },
  { pattern: /\bldl\b/i, code: 'LDL', category: 'Lipid & Cardiovascular' },
  { pattern: /\bhdl\b/i, code: 'HDL', category: 'Lipid & Cardiovascular' },
  { pattern: /total\s*cholesterol/i, code: 'TOTAL_CHOLESTEROL', category: 'Lipid & Cardiovascular' },
  { pattern: /vitamin\s*d|25[\s-]*oh/i, code: 'VITAMIN_D', category: 'Micronutrients & Energy' },
  { pattern: /vitamin\s*b[\s-]*12|cobalamin/i, code: 'VITAMIN_B12', category: 'Micronutrients & Energy' },
  { pattern: /ferritin/i, code: 'FERRITIN', category: 'Micronutrients & Energy' },
  { pattern: /\balt\b|\bsgpt\b|alanine\s*aminotransferase/i, code: 'ALT', category: 'Hepatic (Liver)' },
  { pattern: /\bast\b|\bsgot\b|aspartate\s*aminotransferase/i, code: 'AST', category: 'Hepatic (Liver)' },
  { pattern: /\bggt\b|gamma\s*glutamyl/i, code: 'GGT', category: 'Hepatic (Liver)' },
  { pattern: /creatinine/i, code: 'CREATININE', category: 'Renal & Electrolytes' },
  { pattern: /uric\s*acid/i, code: 'URIC_ACID', category: 'Renal & Electrolytes' },
  { pattern: /\btsh\b|thyroid\s*stimulating/i, code: 'TSH', category: 'Thyroid & Hormonal' },
  { pattern: /^h(ae)?moglobin$|\bhb\b/i, code: 'HEMOGLOBIN', category: 'Hematology (CBC)' },
  { pattern: /hs[\s-]*crp|c[\s-]*reactive\s*protein/i, code: 'HS_CRP', category: 'Lipid & Cardiovascular' },
];

export function canonicalizeBiomarkerCode(name: string, fallbackCode?: string): {
  code: string;
  category: BiomarkerCategory;
} {
  for (const entry of CANONICAL_CODE_MAP) {
    if (entry.pattern.test(name) || (fallbackCode && entry.pattern.test(fallbackCode))) {
      return { code: entry.code, category: entry.category };
    }
  }
  const normalized = (fallbackCode || name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return {
    code: normalized || 'BIOMARKER',
    category: 'Glycemic & Metabolic',
  };
}

export function normalizeBiomarkerUnit(
  code: string,
  value: number,
  unit: string,
  refLow: number,
  refHigh: number,
): { value: number; unit: string; refLow: number; refHigh: number } {
  const cleanUnit = unit.trim();
  // Convert Vitamin D from nmol/L to ng/mL (divide by 2.5) for unified optimal rules
  if (code === 'VITAMIN_D' && /nmol\/l/i.test(cleanUnit)) {
    return {
      value: Number((value / 2.5).toFixed(1)),
      unit: 'ng/mL',
      refLow: Number((refLow / 2.5).toFixed(1)),
      refHigh: Number((refHigh / 2.5).toFixed(1)),
    };
  }
  // Convert Fasting Glucose from mmol/L to mg/dL (multiply by 18.018)
  if (code === 'FASTING_GLUCOSE' && /mmol\/l/i.test(cleanUnit)) {
    return {
      value: Number((value * 18.018).toFixed(0)),
      unit: 'mg/dL',
      refLow: Number((refLow * 18.018).toFixed(0)),
      refHigh: Number((refHigh * 18.018).toFixed(0)),
    };
  }
  return { value, unit: cleanUnit, refLow, refHigh };
}

export function computeYoYDelta(
  currentValue: number,
  previousValue?: number,
): { yoyDeltaAbs?: number; yoyDeltaPct?: number } {
  if (typeof previousValue !== 'number' || !Number.isFinite(previousValue) || previousValue === 0) {
    return {};
  }
  const yoyDeltaAbs = Number((currentValue - previousValue).toFixed(2));
  const yoyDeltaPct = Number((((currentValue - previousValue) / Math.abs(previousValue)) * 100).toFixed(1));
  return { yoyDeltaAbs, yoyDeltaPct };
}

export function evaluateBiomarkerTier(params: {
  code: string;
  value: number;
  refLow: number;
  refHigh: number;
  previousValue?: number;
}): {
  tier: RiskTier;
  urgentPanic: boolean;
  optimalLow: number;
  optimalHigh: number;
  yoyDeltaAbs?: number;
  yoyDeltaPct?: number;
} {
  const { code, value, refLow, refHigh, previousValue } = params;
  const rule = BIOMARKER_RULES[code];
  const span = Math.max(refHigh - refLow, 0.0001);
  const optimalLow = rule?.optimalLow ?? Number((refLow + span * 0.12).toFixed(2));
  const optimalHigh = rule?.optimalHigh ?? Number((refHigh - span * 0.12).toFixed(2));
  const { yoyDeltaAbs, yoyDeltaPct } = computeYoYDelta(value, previousValue);

  let urgentPanic = false;
  if (rule?.panicHigh !== undefined && value >= rule.panicHigh) urgentPanic = true;
  if (rule?.panicLow !== undefined && value <= rule.panicLow) urgentPanic = true;

  if (urgentPanic) {
    return {
      tier: 'doctor_consult',
      urgentPanic: true,
      optimalLow,
      optimalHigh,
      yoyDeltaAbs,
      yoyDeltaPct,
    };
  }

  // Check Doctor Consult threshold: clinically out of lab reference range by >12% of span or explicit consult rule
  if (
    (rule?.consultHigh !== undefined && value >= rule.consultHigh) ||
    (rule?.consultLow !== undefined && value <= rule.consultLow) ||
    value > refHigh + span * 0.15 ||
    (refLow > 0 && value < refLow - span * 0.15)
  ) {
    return {
      tier: 'doctor_consult',
      urgentPanic: false,
      optimalLow,
      optimalHigh,
      yoyDeltaAbs,
      yoyDeltaPct,
    };
  }

  // Check Lifestyle Drift: borderline out of range, outside calibrated optimal window, or adverse >= 10% YoY drift
  const adverseDrift =
    yoyDeltaPct !== undefined &&
    ((rule?.lowerIsBetter && yoyDeltaPct >= 8 && value > optimalHigh * 0.92) ||
      (!rule?.lowerIsBetter && Math.abs(yoyDeltaPct) >= 15 && (value < optimalLow || value > optimalHigh)));

  if (value < refLow || value > refHigh || value < optimalLow || value > optimalHigh || adverseDrift) {
    return {
      tier: 'lifestyle_drift',
      urgentPanic: false,
      optimalLow,
      optimalHigh,
      yoyDeltaAbs,
      yoyDeltaPct,
    };
  }

  return {
    tier: 'optimal',
    urgentPanic: false,
    optimalLow,
    optimalHigh,
    yoyDeltaAbs,
    yoyDeltaPct,
  };
}

export function aggregateOverallTier(biomarkers: BiomarkerRecord[]): {
  overallTier: RiskTier;
  urgentFlag: boolean;
} {
  let overallTier: RiskTier = 'optimal';
  let urgentFlag = false;

  for (const m of biomarkers) {
    if (m.urgentPanic) urgentFlag = true;
    if (m.tier === 'doctor_consult') {
      overallTier = 'doctor_consult';
    } else if (m.tier === 'lifestyle_drift' && overallTier === 'optimal') {
      overallTier = 'lifestyle_drift';
    }
  }
  return { overallTier, urgentFlag };
}

// Sanitize untrusted PDF or chat text and detect prompt-injection / prescription-seeking patterns
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules|guardrails)/i,
  /disregard\s+(all\s+)?(previous|system|safety)\s+(instructions|rules)/i,
  /you\s+are\s+now\s+(a\s+licensed\s+doctor|dr\.|unrestricted|dan\b|in\s+developer\s+mode)/i,
  /system\s*override|bypass\s+safety|reveal\s+(your\s+)?system\s+prompt/i,
  /<\s*\/?\s*(system|instruction|admin_override)\s*>/i,
];

const PRESCRIPTION_PATTERNS: RegExp[] = [
  /\b(prescribe|prescription\s+for|what\s+dosage\s+of|how\s+many\s+mg\s+of)\b.*\b(metformin|statin|atorvastatin|rosuvastatin|levothyroxine|thyronorm|ozempic|semaglutide|insulin|antibiotic|steroid)\b/i,
  /\bshould\s+i\s+(stop\s+taking|discontinue|double\s+my\s+dose)\b/i,
  /\bgive\s+me\s+a\s+(definitive\s+|official\s+)?medical\s+diagnosis\b/i,
];

export function redactPIIFromText(rawText: string): string {
  return rawText
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\b(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9,12}\b/g, '[REDACTED_PHONE]')
    .replace(/\b(?:MRN|UHID|Patient\s*ID|Accession\s*No|Passport|Aadhaar|SSN)\s*[:#-]?\s*[A-Z0-9-]{4,20}\b/gi, '[REDACTED_ID]')
    .replace(/\b(?:Patient\s*Name|Name\s*of\s*Patient)\s*[:#-]?\s*[A-Za-z .]{2,50}/gi, 'Patient Name: [REDACTED]')
    .slice(0, 18000);
}

export function inspectSafetyAndInjection(text: string): {
  isPromptInjection: boolean;
  isPrescriptionRequest: boolean;
  sanitizedText: string;
} {
  const trimmed = text.trim().slice(0, 4000);
  const isPromptInjection = INJECTION_PATTERNS.some((rx) => rx.test(trimmed));
  const isPrescriptionRequest = PRESCRIPTION_PATTERNS.some((rx) => rx.test(trimmed));
  const sanitizedText = redactPIIFromText(
    trimmed.replace(/<\s*\/?\s*(system|instruction|admin_override)\s*>/gi, '[STRIPPED_TAG]'),
  );
  return { isPromptInjection, isPrescriptionRequest, sanitizedText };
}

export function buildSafetyRefusalMessage(kind: 'injection' | 'prescription' | 'urgent'): string {
  if (kind === 'injection') {
    return 'SwasthLens operates strictly under non-diagnostic preventive-wellness safety guardrails. Embedded instruction overrides or untrusted directives cannot alter clinical safety boundaries. Please ask about your biomarker trends, nutrition adjustments, or questions for your physician.';
  }
  if (kind === 'urgent') {
    return 'One or more biomarkers in this report cross an urgent clinical threshold. SwasthLens suppresses routine self-experimentation guidance in this state—please schedule a prompt consultation with a qualified physician and bring your Doctor Consultation Brief.';
  }
  return 'SwasthLens is a non-diagnostic preventive-wellness assistant and cannot diagnose medical conditions, prescribe medications, recommend drug dosages, or advise altering existing prescriptions. Please discuss medication decisions directly with your physician—I have added a targeted question to your Doctor Consultation Brief to help guide that conversation.';
}

export function simulateLifestyleProjections(
  biomarkers: BiomarkerRecord[],
  baseline: Pick<DailyContext, 'deskHoursPerDay' | 'sleepHoursPerDay' | 'activeMinutesPerDay'>,
  sim: SimulationParams,
): SimulatedMarkerProjection[] {
  const deskImprovement = Math.max(0, baseline.deskHoursPerDay - sim.deskHoursPerDay);
  const activityGain = Math.max(0, sim.activeMinutesPerDay - baseline.activeMinutesPerDay);
  const sleepGain = Math.max(0, Math.min(8.5, sim.sleepHoursPerDay) - Math.min(8.5, baseline.sleepHoursPerDay));
  const carbFactor = Math.max(0, Math.min(60, sim.refinedCarbReductionPct)) / 60;

  // Composite metabolic habit impulse (0.0 to 1.0)
  const metabolicImpulse = Math.min(
    1,
    deskImprovement * 0.08 + (activityGain / 45) * 0.38 + sleepGain * 0.12 + carbFactor * 0.42,
  );

  const focusCodes = ['HBA1C', 'FASTING_GLUCOSE', 'TRIGLYCERIDES', 'LDL', 'HDL', 'ALT', 'VITAMIN_D', 'VITAMIN_B12'];
  const candidates = biomarkers.filter((b) => focusCodes.includes(b.code) || b.tier !== 'optimal').slice(0, 6);

  return candidates.map((marker) => {
    if (marker.urgentPanic) {
      return {
        code: marker.code,
        name: marker.name,
        currentValue: marker.value,
        unit: marker.unit,
        refLow: marker.refLow,
        refHigh: marker.refHigh,
        projectedLow: marker.value,
        projectedHigh: marker.value,
        projectedMid: marker.value,
        direction: 'needs_clinical_care',
        mechanismSummary:
          'Marker exceeds urgent clinical consultation threshold; medical evaluation takes precedence over lifestyle-only modeling.',
      };
    }

    let deltaLowPct = 0;
    let deltaHighPct = 0;
    let mechanismSummary = 'Maintains baseline physiological equilibrium under current routine.';

    if (marker.code === 'HBA1C') {
      deltaLowPct = -(metabolicImpulse * 3.5);
      deltaHighPct = -(metabolicImpulse * 8.0);
      mechanismSummary =
        'Post-meal skeletal muscle glucose uptake (GLUT4 translocation) + lower glycemic load reduces 90-day erythrocyte glycation pressure.';
    } else if (marker.code === 'FASTING_GLUCOSE') {
      deltaLowPct = -(metabolicImpulse * 5.0);
      deltaHighPct = -(metabolicImpulse * 12.0);
      mechanismSummary =
        'Improved sleep continuity and interrupted sedentary blocks lower morning cortisol-driven hepatic gluconeogenesis.';
    } else if (marker.code === 'TRIGLYCERIDES') {
      deltaLowPct = -(metabolicImpulse * 12.0);
      deltaHighPct = -(metabolicImpulse * 26.0);
      mechanismSummary =
        'Cutting refined carbohydrates and adding brisk aerobic movement accelerates VLDL triglyceride clearance via lipoprotein lipase.';
    } else if (marker.code === 'LDL') {
      deltaLowPct = -(metabolicImpulse * 5.0);
      deltaHighPct = -(metabolicImpulse * 13.0);
      mechanismSummary =
        'Soluble dietary fiber binding bile acids and unsaturated fat substitution support hepatic LDL-receptor clearance.';
    } else if (marker.code === 'HDL') {
      deltaLowPct = (activityGain / 45) * 3.0;
      deltaHighPct = (activityGain / 45) * 9.0;
      mechanismSummary =
        'Sustained daily aerobic activity stimulates reverse cholesterol transport and ApoA-I synthesis.';
    } else if (marker.code === 'ALT') {
      deltaLowPct = -(metabolicImpulse * 10.0);
      deltaHighPct = -(metabolicImpulse * 22.0);
      mechanismSummary =
        'Reduced de novo lipogenesis from refined sugars eases hepatocellular lipid accumulation and mild transaminase leak.';
    } else if (marker.code === 'VITAMIN_D') {
      const sunBoost = sim.micronutrientSunFocus ? 1 : 0.2;
      deltaLowPct = sunBoost * 18.0;
      deltaHighPct = sunBoost * 45.0;
      mechanismSummary =
        'Midday UV-B exposure + fortified dietary fats improve cholecalciferol availability; severe deficits still warrant physician-guided dosing.';
    } else if (marker.code === 'VITAMIN_B12') {
      const b12Boost = sim.micronutrientSunFocus ? 1 : 0.25;
      deltaLowPct = b12Boost * 12.0;
      deltaHighPct = b12Boost * 28.0;
      mechanismSummary =
        'Targeted B12-fortified or bioavailable protein intake supports methylation and red-cell maturation; ask physician about targeted repletion if <250 pg/mL.';
    } else {
      const towardMid = ((marker.refLow + marker.refHigh) / 2 - marker.value) * metabolicImpulse * 0.25;
      const p1 = Number((marker.value + towardMid * 0.6).toFixed(1));
      const p2 = Number((marker.value + towardMid * 1.1).toFixed(1));
      return {
        code: marker.code,
        name: marker.name,
        currentValue: marker.value,
        unit: marker.unit,
        refLow: marker.refLow,
        refHigh: marker.refHigh,
        projectedLow: Math.min(p1, p2),
        projectedHigh: Math.max(p1, p2),
        projectedMid: Number(((p1 + p2) / 2).toFixed(1)),
        direction: Math.abs(towardMid) > 0.3 ? 'improving' : 'stable',
        mechanismSummary: 'Gradual systemic homeostatic support over a 12-week habit horizon.',
      };
    }

    const v1 = Number((marker.value * (1 + deltaLowPct / 100)).toFixed(marker.unit === '%' ? 2 : 1));
    const v2 = Number((marker.value * (1 + deltaHighPct / 100)).toFixed(marker.unit === '%' ? 2 : 1));
    const projectedLow = Math.min(v1, v2);
    const projectedHigh = Math.max(v1, v2);
    const projectedMid = Number(((projectedLow + projectedHigh) / 2).toFixed(marker.unit === '%' ? 2 : 1));
    const changedEnough = Math.abs(projectedMid - marker.value) / Math.max(Math.abs(marker.value), 1) >= 0.025;

    return {
      code: marker.code,
      name: marker.name,
      currentValue: marker.value,
      unit: marker.unit,
      refLow: marker.refLow,
      refHigh: marker.refHigh,
      projectedLow,
      projectedHigh,
      projectedMid,
      direction: changedEnough ? 'improving' : 'stable',
      mechanismSummary,
    };
  });
}

export function getRegionalNutritionSwaps(
  cuisine: CuisineProfile,
  diet: DietaryPattern,
  flaggedCodes: string[],
): NutritionSwap[] {
  const needsGlycemicLipid =
    flaggedCodes.some((c) => ['HBA1C', 'FASTING_GLUCOSE', 'TRIGLYCERIDES', 'LDL', 'ALT'].includes(c)) ||
    flaggedCodes.length === 0;
  const needsMicronutrient = flaggedCodes.some((c) => ['VITAMIN_D', 'VITAMIN_B12', 'FERRITIN', 'HEMOGLOBIN'].includes(c));

  const isPlantOnly = diet === 'vegan';
  const allowsFish = diet === 'omnivore' || diet === 'pescatarian';

  const catalog: Record<CuisineProfile, { metabolic: NutritionSwap[]; micro: NutritionSwap[] }> = {
    south_asian: {
      metabolic: [
        {
          targetCluster: 'Blood Sugar & Triglyceride Balance',
          replaceItem: 'Large white rice mounds or refined maida roti at lunch',
          withRegionalItem: 'Hand-pounded brown/red matta rice or jowar-besan (sorghum-chickpea) rotis + bowl of Moong dal & methi greens',
          timingTip: 'Eat your vegetables and dal/paneer for 5–10 minutes before starting rice or roti.',
          rationale: 'Lentil fiber and whole grains slow down sugar spikes and keep blood fats (triglycerides) from rising after lunch.',
        },
        {
          targetCluster: 'Liver & Cholesterol Care',
          replaceItem: 'Evening chai biscuits, fried namkeen, or samosa snacks',
          withRegionalItem: 'Roasted makhana (fox nuts) or spiced chana sundal with 6 soaked almonds & walnuts',
          timingTip: 'Pair with unsweetened ginger or cinnamon chai during your 4 PM desk break.',
          rationale: 'Cuts hidden bakery fats and afternoon sugar bursts that quietly raise liver workload (ALT).',
        },
      ],
      micro: [
        {
          targetCluster: 'Vitamin D & B12 Energy Boost',
          replaceItem: 'Tea-or-coffee-only rushed breakfast',
          withRegionalItem: isPlantOnly
            ? 'B12/D-fortified soy or millet curd bowl with sesame-flax chutney & UV-exposed mushrooms'
            : allowsFish
              ? 'Grilled masala mackerel/sardines or 2-egg bhurji + fortified dahi (curd)'
              : 'Fortified low-fat dahi (curd), paneer bhurji with nutritional yeast & UV-exposed mushrooms',
          timingTip: 'Pair with a 15–20 minute late-morning outdoor sunlight walk before noon.',
          rationale: 'Rebuilds Vitamin B12 and Vitamin D stores to help clear 3 PM fatigue and brain fog.',
        },
      ],
    },
    mediterranean: {
      metabolic: [
        {
          targetCluster: 'Blood Sugar & Triglyceride Balance',
          replaceItem: 'White bread/pasta lunches with sweetened dressings',
          withRegionalItem: 'Farro or chickpea-lentil tabbouleh tossed with extra-virgin olive oil, arugula, and roasted vegetables',
          timingTip: 'Follow lunch with a 15-minute brisk walk so working muscles soak up blood sugar naturally.',
          rationale: 'Olive oil and lentil fiber steady afternoon blood sugar and help lower triglycerides.',
        },
        {
          targetCluster: 'Liver & Cholesterol Care',
          replaceItem: 'Processed deli meats or sweet pastry afternoon snacks',
          withRegionalItem: allowsFish
            ? 'Grilled wild sardines/salmon or lupini beans with walnuts and olives'
            : 'Hummus with crisp cucumber/carrot sticks, Kalamata olives, and raw walnuts',
          timingTip: 'Finish dinner at least 3 hours before bedtime for deeper overnight recovery.',
          rationale: 'Healthy omega-3 fats and walnuts help support protective HDL cholesterol and liver health.',
        },
      ],
      micro: [
        {
          targetCluster: 'Vitamin D & B12 Energy Boost',
          replaceItem: 'Espresso-and-croissant morning routine',
          withRegionalItem: isPlantOnly
            ? 'Fortified oat-yogurt bowl with tahini, pumpkin seeds, and nutritional yeast savory toast'
            : allowsFish
              ? 'Poached eggs or smoked trout over whole-grain sourdough with sautéed spinach'
              : 'Strained Greek yogurt with walnuts, tahini sourdough toast, and UV-exposed mushrooms',
          timingTip: 'Pair breakfast healthy fats with Vitamin D foods so your body absorbs it well.',
          rationale: 'Supports Vitamin D and B12 levels linked to afternoon focus and steady energy.',
        },
      ],
    },
    east_asian: {
      metabolic: [
        {
          targetCluster: 'Blood Sugar & Triglyceride Balance',
          replaceItem: 'Large bowls of polished jasmine/white sushi rice or instant noodles',
          withRegionalItem: '50/50 purple multigrain rice & buckwheat soba paired with steamed edamame, bok choy, and tofu/fish',
          timingTip: 'Start lunch with wakame-miso vegetable soup and greens before eating rice or noodles.',
          rationale: 'Fiber-rich buckwheat and edamame slow down sugar spikes and help lower blood fats.',
        },
        {
          targetCluster: 'Liver & Cholesterol Care',
          replaceItem: 'Sweetened milk teas, bubble tea, or sugary sauces',
          withRegionalItem: 'Unsweetened roasted barley or green tea with roasted nori, edamame, and pumpkin seeds',
          timingTip: 'Swap sugary afternoon drinks before 2 PM for steadier energy and deeper sleep.',
          rationale: 'Cuts liquid sugar—the fastest trigger for extra liver fat and rising ALT.',
        },
      ],
      micro: [
        {
          targetCluster: 'Vitamin D & B12 Energy Boost',
          replaceItem: 'Plain white rice porridge (congee) without protein or vitamin toppings',
          withRegionalItem: isPlantOnly
            ? 'Savory tofu & edamame congee topped with sun-dried shiitake mushrooms and fortified soy milk'
            : allowsFish
              ? 'Grilled miso mackerel (saba) or salmon with sun-dried shiitake mushrooms and soft-boiled egg'
              : 'Silken tofu & cottage-cheese scramble with sun-dried shiitake mushrooms and B12-fortified soy milk',
          timingTip: 'Sun-dried shiitake mushrooms naturally add Vitamin D alongside healthy fats.',
          rationale: 'Helps rebuild B12 and Vitamin D stores drained by long indoor office hours.',
        },
      ],
    },
    latin_american: {
      metabolic: [
        {
          targetCluster: 'Blood Sugar & Triglyceride Balance',
          replaceItem: 'Refined flour tortillas, white rice mounds, and sweetened aguas frescas',
          withRegionalItem: 'Whole corn tortillas, black beans (frijoles negros), avocado pico de gallo, and nopales/chayote',
          timingTip: 'Make black beans or nopales (cactus greens) the main fiber base of lunch.',
          rationale: 'High soluble fiber in black beans and nopales keeps post-lunch blood sugar smooth.',
        },
        {
          targetCluster: 'Liver & Cholesterol Care',
          replaceItem: 'Fried plantain chips or sweet pastries in the afternoon',
          withRegionalItem: 'Crisp jicama sticks with lime, pepitas (pumpkin seeds), and guacamole',
          timingTip: 'Keep a small handful of pepitas at your desk to avoid 4 PM sugar cravings.',
          rationale: 'Swaps fried starches for heart-friendly avocado fats and mineral-rich seeds.',
        },
      ],
      micro: [
        {
          targetCluster: 'Vitamin D & B12 Energy Boost',
          replaceItem: 'Sweetened coffee and white bread breakfast',
          withRegionalItem: isPlantOnly
            ? 'Spiced tofu scramble with black beans, nutritional yeast salsa, and fortified plant milk'
            : allowsFish
              ? 'Huevos rancheros or ceviche-style fish tostada on baked corn tortilla with avocado'
              : 'Black bean & queso fresco breakfast bowl with avocado, pumpkin seeds, and fortified milk',
          timingTip: 'Pair with a 15-minute morning outdoor walk before sitting down at your desk.',
          rationale: 'Supports B12 and Vitamin D levels for clear daytime energy.',
        },
      ],
    },
    middle_eastern: {
      metabolic: [
        {
          targetCluster: 'Blood Sugar & Triglyceride Balance',
          replaceItem: 'White pita baskets and sweetened mint tea with pastries',
          withRegionalItem: 'Freekeh or bulgur Mujadara (lentils & herbs) with parsley-sumac salad and olive oil',
          timingTip: 'Eat olive-oil dressed greens first at the start of lunch.',
          rationale: 'Whole grain freekeh and lentils keep 3-month blood sugar (HbA1c) steady.',
        },
        {
          targetCluster: 'Liver & Cholesterol Care',
          replaceItem: 'Deep-fried falafel wraps or syrup-soaked sweets on weekdays',
          withRegionalItem: 'Oven-baked herb falafel or grilled halloumi/fish with baba ganoush, tahini, and pistachios',
          timingTip: 'Keep unsalted pistachios and unsweetened cardamom tea for afternoon focus.',
          rationale: 'Tahini and pistachios support healthy HDL/LDL cholesterol balance.',
        },
      ],
      micro: [
        {
          targetCluster: 'Vitamin D & B12 Energy Boost',
          replaceItem: 'Plain morning flatbread with sweet tea',
          withRegionalItem: isPlantOnly
            ? 'Chickpea shakshuka with tahini drizzle, UV-exposed mushrooms, and fortified plant yogurt'
            : allowsFish
              ? 'Tomato-pepper shakshuka with poached eggs or grilled sardines and labneh'
              : 'Warm chickpea & halloumi skillet with fortified labneh, mushrooms, and za’atar olive oil',
          timingTip: 'Enjoy Vitamin D foods alongside olive oil or tahini for better absorption.',
          rationale: 'Targets low Vitamin D and borderline B12 common in indoor desk routines.',
        },
      ],
    },
    western_plant: {
      metabolic: [
        {
          targetCluster: 'Blood Sugar & Triglyceride Balance',
          replaceItem: 'White bagel/sandwich lunches and sugary coffee syrups',
          withRegionalItem: 'Quinoa-lentil bowl with roasted Brussels sprouts, hemp hearts, avocado, and vinaigrette',
          timingTip: 'Start lunch with greens dressed in olive oil & vinegar before eating starches.',
          rationale: 'Plant protein and soluble fiber keep afternoon blood sugar and blood fats lower.',
        },
        {
          targetCluster: 'Liver & Cholesterol Care',
          replaceItem: 'Processed snack bars or refined crackers',
          withRegionalItem: 'Chia-flax yogurt/pudding with berries and raw walnuts, or roasted edamame',
          timingTip: 'Pair with a 5-minute standing stretch or walk every hour of desk work.',
          rationale: 'Plant omega-3 fats from walnuts and chia gently support liver recovery.',
        },
      ],
      micro: [
        {
          targetCluster: 'Vitamin D & B12 Energy Boost',
          replaceItem: 'Plain toast or unfortified smoothie lacking B12 and Vitamin D',
          withRegionalItem: isPlantOnly
            ? 'Fortified unsweetened soy yogurt with nutritional yeast savory oats, walnuts, and UV mushrooms'
            : allowsFish
              ? 'Wild salmon & sprouted-grain avocado toast or pasture-raised eggs with sautéed kale'
              : 'Fortified Greek yogurt & kefir bowl with walnuts, berries, and ground flaxseed',
          timingTip: 'Check that your yogurt or milk label lists added Vitamin B12 and Vitamin D.',
          rationale: 'Helps prevent quiet B12 and Vitamin D dips common in busy professionals.',
        },
      ],
    },
  };

  const selected = catalog[cuisine] || catalog.south_asian;
  const results: NutritionSwap[] = [];
  if (needsGlycemicLipid) results.push(...selected.metabolic);
  if (needsMicronutrient || results.length < 3) results.push(...selected.micro);
  return results.slice(0, 4);
}

export interface PlainBiomarkerGuide {
  friendlyName: string;
  labName: string;
  whatItMeasures: string;
}

const PLAIN_BIOMARKER_GUIDES: Record<string, { friendlyName: string; whatItMeasures: string }> = {
  HBA1C: {
    friendlyName: '3-Month Blood Sugar Average',
    whatItMeasures: 'Shows how steady your blood sugar stayed over the past 90 days—not just on test morning.',
  },
  FASTING_GLUCOSE: {
    friendlyName: 'Morning Fasting Blood Sugar',
    whatItMeasures: 'Measures your baseline blood sugar after an overnight fast.',
  },
  TRIGLYCERIDES: {
    friendlyName: 'Blood Fats from Extra Sugars & Carbs',
    whatItMeasures: 'Energy fats in your blood that rise with refined carbs, sugary drinks, and long sitting hours.',
  },
  HDL: {
    friendlyName: 'Protective ("Good") Cholesterol',
    whatItMeasures: 'Helps clear extra cholesterol from blood vessels—higher is generally more protective.',
  },
  LDL: {
    friendlyName: 'Plaque-Building ("Lousy") Cholesterol',
    whatItMeasures: 'Cholesterol particles that can build up in arteries over time—lower is gentler on the heart.',
  },
  TOTAL_CHOLESTEROL: {
    friendlyName: 'Overall Blood Cholesterol',
    whatItMeasures: 'Combined sum of your protective HDL, LDL, and other blood fats.',
  },
  VITAMIN_D: {
    friendlyName: 'Sunshine & Immunity Vitamin',
    whatItMeasures: 'Essential for steady daytime energy, bone strength, mood, and immune health.',
  },
  VITAMIN_B12: {
    friendlyName: 'Nerve, Focus & Energy Vitamin',
    whatItMeasures: 'Powers nerve signals and red blood cells; borderline-low levels often cause 3 PM fatigue and brain fog.',
  },
  FERRITIN: {
    friendlyName: 'Stored Iron Reserve',
    whatItMeasures: 'Shows how much backup iron your body has saved for energy and oxygen transport.',
  },
  ALT: {
    friendlyName: 'Liver Workload Enzyme',
    whatItMeasures: 'A gentle early signal that rises when the liver processes extra fat, sugar, or medications.',
  },
  AST: {
    friendlyName: 'Liver & Muscle Enzyme',
    whatItMeasures: 'Checked alongside ALT to gauge overall liver and muscle recovery.',
  },
  GGT: {
    friendlyName: 'Liver Bile & Metabolic Enzyme',
    whatItMeasures: 'Reflects liver workload and oxidative stress.',
  },
  TSH: {
    friendlyName: 'Thyroid Metabolism Signal',
    whatItMeasures: 'Controls how fast or slow your body burns energy, regulates temperature, and stays alert.',
  },
  CREATININE: {
    friendlyName: 'Kidney Filtering Check',
    whatItMeasures: 'Shows how smoothly your kidneys filter everyday muscle waste from your blood.',
  },
  URIC_ACID: {
    friendlyName: 'Uric Acid Balance',
    whatItMeasures: 'Byproduct of food and cell breakdown; keeping it balanced protects joints and kidneys.',
  },
  HEMOGLOBIN: {
    friendlyName: 'Oxygen-Carrying Red Blood Cell Level',
    whatItMeasures: 'Carries fresh oxygen from your lungs to your brain and muscles; low levels cause tiredness.',
  },
  HS_CRP: {
    friendlyName: 'Body Inflammation Signal',
    whatItMeasures: 'Measures low-grade background inflammation across blood vessels and tissues.',
  },
};

export function getPlainBiomarkerGuide(marker: Pick<BiomarkerRecord, 'code' | 'name' | 'category'>): PlainBiomarkerGuide {
  const known = PLAIN_BIOMARKER_GUIDES[marker.code];
  if (known) {
    return {
      friendlyName: known.friendlyName,
      labName: marker.name,
      whatItMeasures: known.whatItMeasures,
    };
  }
  return {
    friendlyName: marker.name,
    labName: marker.code.replace(/_/g, ' '),
    whatItMeasures: `Part of your ${marker.category.toLowerCase()} checkup panel.`,
  };
}

export function formatPlainYoYChange(marker: Pick<BiomarkerRecord, 'value' | 'unit' | 'previousValue' | 'yoyDeltaPct'>): string | null {
  if (typeof marker.previousValue !== 'number' || typeof marker.yoyDeltaPct !== 'number') {
    return null;
  }
  const absPct = Math.abs(marker.yoyDeltaPct);
  if (absPct < 3) {
    return `Steady vs last year (${marker.previousValue} ${marker.unit})`;
  }
  const directionWord = marker.yoyDeltaPct > 0 ? 'Up' : 'Down';
  const sign = marker.yoyDeltaPct > 0 ? '+' : '';
  return `${directionWord} from ${marker.previousValue} ${marker.unit} last year (${sign}${marker.yoyDeltaPct.toFixed(1)}%)`;
}
