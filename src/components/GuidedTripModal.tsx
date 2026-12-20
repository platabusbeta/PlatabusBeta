import {
  Accessibility,
  Bus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Footprints,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork';
import { CorridaRecord, TripPlan } from '../types/transit';
import { getRouteColorName, getStopAccessibilityLabel } from '../utils/accessibility';
import { categoryLabel } from '../utils/fares';
import { formatDistance } from '../utils/routing';
import { buildSingleStepSpeechText } from '../utils/speech';

interface GuidedTripModalProps {
  open: boolean;
  plan: TripPlan | null;
  liveCorridas: Record<string, CorridaRecord>;
  speakingId: string | null;
  onSpeakText: (text: string, id: string) => void;
  onStopSpeaking: () => void;
  onClose: () => void;
}

export function GuidedTripModal({
  open,
  plan,
  liveCorridas,
  speakingId,
  onSpeakText,
  onStopSpeaking,
  onClose,
}: GuidedTripModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    setStepIdx(0);
  }, [plan, open]);

  const totalSteps = plan?.segments.length ?? 0;

  useEffect(() => {
    if (!open || !plan) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setStepIdx((cur) => Math.min(totalSteps - 1, cur + 1));
      }
      if (e.key === 'ArrowLeft') {
        setStepIdx((cur) => Math.max(0, cur - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, plan, totalSteps, onClose]);

  if (!open || !plan || totalSteps === 0) return null;

  const safeIdx = Math.min(Math.max(0, stepIdx), totalSteps - 1);
  const seg = plan.segments[safeIdx];
  const isFirst = safeIdx === 0;
  const isLast = safeIdx === totalSteps - 1;
  const progressPct = Math.round(((safeIdx + 1) / totalSteps) * 100);
  const speechId = `guided-step-${safeIdx}`;
  const isSpeaking = speakingId === speechId;

  const handleToggleSpeech = () => {
    if (isSpeaking) {
      onStopSpeaking();
      return;
    }
    const text = buildSingleStepSpeechText(
      seg,
      safeIdx + 1,
      totalSteps,
      PLATABUS_NETWORK.stops,
      liveCorridas
    );
    onSpeakText(text, speechId);
  };

  const fromStop = PLATABUS_NETWORK.stops[seg.fromStopIdx];
  const toStop = PLATABUS_NETWORK.stops[seg.toStopIdx];
  const fromAccess = fromStop ? getStopAccessibilityLabel(fromStop) : null;
  const toAccess = toStop ? getStopAccessibilityLabel(toStop) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-trip-title"
      className="fixed inset-0 z-50 flex flex-col bg-[#F4F7F7] dark:bg-[#07121A]"
    >
      {/* Top Bar */}
      <div className="bg-white dark:bg-[#0B1B26] border-b border-[#DCE6E6] dark:border-[#1E3240] px-4 py-3 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div
            id="guided-trip-title"
            className="text-base sm:text-lg font-extrabold text-[#0B1F2E] dark:text-white leading-tight"
          >
            Guía de Viaje · Paso {safeIdx + 1} de {totalSteps}
          </div>
          <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 truncate">
            {PLATABUS_NETWORK.stops[plan.originStopIdx]?.name} →{' '}
            {PLATABUS_NETWORK.stops[plan.destStopIdx]?.name}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onStopSpeaking();
            onClose();
          }}
          aria-label="Cerrar guía paso a paso"
          className="min-w-[48px] min-h-[48px] rounded-2xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white flex items-center justify-center cursor-pointer hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D] shrink-0"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Progress bar */}
      <div className="w-full h-2 bg-[#E2EAEA] dark:bg-[#1E3240] shrink-0">
        <div
          className="h-full bg-[#00736B] dark:bg-teal-400 transition-all duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Centered Single-Step Card */}
      <div className="flex-1 overflow-y-auto px-4 py-5 flex items-start sm:items-center justify-center">
        <div className="w-full max-w-2xl bg-white dark:bg-[#0D1B26] border-2 border-[#DCE6E6] dark:border-[#243B4B] rounded-3xl shadow-md p-5 sm:p-7 space-y-5">
          {seg.type === 'walk' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-amber-100 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-sm sm:text-base font-extrabold">
                  <Footprints className="w-5 h-5 shrink-0" />
                  Caminar · {seg.label}
                </span>
                <span className="text-base sm:text-lg font-extrabold text-[#0B1F2E] dark:text-white font-mono-num">
                  ~{seg.estimatedWalkMin} min · {formatDistance(seg.distanceMeters)}
                </span>
              </div>

              <div className="space-y-3 border-t border-[#E2EAEA] dark:border-[#1E3240] pt-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Sales de
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold text-[#0B1F2E] dark:text-white leading-snug">
                    {fromStop?.name}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Camina hacia
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold text-[#00736B] dark:text-teal-300 leading-snug">
                    {toStop?.name}
                  </div>
                  {toAccess && (
                    <div className="mt-1 inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-800 dark:text-teal-200">
                      <Accessibility className="w-4 h-4 shrink-0" />
                      {toAccess}
                    </div>
                  )}
                </div>
              </div>

              {seg.steps && seg.steps.length > 0 && (
                <ol className="space-y-2.5 border-t border-[#E2EAEA] dark:border-[#1E3240] pt-4">
                  {seg.steps.map((st, idx) => (
                    <li
                      key={idx}
                      className="flex items-start justify-between gap-3 text-base text-[#0B1F2E] dark:text-slate-100 leading-snug"
                    >
                      <span>
                        <span className="font-extrabold text-[#00736B] dark:text-teal-300 mr-2 font-mono-num">
                          {idx + 1}.
                        </span>
                        {st.instruction}
                      </span>
                      {st.distanceMeters > 0 && (
                        <span className="text-sm font-bold text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
                          {formatDistance(st.distanceMeters)}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </>
          ) : (
            (() => {
              const colorName = getRouteColorName(seg.routeCode, seg.category);
              const corrida = liveCorridas[seg.routeCode];
              const meta = ROUTE_BY_CODE[seg.routeCode];
              const routeName = corrida?.routeName || seg.routeName;
              const freq = corrida?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-white border border-black/15 text-base sm:text-lg font-extrabold shadow-xs"
                      style={{ backgroundColor: seg.color }}
                    >
                      <Bus className="w-5 h-5 shrink-0" />
                      <span>
                        {colorName} · {seg.routeCode}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-[#00736B] dark:text-teal-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Gratis ($0.00 MXN)
                    </span>
                  </div>

                  <div>
                    <div className="text-lg sm:text-2xl font-extrabold text-[#0B1F2E] dark:text-white leading-snug">
                      {routeName}
                    </div>
                    <div className="text-sm text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{categoryLabel(seg.category)}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-4 h-4 text-[#00736B] dark:text-teal-400" />
                        Pasa aprox. cada {freq} min
                      </span>
                      <span>·</span>
                      <span className="font-mono-num font-bold">
                        ~{seg.estimatedRideMin} min de viaje
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border-t border-[#E2EAEA] dark:border-[#1E3240] pt-4">
                    <div className="rounded-2xl border-2 border-emerald-200 dark:border-teal-700 bg-emerald-50/70 dark:bg-teal-950/40 p-4 space-y-1">
                      <div className="text-xs font-extrabold uppercase tracking-wide text-[#00736B] dark:text-teal-300">
                        1. Sube en
                      </div>
                      <div className="text-xl font-extrabold text-[#0B1F2E] dark:text-white leading-snug">
                        {fromStop?.name}
                      </div>
                      <div className="text-xs font-mono-num text-slate-600 dark:text-slate-300">
                        Código {fromStop?.code}
                      </div>
                      {fromAccess && (
                        <div className="pt-1 inline-flex items-center gap-1 text-xs font-bold text-[#00736B] dark:text-teal-200">
                          <Accessibility className="w-4 h-4 shrink-0" />
                          {fromAccess}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl border-2 border-rose-200 dark:border-rose-700 bg-rose-50/70 dark:bg-rose-950/40 p-4 space-y-1">
                      <div className="text-xs font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                        2. Baja en
                      </div>
                      <div className="text-xl font-extrabold text-[#0B1F2E] dark:text-white leading-snug">
                        {toStop?.name}
                      </div>
                      <div className="text-xs font-mono-num text-slate-600 dark:text-slate-300">
                        Código {toStop?.code}
                      </div>
                      {toAccess && (
                        <div className="pt-1 inline-flex items-center gap-1 text-xs font-bold text-rose-800 dark:text-rose-200">
                          <Accessibility className="w-4 h-4 shrink-0" />
                          {toAccess}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              );
            })()
          )}
        </div>
      </div>

      {/* Bottom Thumb-Zone Navigation Bar */}
      <div className="bg-white dark:bg-[#0B1B26] border-t border-[#DCE6E6] dark:border-[#1E3240] px-3 sm:px-6 py-3 shrink-0">
        <div className="max-w-2xl mx-auto grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIdx((cur) => Math.max(0, cur - 1))}
            className="min-h-[54px] px-3 rounded-2xl border-2 border-[#DCE6E6] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D]"
          >
            <ChevronLeft className="w-5 h-5 shrink-0" />
            <span>Anterior</span>
          </button>

          <button
            type="button"
            onClick={handleToggleSpeech}
            className={`min-h-[54px] px-3 rounded-2xl border-2 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              isSpeaking
                ? 'bg-[#0B1F2E] dark:bg-teal-500 border-[#0B1F2E] dark:border-teal-500 text-white dark:text-[#07121A]'
                : 'bg-emerald-50 dark:bg-teal-950/50 border-[#00736B] dark:border-teal-400 text-[#00736B] dark:text-teal-200 hover:bg-emerald-100 dark:hover:bg-teal-900/50'
            }`}
          >
            {isSpeaking ? (
              <VolumeX className="w-5 h-5 shrink-0" />
            ) : (
              <Volume2 className="w-5 h-5 shrink-0" />
            )}
            <span>{isSpeaking ? 'Detener' : 'Escuchar'}</span>
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={() => {
                onStopSpeaking();
                onClose();
              }}
              className="min-h-[54px] px-3 rounded-2xl bg-[#00736B] hover:bg-[#005F58] border-2 border-[#00736B] text-white text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>Listo</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((cur) => Math.min(totalSteps - 1, cur + 1))}
              className="min-h-[54px] px-3 rounded-2xl bg-[#00736B] hover:bg-[#005F58] border-2 border-[#00736B] text-white text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-5 h-5 shrink-0" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
