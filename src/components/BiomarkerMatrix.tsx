import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  formatPlainYoYChange,
  getPlainBiomarkerGuide,
} from '../lib/clinicalMath.ts';
import {
  CUISINE_LABELS,
  DIET_LABELS,
  type BiomarkerCategory,
  type BiomarkerRecord,
  type CuisineProfile,
  type DietaryPattern,
  type NutritionSwap,
} from '../lib/clinicalTypes.ts';
import { DoctorCareAndFinder } from './DoctorCareAndFinder.tsx';
import { renderTierIndicator } from './IntakeAndTracePanel.tsx';

interface BiomarkerMatrixProps {
  biomarkers: BiomarkerRecord[];
  symptoms: string[];
  reportDate: string;
  previousReportDate?: string;
  labProviderLabel: string;
  summaryHeadline: string;
  urgentFlag: boolean;
  urgentBannerMessage?: string;
  preferredCuisine: CuisineProfile;
  dietaryPattern: DietaryPattern;
  nutritionSwaps: NutritionSwap[];
  doctorQuestions: string[];
  isLoading: boolean;
  onOpenSimulator: () => void;
  onOpenConsultBrief: () => void;
}

const FRIENDLY_CATEGORY_LABELS: Record<BiomarkerCategory, string> = {
  'Glycemic & Metabolic': 'Blood Sugar',
  'Lipid & Cardiovascular': 'Heart & Fats',
  'Micronutrients & Energy': 'Vitamins & Energy',
  'Hepatic (Liver)': 'Liver',
  'Renal & Electrolytes': 'Kidneys',
  'Thyroid & Hormonal': 'Thyroid',
  'Hematology (CBC)': 'Blood Count',
};

function RangeBarSvg({ marker, wide = false }: { marker: BiomarkerRecord; wide?: boolean }) {
  const span = Math.max(marker.refHigh - marker.refLow, 1);
  const domainMin = Math.min(marker.value, marker.refLow) - span * 0.24;
  const domainMax = Math.max(marker.value, marker.refHigh) + span * 0.24;
  const domainSpan = Math.max(domainMax - domainMin, 1);

  const toPct = (v: number) => Math.max(4, Math.min(96, ((v - domainMin) / domainSpan) * 100));
  const refStart = toPct(marker.refLow);
  const refEnd = toPct(marker.refHigh);
  const currentPos = toPct(marker.value);
  const prevPos =
    typeof marker.previousValue === 'number' ? toPct(marker.previousValue) : undefined;

  const markerColor =
    marker.tier === 'optimal'
      ? '#16A34A'
      : marker.tier === 'lifestyle_drift'
        ? '#D97706'
        : '#DC2626';

  return (
    <svg
      viewBox="0 0 180 24"
      className={wide ? 'w-44 sm:w-52 h-6 overflow-visible' : 'w-36 h-5 overflow-visible'}
      role="img"
      aria-label={`${marker.name} value ${marker.value} ${marker.unit} versus healthy lab range ${marker.refLow} to ${marker.refHigh}`}
    >
      <line
        x1="4"
        y1="12"
        x2="176"
        y2="12"
        className="stroke-slate-200 dark:stroke-slate-800"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect
        x={(refStart / 100) * 172 + 4}
        y="7"
        width={Math.max(6, ((refEnd - refStart) / 100) * 172)}
        height="10"
        rx="3"
        className="fill-emerald-500/20 stroke-emerald-600/45"
        strokeWidth="1"
      />
      {prevPos !== undefined && (
        <circle
          cx={(prevPos / 100) * 172 + 4}
          cy="12"
          r="3.2"
          className="fill-slate-400 dark:fill-slate-500"
        />
      )}
      <circle
        cx={(currentPos / 100) * 172 + 4}
        cy="12"
        r="5"
        fill={markerColor}
        stroke="#FFFFFF"
        strokeWidth="1.4"
      />
    </svg>
  );
}

export function BiomarkerMatrix({
  biomarkers,
  symptoms,
  reportDate,
  previousReportDate,
  labProviderLabel,
  summaryHeadline,
  urgentFlag,
  urgentBannerMessage,
  preferredCuisine,
  dietaryPattern,
  nutritionSwaps,
  doctorQuestions,
  isLoading,
  onOpenSimulator,
  onOpenConsultBrief,
}: BiomarkerMatrixProps) {
  const [readingMode, setReadingMode] = useState<'simple' | 'table'>('simple');
  const [filterMode, setFilterMode] = useState<'all' | 'attention' | BiomarkerCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const groupedByTier = useMemo(() => {
    const optimal: BiomarkerRecord[] = [];
    const drift: BiomarkerRecord[] = [];
    const consult: BiomarkerRecord[] = [];
    for (const m of biomarkers) {
      if (m.tier === 'optimal') optimal.push(m);
      else if (m.tier === 'lifestyle_drift') drift.push(m);
      else consult.push(m);
    }
    return { optimal, drift, consult };
  }, [biomarkers]);

  const counts = {
    optimal: groupedByTier.optimal.length,
    drift: groupedByTier.drift.length,
    consult: groupedByTier.consult.length,
  };

  const categories = useMemo(() => {
    const set = new Set<BiomarkerCategory>();
    for (const b of biomarkers) set.add(b.category);
    return Array.from(set);
  }, [biomarkers]);

  const filteredBiomarkers = useMemo(() => {
    const filtered = biomarkers.filter((b) => {
      if (filterMode === 'attention' && b.tier === 'optimal') return false;
      if (filterMode !== 'all' && filterMode !== 'attention' && b.category !== filterMode) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const plain = getPlainBiomarkerGuide(b);
        return (
          b.name.toLowerCase().includes(q) ||
          plain.friendlyName.toLowerCase().includes(q) ||
          b.code.toLowerCase().includes(q) ||
          b.category.toLowerCase().includes(q) ||
          b.clinicalNote.toLowerCase().includes(q)
        );
      }
      return true;
    });

    // In Simple Guide mode, show items that need attention first so readers never miss key shifts
    if (readingMode === 'simple') {
      const rank = { doctor_consult: 0, lifestyle_drift: 1, optimal: 2 } as const;
      return [...filtered].sort((a, b) => rank[a.tier] - rank[b.tier]);
    }
    return filtered;
  }, [biomarkers, filterMode, searchQuery, readingMode]);

  // Plain-English Body Area Health Meters (ordered from Needs Doctor -> Early Shift -> All Good)
  const bodyAreaSummaries = useMemo(() => {
    const byCat = new Map<BiomarkerCategory, BiomarkerRecord[]>();
    for (const m of biomarkers) {
      const list = byCat.get(m.category) || [];
      list.push(m);
      byCat.set(m.category, list);
    }

    const rank = { doctor_consult: 0, lifestyle_drift: 1, optimal: 2 } as const;

    return Array.from(byCat.entries())
      .map(([category, items]) => {
        const consultItems = items.filter((i) => i.tier === 'doctor_consult');
        const driftItems = items.filter((i) => i.tier === 'lifestyle_drift');
        const worstTier =
          consultItems.length > 0
            ? ('doctor_consult' as const)
            : driftItems.length > 0
              ? ('lifestyle_drift' as const)
              : ('optimal' as const);

        let plainDetail = 'All tests in healthy range';
        if (consultItems.length > 0) {
          const firstFriendly = getPlainBiomarkerGuide(consultItems[0]).friendlyName;
          plainDetail =
            items.length === 1
              ? 'Out of range — ask your doctor'
              : `${firstFriendly} needs doctor check`;
        } else if (driftItems.length > 0) {
          plainDetail =
            driftItems.length === 1
              ? '1 borderline shift — catchable early'
              : `${driftItems.length} borderline shifts — catchable early`;
        }

        return {
          category,
          label: FRIENDLY_CATEGORY_LABELS[category] || category,
          total: items.length,
          worstTier,
          plainDetail,
        };
      })
      .sort((a, b) => rank[a.worstTier] - rank[b.worstTier]);
  }, [biomarkers]);

  const summarizeNames = (items: BiomarkerRecord[], limit = 3) => {
    if (items.length === 0) return 'None flagged';
    const names = items.slice(0, limit).map((m) => getPlainBiomarkerGuide(m).friendlyName);
    return items.length > limit ? `${names.join(', ')} +${items.length - limit} more` : names.join(', ');
  };

  return (
    <div className="space-y-6">
      {/* Urgent Threshold Escalation Banner */}
      {urgentFlag && (
        <div
          role="alert"
          className="bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-xl p-4"
        >
          <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
            ✖ Please Speak With a Doctor Promptly
          </p>
          <p className="text-xs text-rose-800 dark:text-rose-300 mt-1 leading-relaxed">
            {urgentBannerMessage ||
              'One or more results cross an urgent clinical threshold. Please book a doctor visit promptly and bring your 1-Page Doctor Consultation Brief.'}
          </p>
        </div>
      )}

      {/* 1. Plain-English At-a-Glance Summary */}
      <section
        aria-labelledby="summary-heading"
        className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs p-5 sm:p-6"
      >
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Your Report in Plain English
              </span>
              <span aria-hidden="true">·</span>
              <span>{labProviderLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Tested {reportDate}</span>
              {previousReportDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">vs {previousReportDate}</span>
                </>
              )}
            </div>

            <h1
              id="summary-heading"
              className="text-xl font-bold text-slate-900 dark:text-white leading-snug"
            >
              {summaryHeadline}
            </h1>

            {/* 3-Column Plain-English Breakdown (Hairline Dividers, Zero Nested Cards) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 sm:divide-x divide-y sm:divide-y-0 divide-slate-200 dark:divide-slate-800 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="pb-3 sm:pb-0 sm:pr-4">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Healthy & Steady
                </div>
                <div className="mt-1 flex items-baseline">
                  <span className="text-2xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {counts.optimal}
                  </span>
                  <span className="text-xs font-mono text-slate-400 ml-1.5">TESTS</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {summarizeNames(groupedByTier.optimal, 2)}
                </p>
              </div>

              <div className="py-3 sm:py-0 sm:px-4">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Early Habit Shifts
                </div>
                <div className="mt-1 flex items-baseline">
                  <span className="text-2xl font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {counts.drift}
                  </span>
                  <span className="text-xs font-mono text-slate-400 ml-1.5">TESTS</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {summarizeNames(groupedByTier.drift, 2)}
                </p>
              </div>

              <div className="pt-3 sm:pt-0 sm:pl-4">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Ask Your Doctor
                </div>
                <div className="mt-1 flex items-baseline">
                  <span className="text-2xl font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                    {counts.consult}
                  </span>
                  <span className="text-xs font-mono text-slate-400 ml-1.5">TESTS</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {summarizeNames(groupedByTier.consult, 2)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('doctor-care-section')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Find Right Doctor Near You
              </button>
              <button
                type="button"
                onClick={onOpenConsultBrief}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Print 1-Page Doctor Summary
              </button>
              <button
                type="button"
                onClick={onOpenSimulator}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Try 12-Week Habit Simulator
              </button>
            </div>
          </div>

          {/* Simple, Everyday Body Areas Checklist & Health Bars */}
          <div className="xl:col-span-5 border-t xl:border-t-0 xl:border-l border-slate-200 dark:border-slate-800 pt-4 xl:pt-0 xl:pl-6">
            <div className="flex items-baseline justify-between gap-2 mb-2.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Body Areas at a Glance
              </h2>
              {filterMode !== 'all' && filterMode !== 'attention' ? (
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Show all areas
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tap an area to view its tests
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {bodyAreaSummaries.map((area) => {
                const isSelected = filterMode === area.category;
                const statusLabel =
                  area.worstTier === 'optimal'
                    ? '● All Good'
                    : area.worstTier === 'lifestyle_drift'
                      ? '▲ Early Shift'
                      : '✖ Ask Doctor';
                const statusTextClass =
                  area.worstTier === 'optimal'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : area.worstTier === 'lifestyle_drift'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400';
                const barFillClass =
                  area.worstTier === 'optimal'
                    ? 'w-full bg-emerald-500'
                    : area.worstTier === 'lifestyle_drift'
                      ? 'w-2/3 bg-amber-500'
                      : 'w-1/3 bg-rose-500';

                return (
                  <button
                    key={area.category}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setFilterMode((curr) => (curr === area.category ? 'all' : area.category))
                    }
                    className={`w-full py-2 px-2 -mx-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-blue-950/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {area.label}
                      </span>
                      <span className={`font-semibold whitespace-nowrap ${statusTextClass}`}>
                        {statusLabel}
                      </span>
                    </div>

                    {/* Simple Battery-Style Health Bar */}
                    <div
                      aria-hidden="true"
                      className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                    >
                      <div className={`h-full rounded-full ${barFillClass}`} />
                    </div>

                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {area.plainDetail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Everyday Food Swaps & Doctor Questions Right on the Report */}
      {nutritionSwaps.length > 0 && (
        <section
          aria-labelledby="quick-actions-heading"
          className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2
                id="quick-actions-heading"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                Everyday Food Swaps for Your Results
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Matched to <strong className="font-medium text-slate-700 dark:text-slate-200">{DIET_LABELS[dietaryPattern]}</strong> · {CUISINE_LABELS[preferredCuisine]}
              </p>
            </div>
            {doctorQuestions.length > 0 && (
              <button
                type="button"
                onClick={onOpenConsultBrief}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                View {doctorQuestions.length} Questions for Your Doctor →
              </button>
            )}
          </div>

          <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
            {nutritionSwaps.slice(0, 3).map((swap, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  0{idx + 1}. For {swap.targetCluster}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                  <div className="text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-500 dark:text-slate-400">Cut back on: </span>
                    {swap.replaceItem}
                  </div>
                  <div className="text-slate-900 dark:text-slate-100">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">Try instead: </span>
                    <span className="font-medium">{swap.withRegionalItem}</span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Easy tip: </span>
                  {swap.timingTip}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Recommended Doctor Specialties & Live Nearby Best Doctor Finder */}
      <DoctorCareAndFinder biomarkers={biomarkers} symptoms={symptoms} />

      {/* 3. Easy-to-Read Test Results (Simple Guide vs Compact Lab Table) */}
      <section
        aria-labelledby="ledger-heading"
        className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden"
      >
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="ledger-heading" className="text-base font-semibold text-slate-900 dark:text-white">
                Your Blood Tests, Explained One by One
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Green band = Healthy lab range · Gray dot = Last year · Colored dot = Today
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {/* Simple Guide vs Compact Lab Table Switch */}
              <div
                role="group"
                aria-label="Choose how to read your test results"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg"
              >
                <button
                  type="button"
                  aria-pressed={readingMode === 'simple'}
                  onClick={() => setReadingMode('simple')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    readingMode === 'simple'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Simple Guide
                </button>
                <button
                  type="button"
                  aria-pressed={readingMode === 'table'}
                  onClick={() => setReadingMode('table')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    readingMode === 'table'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Lab Numbers Table
                </button>
              </div>

              <div className="relative flex-1 sm:w-56">
                <label htmlFor="biomarker-search" className="sr-only">
                  Search tests by everyday name or lab name
                </label>
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="biomarker-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search e.g. blood sugar, B12, liver..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Friendly Segmented Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter blood tests by priority or body area"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'all'}
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All Tests ({biomarkers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'attention'}
              onClick={() => setFilterMode('attention')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterMode === 'attention'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Needs Attention ({counts.drift + counts.consult})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={filterMode === cat}
                onClick={() => setFilterMode(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === cat
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {FRIENDLY_CATEGORY_LABELS[cat] || cat}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="p-5 space-y-3" aria-busy="true">
            {[1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="h-16 rounded bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : filteredBiomarkers.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No tests match that search or filter
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Clear your search or switch back to All Tests to view your full report.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setSearchQuery('');
              }}
              className="mt-3 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 rounded-lg cursor-pointer"
            >
              Show All Tests
            </button>
          </div>
        ) : readingMode === 'simple' ? (
          /* Simple Reader-Friendly List (Hairline dividers, everyday names, clear meaning) */
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredBiomarkers.map((marker) => {
              const guide = getPlainBiomarkerGuide(marker);
              const plainYoY = formatPlainYoYChange(marker);
              const showDistinctLabName =
                guide.friendlyName.toLowerCase() !== guide.labName.toLowerCase();

              return (
                <article
                  key={marker.code}
                  className="p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
                >
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                    {/* Left: Everyday Name, Lab Name & Plain-English Explanation */}
                    <div className="space-y-1.5 max-w-xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {guide.friendlyName}
                        </h3>
                        {renderTierIndicator(marker.tier)}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        {showDistinctLabName && (
                          <>
                            <span>Lab name: {guide.labName}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{FRIENDLY_CATEGORY_LABELS[marker.category] || marker.category}</span>
                      </div>

                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          What this checks:{' '}
                        </span>
                        {guide.whatItMeasures}
                      </p>

                      <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Your result:{' '}
                        </span>
                        {marker.clinicalNote}
                      </p>
                    </div>

                    {/* Right: Measured Number, Visual Range Bar & Simple Last-Year Comparison */}
                    <div className="md:text-right flex flex-col md:items-end justify-between gap-1.5 shrink-0">
                      <div className="flex items-baseline md:justify-end gap-1.5">
                        <span className="text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                          {marker.value}
                        </span>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {marker.unit}
                        </span>
                      </div>

                      <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Healthy range: {marker.refLow} – {marker.refHigh} {marker.unit}
                      </div>

                      <RangeBarSvg marker={marker} wide />

                      {plainYoY && (
                        <div
                          className={`text-xs font-mono tabular-nums ${
                            marker.tier === 'optimal'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'font-medium text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {plainYoY}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Compact Lab Numbers Table (For quick clinical/numerical scanning) */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Test & Everyday Meaning</th>
                  <th className="py-2.5 px-4 font-medium text-right">Your Result</th>
                  <th className="py-2.5 px-4 font-medium text-right">Healthy Range</th>
                  <th className="py-2.5 px-4 font-medium">Visual Scale</th>
                  <th className="py-2.5 px-4 font-medium text-right">vs Last Year</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filteredBiomarkers.map((marker) => {
                  const guide = getPlainBiomarkerGuide(marker);
                  const hasYoY = typeof marker.yoyDeltaPct === 'number';
                  const sign = hasYoY && (marker.yoyDeltaPct ?? 0) > 0 ? '+' : '';
                  return (
                    <tr
                      key={marker.code}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 align-top max-w-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {guide.friendlyName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {marker.name} · {marker.clinicalNote}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {marker.value}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 ml-1">
                          {marker.unit}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {marker.refLow} – {marker.refHigh}{' '}
                        <span className="text-[10px] text-slate-400">{marker.unit}</span>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <RangeBarSvg marker={marker} />
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        {hasYoY ? (
                          <div>
                            <span
                              className={
                                marker.tier === 'optimal'
                                  ? 'text-slate-600 dark:text-slate-300'
                                  : 'font-semibold text-amber-700 dark:text-amber-400'
                              }
                            >
                              {sign}
                              {marker.yoyDeltaPct?.toFixed(1)}%
                            </span>
                            {typeof marker.previousValue === 'number' && (
                              <div className="text-[10px] text-slate-400">
                                was {marker.previousValue}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top">{renderTierIndicator(marker.tier)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
