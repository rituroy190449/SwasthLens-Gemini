import { getPlainBiomarkerGuide } from './clinicalMath.ts';
import type { BiomarkerRecord, RiskTier } from './clinicalTypes.ts';

export type DoctorSpecialtyId =
  | 'general_physician'
  | 'endocrinologist'
  | 'cardiologist'
  | 'orthopedic'
  | 'gastroenterologist'
  | 'nephrologist'
  | 'hematologist'
  | 'general_surgeon';

export type RecommendationUrgency = 'Recommended Visit' | 'Helpful Specialist' | 'First-Stop Review' | 'Browse Option';

export interface DoctorSpecialtyOption {
  id: DoctorSpecialtyId;
  shortLabel: string;
  fullTitle: string;
  everydayRole: string;
  searchQueryTerm: string;
}

export interface DoctorSpecialtyRecommendation extends DoctorSpecialtyOption {
  urgency: RecommendationUrgency;
  tier: RiskTier;
  triggeredBy: string[];
  whyVisit: string;
  whatToExpect: string;
}

export const DOCTOR_SPECIALTY_CATALOG: Record<DoctorSpecialtyId, DoctorSpecialtyOption> = {
  general_physician: {
    id: 'general_physician',
    shortLabel: 'General Physician',
    fullTitle: 'General Physician / Internal Medicine',
    everydayRole: 'Overall annual blood report review, vitamin plans & referrals',
    searchQueryTerm: 'General Physician Internal Medicine doctor clinic',
  },
  endocrinologist: {
    id: 'endocrinologist',
    shortLabel: 'Endocrinologist',
    fullTitle: 'Endocrinologist & Diabetologist (Sugar & Hormones)',
    everydayRole: 'HbA1c, fasting blood sugar, insulin resistance & thyroid (TSH)',
    searchQueryTerm: 'Endocrinologist Diabetologist doctor clinic',
  },
  cardiologist: {
    id: 'cardiologist',
    shortLabel: 'Cardiologist',
    fullTitle: 'Preventive Cardiologist (Heart & Cholesterol)',
    everydayRole: 'High triglycerides, LDL/HDL cholesterol & blood vessel health',
    searchQueryTerm: 'Preventive Cardiologist Heart Specialist clinic',
  },
  orthopedic: {
    id: 'orthopedic',
    shortLabel: 'Orthopedic',
    fullTitle: 'Orthopedic Specialist (Bone, Joint & Muscle Health)',
    everydayRole: 'Low Vitamin D / calcium bone strength, joint aches & muscle cramps',
    searchQueryTerm: 'Orthopedic Specialist Bone and Joint clinic',
  },
  gastroenterologist: {
    id: 'gastroenterologist',
    shortLabel: 'Liver & Gastro',
    fullTitle: 'Gastroenterologist / Hepatologist (Liver & Digestion)',
    everydayRole: 'Elevated liver enzymes (ALT, AST, GGT), fatty liver & bloating',
    searchQueryTerm: 'Gastroenterologist Hepatologist Liver Specialist clinic',
  },
  nephrologist: {
    id: 'nephrologist',
    shortLabel: 'Kidney Specialist',
    fullTitle: 'Nephrologist (Kidney & Uric Acid Specialist)',
    everydayRole: 'Creatinine filtering checks, uric acid balance & kidney care',
    searchQueryTerm: 'Nephrologist Kidney Specialist clinic',
  },
  hematologist: {
    id: 'hematologist',
    shortLabel: 'Blood Specialist',
    fullTitle: 'Hematologist (Anemia, Iron & B12 Blood Care)',
    everydayRole: 'Low hemoglobin, stored iron (ferritin) & persistent B12 deficiency',
    searchQueryTerm: 'Hematologist clinic',
  },
  general_surgeon: {
    id: 'general_surgeon',
    shortLabel: 'General Surgeon',
    fullTitle: 'General Surgeon (Procedures, Gallbladder & Hernia Care)',
    everydayRole: 'Consulted only when imaging or a physician finds a physical issue needing surgery',
    searchQueryTerm: 'General Surgeon clinic hospital',
  },
};

export const BROWSABLE_DOCTOR_SPECIALTIES: DoctorSpecialtyOption[] = [
  DOCTOR_SPECIALTY_CATALOG.general_physician,
  DOCTOR_SPECIALTY_CATALOG.endocrinologist,
  DOCTOR_SPECIALTY_CATALOG.orthopedic,
  DOCTOR_SPECIALTY_CATALOG.cardiologist,
  DOCTOR_SPECIALTY_CATALOG.gastroenterologist,
  DOCTOR_SPECIALTY_CATALOG.general_surgeon,
  DOCTOR_SPECIALTY_CATALOG.nephrologist,
  DOCTOR_SPECIALTY_CATALOG.hematologist,
];

function worstTierOf(markers: BiomarkerRecord[]): RiskTier {
  if (markers.some((m) => m.tier === 'doctor_consult')) return 'doctor_consult';
  if (markers.some((m) => m.tier === 'lifestyle_drift')) return 'lifestyle_drift';
  return 'optimal';
}

function friendlyNames(markers: BiomarkerRecord[]): string[] {
  return markers.map((m) => `${getPlainBiomarkerGuide(m).friendlyName} (${m.value} ${m.unit})`);
}

/**
 * Deterministically maps blood panel biomarkers and self-reported daily symptoms
 * to plain-English medical specialist recommendations, ordered by clinical relevance.
 */
export function recommendDoctorSpecialties(
  biomarkers: BiomarkerRecord[],
  symptoms: string[] = [],
): DoctorSpecialtyRecommendation[] {
  const flagged = biomarkers.filter((m) => m.tier !== 'optimal');
  const consultMarkers = biomarkers.filter((m) => m.tier === 'doctor_consult');
  const recommendations: DoctorSpecialtyRecommendation[] = [];

  // 1. Always anchor with a General Physician / Internal Medicine doctor as the coordinated first stop
  const gpTier: RiskTier =
    consultMarkers.length > 0
      ? 'doctor_consult'
      : flagged.length > 0
        ? 'lifestyle_drift'
        : 'optimal';

  recommendations.push({
    ...DOCTOR_SPECIALTY_CATALOG.general_physician,
    urgency: consultMarkers.length > 0 ? 'Recommended Visit' : 'First-Stop Review',
    tier: gpTier,
    triggeredBy:
      flagged.length > 0
        ? friendlyNames(flagged.slice(0, 3))
        : ['Annual preventive health checkup'],
    whyVisit:
      flagged.length > 0
        ? 'Best first doctor to visit. A General Physician reviews all your blood markers together, prescribes safe Vitamin D or B12 repletion doses if needed, and coordinates any specialist follow-up.'
        : 'Ideal for a routine annual preventive check-in to confirm your healthy numbers and keep your baseline steady.',
    whatToExpect:
      '10–15 minute review of your full lab sheet, blood pressure check, and targeted re-test timeline (usually 12 weeks).',
  });

  // 2. Endocrinologist / Diabetologist (HbA1c, Fasting Glucose, TSH)
  const endocrineMarkers = flagged.filter((m) =>
    ['HBA1C', 'FASTING_GLUCOSE', 'TSH'].includes(m.code),
  );
  if (endocrineMarkers.length > 0) {
    const tier = worstTierOf(endocrineMarkers);
    recommendations.push({
      ...DOCTOR_SPECIALTY_CATALOG.endocrinologist,
      urgency: tier === 'doctor_consult' ? 'Recommended Visit' : 'Helpful Specialist',
      tier,
      triggeredBy: friendlyNames(endocrineMarkers),
      whyVisit:
        tier === 'doctor_consult'
          ? 'Your blood sugar or thyroid markers cross the doctor-review threshold. An Endocrinologist specializes in reversing metabolic drift and fine-tuning blood sugar or thyroid balance early.'
          : 'Helpful if your 3-month blood sugar (HbA1c) or thyroid signal keeps creeping upward across annual checkups despite diet changes.',
      whatToExpect:
        'Focused review of fasting insulin/glucose trends, meal timing, and whether medical therapy or structured lifestyle care is best.',
    });
  }

  // 3. Orthopedic Specialist (Low Vitamin D + bone/muscle cramps/fatigue symptoms)
  const vitDMarkers = flagged.filter((m) => m.code === 'VITAMIN_D');
  const hasMusculoskeletalSymptoms = symptoms.some((s) =>
    /muscle|cramp|tingl|joint|bone|back|pain|fatigue/i.test(s),
  );
  if (
    vitDMarkers.some((m) => m.tier === 'doctor_consult') ||
    (vitDMarkers.length > 0 && hasMusculoskeletalSymptoms)
  ) {
    const tier = worstTierOf(vitDMarkers);
    recommendations.push({
      ...DOCTOR_SPECIALTY_CATALOG.orthopedic,
      urgency: tier === 'doctor_consult' ? 'Recommended Visit' : 'Helpful Specialist',
      tier,
      triggeredBy: [
        ...friendlyNames(vitDMarkers),
        ...(hasMusculoskeletalSymptoms ? ['Muscle/bone discomfort or desk stiffness'] : []),
      ],
      whyVisit:
        'Low Vitamin D weakens calcium absorption and often causes bone aches, back/neck stiffness during long desk hours, or muscle cramps. An Orthopedic specialist checks bone & joint strength alongside Vitamin D recovery.',
      whatToExpect:
        'Posture, joint, and bone-density evaluation plus safe Vitamin D3 + calcium replenishment guidance.',
    });
  }

  // 4. Preventive Cardiologist (LDL, Triglycerides, HDL, TOTAL_CHOLESTEROL, HS_CRP)
  const cardioMarkers = flagged.filter((m) =>
    ['TRIGLYCERIDES', 'LDL', 'HDL', 'TOTAL_CHOLESTEROL', 'HS_CRP'].includes(m.code),
  );
  if (cardioMarkers.length > 0) {
    const tier = worstTierOf(cardioMarkers);
    recommendations.push({
      ...DOCTOR_SPECIALTY_CATALOG.cardiologist,
      urgency: tier === 'doctor_consult' ? 'Recommended Visit' : 'Helpful Specialist',
      tier,
      triggeredBy: friendlyNames(cardioMarkers),
      whyVisit:
        tier === 'doctor_consult'
          ? 'Your cholesterol or blood-fat numbers warrant a dedicated heart-health check to protect your arteries long term.'
          : 'Consider a preventive heart consult if triglycerides or LDL stay elevated after 12 weeks of food and walking adjustments, or if heart conditions run in your family.',
      whatToExpect:
        'Cardiovascular risk check, blood pressure & lipid ratio review, and personalized heart-protective nutrition advice.',
    });
  }

  // 5. Gastroenterologist / Hepatologist (ALT, AST, GGT + bloating)
  const liverMarkers = flagged.filter((m) => ['ALT', 'AST', 'GGT'].includes(m.code));
  if (liverMarkers.length > 0) {
    const tier = worstTierOf(liverMarkers);
    recommendations.push({
      ...DOCTOR_SPECIALTY_CATALOG.gastroenterologist,
      urgency: tier === 'doctor_consult' ? 'Recommended Visit' : 'Helpful Specialist',
      tier,
      triggeredBy: friendlyNames(liverMarkers),
      whyVisit:
        'Mildly raised liver enzymes (ALT/AST) often reflect extra fat or sugar workload in the liver. A Gastroenterologist or Liver Specialist can check if a simple painless liver ultrasound is helpful.',
      whatToExpect:
        'Digestive & liver wellness review, medication/supplement check, and optional abdominal ultrasound if enzymes stay elevated.',
    });
  }

  // 6. Nephrologist (CREATININE, URIC_ACID)
  const kidneyMarkers = flagged.filter((m) => ['CREATININE', 'URIC_ACID'].includes(m.code));
  if (kidneyMarkers.length > 0) {
    const tier = worstTierOf(kidneyMarkers);
    recommendations.push({
      ...DOCTOR_SPECIALTY_CATALOG.nephrologist,
      urgency: tier === 'doctor_consult' ? 'Recommended Visit' : 'Helpful Specialist',
      tier,
      triggeredBy: friendlyNames(kidneyMarkers),
      whyVisit:
        'Checks kidney filtration and uric acid balance—especially important to prevent gout joint flares and protect long-term kidney health.',
      whatToExpect:
        'Hydration, kidney filtration (eGFR), and uric-acid review.',
    });
  }

  // 7. Hematologist (HEMOGLOBIN, FERRITIN, severe VITAMIN_B12)
  const bloodMarkers = flagged.filter(
    (m) =>
      m.code === 'HEMOGLOBIN' ||
      m.code === 'FERRITIN' ||
      (m.code === 'VITAMIN_B12' && m.tier === 'doctor_consult'),
  );
  if (bloodMarkers.length > 0) {
    const tier = worstTierOf(bloodMarkers);
    recommendations.push({
      ...DOCTOR_SPECIALTY_CATALOG.hematologist,
      urgency: tier === 'doctor_consult' ? 'Recommended Visit' : 'Helpful Specialist',
      tier,
      triggeredBy: friendlyNames(bloodMarkers),
      whyVisit:
        'Helps pinpoint and correct low hemoglobin, stored iron, or deep Vitamin B12 shortages when fatigue or tingling persists.',
      whatToExpect:
        'Detailed red-blood-cell, iron-store, and B12 absorption assessment.',
    });
  }

  // Sort so urgent 'Recommended Visit' items appear right alongside or ahead of optional follow-ups, keeping General Physician in top 2
  const priorityWeight: Record<RecommendationUrgency, number> = {
    'Recommended Visit': 0,
    'First-Stop Review': 1,
    'Helpful Specialist': 2,
    'Browse Option': 3,
  };

  return recommendations.sort((a, b) => priorityWeight[a.urgency] - priorityWeight[b.urgency]);
}

/**
 * Explains in plain everyday English whether a Surgeon is needed for blood test results.
 */
export function getSurgeonGuidanceNote(biomarkers: BiomarkerRecord[]): string {
  const hasLiverOrKidneyConsult = biomarkers.some(
    (m) =>
      ['ALT', 'AST', 'GGT', 'CREATININE', 'URIC_ACID'].includes(m.code) &&
      m.tier === 'doctor_consult',
  );
  if (hasLiverOrKidneyConsult) {
    return 'Routine blood shifts do not require a surgeon on their own—start with a General Physician or Specialist first. A General Surgeon is only consulted if an ultrasound or physician later identifies gallstones, kidney stones, or a physical condition.';
  }
  return 'Good news: blood-test shifts (like blood sugar, cholesterol, or vitamins) are treated with medical & lifestyle care, not surgery. You can still use the "General Surgeon" filter below anytime if you need a surgical clinic nearby.';
}
