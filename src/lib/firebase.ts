import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type {
  CuisineProfile,
  DailyContext,
  DietaryPattern,
  HealthCheckupReport,
  NutritionSwap,
} from './clinicalTypes.ts';

interface FirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

// Optional gitignored local config fallback (used in AI Studio preview when env vars are not set).
// Fresh GitHub clones omit firebase-applet-config.json and configure VITE_FIREBASE_* via .env.
const localConfigModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../../firebase-applet-config.json',
  { eager: true },
);
const localConfig: FirebaseAppletConfig = Object.values(localConfigModules)[0]?.default ?? {};

function hasValidConfig(cfg: FirebaseAppletConfig): boolean {
  const apiKey = (cfg.apiKey || '').trim();
  const projectId = (cfg.projectId || '').trim();
  const appId = (cfg.appId || '').trim();
  const authDomain = (cfg.authDomain || '').trim();
  return (
    apiKey.startsWith('AIza') &&
    apiKey.length >= 25 &&
    projectId.length > 0 &&
    !projectId.startsWith('MY_') &&
    appId.includes(':') &&
    authDomain.includes('.')
  );
}

const envConfig: FirebaseAppletConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID,
};

const activeConfig: FirebaseAppletConfig | null = hasValidConfig(envConfig)
  ? envConfig
  : hasValidConfig(localConfig)
    ? localConfig
    : null;

const firebaseConfig = activeConfig
  ? {
      apiKey: activeConfig.apiKey || '',
      authDomain: activeConfig.authDomain || '',
      projectId: activeConfig.projectId || '',
      storageBucket: activeConfig.storageBucket || '',
      messagingSenderId: activeConfig.messagingSenderId || '',
      appId: activeConfig.appId || '',
    }
  : null;

const firestoreDatabaseId = activeConfig?.firestoreDatabaseId?.trim() || '(default)';

export const isFirebaseConfigured = Boolean(firebaseConfig);

const app: FirebaseApp | null = firebaseConfig ? initializeApp(firebaseConfig) : null;
export const db: Firestore | null = app ? getFirestore(app, firestoreDatabaseId) : null;
export const auth: Auth | null = app ? getAuth(app) : null;
const googleProvider = new GoogleAuthProvider();

function requireFirestore(): Firestore {
  if (!db) {
    throw new Error(
      'Firebase is not configured. Set VITE_FIREBASE_* variables in your .env file.',
    );
  }
  return db;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory startup connectivity check against Firestore server
let connectionChecked = false;
export async function testConnection(): Promise<void> {
  if (connectionChecked || !db) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export type { User };

export function onAuthStateChanged(
  authInstance: Auth | null,
  callback: (user: User | null) => void,
): () => void {
  if (!authInstance) {
    callback(null);
    return () => {};
  }
  return firebaseOnAuthStateChanged(authInstance, callback);
}

export async function signInWithGoogle(): Promise<User> {
  if (!auth) {
    throw new Error(
      'Firebase Auth is not configured. Add VITE_FIREBASE_* environment variables to enable sign-in.',
    );
  }
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

// Sanitize and clamp strings/arrays strictly to firebase-blueprint.json bounds
function clampStr(val: string, max: number, fallback = 'N/A'): string {
  const clean = (val || '').trim().slice(0, max);
  return clean.length > 0 ? clean : fallback;
}

export async function ensureUserProfile(
  uid: string,
  context: Pick<
    DailyContext,
    'preferredCuisine' | 'dietaryPattern' | 'deskHoursPerDay' | 'sleepHoursPerDay'
  >,
): Promise<void> {
  const profilePath = `users/${uid}`;
  const profileRef = doc(requireFirestore(), 'users', uid);
  try {
    const snap = await getDoc(profileRef);
    const desk = Math.max(0, Math.min(18, Number(context.deskHoursPerDay) || 8));
    const sleep = Math.max(3, Math.min(14, Number(context.sleepHoursPerDay) || 7));
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid,
        preferredCuisine: context.preferredCuisine,
        dietaryPattern: context.dietaryPattern,
        deskHoursPerDay: desk,
        sleepHoursPerDay: sleep,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        preferredCuisine: context.preferredCuisine,
        dietaryPattern: context.dietaryPattern,
        deskHoursPerDay: desk,
        sleepHoursPerDay: sleep,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function saveCheckupToFirestore(
  uid: string,
  report: HealthCheckupReport,
): Promise<string> {
  await ensureUserProfile(uid, {
    preferredCuisine: report.preferredCuisine,
    dietaryPattern: report.dietaryPattern,
    deskHoursPerDay: report.deskHoursPerDay,
    sleepHoursPerDay: report.sleepHoursPerDay,
  });

  const safeId =
    report.id && /^[a-zA-Z0-9_-]{3,80}$/.test(report.id) && !report.isSample
      ? report.id
      : `chk_${report.reportDate.replace(/[^0-9-]/g, '')}_${Date.now()}`;
  const checkupPath = `users/${uid}/checkups/${safeId}`;

  const validDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(report.reportDate)
    ? report.reportDate
    : new Date().toISOString().slice(0, 10);

  const payload = {
    uid,
    reportDate: validDate,
    labProviderLabel: clampStr(report.labProviderLabel, 80, 'Annual Diagnostic Panel'),
    overallTier: report.overallTier,
    urgentFlag: Boolean(report.urgentFlag),
    summaryHeadline: clampStr(report.summaryHeadline, 280, 'Preventive biomarker review'),
    preferredCuisine: report.preferredCuisine,
    dietaryPattern: report.dietaryPattern,
    deskHoursPerDay: Math.max(0, Math.min(18, Number(report.deskHoursPerDay) || 8)),
    sleepHoursPerDay: Math.max(3, Math.min(14, Number(report.sleepHoursPerDay) || 7)),
    symptoms: (report.symptoms || []).slice(0, 15).map((s) => s.slice(0, 80)),
    biomarkers: (report.biomarkers || []).slice(0, 60).map((b) => ({
      code: clampStr(b.code, 32, 'MARKER'),
      name: clampStr(b.name, 80, 'Biomarker'),
      category: b.category,
      value: Number(b.value) || 0,
      unit: clampStr(b.unit, 24, 'unit'),
      refLow: Number(b.refLow) || 0,
      refHigh: Number(b.refHigh) || 0,
      optimalLow: Number(b.optimalLow ?? b.refLow) || 0,
      optimalHigh: Number(b.optimalHigh ?? b.refHigh) || 0,
      ...(typeof b.previousValue === 'number' ? { previousValue: b.previousValue } : {}),
      ...(b.previousDate ? { previousDate: b.previousDate.slice(0, 10) } : {}),
      ...(typeof b.yoyDeltaAbs === 'number' ? { yoyDeltaAbs: b.yoyDeltaAbs } : {}),
      ...(typeof b.yoyDeltaPct === 'number' ? { yoyDeltaPct: b.yoyDeltaPct } : {}),
      tier: b.tier,
      urgentPanic: Boolean(b.urgentPanic),
      clinicalNote: clampStr(b.clinicalNote, 240, 'Evaluated against reference interval.'),
    })),
    reasoningTrace: (report.reasoningTrace || []).slice(0, 12).map((r, idx) => ({
      stepNumber: idx + 1,
      stage: clampStr(r.stage, 60, 'Clinical Reasoning'),
      title: clampStr(r.title, 140, 'Cross-biomarker evaluation'),
      linkedMarkers: (r.linkedMarkers || []).slice(0, 12).map((m) => m.slice(0, 32)),
      tier: r.tier,
      inference: clampStr(r.inference, 450, 'Evaluated biomarker trajectory.'),
      evidenceBasis: clampStr(r.evidenceBasis, 180, 'Preventive reference guideline.'),
    })),
    nutritionSwaps: (report.nutritionSwaps || []).slice(0, 15).map((n) => ({
      targetCluster: clampStr(n.targetCluster, 80, 'Metabolic Support'),
      replaceItem: clampStr(n.replaceItem, 160, 'Refined staple'),
      withRegionalItem: clampStr(n.withRegionalItem, 200, 'Whole-food regional alternative'),
      timingTip: clampStr(n.timingTip, 180, 'Pair with balanced meal timing.'),
      rationale: clampStr(n.rationale, 240, 'Supports metabolic stability.'),
    })),
    doctorQuestions: (report.doctorQuestions || [])
      .slice(0, 10)
      .map((q) => clampStr(q, 240, 'Please review my latest lab trends.')),
    personalNote: (report.personalNote || '').slice(0, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(requireFirestore(), 'users', uid, 'checkups', safeId), payload);
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, checkupPath);
  }
}

export async function loadUserCheckups(uid: string): Promise<HealthCheckupReport[]> {
  const listPath = `users/${uid}/checkups`;
  try {
    const firestore = requireFirestore();
    const profileSnap = await getDoc(doc(firestore, 'users', uid));
    if (!profileSnap.exists()) {
      return [];
    }
    const q = query(
      collection(firestore, 'users', uid, 'checkups'),
      where('uid', '==', uid),
      orderBy('reportDate', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: data.uid,
        reportDate: data.reportDate,
        labProviderLabel: data.labProviderLabel,
        overallTier: data.overallTier,
        urgentFlag: Boolean(data.urgentFlag),
        summaryHeadline: data.summaryHeadline,
        preferredCuisine: data.preferredCuisine,
        dietaryPattern: data.dietaryPattern,
        deskHoursPerDay: data.deskHoursPerDay,
        sleepHoursPerDay: data.sleepHoursPerDay,
        symptoms: data.symptoms || [],
        biomarkers: data.biomarkers || [],
        reasoningTrace: data.reasoningTrace || [],
        nutritionSwaps: data.nutritionSwaps || [],
        doctorQuestions: data.doctorQuestions || [],
        personalNote: data.personalNote || '',
        isSample: false,
      } satisfies HealthCheckupReport;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, listPath);
  }
}

export async function updateCheckupCuisineOrNote(
  uid: string,
  checkupId: string,
  updates: {
    personalNote: string;
    preferredCuisine?: CuisineProfile;
    dietaryPattern?: DietaryPattern;
    nutritionSwaps?: NutritionSwap[];
  },
): Promise<void> {
  const docPath = `users/${uid}/checkups/${checkupId}`;
  const docRef = doc(requireFirestore(), 'users', uid, 'checkups', checkupId);
  try {
    if (updates.preferredCuisine && updates.dietaryPattern && updates.nutritionSwaps) {
      await updateDoc(docRef, {
        preferredCuisine: updates.preferredCuisine,
        dietaryPattern: updates.dietaryPattern,
        nutritionSwaps: updates.nutritionSwaps.slice(0, 15),
        personalNote: updates.personalNote.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        personalNote: updates.personalNote.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteCheckupFromFirestore(uid: string, checkupId: string): Promise<void> {
  const docPath = `users/${uid}/checkups/${checkupId}`;
  try {
    await deleteDoc(doc(requireFirestore(), 'users', uid, 'checkups', checkupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
