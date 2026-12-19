import { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  CUISINE_LABELS,
  type HealthCheckupReport,
} from '../lib/clinicalTypes.ts';
import type { User } from '../lib/firebase.ts';
import { renderTierIndicator } from './IntakeAndTracePanel.tsx';

interface DriftHistoryViewProps {
  activeReport: HealthCheckupReport;
  savedReports: HealthCheckupReport[];
  user: User | null;
  onSignIn: () => void;
  onSaveCurrent: () => void;
  isSaving: boolean;
  onSelectSavedReport: (report: HealthCheckupReport) => void;
  onConfirmDeleteSaved: (checkupId: string) => Promise<void>;
}

export function DriftHistoryView({
  activeReport,
  savedReports,
  user,
  onSignIn,
  onSaveCurrent,
  isSaving,
  onSelectSavedReport,
  onConfirmDeleteSaved,
}: DriftHistoryViewProps) {
  const [pendingDelete, setPendingDelete] = useState<HealthCheckupReport | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const driftMarkers = activeReport.biomarkers.filter(
    (m) => typeof m.yoyDeltaPct === 'number' && typeof m.previousValue === 'number',
  );

  const openDeleteModal = (report: HealthCheckupReport) => {
    setPendingDelete(report);
    if (dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
    }
  };

  const closeDeleteModal = () => {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setPendingDelete(null);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await onConfirmDeleteSaved(pendingDelete.id);
      closeDeleteModal();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Year-over-Year Biomarker Drift Bar Chart */}
      <section
        aria-labelledby="yoy-drift-heading"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1
              id="yoy-drift-heading"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              Year-over-Year Biomarker Drift Trajectory
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Detects silent metabolic & micronutrient velocity before values cross severe disease cutoffs
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {activeReport.previousReportDate
              ? `${activeReport.previousReportDate} → ${activeReport.reportDate}`
              : `Active Panel: ${activeReport.reportDate}`}
          </div>
        </div>

        {driftMarkers.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Single-Year Snapshot Loaded
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-lg mx-auto">
              Upload two annual lab PDFs together (or save this checkup to Firestore and upload next year’s report) to visualize longitudinal % velocity across biomarkers.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {driftMarkers.map((m) => {
              const pct = m.yoyDeltaPct ?? 0;
              const clampedAbs = Math.min(60, Math.abs(pct));
              const widthPct = (clampedAbs / 60) * 46;
              const isPositive = pct >= 0;
              const barColor =
                m.tier === 'optimal'
                  ? 'fill-emerald-600'
                  : m.tier === 'lifestyle_drift'
                    ? 'fill-amber-500'
                    : 'fill-rose-600';

              return (
                <div
                  key={m.code}
                  className="grid grid-cols-1 md:grid-cols-12 items-center gap-2 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70"
                >
                  <div className="md:col-span-4">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {m.name}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {m.previousValue} → {m.value} {m.unit}
                    </div>
                  </div>

                  <div className="md:col-span-5">
                    <svg
                      viewBox="0 0 200 18"
                      className="w-full h-4"
                      role="img"
                      aria-label={`${m.name} shifted ${pct}% year over year`}
                    >
                      <line
                        x1="100"
                        y1="2"
                        x2="100"
                        y2="16"
                        className="stroke-slate-400 dark:stroke-slate-600"
                        strokeWidth="1"
                      />
                      <line
                        x1="4"
                        y1="9"
                        x2="196"
                        y2="9"
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeWidth="2"
                      />
                      <rect
                        x={isPositive ? 100 : 100 - widthPct * 2}
                        y="5"
                        width={Math.max(2, widthPct * 2)}
                        height="8"
                        rx="2"
                        className={barColor}
                      />
                    </svg>
                  </div>

                  <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3">
                    <span className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {pct > 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`}
                    </span>
                    {renderTierIndicator(m.tier)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Firestore Saved Longitudinal Checkups Ledger */}
      <section
        aria-labelledby="firestore-vault-heading"
        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="firestore-vault-heading"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Saved Structured Biomarker Timeline (Cloud Firestore)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Stores compact normalized biomarker values only · Raw PDFs are never stored
            </p>
          </div>

          {!user ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In with Google to Save History
            </button>
          ) : (
            <button
              type="button"
              onClick={onSaveCurrent}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSaving ? 'Saving Snapshot...' : 'Save Active Checkup Snapshot'}
            </button>
          )}
        </div>

        {!user ? (
          <p className="mt-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Sign in with your Google account to persist redacted annual biomarker snapshots across sessions so SwasthLens automatically calculates year-over-year drift whenever you upload a new checkup.
          </p>
        ) : savedReports.length === 0 ? (
          <p className="mt-4 text-xs text-slate-600 dark:text-slate-400">
            No checkup snapshots saved yet. Click “Save Active Checkup Snapshot” above to store your first normalized baseline.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3 font-medium">Collection Date</th>
                  <th className="py-2 px-3 font-medium">Panel Source</th>
                  <th className="py-2 px-3 font-medium">Cuisine Profile</th>
                  <th className="py-2 px-3 font-medium text-right">Markers</th>
                  <th className="py-2 px-3 font-medium">Overall Tier</th>
                  <th className="py-2 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {savedReports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {rep.reportDate}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                      {rep.labProviderLabel}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                      {CUISINE_LABELS[rep.preferredCuisine]}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rep.biomarkers.length}
                    </td>
                    <td className="py-2.5 px-3">{renderTierIndicator(rep.overallTier)}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => onSelectSavedReport(rep)}
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 rounded cursor-pointer"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete saved checkup from ${rep.reportDate}`}
                        onClick={() => openDeleteModal(rep)}
                        className="p-1 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Human-Approval Deletion Confirmation Dialog (Guardrail: Explicit Approval for Deletions) */}
      <dialog
        ref={dialogRef}
        onClose={() => setPendingDelete(null)}
        className="backdrop:bg-slate-950/60 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-md w-full shadow-xl"
      >
        <h3 className="text-base font-semibold">Confirm Permanent Record Deletion</h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
          Delete the saved biomarker snapshot from{' '}
          <span className="font-mono font-semibold">{pendingDelete?.reportDate}</span> (
          {pendingDelete?.labProviderLabel})? This permanently removes the document from your Cloud Firestore history.
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeDeleteModal}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={handleConfirmDelete}
            className="px-3.5 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {isDeleting ? 'Deleting...' : 'Confirm Delete Record'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
