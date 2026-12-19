import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import {
  getRegionalNutritionSwaps,
  simulateLifestyleProjections,
} from '../lib/clinicalMath.ts';
import {
  CUISINE_LABELS,
  DIET_LABELS,
  DIET_OPTIONS,
  type ChatTurn,
  type CuisineProfile,
  type DietaryPattern,
  type HealthCheckupReport,
  type NutritionSwap,
  type SimulationParams,
} from '../lib/clinicalTypes.ts';

interface SimulatorAndChatViewProps {
  report: HealthCheckupReport;
  onAdoptCuisineSwaps: (
    cuisine: CuisineProfile,
    diet: DietaryPattern,
    swaps: NutritionSwap[],
  ) => void;
}

const QUICK_PROMPTS = [
  'How do my low Vitamin D and borderline B12 connect to afternoon fatigue?',
  'Explain why my triglycerides and ALT drifted upward together.',
  'Give me a practical weekday office lunch routine for my selected cuisine.',
  'What follow-up blood tests should I ask my doctor about in 12 weeks?',
];

export function SimulatorAndChatView({
  report,
  onAdoptCuisineSwaps,
}: SimulatorAndChatViewProps) {
  const [simParams, setSimParams] = useState<SimulationParams>({
    deskHoursPerDay: Math.max(4, report.deskHoursPerDay - 2.5),
    activeMinutesPerDay: Math.max(35, (report.activeMinutesPerDay ?? 15) + 25),
    sleepHoursPerDay: Math.min(8, Math.max(7.5, report.sleepHoursPerDay + 1.0)),
    refinedCarbReductionPct: 35,
    micronutrientSunFocus: true,
    preferredCuisine: report.preferredCuisine,
    dietaryPattern: report.dietaryPattern,
  });

  const [coachingNote, setCoachingNote] = useState<string>(
    `Educational 12-week directional model: lowering uninterrupted desk time from ${report.deskHoursPerDay}h to ${Math.max(4, report.deskHoursPerDay - 2.5)}h alongside 40 min/day post-meal walking and ${CUISINE_LABELS[report.preferredCuisine]} fiber-first swaps targets insulin-sensitivity and triglyceride clearance.`,
  );
  const [isSimulatingAi, setIsSimulatingAi] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([
    {
      id: 'welcome-turn',
      role: 'assistant',
      content:
        'Ask me how your cross-panel biomarkers interact, how changing your desk or sleep routine influences 12-week drift, or how to adapt meals to your regional cuisine. Note: I never diagnose conditions or prescribe medications.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatHistory, isChatLoading]);

  // Instant deterministic recalculation on slider scrub (zero latency)
  const projections = useMemo(() => {
    return simulateLifestyleProjections(
      report.biomarkers,
      {
        deskHoursPerDay: report.deskHoursPerDay,
        sleepHoursPerDay: report.sleepHoursPerDay,
        activeMinutesPerDay: report.activeMinutesPerDay ?? 15,
      },
      simParams,
    );
  }, [report, simParams]);

  const activeSwaps = useMemo(() => {
    if (
      simParams.preferredCuisine === report.preferredCuisine &&
      simParams.dietaryPattern === report.dietaryPattern &&
      report.nutritionSwaps.length > 0
    ) {
      return report.nutritionSwaps;
    }
    const flagged = report.biomarkers.filter((b) => b.tier !== 'optimal').map((b) => b.code);
    return getRegionalNutritionSwaps(
      simParams.preferredCuisine,
      simParams.dietaryPattern,
      flagged,
    );
  }, [report, simParams.preferredCuisine, simParams.dietaryPattern]);

  const handleRunAiCoach = async () => {
    setIsSimulatingAi(true);
    setSimError(null);
    try {
      const response = await fetch('/api/agent/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          biomarkers: report.biomarkers,
          baseline: {
            preferredCuisine: report.preferredCuisine,
            dietaryPattern: report.dietaryPattern,
            deskHoursPerDay: report.deskHoursPerDay,
            sleepHoursPerDay: report.sleepHoursPerDay,
            activeMinutesPerDay: report.activeMinutesPerDay ?? 15,
          },
          simulation: simParams,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate AI lifestyle simulation summary.');
      }
      if (data.coachingInsight) {
        setCoachingNote(data.coachingInsight);
      }
      if (Array.isArray(data.nutritionSwaps) && data.nutritionSwaps.length > 0) {
        onAdoptCuisineSwaps(
          simParams.preferredCuisine,
          simParams.dietaryPattern,
          data.nutritionSwaps,
        );
      }
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Simulation request failed.');
    } finally {
      setIsSimulatingAi(false);
    }
  };

  const sendChatQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isChatLoading) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    setChatHistory((prev) => [...prev, userTurn]);
    setChatInput('');
    setIsChatLoading(true);

    try {
      const response = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: chatHistory.slice(-6).map((h) => ({ role: h.role, content: h.content })),
          reportSummary: {
            overallTier: report.overallTier,
            urgentFlag: report.urgentFlag,
            preferredCuisine: simParams.preferredCuisine,
            dietaryPattern: simParams.dietaryPattern,
            deskHoursPerDay: simParams.deskHoursPerDay,
            sleepHoursPerDay: simParams.sleepHoursPerDay,
            symptoms: report.symptoms,
            biomarkers: report.biomarkers,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Wellness agent could not process your question.');
      }
      const assistantTurn: ChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        guardrailTriggered: Boolean(data.guardrailTriggered),
        timestamp: new Date().toISOString(),
      };
      setChatHistory((prev) => [...prev, assistantTurn]);
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Network error communicating with SwasthLens server.',
          guardrailTriggered: true,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Control & Parameter Column (Asymmetric Split Console Pattern) */}
      <aside
        aria-labelledby="sim-controls-heading"
        className="lg:col-span-4 lg:sticky lg:top-20 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
      >
        <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
          <h1
            id="sim-controls-heading"
            className="text-base font-semibold text-slate-900 dark:text-white"
          >
            12-Week Habit & Cuisine Parameters
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Educational directional sensitivity model (non-diagnostic)
          </p>
        </div>

        {/* Global Cuisine & Dietary Selectors */}
        <div className="space-y-3">
          <div>
            <label
              htmlFor="sim-cuisine"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Regional Cuisine Adaptation
            </label>
            <select
              id="sim-cuisine"
              value={simParams.preferredCuisine}
              onChange={(e) => {
                const nextCuisine = e.target.value as CuisineProfile;
                setSimParams((prev) => ({ ...prev, preferredCuisine: nextCuisine }));
                const flagged = report.biomarkers
                  .filter((b) => b.tier !== 'optimal')
                  .map((b) => b.code);
                onAdoptCuisineSwaps(
                  nextCuisine,
                  simParams.dietaryPattern,
                  getRegionalNutritionSwaps(nextCuisine, simParams.dietaryPattern, flagged),
                );
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {(Object.keys(CUISINE_LABELS) as CuisineProfile[]).map((k) => (
                <option key={k} value={k}>
                  {CUISINE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div role="group" aria-labelledby="sim-diet-label">
            <span
              id="sim-diet-label"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              What do you usually eat?
            </span>
            <div className="grid grid-cols-2 gap-2">
              {DIET_OPTIONS.map((opt) => {
                const selected = simParams.dietaryPattern === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      const nextDiet = opt.id;
                      setSimParams((prev) => ({ ...prev, dietaryPattern: nextDiet }));
                      const flagged = report.biomarkers
                        .filter((b) => b.tier !== 'optimal')
                        .map((b) => b.code);
                      onAdoptCuisineSwaps(
                        simParams.preferredCuisine,
                        nextDiet,
                        getRegionalNutritionSwaps(simParams.preferredCuisine, nextDiet, flagged),
                      );
                    }}
                    className={`px-2.5 py-2 text-left rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      selected
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 dark:border-blue-500 text-slate-900 dark:text-white'
                        : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-semibold whitespace-nowrap truncate">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {opt.includesHint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fine-Resolution Parameter Scrubbers */}
        <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sim-desk-slider" className="font-medium text-slate-700 dark:text-slate-300">
                Uninterrupted Desk Hours
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {simParams.deskHoursPerDay.toFixed(1)} h (base {report.deskHoursPerDay}h)
              </span>
            </div>
            <input
              id="sim-desk-slider"
              type="range"
              min={3}
              max={13}
              step={0.5}
              value={simParams.deskHoursPerDay}
              onChange={(e) =>
                setSimParams((p) => ({ ...p, deskHoursPerDay: Number(e.target.value) }))
              }
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sim-walk-slider" className="font-medium text-slate-700 dark:text-slate-300">
                Post-Meal Walking & Activity
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {simParams.activeMinutesPerDay} min/day
              </span>
            </div>
            <input
              id="sim-walk-slider"
              type="range"
              min={0}
              max={90}
              step={5}
              value={simParams.activeMinutesPerDay}
              onChange={(e) =>
                setSimParams((p) => ({ ...p, activeMinutesPerDay: Number(e.target.value) }))
              }
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sim-sleep-slider" className="font-medium text-slate-700 dark:text-slate-300">
                Target Nightly Sleep
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {simParams.sleepHoursPerDay.toFixed(1)} h/night
              </span>
            </div>
            <input
              id="sim-sleep-slider"
              type="range"
              min={5}
              max={9.5}
              step={0.5}
              value={simParams.sleepHoursPerDay}
              onChange={(e) =>
                setSimParams((p) => ({ ...p, sleepHoursPerDay: Number(e.target.value) }))
              }
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="sim-carb-slider" className="font-medium text-slate-700 dark:text-slate-300">
                Refined Starch & Liquid Sugar Swap
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                -{simParams.refinedCarbReductionPct}%
              </span>
            </div>
            <input
              id="sim-carb-slider"
              type="range"
              min={0}
              max={60}
              step={5}
              value={simParams.refinedCarbReductionPct}
              onChange={(e) =>
                setSimParams((p) => ({ ...p, refinedCarbReductionPct: Number(e.target.value) }))
              }
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={simParams.micronutrientSunFocus}
              onChange={(e) =>
                setSimParams((p) => ({ ...p, micronutrientSunFocus: e.target.checked }))
              }
              className="mt-0.5 rounded accent-blue-600"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
              Include 20-min midday sunlight exposure + fortified/bioavailable B12 & D food staples
            </span>
          </label>
        </div>

        {simError && (
          <div role="alert" className="text-xs text-rose-700 dark:text-rose-300">
            {simError}
          </div>
        )}

        <button
          type="button"
          onClick={handleRunAiCoach}
          disabled={isSimulatingAi}
          className="w-full py-2.5 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          {isSimulatingAi ? 'Synthesizing Gemini Habit Brief...' : 'Generate Gemini Coaching Synthesis'}
        </button>
      </aside>

      {/* Main Simulation & Conversational Stage */}
      <div className="lg:col-span-8 space-y-6">
        {/* Directional Physiological Response Panel */}
        <section
          aria-labelledby="projections-heading"
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
        >
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2
              id="projections-heading"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Projected 12-Week Directional Biomarker Response
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {coachingNote}
            </p>
          </div>

          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {projections.map((proj) => {
              const maxVal = Math.max(proj.currentValue, proj.projectedHigh, proj.refHigh) * 1.15 || 1;
              const currX = Math.min(94, Math.max(6, (proj.currentValue / maxVal) * 100));
              const lowX = Math.min(94, Math.max(6, (proj.projectedLow / maxVal) * 100));
              const highX = Math.min(96, Math.max(lowX + 2, (proj.projectedHigh / maxVal) * 100));
              const refHighX = Math.min(95, Math.max(6, (proj.refHigh / maxVal) * 100));

              return (
                <div key={proj.code} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {proj.name}
                      </span>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {proj.direction === 'improving'
                          ? '● Directional Improvement'
                          : proj.direction === 'needs_clinical_care'
                            ? '✖ Physician Evaluation Priority'
                            : '· Stable Equilibrium'}
                      </span>
                    </div>
                    <div className="text-xs font-mono tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">
                        Now {proj.currentValue} {proj.unit}
                      </span>
                      <span className="mx-1.5 text-slate-400">→</span>
                      <span className="font-semibold text-blue-700 dark:text-blue-400">
                        Est. Band {proj.projectedLow}–{proj.projectedHigh} {proj.unit}
                      </span>
                    </div>
                  </div>

                  {/* Crisp SVG Comparison Trajectory */}
                  <svg
                    viewBox="0 0 300 22"
                    className="w-full h-5"
                    role="img"
                    aria-label={`${proj.name} current ${proj.currentValue} versus projected band ${proj.projectedLow} to ${proj.projectedHigh} ${proj.unit}`}
                  >
                    <line
                      x1="6"
                      y1="11"
                      x2="294"
                      y2="11"
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeWidth="3"
                    />
                    {/* Lab Upper Reference Tick */}
                    <line
                      x1={(refHighX / 100) * 288 + 6}
                      y1="4"
                      x2={(refHighX / 100) * 288 + 6}
                      y2="18"
                      className="stroke-emerald-600/70"
                      strokeWidth="1.5"
                      strokeDasharray="2 2"
                    />
                    {/* Projected 12-week Band */}
                    <rect
                      x={(lowX / 100) * 288 + 6}
                      y="6"
                      width={Math.max(6, ((highX - lowX) / 100) * 288)}
                      height="10"
                      rx="3"
                      className="fill-blue-500/30 stroke-blue-600 dark:stroke-blue-400"
                      strokeWidth="1.2"
                    />
                    {/* Current Baseline Marker */}
                    <circle
                      cx={(currX / 100) * 288 + 6}
                      cy="11"
                      r="4"
                      className="fill-slate-700 dark:fill-slate-300"
                    />
                  </svg>

                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {proj.mechanismSummary}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Culturally Adapted Regional Nutrition Swaps */}
        <section
          aria-labelledby="swaps-heading"
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
        >
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 id="swaps-heading" className="text-base font-semibold text-slate-900 dark:text-white">
              Regional Nutritional Translation — {CUISINE_LABELS[simParams.preferredCuisine]} (
              {DIET_LABELS[simParams.dietaryPattern]})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Practical everyday meal replacements aligned to your flagged biomarker clusters
            </p>
          </div>

          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {activeSwaps.map((swap, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                <div className="text-xs font-mono font-medium text-blue-700 dark:text-blue-400">
                  0{idx + 1}. {swap.targetCluster}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs pt-0.5">
                  <div>
                    <span className="font-medium text-slate-500 dark:text-slate-400">Step Down: </span>
                    <span className="text-slate-800 dark:text-slate-200">{swap.replaceItem}</span>
                  </div>
                  <div>
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      Regional Swap:{' '}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {swap.withRegionalItem}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Timing: </span>
                  {swap.timingTip} · {swap.rationale}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Guarded Conversational Wellness Agent */}
        <section
          aria-labelledby="agent-chat-heading"
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5"
        >
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2
              id="agent-chat-heading"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Conversational Preventive-Wellness Agent
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Grounded strictly in your active biomarker matrix · Enforces non-diagnostic & anti-injection guardrails
            </p>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={isChatLoading}
                onClick={() => sendChatQuestion(qp)}
                className="px-2.5 py-1.5 text-xs text-left bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md transition-colors cursor-pointer"
              >
                {qp}
              </button>
            ))}
          </div>

          <div
            ref={chatScrollRef}
            aria-live="polite"
            className="mt-4 max-h-72 overflow-y-auto space-y-3 pr-1"
          >
            {chatHistory.map((turn) => (
              <div
                key={turn.id}
                className={`p-3 rounded-lg text-xs leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100 ml-8 border border-blue-200 dark:border-blue-900'
                    : turn.guardrailTriggered
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 mr-8 border border-amber-300 dark:border-amber-800'
                      : 'bg-slate-50 dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 mr-8 border border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                  {turn.role === 'user'
                    ? 'You'
                    : turn.guardrailTriggered
                      ? 'SwasthLens · Safety Guardrail Active'
                      : 'SwasthLens Clinical Workflow Agent'}
                </div>
                <p className="whitespace-pre-line">{turn.content}</p>
              </div>
            ))}
            {isChatLoading && (
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 animate-pulse">
                Evaluating cross-biomarker context & safety guardrails...
              </div>
            )}
          </div>

          <form
            onSubmit={(e: React.FormEvent) => {
              e.preventDefault();
              sendChatQuestion(chatInput);
            }}
            className="mt-4 flex items-center gap-2"
          >
            <label htmlFor="wellness-chat-input" className="sr-only">
              Ask a question about your lab biomarkers or regional meal adjustments
            </label>
            <input
              id="wellness-chat-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about cross-biomarker links, regional food swaps, or doctor questions..."
              className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={isChatLoading || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              Ask Agent
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
