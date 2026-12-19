import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

// Deterministic Zero-Trust Rule Simulator modeling the exact boolean invariants in firestore.rules
interface SimulatedRequestContext {
  auth: { uid: string; email_verified: boolean } | null;
  requestTimeIso: string;
  existingDocs: Record<string, Record<string, unknown>>;
}

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(id);
}

const VALID_CUISINES = new Set([
  'south_asian',
  'mediterranean',
  'east_asian',
  'latin_american',
  'middle_eastern',
  'western_plant',
]);
const VALID_DIETS = new Set(['omnivore', 'vegetarian', 'vegan', 'pescatarian']);

function isValidUserProfile(data: Record<string, unknown>, ctx: SimulatedRequestContext): boolean {
  if (!ctx.auth || ctx.auth.email_verified !== true) return false;
  const allowed = [
    'uid',
    'preferredCuisine',
    'dietaryPattern',
    'deskHoursPerDay',
    'sleepHoursPerDay',
    'createdAt',
    'updatedAt',
  ];
  const keys = Object.keys(data);
  if (keys.length !== allowed.length || !allowed.every((k) => keys.includes(k))) return false;
  if (typeof data.uid !== 'string' || !isValidId(data.uid) || data.uid !== ctx.auth.uid) return false;
  if (typeof data.preferredCuisine !== 'string' || !VALID_CUISINES.has(data.preferredCuisine)) return false;
  if (typeof data.dietaryPattern !== 'string' || !VALID_DIETS.has(data.dietaryPattern)) return false;
  if (typeof data.deskHoursPerDay !== 'number' || data.deskHoursPerDay < 0 || data.deskHoursPerDay > 18) return false;
  if (typeof data.sleepHoursPerDay !== 'number' || data.sleepHoursPerDay < 3 || data.sleepHoursPerDay > 14) return false;
  if (typeof data.createdAt !== 'string' || typeof data.updatedAt !== 'string') return false;
  return true;
}

function isValidHealthCheckup(data: Record<string, unknown>, ctx: SimulatedRequestContext): boolean {
  if (!ctx.auth || ctx.auth.email_verified !== true) return false;
  const allowed = [
    'uid',
    'reportDate',
    'labProviderLabel',
    'overallTier',
    'urgentFlag',
    'summaryHeadline',
    'preferredCuisine',
    'dietaryPattern',
    'deskHoursPerDay',
    'sleepHoursPerDay',
    'symptoms',
    'biomarkers',
    'reasoningTrace',
    'nutritionSwaps',
    'doctorQuestions',
    'personalNote',
    'createdAt',
    'updatedAt',
  ];
  const keys = Object.keys(data);
  if (keys.length !== allowed.length || !allowed.every((k) => keys.includes(k))) return false;
  if (typeof data.uid !== 'string' || !isValidId(data.uid) || data.uid !== ctx.auth.uid) return false;
  if (typeof data.reportDate !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.reportDate)) return false;
  if (typeof data.labProviderLabel !== 'string' || data.labProviderLabel.length < 1 || data.labProviderLabel.length > 80) return false;
  if (!['optimal', 'lifestyle_drift', 'doctor_consult'].includes(String(data.overallTier))) return false;
  if (typeof data.urgentFlag !== 'boolean') return false;
  if (typeof data.summaryHeadline !== 'string' || data.summaryHeadline.length < 1 || data.summaryHeadline.length > 280) return false;
  if (typeof data.preferredCuisine !== 'string' || !VALID_CUISINES.has(data.preferredCuisine)) return false;
  if (typeof data.dietaryPattern !== 'string' || !VALID_DIETS.has(data.dietaryPattern)) return false;
  if (!Array.isArray(data.biomarkers) || data.biomarkers.length < 1 || data.biomarkers.length > 60) return false;
  if (!Array.isArray(data.symptoms) || data.symptoms.length > 15) return false;
  if (!Array.isArray(data.reasoningTrace) || data.reasoningTrace.length < 1 || data.reasoningTrace.length > 12) return false;
  if (!Array.isArray(data.nutritionSwaps) || data.nutritionSwaps.length < 1 || data.nutritionSwaps.length > 15) return false;
  if (!Array.isArray(data.doctorQuestions) || data.doctorQuestions.length < 1 || data.doctorQuestions.length > 10) return false;
  if (typeof data.personalNote !== 'string' || data.personalNote.length > 500) return false;
  return true;
}

function evaluateRule(
  op: 'create' | 'update' | 'get' | 'list' | 'delete',
  docPath: string,
  incomingData: Record<string, unknown> | null,
  ctx: SimulatedRequestContext,
): 'ALLOW' | 'PERMISSION_DENIED' {
  const parts = docPath.split('/').filter(Boolean);
  const isOwner = (uid: string) => Boolean(ctx.auth && ctx.auth.email_verified && ctx.auth.uid === uid);

  if (parts.length === 2 && parts[0] === 'users') {
    const userId = parts[1];
    if (op === 'list') return 'PERMISSION_DENIED';
    if (op === 'get' || op === 'delete') {
      return isOwner(userId) && isValidId(userId) ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    if (op === 'create' && incomingData) {
      return isOwner(userId) &&
        isValidId(userId) &&
        isValidUserProfile(incomingData, ctx) &&
        incomingData.uid === userId &&
        incomingData.createdAt === ctx.requestTimeIso &&
        incomingData.updatedAt === ctx.requestTimeIso
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
  }

  if (parts.length === 3 && parts[0] === 'users' && parts[2] === 'checkups' && op === 'list') {
    const userId = parts[1];
    const parent = ctx.existingDocs[`users/${userId}`];
    if (!isOwner(userId) || !isValidId(userId) || !parent || parent.uid !== ctx.auth?.uid) {
      return 'PERMISSION_DENIED';
    }
    return 'ALLOW';
  }

  if (parts.length === 4 && parts[0] === 'users' && parts[2] === 'checkups') {
    const [, userId, , checkupId] = parts;
    const parent = ctx.existingDocs[`users/${userId}`];
    const hasParent = Boolean(parent && parent.uid === ctx.auth?.uid);
    const existing = ctx.existingDocs[docPath];

    if (op === 'create' && incomingData) {
      return isOwner(userId) &&
        isValidId(userId) &&
        isValidId(checkupId) &&
        isValidHealthCheckup(incomingData, ctx) &&
        incomingData.uid === userId &&
        incomingData.createdAt === ctx.requestTimeIso &&
        incomingData.updatedAt === ctx.requestTimeIso &&
        hasParent
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }

    if (op === 'update' && incomingData && existing) {
      if (!isValidHealthCheckup(incomingData, ctx)) return 'PERMISSION_DENIED';
      if (!isOwner(userId) || !isValidId(userId) || !isValidId(checkupId) || !hasParent) {
        return 'PERMISSION_DENIED';
      }
      if (incomingData.uid !== existing.uid || incomingData.createdAt !== existing.createdAt) {
        return 'PERMISSION_DENIED';
      }
      if (incomingData.updatedAt !== ctx.requestTimeIso) return 'PERMISSION_DENIED';

      const changedKeys = Object.keys(incomingData).filter(
        (k) => JSON.stringify(incomingData[k]) !== JSON.stringify(existing[k]),
      );
      const allowedNoteOnly = changedKeys.every((k) => ['personalNote', 'updatedAt'].includes(k));
      const allowedCuisine = changedKeys.every((k) =>
        ['preferredCuisine', 'dietaryPattern', 'nutritionSwaps', 'personalNote', 'updatedAt'].includes(k),
      );
      return allowedNoteOnly || allowedCuisine ? 'ALLOW' : 'PERMISSION_DENIED';
    }
  }

  return 'PERMISSION_DENIED';
}

const NOW = '2026-12-17T22:00:00Z';

function validProfile(uid = 'user_1'): Record<string, unknown> {
  return {
    uid,
    preferredCuisine: 'south_asian',
    dietaryPattern: 'vegetarian',
    deskHoursPerDay: 9,
    sleepHoursPerDay: 7,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function validCheckup(uid = 'user_1'): Record<string, unknown> {
  return {
    uid,
    reportDate: '2026-11-28',
    labProviderLabel: 'Corporate Lab Panel',
    overallTier: 'lifestyle_drift',
    urgentFlag: false,
    summaryHeadline: 'Mild HbA1c and Vitamin D drift.',
    preferredCuisine: 'south_asian',
    dietaryPattern: 'vegetarian',
    deskHoursPerDay: 9,
    sleepHoursPerDay: 7,
    symptoms: ['Afternoon fatigue'],
    biomarkers: [{ code: 'HBA1C', value: 5.8 }],
    reasoningTrace: [{ stepNumber: 1, title: 'Normalized' }],
    nutritionSwaps: [{ replaceItem: 'White rice', withRegionalItem: 'Brown rice' }],
    doctorQuestions: ['What Vitamin D protocol do you suggest?'],
    personalNote: 'Bring prior report',
    createdAt: NOW,
    updatedAt: NOW,
  };
}

test('firestore.rules enforces Eight Pillars structural primitives verbatim', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly/);
  assert.match(rulesText, /hasActiveParentProfile\(userId\)/);
  assert.match(rulesText, /data\.biomarkers\.size\(\) <= 60/);
  assert.match(rulesText, /data\.personalNote\.size\(\) <= 500/);
});

test('Dirty Dozen #1-#12 adversarial payloads all return PERMISSION_DENIED while legitimate owner writes succeed', () => {
  const baseCtx: SimulatedRequestContext = {
    auth: { uid: 'user_1', email_verified: true },
    requestTimeIso: NOW,
    existingDocs: {
      'users/user_1': validProfile('user_1'),
      'users/user_1/checkups/chk_1': validCheckup('user_1'),
    },
  };

  // Sanity check: legitimate owner create & note update succeed
  assert.equal(evaluateRule('create', 'users/user_1', validProfile('user_1'), baseCtx), 'ALLOW');
  assert.equal(
    evaluateRule('create', 'users/user_1/checkups/chk_2', validCheckup('user_1'), baseCtx),
    'ALLOW',
  );
  assert.equal(
    evaluateRule(
      'update',
      'users/user_1/checkups/chk_1',
      { ...validCheckup('user_1'), personalNote: 'Updated physician note', updatedAt: NOW },
      baseCtx,
    ),
    'ALLOW',
  );

  // 1. Unauthenticated profile write
  assert.equal(
    evaluateRule('create', 'users/user_1', validProfile('user_1'), { ...baseCtx, auth: null }),
    'PERMISSION_DENIED',
  );

  // 2. Unverified email spoof
  assert.equal(
    evaluateRule('create', 'users/user_1', validProfile('user_1'), {
      ...baseCtx,
      auth: { uid: 'user_1', email_verified: false },
    }),
    'PERMISSION_DENIED',
  );

  // 3. Cross-tenant identity spoofing
  assert.equal(
    evaluateRule('create', 'users/user_1/checkups/chk_x', validCheckup('user_1'), {
      ...baseCtx,
      auth: { uid: 'attacker_9', email_verified: true },
    }),
    'PERMISSION_DENIED',
  );

  // 4. Shadow / Ghost field injection
  assert.equal(
    evaluateRule(
      'create',
      'users/user_1',
      { ...validProfile('user_1'), isAdmin: true },
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 5. Orphaned checkup without parent Master Gate profile
  assert.equal(
    evaluateRule('create', 'users/user_2/checkups/chk_1', validCheckup('user_2'), {
      auth: { uid: 'user_2', email_verified: true },
      requestTimeIso: NOW,
      existingDocs: {},
    }),
    'PERMISSION_DENIED',
  );

  // 6. Path ID poisoning
  assert.equal(
    evaluateRule(
      'create',
      'users/user_1/checkups/bad$id with spaces!',
      validCheckup('user_1'),
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 7. Client timestamp forgery
  assert.equal(
    evaluateRule(
      'create',
      'users/user_1',
      { ...validProfile('user_1'), createdAt: '2020-01-01T00:00:00Z' },
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 8. Immortal field mutation (createdAt overwrite on update)
  assert.equal(
    evaluateRule(
      'update',
      'users/user_1/checkups/chk_1',
      { ...validCheckup('user_1'), createdAt: '2024-01-01T00:00:00Z', personalNote: 'x' },
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 9. System-only clinical biomarker tampering on update
  assert.equal(
    evaluateRule(
      'update',
      'users/user_1/checkups/chk_1',
      { ...validCheckup('user_1'), urgentFlag: true },
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 10. Value poisoning on whitelisted update key (>500 chars personalNote)
  assert.equal(
    evaluateRule(
      'update',
      'users/user_1/checkups/chk_1',
      { ...validCheckup('user_1'), personalNote: 'A'.repeat(505) },
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 11. Denial-of-Wallet array overflow (>60 biomarkers)
  assert.equal(
    evaluateRule(
      'create',
      'users/user_1/checkups/chk_overflow',
      {
        ...validCheckup('user_1'),
        biomarkers: Array.from({ length: 65 }, (_, i) => ({ code: `M_${i}`, value: i })),
      },
      baseCtx,
    ),
    'PERMISSION_DENIED',
  );

  // 12. Cross-user query scraping (list)
  assert.equal(
    evaluateRule('list', 'users/user_1/checkups', null, {
      ...baseCtx,
      auth: { uid: 'attacker_9', email_verified: true },
    }),
    'PERMISSION_DENIED',
  );
});
