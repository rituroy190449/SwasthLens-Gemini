export type RiskTier = 'optimal' | 'lifestyle_drift' | 'doctor_consult';

export type CuisineProfile =
  | 'south_asian'
  | 'mediterranean'
  | 'east_asian'
  | 'latin_american'
  | 'middle_eastern'
  | 'western_plant';

export type DietaryPattern = 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian';

export type BiomarkerCategory =
  | 'Glycemic & Metabolic'
  | 'Lipid & Cardiovascular'
  | 'Micronutrients & Energy'
  | 'Hepatic (Liver)'
  | 'Renal & Electrolytes'
  | 'Thyroid & Hormonal'
  | 'Hematology (CBC)';

export interface DailyContext {
  preferredCuisine: CuisineProfile;
  dietaryPattern: DietaryPattern;
  deskHoursPerDay: number;
  sleepHoursPerDay: number;
  activeMinutesPerDay: number;
  symptoms: string[];
}

export interface BiomarkerRecord {
  code: string;
  name: string;
  category: BiomarkerCategory;
  value: number;
  unit: string;
  refLow: number;
  refHigh: number;
  optimalLow?: number;
  optimalHigh?: number;
  previousValue?: number;
  previousDate?: string;
  yoyDeltaAbs?: number;
  yoyDeltaPct?: number;
  tier: RiskTier;
  urgentPanic?: boolean;
  clinicalNote: string;
}

export interface ReasoningStep {
  stepNumber: number;
  stage: string;
  title: string;
  linkedMarkers: string[];
  tier: RiskTier;
  inference: string;
  evidenceBasis: string;
}

export interface NutritionSwap {
  targetCluster: string;
  replaceItem: string;
  withRegionalItem: string;
  timingTip: string;
  rationale: string;
}

export interface HealthCheckupReport {
  id: string;
  uid?: string;
  reportDate: string;
  previousReportDate?: string;
  labProviderLabel: string;
  overallTier: RiskTier;
  urgentFlag: boolean;
  urgentBannerMessage?: string;
  summaryHeadline: string;
  preferredCuisine: CuisineProfile;
  dietaryPattern: DietaryPattern;
  deskHoursPerDay: number;
  sleepHoursPerDay: number;
  activeMinutesPerDay?: number;
  symptoms: string[];
  biomarkers: BiomarkerRecord[];
  reasoningTrace: ReasoningStep[];
  nutritionSwaps: NutritionSwap[];
  doctorQuestions: string[];
  personalNote: string;
  isSample?: boolean;
}

export interface SimulationParams {
  deskHoursPerDay: number;
  activeMinutesPerDay: number;
  sleepHoursPerDay: number;
  refinedCarbReductionPct: number;
  micronutrientSunFocus: boolean;
  preferredCuisine: CuisineProfile;
  dietaryPattern: DietaryPattern;
}

export interface SimulatedMarkerProjection {
  code: string;
  name: string;
  currentValue: number;
  unit: string;
  refLow: number;
  refHigh: number;
  projectedLow: number;
  projectedHigh: number;
  projectedMid: number;
  direction: 'improving' | 'stable' | 'needs_clinical_care';
  mechanismSummary: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  guardrailTriggered?: boolean;
  timestamp: string;
}

export const CUISINE_LABELS: Record<CuisineProfile, string> = {
  south_asian: 'South Asian & Indian Regional',
  mediterranean: 'Mediterranean',
  east_asian: 'East Asian',
  latin_american: 'Latin American',
  middle_eastern: 'Middle Eastern & Levantine',
  western_plant: 'Western Plant-Forward',
};

export const DIET_LABELS: Record<DietaryPattern, string> = {
  vegetarian: 'Vegetarian',
  omnivore: 'Non-Veg (All Foods)',
  pescatarian: 'Fish & Veg',
  vegan: '100% Plant-Based',
};

export interface DietChoiceOption {
  id: DietaryPattern;
  label: string;
  includesHint: string;
}

export const DIET_OPTIONS: DietChoiceOption[] = [
  {
    id: 'vegetarian',
    label: 'Vegetarian',
    includesHint: 'Dairy & plants (no eggs)',
  },
  {
    id: 'omnivore',
    label: 'Non-Veg (All Foods)',
    includesHint: 'Meat, fish, eggs & dairy',
  },
  {
    id: 'pescatarian',
    label: 'Fish & Veg',
    includesHint: 'Seafood, eggs & dairy',
  },
  {
    id: 'vegan',
    label: '100% Plant-Based',
    includesHint: 'Vegan (no dairy or eggs)',
  },
];

export const COMMON_SYMPTOMS: string[] = [
  'Afternoon fatigue (3 PM crash)',
  'Brain fog / low focus',
  'Unrefreshing sleep',
  'Muscle cramps or tingling',
  'Post-meal bloating',
  'Hair thinning / brittle nails',
  'Elevated resting stress',
];
