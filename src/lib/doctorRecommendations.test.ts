import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROWSABLE_DOCTOR_SPECIALTIES,
  getSurgeonGuidanceNote,
  recommendDoctorSpecialties,
} from './doctorRecommendations.ts';
import { createSampleExecutiveCheckup } from './sampleCheckups.ts';
import type { BiomarkerRecord } from './clinicalTypes.ts';

test('recommends General Physician, Endocrinologist, Orthopedic, Cardiologist & Gastro for sample checkup', () => {
  const sample = createSampleExecutiveCheckup('south_asian', 'vegetarian');
  const recs = recommendDoctorSpecialties(sample.biomarkers, [
    'Afternoon fatigue (3 PM crash)',
    'Muscle cramps or tingling',
  ]);

  assert.ok(recs.length >= 4, 'Expected multiple relevant specialists for multi-marker drift');
  const ids = recs.map((r) => r.id);
  assert.ok(ids.includes('general_physician'), 'Should always include General Physician');
  assert.ok(ids.includes('orthopedic'), 'Low Vitamin D + muscle cramps should recommend Orthopedic');
  assert.ok(ids.includes('endocrinologist'), 'Elevated HbA1c should recommend Endocrinologist');
  assert.ok(ids.includes('cardiologist'), 'Elevated Triglycerides should recommend Cardiologist');
  assert.ok(ids.includes('gastroenterologist'), 'Borderline ALT should recommend Gastroenterologist');
});

test('all optimal biomarkers recommend only General Physician for routine annual review', () => {
  const healthyPanel: BiomarkerRecord[] = [
    {
      code: 'HBA1C',
      name: 'HbA1c',
      category: 'Glycemic & Metabolic',
      value: 5.1,
      unit: '%',
      refLow: 4.0,
      refHigh: 5.6,
      tier: 'optimal',
      clinicalNote: 'Steady blood sugar.',
    },
    {
      code: 'VITAMIN_D',
      name: 'Vitamin D',
      category: 'Micronutrients & Energy',
      value: 45,
      unit: 'ng/mL',
      refLow: 30,
      refHigh: 100,
      tier: 'optimal',
      clinicalNote: 'Healthy Vitamin D.',
    },
  ];

  const recs = recommendDoctorSpecialties(healthyPanel, []);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].id, 'general_physician');
  assert.equal(recs[0].urgency, 'First-Stop Review');
});

test('browsable catalog includes orthopedic and general surgeon options explicitly', () => {
  const ids = BROWSABLE_DOCTOR_SPECIALTIES.map((s) => s.id);
  assert.ok(ids.includes('orthopedic'));
  assert.ok(ids.includes('general_surgeon'));
  assert.ok(ids.includes('general_physician'));

  const note = getSurgeonGuidanceNote([]);
  assert.match(note, /not surgery/i);
});
