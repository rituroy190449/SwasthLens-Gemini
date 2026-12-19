import { useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  FileSpreadsheet,
  FileText,
  History,
  Moon,
  Pause,
  Play,
  SlidersHorizontal,
  Stethoscope,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type { FontChoice } from '../App.tsx';
import type { BiomarkerRecord } from '../lib/clinicalTypes.ts';
import type { User } from '../lib/firebase.ts';
import type { WorkspaceTab } from './TopNavBar.tsx';

interface NavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  biomarkers: BiomarkerRecord[];
  reportDate: string;
  isSample?: boolean;
  fontChoice: FontChoice;
  onChangeFont: (font: FontChoice) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  isMotionPaused: boolean;
  onToggleMotion: () => void;
  onLoadSample: () => void;
  onFocusUpload: () => void;
  onFocusDoctors: () => void;
  user: User | null;
  onPrimaryAuthOrSave: () => void;
  onSignOut: () => void;
  isSaving: boolean;
}

const DRAWER_DESTINATIONS: Array<{
  id: WorkspaceTab;
  title: string;
  subtitle: string;
  icon: typeof Activity;
}> = [
  {
    id: 'analyzer',
    title: 'Blood Report Analyzer',
    subtitle: 'Read every blood test in simple everyday language',
    icon: Activity,
  },
  {
    id: 'history',
    title: 'Year-over-Year History',
    subtitle: 'See how your numbers changed since last checkup',
    icon: History,
  },
  {
    id: 'simulator',
    title: '12-Week Habit Simulator',
    subtitle: 'Test how walks, sleep & food swaps shift your results',
    icon: SlidersHorizontal,
  },
  {
    id: 'brief',
    title: '1-Page Doctor Brief',
    subtitle: 'Printable summary & smart questions for your visit',
    icon: FileText,
  },
];

export function NavigationDrawer({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  biomarkers,
  reportDate,
  isSample,
  fontChoice,
  onChangeFont,
  darkMode,
  onToggleDarkMode,
  isMotionPaused,
  onToggleMotion,
  onLoadSample,
  onFocusUpload,
  onFocusDoctors,
  user,
  onPrimaryAuthOrSave,
  onSignOut,
  isSaving,
}: NavigationDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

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

  // Escape key handler, focus entry/return, and scroll lock while drawer is open
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      document.getElementById('hamburger-menu-trigger')?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="no-print fixed inset-0 z-50 flex">
      {/* Backdrop Scrim */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 transition-opacity duration-200"
      />

      {/* Slide-Over Navigation Drawer */}
      <aside
        id="swasthlens-nav-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-brand-title"
        className="relative z-10 flex flex-col w-full max-w-[360px] h-full bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800 shadow-2xl overflow-y-auto"
      >
        {/* 1. Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="drawer-brand-title"
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-white"
            >
              SwasthLens
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Plain-English Preventive Health Guide
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* 2. Active Report Snapshot Strip */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isSample ? 'Active Sample Report' : 'Active Blood Report'} ·{' '}
            <span className="tabular-nums">{reportDate}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              ● {counts.optimal} Healthy
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              ▲ {counts.drift} Early Shifts
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="font-semibold text-rose-700 dark:text-rose-400">
              ✖ {counts.consult} Ask Doctor
            </span>
          </div>
        </div>

        {/* 3. Main Workspace Views */}
        <nav aria-label="Workspace Sections" className="p-4 space-y-1.5">
          <div className="px-2 pb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            Explore Your Report
          </div>
          {DRAWER_DESTINATIONS.map((dest) => {
            const Icon = dest.icon;
            const isActive = activeTab === dest.id;
            return (
              <button
                key={dest.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onSelectTab(dest.id);
                  onClose();
                }}
                className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-snug">{dest.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {dest.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* 4. Quick Report Actions */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            Quick Actions
          </div>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => {
                onSelectTab('analyzer');
                onClose();
                setTimeout(() => onFocusUpload(), 60);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              Upload New Blood Test PDF
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectTab('analyzer');
                onClose();
                setTimeout(() => onFocusDoctors(), 80);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Stethoscope className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Find Best Specialist Near You
            </button>

            <button
              type="button"
              onClick={() => {
                onLoadSample();
                onSelectTab('analyzer');
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              Load 2-Year Sample Checkup
            </button>
          </div>
        </div>

        {/* 5. Reading Font, Theme & Live Motion Preferences */}
        <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            Reading & Display Preferences
          </div>

          <div className="px-2 space-y-1.5">
            <span className="block text-xs text-slate-600 dark:text-slate-300">Reading Font</span>
            <div
              role="group"
              aria-label="Drawer reading font selector"
              className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900"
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
                    onClick={() => onChangeFont(item.id)}
                    className={`py-1.5 px-2 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {darkMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  Light Theme
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                  Dark Theme
                </>
              )}
            </button>

            <button
              type="button"
              aria-pressed={!isMotionPaused}
              onClick={onToggleMotion}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isMotionPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  Resume Motion
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  Pause Motion
                </>
              )}
            </button>
          </div>
        </div>

        {/* 6. Account & Cloud History Footer */}
        <div className="mt-auto px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          {user ? (
            <div className="space-y-2">
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                Signed in as <strong className="font-semibold">{user.displayName || user.email}</strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    onPrimaryAuthOrSave();
                    onClose();
                  }}
                  className="flex-1 py-2 px-3 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSaving ? 'Saving...' : 'Save Checkup'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  className="py-2 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onPrimaryAuthOrSave();
                onClose();
              }}
              className="w-full py-2 px-3 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign In with Google to Save Yearly History
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
