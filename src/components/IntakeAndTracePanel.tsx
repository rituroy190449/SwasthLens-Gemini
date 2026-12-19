import React, { useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Trash2, Upload } from 'lucide-react';
import {
  COMMON_SYMPTOMS,
  CUISINE_LABELS,
  DIET_OPTIONS,
  type CuisineProfile,
  type DailyContext,
  type ReasoningStep,
  type RiskTier,
} from '../lib/clinicalTypes.ts';

interface SelectedPdfFile {
  name: string;
  sizeBytes: number;
  base64: string;
}

interface IntakeAndTracePanelProps {
  context: DailyContext;
  onChangeContext: (next: DailyContext) => void;
  onAnalyze: (payload: {
    files: Array<{ name: string; base64: string }>;
    rawLabText: string;
  }) => Promise<void>;
  onLoadSample: () => void;
  isAnalyzing: boolean;
  analysisError: string | null;
  reasoningTrace: ReasoningStep[];
}

export function renderTierIndicator(tier: RiskTier) {
  if (tier === 'optimal') {
    return (
      <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        ● Healthy Range
      </span>
    );
  }
  if (tier === 'lifestyle_drift') {
    return (
      <span className="font-mono text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        ▲ Early Habit Shift
      </span>
    );
  }
  return (
    <span className="font-mono text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
      ✖ Ask Your Doctor
    </span>
  );
}

export function IntakeAndTracePanel({
  context,
  onChangeContext,
  onAnalyze,
  onLoadSample,
  isAnalyzing,
  analysisError,
  reasoningTrace,
}: IntakeAndTracePanelProps) {
  const [selectedFiles, setSelectedFiles] = useState<SelectedPdfFile[]>([]);
  const [rawLabText, setRawLabText] = useState('');
  const [showTextPaste, setShowTextPaste] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const incomingFiles = Array.from(fileList);
    if (selectedFiles.length + incomingFiles.length > 3) {
      setFileError('You can attach up to 3 annual lab PDFs per batch.');
      e.target.value = '';
      return;
    }

    const converted: SelectedPdfFile[] = [];
    for (const file of incomingFiles) {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        setFileError(`"${file.name}" is not a PDF file.`);
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setFileError(`"${file.name}" exceeds the 10 MB per-file limit.`);
        continue;
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read PDF file.'));
        reader.readAsDataURL(file);
      });
      converted.push({ name: file.name, sizeBytes: file.size, base64 });
    }

    setSelectedFiles((prev) => [...prev, ...converted].slice(0, 3));
    e.target.value = '';
  };

  const toggleSymptom = (symptom: string) => {
    const exists = context.symptoms.includes(symptom);
    const nextSymptoms = exists
      ? context.symptoms.filter((s) => s !== symptom)
      : [...context.symptoms, symptom];
    onChangeContext({ ...context, symptoms: nextSymptoms });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFileError(null);
    if (selectedFiles.length === 0 && rawLabText.trim().length === 0) {
      setFileError(
        'Attach 1–3 diagnostic lab PDFs or paste lab text below (or load the 2-Year Sample Checkup).',
      );
      return;
    }
    await onAnalyze({
      files: selectedFiles.map((f) => ({ name: f.name, base64: f.base64 })),
      rawLabText,
    });
    // Discard client-side PDF buffers after analysis completes
    setSelectedFiles([]);
  };

  return (
    <div className="space-y-6">
      {/* Intake & Daily Context Form */}
      <section
        id="intake-section"
        aria-labelledby="intake-heading"
        className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="intake-heading" className="text-base font-semibold text-slate-900 dark:text-white">
              Upload Blood Report & Daily Routine
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Private by design · PDFs are read in memory and never stored · Names & IDs removed
            </p>
          </div>
          <button
            type="button"
            onClick={onLoadSample}
            className="px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Try 2-Year Sample Report
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* PDF Upload Dropzone */}
          <div>
            <label
              htmlFor="lab-pdf-upload"
              className="flex flex-col items-center justify-center gap-1.5 px-4 py-5 border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-lg bg-slate-50/70 dark:bg-slate-900/40 cursor-pointer transition-colors text-center"
            >
              <Upload className="w-5 h-5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Select 1 to 3 Annual Blood Test PDFs
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Upload multiple years together to compute longitudinal health drift (max 10 MB each)
              </span>
            </label>
            <input
              id="lab-pdf-upload"
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={handleFileChange}
              className="sr-only"
            />
          </div>

          {selectedFiles.length > 0 && (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {selectedFiles.map((file, idx) => (
                <li key={`${file.name}-${idx}`} className="flex items-center justify-between px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {file.name}
                    </span>
                    <span className="text-slate-400 font-mono tabular-nums shrink-0">
                      {(file.sizeBytes / 1024).toFixed(0)} KB
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() =>
                      setSelectedFiles((prev) => prev.filter((_, fileIdx) => fileIdx !== idx))
                    }
                    className="p-1 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Optional Paste Raw Lab Text disclosure */}
          <div>
            <button
              type="button"
              aria-expanded={showTextPaste}
              onClick={() => setShowTextPaste((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              {showTextPaste ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {showTextPaste ? 'Hide pasted lab text input' : 'Or paste unstructured lab report text'}
            </button>
            {showTextPaste && (
              <div className="mt-2">
                <label
                  htmlFor="raw-lab-text"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Unstructured Lab Panel Text
                </label>
                <textarea
                  id="raw-lab-text"
                  rows={4}
                  value={rawLabText}
                  onChange={(e) => setRawLabText(e.target.value)}
                  placeholder="Example: 2026-11-20 HbA1c 5.9 % (Ref 4.0-5.6), Vitamin D 15.8 ng/mL (30-100), Triglycerides 182 mg/dL (40-150)..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}
          </div>

          {/* Simple 1-Tap Diet Choice + Everyday Cuisine */}
          <div className="space-y-3">
            <div role="group" aria-labelledby="diet-choice-label">
              <span
                id="diet-choice-label"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                What do you usually eat? (tap one)
              </span>
              <div className="grid grid-cols-2 gap-2">
                {DIET_OPTIONS.map((opt) => {
                  const selected = context.dietaryPattern === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onChangeContext({
                          ...context,
                          dietaryPattern: opt.id,
                        })
                      }
                      className={`px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 dark:border-blue-500 text-slate-900 dark:text-white'
                          : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold whitespace-nowrap truncate">
                        {opt.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {opt.includesHint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="cuisine-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Home / Everyday Meal Style
              </label>
              <select
                id="cuisine-select"
                value={context.preferredCuisine}
                onChange={(e) =>
                  onChangeContext({
                    ...context,
                    preferredCuisine: e.target.value as CuisineProfile,
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {(Object.keys(CUISINE_LABELS) as CuisineProfile[]).map((key) => (
                  <option key={key} value={key}>
                    {CUISINE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Desk Hours & Sleep Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="intake-desk-hours" className="font-medium text-slate-700 dark:text-slate-300">
                  Daily Desk Hours
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {context.deskHoursPerDay.toFixed(1)} h/day
                </span>
              </div>
              <input
                id="intake-desk-hours"
                type="range"
                min={2}
                max={14}
                step={0.5}
                value={context.deskHoursPerDay}
                onChange={(e) =>
                  onChangeContext({ ...context, deskHoursPerDay: Number(e.target.value) })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="intake-sleep-hours" className="font-medium text-slate-700 dark:text-slate-300">
                  Average Sleep
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {context.sleepHoursPerDay.toFixed(1)} h/night
                </span>
              </div>
              <input
                id="intake-sleep-hours"
                type="range"
                min={4}
                max={10}
                step={0.5}
                value={context.sleepHoursPerDay}
                onChange={(e) =>
                  onChangeContext({ ...context, sleepHoursPerDay: Number(e.target.value) })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          </div>

          {/* Interactive Symptom Selector Buttons */}
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Self-Reported Daily Symptoms (select any that apply)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_SYMPTOMS.map((symptom) => {
                const selected = context.symptoms.includes(symptom);
                return (
                  <button
                    key={symptom}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSymptom(symptom)}
                    className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'bg-blue-600 text-white border-blue-600 font-medium'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    {symptom}
                  </button>
                );
              })}
            </div>
          </div>

          {(fileError || analysisError) && (
            <div
              role="alert"
              className="p-3 text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg"
            >
              {fileError || analysisError}
            </div>
          )}

          <button
            type="submit"
            disabled={isAnalyzing}
            className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isAnalyzing ? 'Reading & Translating Your Report...' : 'Analyze My Blood Report'}
          </button>
        </form>
      </section>

      {/* Plain-English Clinical Reasoning Trace */}
      <section
        aria-labelledby="trace-heading"
        className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs p-5 sm:p-6"
      >
        <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
          <h2 id="trace-heading" className="text-base font-semibold text-slate-900 dark:text-white">
            How We Connected Your Results
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Step-by-step look at how your blood tests, last year’s changes, and daily routine connect
          </p>
        </div>

        {isAnalyzing ? (
          <div className="mt-4 space-y-3" aria-busy="true">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : reasoningTrace.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Upload a lab report or load the 2-year sample checkup to inspect the agent’s clinical reasoning trace.
          </p>
        ) : (
          <ol className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {reasoningTrace.map((step) => {
              const isOpen = expandedSteps[step.stepNumber] ?? true;
              const numLabel = String(step.stepNumber).padStart(2, '0');
              return (
                <li key={step.stepNumber} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedSteps((prev) => ({
                          ...prev,
                          [step.stepNumber]: !isOpen,
                        }))
                      }
                      className="text-left flex-1 group cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {numLabel}. {step.stage}
                        </span>
                        <span aria-hidden="true">·</span>
                        {renderTierIndicator(step.tier)}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {step.title}
                      </h3>
                    </button>
                    <button
                      type="button"
                      aria-label={isOpen ? `Collapse step ${numLabel}` : `Expand step ${numLabel}`}
                      onClick={() =>
                        setExpandedSteps((prev) => ({
                          ...prev,
                          [step.stepNumber]: !isOpen,
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="mt-2 space-y-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      <p>{step.inference}</p>
                      <div className="space-y-0.5 pt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                        <div>Basis: {step.evidenceBasis}</div>
                        {step.linkedMarkers.length > 0 && (
                          <div>Markers: {step.linkedMarkers.join(', ')}</div>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
