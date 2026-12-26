import {
  ArrowUp,
  Bus,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  Flag,
  Footprints,
  LocateFixed,
  MapPin,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  Search,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { PLATABUS_NETWORK } from '../data/platabusNetwork';
import { TripPlan, WalkStreetStep } from '../types/transit';
import {
  getGpsAccuracyQuality,
  LiveTripGuidance,
  NearbyBoardingStop,
  NearbyDestOption,
} from '../utils/liveGps';
import {
  formatDistance,
  getNearestStopForColonia,
  searchColonias,
  searchStops,
} from '../utils/routing';

export type GpsSourceMode = 'none' | 'real' | 'manual' | 'preview';

interface LiveGpsCardProps {
  guidance: LiveTripGuidance | null;
  activePlan?: TripPlan | null;
  walkSteps?: WalkStreetStep[];
  walkSource?: 'osm' | 'grid' | null;
  nearbyStops: NearbyBoardingStop[];
  towardDestOptions?: NearbyDestOption[];
  destStopName?: string | null;
  isMoving?: boolean;
  tripStarted?: boolean;
  accuracyMeters: number | null;
  gpsSource: GpsSourceMode;
  voiceEnabled: boolean;
  simPlaying?: boolean;
  compact?: boolean;
  canRecalculate: boolean;
  originStopIdx: number | null;
  destStopIdx: number | null;
  onStartTrip?: () => void;
  onToggleVoice: () => void;
  onSpeakNow: () => void;
  onRecalculate: () => void;
  onToggleSim?: () => void;
  onStopGps: () => void;
  onEndTrip?: () => void;
  onSelectOriginStop: (stopIdx: number) => void;
  onSelectDestStop: (stopIdx: number) => void;
  onSwitchToOption?: (stopIdx: number) => void;
  onPickDestOnMap?: () => void;
  onAdjustMyLocation?: () => void;
  onFocusStop?: (stopIdx: number) => void;
}

function sourceBadgeText(gpsSource: GpsSourceMode, simPlaying: boolean): string {
  if (simPlaying) return 'Recorrido simulado';
  if (gpsSource === 'real') return 'GPS en vivo';
  if (gpsSource === 'manual') return 'Punto fijado';
  if (gpsSource === 'preview') return 'Vista previa';
  return 'GPS activo';
}

function pickManeuverIcon(instruction: string, stage: LiveTripGuidance['stage']) {
  const txt = instruction.toLowerCase();
  if (stage === 'arrived') return <Flag className="w-6 h-6 text-white shrink-0" />;
  if (stage === 'board_now' || stage === 'on_ride' || stage === 'approaching_alight' || stage === 'alight_now') {
    return <Bus className="w-6 h-6 text-white shrink-0" />;
  }
  if (txt.includes('izquierda')) return <CornerUpLeft className="w-6 h-6 text-white shrink-0" />;
  if (txt.includes('derecha')) return <CornerUpRight className="w-6 h-6 text-white shrink-0" />;
  if (txt.includes('camina') || txt.includes('acera') || txt.includes('banqueta')) {
    return <ArrowUp className="w-6 h-6 text-white shrink-0" />;
  }
  return <Footprints className="w-6 h-6 text-white shrink-0" />;
}

function buildAllTripInstructions(
  plan: TripPlan | null,
  walkSteps: WalkStreetStep[]
): Array<{ label: string; detail: string; kind: 'walk' | 'bus' | 'dest' }> {
  const items: Array<{ label: string; detail: string; kind: 'walk' | 'bus' | 'dest' }> = [];

  if (walkSteps.length > 0) {
    for (const st of walkSteps) {
      if (st.distanceMeters === 0 && items.length > 0) continue;
      items.push({
        label: st.instruction,
        detail: st.distanceMeters > 0 ? formatDistance(st.distanceMeters) : 'Llegas a la parada',
        kind: 'walk',
      });
    }
  }

  if (plan) {
    for (const seg of plan.segments) {
      if (seg.type === 'walk') {
        const toName = PLATABUS_NETWORK.stops[seg.toStopIdx]?.name ?? 'siguiente parada';
        if (seg.steps && seg.steps.length > 0) {
          for (const s of seg.steps) {
            if (s.distanceMeters === 0) continue;
            items.push({
              label: s.instruction,
              detail: formatDistance(s.distanceMeters),
              kind: 'walk',
            });
          }
        } else if (walkSteps.length === 0) {
          items.push({
            label: `Camina hacia ${toName}`,
            detail: `${formatDistance(seg.distanceMeters)} (~${seg.estimatedWalkMin} min)`,
            kind: 'walk',
          });
        }
      } else {
        const board = PLATABUS_NETWORK.stops[seg.fromStopIdx]?.name ?? '';
        const alight = PLATABUS_NETWORK.stops[seg.toStopIdx]?.name ?? '';
        items.push({
          label: `Aborda ${seg.routeCode} en ${board}`,
          detail: `Baja en ${alight} (~${seg.estimatedRideMin} min)`,
          kind: 'bus',
        });
      }
    }
    const finalStop = PLATABUS_NETWORK.stops[plan.destStopIdx]?.name ?? 'tu destino';
    items.push({
      label: `Llegada a ${finalStop}`,
      detail: `Tiempo total aprox. ${plan.totalEstimatedMin} min`,
      kind: 'dest',
    });
  }

  return items;
}

export function LiveGpsCard({
  guidance,
  activePlan = null,
  walkSteps = [],
  walkSource = null,
  nearbyStops,
  towardDestOptions = [],
  destStopName = null,
  isMoving = false,
  tripStarted = false,
  accuracyMeters,
  gpsSource,
  voiceEnabled,
  simPlaying = false,
  compact = false,
  canRecalculate,
  originStopIdx,
  destStopIdx,
  onStartTrip,
  onToggleVoice,
  onSpeakNow,
  onRecalculate,
  onToggleSim,
  onStopGps,
  onEndTrip,
  onSelectOriginStop,
  onSelectDestStop,
  onSwitchToOption,
  onPickDestOnMap,
  onAdjustMyLocation,
  onFocusStop,
}: LiveGpsCardProps) {
  const [destQuery, setDestQuery] = useState('');
  const [showDestSearch, setShowDestSearch] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const coloniaMatches = useMemo(
    () => (destQuery.trim().length >= 2 ? searchColonias(destQuery).slice(0, 3) : []),
    [destQuery]
  );

  const stopMatches = useMemo(() => {
    const q = destQuery.trim();
    if (q.length < 2) return [];
    return searchStops(q, 5).filter((m) => m.stop.traces.length > 0);
  }, [destQuery]);

  const allSteps = useMemo(
    () => buildAllTripInstructions(activePlan, walkSteps),
    [activePlan, walkSteps]
  );

  const handleChooseDest = (idx: number) => {
    setDestQuery('');
    setShowDestSearch(false);
    setCollapsed(false);
    onSelectDestStop(idx);
  };

  if (compact && collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="w-full rounded-2xl border border-[#00736B]/50 dark:border-teal-500 bg-white/95 dark:bg-[#0D1B26]/95 shadow-md px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="min-w-0 flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600 platabus-gps-pulse shrink-0" />
          <span className="text-xs font-bold text-[#0B1F2E] dark:text-white truncate">
            {guidance
              ? walkSteps[0] && (guidance.stage === 'walk_to_stop' || guidance.stage === 'walk_transfer')
                ? walkSteps[0].instruction
                : guidance.headline
              : nearbyStops[0]
                ? `Cerca de ${nearbyStops[0].stopName}`
                : 'GPS activo'}
          </span>
        </div>
        <ChevronDown className="w-4 h-4 text-[#00736B] dark:text-teal-300 shrink-0" />
      </button>
    );
  }

  if (guidance) {
    const isAlert =
      guidance.stage === 'alight_now' ||
      guidance.stage === 'approaching_alight' ||
      guidance.stage === 'off_route';

    const isWalkingStage =
      guidance.stage === 'walk_to_stop' ||
      guidance.stage === 'walk_transfer' ||
      guidance.stage === 'walk_to_dest';

    const activeWalkStep =
      isWalkingStage && walkSteps.length > 0 ? walkSteps[0] : null;
    const nextWalkStep =
      isWalkingStage && walkSteps.length > 1
        ? walkSteps[1]
        : activePlan?.segments.find((s) => s.type === 'ride') && isWalkingStage
          ? {
              instruction: `Aborda ${activePlan.segments.find((s) => s.type === 'ride')?.type === 'ride' ? (activePlan.segments.find((s) => s.type === 'ride') as { routeCode: string }).routeCode : ''}`,
              distanceMeters: 0,
            }
          : null;

    const primaryTitle = activeWalkStep
      ? activeWalkStep.instruction
      : guidance.headline;
    const primaryDist = activeWalkStep
      ? activeWalkStep.distanceMeters > 0
        ? formatDistance(activeWalkStep.distanceMeters)
        : null
      : guidance.remainingMeters > 0 && guidance.stage !== 'arrived'
        ? formatDistance(guidance.remainingMeters)
        : null;

    const bannerBg =
      guidance.stage === 'alight_now'
        ? 'bg-rose-600'
        : guidance.stage === 'approaching_alight' || guidance.stage === 'off_route'
          ? 'bg-amber-600'
          : guidance.stage === 'arrived'
            ? 'bg-emerald-600'
            : '#00736B';

    const accQuality =
      accuracyMeters !== null && accuracyMeters > 0 && gpsSource === 'real'
        ? getGpsAccuracyQuality(accuracyMeters)
        : null;

    return (
      <div
        className={`rounded-2xl border shadow-lg overflow-hidden ${
          isAlert
            ? 'bg-amber-50/98 dark:bg-[#1B222C]/98 border-amber-400 dark:border-amber-500'
            : 'bg-white/98 dark:bg-[#0D1B26]/98 border-[#00736B]/50 dark:border-teal-500/60'
        }`}
      >
        {/* Google-Maps-style turn-by-turn navigation header */}
        <div
          className={`${compact ? 'px-2.5 py-2 sm:px-3 sm:py-2.5' : 'px-3 py-2.5'} text-white flex items-start gap-2 sm:gap-2.5 ${
            bannerBg.startsWith('#') ? '' : bannerBg
          }`}
          style={bannerBg.startsWith('#') ? { backgroundColor: bannerBg } : undefined}
        >
          <div
            className={`${
              compact ? 'w-8 h-8 sm:w-10 sm:h-10' : 'w-10 h-10'
            } rounded-xl bg-white/18 flex items-center justify-center shrink-0 mt-0.5`}
          >
            {pickManeuverIcon(primaryTitle, guidance.stage)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-white/90">
              <span>{sourceBadgeText(gpsSource, simPlaying)}</span>
              {isMoving && !simPlaying && (
                <span className="px-1.5 py-0.2 rounded bg-white/25 text-white text-[9px]">
                  En movimiento
                </span>
              )}
              {primaryDist && (
                <span className="px-1.5 py-0.2 rounded bg-black/20 font-mono-num text-[10px]">
                  {primaryDist}
                </span>
              )}
              {accQuality && accuracyMeters !== null && (
                <span
                  className={`px-1.5 py-0.2 rounded font-mono-num text-[9px] sm:text-[10px] ${
                    accQuality.level === 'low'
                      ? 'bg-amber-500/90 text-white'
                      : 'bg-black/20 text-white/95'
                  }`}
                >
                  ±{Math.round(accuracyMeters)} m · {accQuality.shortLabel}
                </span>
              )}
            </div>
            <div
              className={`font-extrabold leading-snug text-white mt-0.5 ${
                compact ? 'text-[13px] sm:text-sm' : 'text-sm sm:text-[15px]'
              }`}
            >
              {primaryTitle}
            </div>
            <div className="text-[11px] text-white/90 leading-snug mt-0.5">
              {nextWalkStep
                ? `Luego: ${nextWalkStep.instruction}`
                : guidance.detail}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {compact && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                title="Minimizar panel GPS"
                aria-label="Minimizar panel GPS"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onEndTrip ?? onStopGps}
              title="Terminar viaje"
              aria-label="Terminar viaje"
              className="px-2 py-1.5 rounded-lg bg-white/15 hover:bg-rose-600 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current shrink-0" />
              <span className="hidden sm:inline">Terminar viaje</span>
            </button>
          </div>
        </div>

        {/* Progress strip */}
        <div className="h-1.5 w-full bg-[#E6EEEE] dark:bg-[#1E3240]" aria-hidden="true">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${Math.max(4, Math.min(100, guidance.progressPct))}%`,
              backgroundColor: guidance.accentColor,
            }}
          />
        </div>

        <div className={compact ? 'p-2 sm:p-2.5 space-y-1.5 sm:space-y-2' : 'p-3 space-y-2.5'}>
          {/* Prominent Iniciar viaje CTA when trip is planned but not started yet */}
          {!tripStarted && onStartTrip && guidance.stage !== 'arrived' && (
            <button
              type="button"
              onClick={onStartTrip}
              className="w-full min-h-[40px] px-4 py-1.5 sm:py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
            >
              <Navigation className="w-4 h-4 fill-white shrink-0" />
              Iniciar viaje
            </button>
          )}

          {/* Prominent Terminar viaje CTA when arrived at destination */}
          {guidance.stage === 'arrived' && (
            <button
              type="button"
              onClick={onEndTrip ?? onStopGps}
              className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current shrink-0" />
              Terminar viaje
            </button>
          )}

          {accQuality?.needsManualTip && accuracyMeters !== null && onAdjustMyLocation && (
            <div className="flex items-center justify-between gap-2 text-[10px] text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-700 rounded-lg px-2 py-1">
              <span className="leading-snug">
                GPS aproximado (±{Math.round(accuracyMeters)} m). Activa «Ubicación precisa» o fija tu esquina.
              </span>
              <button
                type="button"
                onClick={() => {
                  if (compact) setCollapsed(true);
                  onAdjustMyLocation();
                }}
                className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ajustar punto
              </button>
            </div>
          )}

          {gpsSource === 'preview' && !simPlaying && (
            <div className="text-[10px] text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 rounded-lg px-2 py-1">
              Sin señal GPS en movimiento aún. Cuando avances te guiará solo, o usa <b>Simular</b>.
            </div>
          )}

          {(guidance.stage === 'walk_to_stop' || guidance.stage === 'board_now') &&
            towardDestOptions.length > 0 &&
            destStopName && (
              <div className="rounded-xl border border-emerald-200/90 dark:border-teal-800 bg-emerald-50/80 dark:bg-teal-950/40 p-2 space-y-1">
                <div className="text-[10px] font-bold text-[#00736B] dark:text-teal-300">
                  Te queda cerca rumbo a {destStopName}:
                </div>
                {towardDestOptions.slice(0, compact ? 1 : 2).map((opt) => (
                  <div
                    key={`near-opt-${opt.stopIdx}-${opt.route.code}`}
                    className="flex items-center justify-between gap-2 text-[10px]"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span
                        className="px-1.5 py-0.5 rounded font-bold text-white shrink-0"
                        style={{ backgroundColor: opt.route.color }}
                      >
                        {opt.route.code}
                      </span>
                      <span className="text-[#0B1F2E] dark:text-slate-100 truncate">
                        <b>{opt.stopName}</b> · {formatDistance(opt.distanceMeters)} (~{opt.totalMin} min)
                      </span>
                    </div>
                    {opt.stopIdx !== originStopIdx && onSwitchToOption && (
                      <button
                        type="button"
                        onClick={() => onSwitchToOption(opt.stopIdx)}
                        className="px-2 py-0.5 rounded bg-[#00736B] hover:bg-[#005F58] text-white font-bold cursor-pointer shrink-0"
                      >
                        Usar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

          {/* Controls row (single slim scrollable line on phones) */}
          <div className="flex flex-nowrap overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible items-center gap-1.5">
            {allSteps.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSteps((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-[#0B1F2E] hover:bg-[#143046] dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showSteps ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                {showSteps ? 'Ocultar pasos' : `Instrucciones (${allSteps.length})`}
              </button>
            )}
            {onAdjustMyLocation && (gpsSource === 'real' || gpsSource === 'manual') && (
              <button
                type="button"
                onClick={() => {
                  if (compact) setCollapsed(true);
                  onAdjustMyLocation();
                }}
                className="px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:bg-blue-100"
              >
                <Crosshair className="w-3 h-3" />
                Ajustar
              </button>
            )}
            {onToggleSim && (
              <button
                type="button"
                onClick={onToggleSim}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  simPlaying
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#132635] text-[#0B1F2E] dark:text-white hover:bg-[#E6EEEE]'
                }`}
              >
                {simPlaying ? (
                  <>
                    <Pause className="w-3 h-3" />
                    Pausar
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    {guidance.stage === 'arrived' ? 'Repetir' : 'Simular'}
                  </>
                )}
              </button>
            )}
            {canRecalculate && gpsSource === 'real' && (
              <button
                type="button"
                onClick={onRecalculate}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  guidance.offRoute
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-[#00736B] hover:bg-[#005F58] text-white'
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                Recalcular
              </button>
            )}
            <button
              type="button"
              onClick={onSpeakNow}
              className="px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#132635] text-[#0B1F2E] dark:text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#E6EEEE]"
            >
              <Volume2 className="w-3 h-3" />
              Leer
            </button>
            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                voiceEnabled
                  ? 'bg-emerald-50 dark:bg-teal-950/60 border-[#00736B]/50 dark:border-teal-500 text-[#00736B] dark:text-teal-200'
                  : 'border-[#DCE6E6] dark:border-[#243B4B] text-slate-600 dark:text-slate-300'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              {voiceEnabled ? 'Voz: Sí' : 'Voz: No'}
            </button>
            {onPickDestOnMap && (
              <button
                type="button"
                onClick={() => {
                  if (compact) setCollapsed(true);
                  onPickDestOnMap();
                }}
                className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:bg-rose-100"
              >
                <MapPin className="w-3 h-3" />
                Destino
              </button>
            )}
            {onFocusStop && (
              <button
                type="button"
                onClick={() => onFocusStop(guidance.targetStopIdx)}
                className="px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-[#0B1F2E] dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#F4F7F7]"
              >
                <LocateFixed className="w-3 h-3" />
                Parada
              </button>
            )}
            <button
              type="button"
              onClick={onEndTrip ?? onStopGps}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
              Terminar viaje
            </button>
          </div>

          {/* Expandable turn-by-turn instruction list */}
          {showSteps && allSteps.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] divide-y divide-[#E6EEEE] dark:divide-[#1E3240]">
              {allSteps.map((st, idx) => (
                <div key={`nav-step-${idx}`} className="px-2.5 py-2 flex items-start gap-2 text-[11px]">
                  <span
                    className={`w-5 h-5 rounded-full text-white flex items-center justify-center shrink-0 mt-0.5 ${
                      st.kind === 'bus'
                        ? 'bg-[#00736B]'
                        : st.kind === 'dest'
                          ? 'bg-emerald-600'
                          : 'bg-blue-600'
                    }`}
                  >
                    {st.kind === 'bus' ? (
                      <Bus className="w-3 h-3" />
                    ) : st.kind === 'dest' ? (
                      <Flag className="w-3 h-3" />
                    ) : (
                      <Footprints className="w-3 h-3" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0B1F2E] dark:text-white leading-snug">
                      {st.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {st.detail}
                    </div>
                  </div>
                </div>
              ))}
              {walkSource === 'grid' && (
                <div className="px-2.5 py-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                  Trazo por cuadras aproximado (sin conexión al servidor de calles).
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // No active trip yet: show nearest boarding options + inline destination picker
  const currentOriginName =
    originStopIdx !== null ? PLATABUS_NETWORK.stops[originStopIdx]?.name : null;
  const currentDestName =
    destStopIdx !== null ? PLATABUS_NETWORK.stops[destStopIdx]?.name : null;

  const idleAccQuality =
    accuracyMeters !== null && accuracyMeters > 0 && gpsSource === 'real'
      ? getGpsAccuracyQuality(accuracyMeters)
      : null;

  return (
    <div className={`rounded-2xl border border-[#00736B]/40 dark:border-teal-500/60 bg-white/98 dark:bg-[#0D1B26]/98 shadow-md ${compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">
            <span className="w-2 h-2 rounded-full bg-blue-600 platabus-gps-pulse inline-block" />
            <span>{sourceBadgeText(gpsSource, false)} · ¿Qué agarrar?</span>
            {idleAccQuality && accuracyMeters !== null && (
              <span
                className={`px-1.5 py-0.2 rounded font-mono-num text-[9px] ${
                  idleAccQuality.level === 'low'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200'
                    : 'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-200'
                }`}
              >
                ±{Math.round(accuracyMeters)} m · {idleAccQuality.shortLabel}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-300 mt-0.5 leading-snug">
            {currentOriginName
              ? `Salida cerca de: ${currentOriginName}. Elige tu destino.`
              : idleAccQuality?.needsManualTip && accuracyMeters !== null
                ? `Señal aproximada (±${Math.round(accuracyMeters)} m). Toca Ajustar punto para mayor exactitud.`
                : 'Elige tu punto de salida y a dónde vas para guiarte paso a paso.'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onAdjustMyLocation && (
            <button
              type="button"
              onClick={() => {
                if (compact) setCollapsed(true);
                onAdjustMyLocation();
              }}
              title="Ajustar mi punto exacto en el mapa"
              aria-label="Ajustar mi punto exacto en el mapa"
              className="px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-blue-100 whitespace-nowrap"
            >
              <Crosshair className="w-3 h-3" />
              Ajustar
            </button>
          )}
          {compact && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="Minimizar panel GPS"
              aria-label="Minimizar panel GPS"
              className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-600 dark:text-slate-300 hover:bg-[#F4F7F7] dark:hover:bg-[#132635] cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onEndTrip ?? onStopGps}
            title="Terminar viaje y volver al planeador"
            aria-label="Terminar viaje y volver al planeador"
            className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-200 hover:bg-rose-600 hover:text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Square className="w-3 h-3 fill-current shrink-0" />
            Terminar
          </button>
        </div>
      </div>

      {/* Inline quick destination selector */}
      <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-rose-800 dark:text-rose-200 inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            {currentDestName ? `Destino: ${currentDestName}` : '¿A dónde vas?'}
          </span>
          {onPickDestOnMap && (
            <button
              type="button"
              onClick={() => {
                if (compact) setCollapsed(true);
                onPickDestOnMap();
              }}
              className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Crosshair className="w-3 h-3" />
              Tocar en mapa
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          <input
            type="text"
            value={destQuery}
            onFocus={() => setShowDestSearch(true)}
            onChange={(e) => {
              setDestQuery(e.target.value);
              setShowDestSearch(true);
            }}
            placeholder="Escribe colonia, parada o terminal..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#0B1722] text-[#0B1F2E] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
          />
          {showDestSearch && destQuery.trim().length >= 2 && (
            <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#0D1B26] divide-y divide-[#EDF2F2] dark:divide-[#1E3240] shadow-lg">
              {coloniaMatches.map((col) => {
                const nearest = getNearestStopForColonia(col);
                if (!nearest) return null;
                return (
                  <button
                    key={`gps-col-${col.id}`}
                    type="button"
                    onClick={() => handleChooseDest(nearest.stopIdx)}
                    className="w-full text-left px-2.5 py-1.5 hover:bg-rose-50 dark:hover:bg-[#132635] cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#0B1F2E] dark:text-white truncate">
                      {col.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Colonia · Parada: {nearest.stop.name}
                    </div>
                  </button>
                );
              })}
              {stopMatches.map((m) => (
                <button
                  key={`gps-st-${m.stopIdx}`}
                  type="button"
                  onClick={() => handleChooseDest(m.stopIdx)}
                  className="w-full text-left px-2.5 py-1.5 hover:bg-[#F4F7F7] dark:hover:bg-[#132635] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#0B1F2E] dark:text-white truncate">
                    {m.stop.name}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {m.stop.code}
                  </div>
                </button>
              ))}
              {coloniaMatches.length === 0 && stopMatches.length === 0 && (
                <div className="px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-300">
                  Sin resultados. Prueba otra colonia o usa «Tocar en mapa».
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {towardDestOptions.length > 0 && destStopName && (
        <div className="rounded-xl border border-emerald-200 dark:border-teal-800 bg-emerald-50/80 dark:bg-teal-950/40 p-2.5 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wide text-[#00736B] dark:text-teal-300">
            Rutas cercanas rumbo a {destStopName}
          </div>
          {towardDestOptions.slice(0, compact ? 2 : 3).map((opt) => (
            <div
              key={`idle-opt-${opt.stopIdx}-${opt.route.code}`}
              className="flex items-center justify-between gap-2 text-[11px]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white shrink-0"
                    style={{ backgroundColor: opt.route.color }}
                  >
                    {opt.route.code}
                  </span>
                  <span className="font-bold text-[#0B1F2E] dark:text-white truncate">
                    {opt.stopName}
                  </span>
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-300 font-mono-num">
                  A {formatDistance(opt.distanceMeters)} ({opt.walkMin} min a pie) · ~{opt.totalMin} min total
                  {opt.transfers === 0 ? ' · Directo' : ` · ${opt.transfers} transb.`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => (onSwitchToOption ?? onSelectOriginStop)(opt.stopIdx)}
                className="px-2.5 py-1 rounded-lg bg-[#00736B] hover:bg-[#005F58] text-white text-[10px] font-bold cursor-pointer shrink-0"
              >
                Tomar
              </button>
            </div>
          ))}
        </div>
      )}

      {nearbyStops.length === 0 ? (
        <div className="text-xs text-slate-500 dark:text-slate-300 inline-flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 animate-pulse text-blue-600" />
          Buscando paradas cercanas a tu señal GPS...
        </div>
      ) : (
        <div className="space-y-2">
          {nearbyStops.slice(0, compact ? 1 : 3).map((st) => (
            <div
              key={st.stopIdx}
              className={`rounded-xl border p-2.5 space-y-1.5 ${
                originStopIdx === st.stopIdx
                  ? 'border-[#00736B] bg-emerald-50/60 dark:bg-teal-950/35'
                  : 'border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0B1F2E] dark:text-white truncate">
                    {st.stopName}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-num">
                    A {formatDistance(st.distanceMeters)} (~{st.walkMin} min a pie) · {st.stopCode}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectOriginStop(st.stopIdx);
                      onFocusStop?.(st.stopIdx);
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      originStopIdx === st.stopIdx
                        ? 'bg-[#005F58] text-white ring-2 ring-[#00736B]/30'
                        : 'bg-[#00736B] hover:bg-[#005F58] text-white'
                    }`}
                  >
                    {originStopIdx === st.stopIdx ? 'Salida ✓' : 'Salir aquí'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChooseDest(st.stopIdx)}
                    className="px-2 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Ir aquí
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {st.routes.map((rt) => (
                  <span
                    key={rt.code}
                    title={`${rt.name} · Cada ${rt.frequencyMin} min · ${rt.statusLabel}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
                    style={{ backgroundColor: rt.color }}
                  >
                    {rt.code}
                    <span className="opacity-90 font-medium">
                      · c/{rt.frequencyMin}m
                    </span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
