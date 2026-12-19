import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrbitSystemNodes,
  createBioStreamParticles,
  sampleVitalPulseWave,
  stepBioStreamParticles,
  stepOrbitSystemNodes,
} from './bioStreamPhysics.ts';
import { createSampleExecutiveCheckup } from './sampleCheckups.ts';

test('createBioStreamParticles seeds depth-sorted biomarker carriers and ambient cells', () => {
  const sample = createSampleExecutiveCheckup();
  const particles = createBioStreamParticles(sample.biomarkers, 16);

  assert.equal(particles.length, sample.biomarkers.length + 16);

  // Verify z-depth ascending sort so foreground labeled markers render cleanly above background cells
  for (let i = 1; i < particles.length; i++) {
    assert.ok(
      particles[i].z >= particles[i - 1].z,
      'Particles must remain sorted back-to-front by z depth',
    );
  }

  const labeled = particles.filter((p) => Boolean(p.label));
  assert.equal(labeled.length, sample.biomarkers.length);
  assert.ok(labeled.some((p) => p.label?.includes('HbA1c')));
});

test('stepBioStreamParticles advances real-time particle positions smoothly and wraps horizontally', () => {
  const sample = createSampleExecutiveCheckup();
  const initial = createBioStreamParticles(sample.biomarkers.slice(0, 4), 4);
  const stepped = stepBioStreamParticles(initial, 0.032, 1.2, {
    x: 0.5,
    y: 0.5,
    active: true,
  });

  assert.equal(stepped.length, initial.length);
  // Every particle must move forward or wrap cleanly within [-0.09, 1.09]
  for (let i = 0; i < stepped.length; i++) {
    assert.notEqual(stepped[i].x, initial[i].x);
    assert.ok(stepped[i].x >= -0.09 && stepped[i].x <= 1.09);
    assert.ok(stepped[i].y >= 0.08 && stepped[i].y <= 0.92);
  }
});

test('sampleVitalPulseWave and orbit system nodes produce bounded, real-time animated coordinates', () => {
  for (let t = 0; t <= 2.0; t += 0.25) {
    const val = sampleVitalPulseWave(0.35, t);
    assert.ok(val >= -1 && val <= 1, `Pulse wave out of [-1, 1] bounds: ${val}`);
  }

  const sample = createSampleExecutiveCheckup();
  const nodes = buildOrbitSystemNodes(sample.biomarkers);
  assert.ok(nodes.length >= 5);

  const rotated = stepOrbitSystemNodes(nodes, 0.05);
  assert.notEqual(rotated[0].angle, nodes[0].angle);
});
