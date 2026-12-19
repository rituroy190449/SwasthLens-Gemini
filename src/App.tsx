import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { getRegionalNutritionSwaps } from './lib/clinicalMath.ts';
import {
  CUISINE_LABELS,
  DIET_LABELS,
  type CuisineProfile,
  type DailyContext,
  type DietaryPattern,
  type HealthCheckupReport,
  type NutritionSwap,
} from './lib/clinicalTypes.ts';
import {
  auth,
  deleteCheckupFromFirestore,
  loadUserCheckups,
  onAuthStateChanged,
  saveCheckupToFirestore,
  signInWithGoogle,
  signOutUser,
  testConnection,
  updateCheckupCuisineOrNote,
  type User,
} from './lib/firebase.ts';
import { createSampleExecutiveCheckup } from './lib/sampleCheckups.ts';
import { BiomarkerMatrix } from './components/BiomarkerMatrix.tsx';
import { ConsultBriefView } from './components/ConsultBriefView.tsx';
import { DriftHistoryView } from './components/DriftHistoryView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { IntakeAndTracePanel } from './components/IntakeAndTracePanel.tsx';
import { LiveVitalityHero } from './components/LiveVitalityHero.tsx';
import { NavigationDrawer } from './components/NavigationDrawer.tsx';
import { SimulatorAndChatView } from './components/SimulatorAndChatView.tsx';
import { TopNavBar, type WorkspaceTab } from './components/TopNavBar.tsx';

export type FontChoice = 'calibri' | 'sans' | 'times';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('swasthlens_theme') === 'dark';
    }
    return false;
  });

  const [fontChoice, setFontChoice] = useState<FontChoice>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('swasthlens_font');
      if (saved === 'calibri' || saved === 'sans' || saved === 'times') {
        return saved;
      }
    }
    return 'calibri';
  });

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMotionPaused, setIsMotionPaused] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (
        tabParam === 'analyzer' ||
        tabParam === 'history' ||
        tabParam === 'simulator' ||
        tabParam === 'brief'
      ) {
        return tabParam;
      }
    }
    return 'analyzer';
  });

  const [context, setContext] = useState<DailyContext>({
    preferredCuisine: 'south_asian',
    dietaryPattern: 'vegetarian',
    deskHoursPerDay: 9.5,
    sleepHoursPerDay: 6.2,
    activeMinutesPerDay: 15,
    symptoms: ['Afternoon fatigue (3 PM crash)', 'Brain fog / low focus', 'Unrefreshing sleep'],
  });

  const [activeReport, setActiveReport] = useState<HealthCheckupReport>(() =>
    createSampleExecutiveCheckup('south_asian', 'vegetarian'),
  );
  const [savedReports, setSavedReports] = useState<HealthCheckupReport[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('swasthlens_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('swasthlens_theme', 'light');
    }
  }, [darkMode]);

  // Sync selected reading font (Calibri, Sans-Serif, or Times New Roman) on <html>
  useEffect(() => {
    document.documentElement.dataset.font = fontChoice;
    localStorage.setItem('swasthlens_font', fontChoice);
  }, [fontChoice]);

  // Startup Firestore connectivity validation + Auth listener
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    testConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load saved longitudinal checkups once authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setSavedReports([]);
      return;
    }
    let cancelled = false;
    loadUserCheckups(user.uid)
      .then((records) => {
        if (!cancelled) {
          setSavedReports(records);
          if (records.length > 0 && activeReport.isSample) {
            setActiveReport(records[0]);
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load checkup history:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  const showTransientNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const handleContextChange = (next: DailyContext) => {
    setContext(next);
    // Dynamically update regional swaps on sample or active report when cuisine/diet changes
    if (
      next.preferredCuisine !== activeReport.preferredCuisine ||
      next.dietaryPattern !== activeReport.dietaryPattern
    ) {
      const flaggedCodes = activeReport.biomarkers
        .filter((b) => b.tier !== 'optimal')
        .map((b) => b.code);
      const updatedSwaps = getRegionalNutritionSwaps(
        next.preferredCuisine,
        next.dietaryPattern,
        flaggedCodes,
      );
      setActiveReport((prev) => ({
        ...prev,
        preferredCuisine: next.preferredCuisine,
        dietaryPattern: next.dietaryPattern,
        nutritionSwaps: updatedSwaps,
      }));
    }
  };

  const handleAnalyze = async (payload: {
    files: Array<{ name: string; base64: string }>;
    rawLabText: string;
  }) => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const priorSnapshot = savedReports[0]?.biomarkers?.map((b) => ({
        code: b.code,
        value: b.value,
        reportDate: savedReports[0].reportDate,
      }));

      const response = await fetch('/api/agent/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: payload.files,
          rawLabText: payload.rawLabText,
          context,
          historicalBiomarkers: priorSnapshot || [],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to decode diagnostic lab panel.');
      }
      if (data.report) {
        setActiveReport(data.report);
        showTransientNotice(
          'Decoded lab biomarkers & discarded raw PDF from memory.',
        );
      }
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Unexpected error decoding lab report.',
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleLoadSample = () => {
    setAnalysisError(null);
    const sample = createSampleExecutiveCheckup(
      context.preferredCuisine,
      context.dietaryPattern,
    );
    setActiveReport(sample);
    showTransientNotice('Loaded 2-year sample corporate checkup (2025 vs 2026).');
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showTransientNotice('Signed in with Google.');
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Google Sign-In could not be completed.',
      );
    }
  };

  const handleSaveCurrentReport = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    setIsSaving(true);
    try {
      const savedId = await saveCheckupToFirestore(user.uid, activeReport);
      const updatedReport: HealthCheckupReport = {
        ...activeReport,
        id: savedId,
        uid: user.uid,
        isSample: false,
      };
      setActiveReport(updatedReport);
      const refreshed = await loadUserCheckups(user.uid);
      setSavedReports(refreshed);
      showTransientNotice('Saved structured biomarker snapshot to Firestore (zero PDF stored).');
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Could not save checkup snapshot.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrimaryHeaderAction = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    await handleSaveCurrentReport();
  };

  const handleAdoptCuisineSwaps = async (
    cuisine: CuisineProfile,
    diet: DietaryPattern,
    swaps: NutritionSwap[],
  ) => {
    setContext((prev) => ({ ...prev, preferredCuisine: cuisine, dietaryPattern: diet }));
    setActiveReport((prev) => ({
      ...prev,
      preferredCuisine: cuisine,
      dietaryPattern: diet,
      nutritionSwaps: swaps,
    }));

    if (user && !activeReport.isSample && activeReport.uid === user.uid) {
      await updateCheckupCuisineOrNote(user.uid, activeReport.id, {
        personalNote: activeReport.personalNote,
        preferredCuisine: cuisine,
        dietaryPattern: diet,
        nutritionSwaps: swaps,
      });
    }
  };

  const handleSavePersonalNote = async (note: string) => {
    setActiveReport((prev) => ({ ...prev, personalNote: note }));
    if (user && !activeReport.isSample && activeReport.uid === user.uid) {
      setIsSaving(true);
      try {
        await updateCheckupCuisineOrNote(user.uid, activeReport.id, {
          personalNote: note,
        });
        const refreshed = await loadUserCheckups(user.uid);
        setSavedReports(refreshed);
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleDeleteSaved = async (checkupId: string) => {
    if (!user) return;
    await deleteCheckupFromFirestore(user.uid, checkupId);
    const refreshed = await loadUserCheckups(user.uid);
    setSavedReports(refreshed);
    showTransientNotice('Deleted saved biomarker record from Firestore.');
  };

  const handleFocusUpload = () => {
    const el = document.getElementById('intake-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleFocusDoctors = () => {
    setActiveTab('analyzer');
    setTimeout(() => {
      const el = document.getElementById('doctor-care-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#F3F6FB] dark:bg-[#070B14] text-slate-900 dark:text-slate-100">
        <TopNavBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          isMenuOpen={isMenuOpen}
          onToggleMenu={() => setIsMenuOpen((open) => !open)}
          user={user}
          onPrimaryAuthOrSave={handlePrimaryHeaderAction}
          canSaveCurrent={true}
          isSaving={isSaving}
        />

        <NavigationDrawer
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          biomarkers={activeReport.biomarkers}
          reportDate={activeReport.reportDate}
          isSample={activeReport.isSample}
          fontChoice={fontChoice}
          onChangeFont={setFontChoice}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          isMotionPaused={isMotionPaused}
          onToggleMotion={() => setIsMotionPaused((p) => !p)}
          onLoadSample={handleLoadSample}
          onFocusUpload={handleFocusUpload}
          onFocusDoctors={handleFocusDoctors}
          user={user}
          onPrimaryAuthOrSave={handlePrimaryHeaderAction}
          onSignOut={() => signOutUser()}
          isSaving={isSaving}
        />

        {/* Workspace Context Sub-Toolbar (Below Header per Top Bar Contract) */}
        <div className="no-print border-b border-slate-200/90 dark:border-slate-800/90 bg-white/75 dark:bg-slate-900/60 px-4 sm:px-6 py-2">
          <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
              <span>Non-Diagnostic Preventive Guide</span>
              <span aria-hidden="true">·</span>
              <span>
                Diet: {DIET_LABELS[activeReport.dietaryPattern]} ({CUISINE_LABELS[activeReport.preferredCuisine]})
              </span>
              {activeReport.isSample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-blue-700 dark:text-blue-400">
                    Sample Report Active (Upload your PDF below)
                  </span>
                </>
              )}
              {statusNotice && (
                <>
                  <span aria-hidden="true">·</span>
                  <span role="status" className="font-medium text-emerald-700 dark:text-emerald-400">
                    {statusNotice}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {user && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className="truncate max-w-[160px]">
                    {user.displayName || user.email || 'Signed In'}
                  </span>
                  <button
                    type="button"
                    onClick={() => signOutUser()}
                    className="text-slate-500 hover:text-slate-900 dark:hover:text-white underline cursor-pointer whitespace-nowrap"
                  >
                    Sign Out
                  </button>
                </div>
              )}

              {/* 1-Click Reading Font Selector: Calibri | Sans-Serif | Times Roman */}
              <div
                role="group"
                aria-label="Choose reading font"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {(
                  [
                    { id: 'calibri', label: 'Calibri' },
                    { id: 'sans', label: 'Sans-Serif' },
                    { id: 'times', label: 'Times Roman' },
                  ] as const
                ).map((item) => {
                  const active = fontChoice === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFontChoice(item.id)}
                      className={`px-2 py-0.5 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? 'Switch to light clinical theme' : 'Switch to dark lab theme'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {darkMode ? (
                  <>
                    <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                    Light
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                    Dark
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Main 1440px-Scale Clinical Workspace */}
        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 py-6">
          {activeTab === 'analyzer' && (
            <>
              <LiveVitalityHero
                biomarkers={activeReport.biomarkers}
                reportDate={activeReport.reportDate}
                isSample={activeReport.isSample}
                isMotionPaused={isMotionPaused || isMenuOpen}
                onToggleMotion={() => setIsMotionPaused((p) => !p)}
                onFocusUpload={handleFocusUpload}
                onOpenSimulator={() => setActiveTab('simulator')}
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-4">
                  <IntakeAndTracePanel
                    context={context}
                    onChangeContext={handleContextChange}
                    onAnalyze={handleAnalyze}
                    onLoadSample={handleLoadSample}
                    isAnalyzing={isAnalyzing}
                    analysisError={analysisError}
                    reasoningTrace={activeReport.reasoningTrace}
                  />
                </div>
                <div className="lg:col-span-8">
                  <BiomarkerMatrix
                    biomarkers={activeReport.biomarkers}
                    symptoms={activeReport.symptoms}
                    reportDate={activeReport.reportDate}
                    previousReportDate={activeReport.previousReportDate}
                    labProviderLabel={activeReport.labProviderLabel}
                    summaryHeadline={activeReport.summaryHeadline}
                    urgentFlag={activeReport.urgentFlag}
                    urgentBannerMessage={activeReport.urgentBannerMessage}
                    preferredCuisine={activeReport.preferredCuisine}
                    dietaryPattern={activeReport.dietaryPattern}
                    nutritionSwaps={activeReport.nutritionSwaps}
                    doctorQuestions={activeReport.doctorQuestions}
                    isLoading={isAnalyzing}
                    onOpenSimulator={() => setActiveTab('simulator')}
                    onOpenConsultBrief={() => setActiveTab('brief')}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'history' && (
            <DriftHistoryView
              activeReport={activeReport}
              savedReports={savedReports}
              user={user}
              onSignIn={handleSignIn}
              onSaveCurrent={handleSaveCurrentReport}
              isSaving={isSaving}
              onSelectSavedReport={(rep) => {
                setActiveReport(rep);
                setActiveTab('analyzer');
              }}
              onConfirmDeleteSaved={handleDeleteSaved}
            />
          )}

          {activeTab === 'simulator' && (
            <SimulatorAndChatView
              report={activeReport}
              onAdoptCuisineSwaps={handleAdoptCuisineSwaps}
            />
          )}

          {activeTab === 'brief' && (
            <ConsultBriefView
              report={activeReport}
              onSavePersonalNote={handleSavePersonalNote}
              isSavingNote={isSaving}
              onOpenNearbyDoctors={handleFocusDoctors}
            />
          )}
        </main>

        {/* Quiet Clinical Guardrail Footer (No Ornamental Tickers) */}
        <footer className="no-print border-t border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-6 py-4">
          <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              SwasthLens Preventive Clinical Workflow · Educational & Non-Diagnostic · Raw PDFs Never Retained
            </span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('brief')}
                className="hover:text-slate-900 dark:hover:text-slate-200 underline cursor-pointer"
              >
                Doctor Consultation Brief
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('simulator')}
                className="hover:text-slate-900 dark:hover:text-slate-200 underline cursor-pointer"
              >
                12-Week Habit Simulator
              </button>
            </div>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
