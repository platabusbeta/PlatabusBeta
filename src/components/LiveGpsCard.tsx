import {
  ChevronDown,
  ChevronUp,
  Crosshair,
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
import {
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
  nearbyStops: NearbyBoardingStop[];
  towardDestOptions?: NearbyDestOption[];
  destStopName?: string | null;
  isMoving?: boolean;
  accuracyMeters: number | null;
  gpsSource: GpsSourceMode;
  voiceEnabled: boolean;
  simPlaying?: boolean;
  compact?: boolean;
  canRecalculate: boolean;
  originStopIdx: number | null;
  destStopIdx: number | null;
  onToggleVoice: () => void;
  onSpeakNow: () => void;
  onRecalculate: () => void;
  onToggleSim?: () => void;
  onStopGps: () => void;
  onSelectOriginStop: (stopIdx: number) => void;
  onSelectDestStop: (stopIdx: number) => void;
  onSwitchToOption?: (stopIdx: number) => void;
  onPickDestOnMap?: () => void;
  onFocusStop?: (stopIdx: number) => void;
}

function sourceBadgeText(gpsSource: GpsSourceMode, simPlaying: boolean): string {
  if (simPlaying) return 'Recorrido simulado';
  if (gpsSource === 'real') return 'GPS en vivo';
  if (gpsSource === 'manual') return 'Punto fijado';
  if (gpsSource === 'preview') return 'Vista previa';
  return 'GPS activo';
}

export function LiveGpsCard({
  guidance,
  nearbyStops,
  towardDestOptions = [],
  destStopName = null,
  isMoving = false,
  accuracyMeters,
  gpsSource,
  voiceEnabled,
  simPlaying = false,
  compact = false,
  canRecalculate,
  originStopIdx,
  destStopIdx,
  onToggleVoice,
  onSpeakNow,
  onRecalculate,
  onToggleSim,
  onStopGps,
  onSelectOriginStop,
  onSelectDestStop,
  onSwitchToOption,
  onPickDestOnMap,
  onFocusStop,
}: LiveGpsCardProps) {
  const [destQuery, setDestQuery] = useState('');
  const [showDestSearch, setShowDestSearch] = useState(false);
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
              ? guidance.headline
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

    return (
      <div
        className={`rounded-2xl border shadow-md overflow-hidden ${
          isAlert
            ? 'bg-amber-50/98 dark:bg-[#1B222C]/98 border-amber-400 dark:border-amber-500'
            : 'bg-white/98 dark:bg-[#0D1B26]/98 border-[#00736B]/40 dark:border-teal-500/60'
        }`}
      >
        <div className="h-1.5 w-full bg-[#E6EEEE] dark:bg-[#1E3240]" aria-hidden="true">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${Math.max(4, Math.min(100, guidance.progressPct))}%`,
              backgroundColor: guidance.accentColor,
            }}
          />
        </div>

        <div className={compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                  <span className="w-2 h-2 rounded-full bg-blue-600 platabus-gps-pulse inline-block" />
                  {sourceBadgeText(gpsSource, simPlaying)}
                </span>
                {isMoving && !simPlaying && (
                  <span className="px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200 text-[9px] font-bold">
                    En movimiento
                  </span>
                )}
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white whitespace-nowrap"
                  style={{ backgroundColor: guidance.accentColor }}
                >
                  {guidance.actionBadge}
                </span>
                {accuracyMeters !== null && accuracyMeters > 0 && gpsSource === 'real' && !compact && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-num">
                    ±{Math.round(accuracyMeters)} m
                  </span>
                )}
              </div>
              <div
                className={`font-bold text-[#0B1F2E] dark:text-white leading-snug ${
                  compact ? 'text-xs sm:text-sm' : 'text-sm'
                }`}
              >
                {guidance.headline}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {guidance.detail}
              </div>
              {gpsSource === 'preview' && !simPlaying && (
                <div className="text-[10px] text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 rounded-lg px-2 py-1 mt-1">
                  En cuanto tu GPS detecte señal y avance, el punto azul se moverá solo desde donde estás.
                </div>
              )}
              {(guidance.stage === 'walk_to_stop' || guidance.stage === 'board_now') &&
                towardDestOptions.length > 0 &&
                destStopName && (
                  <div className="mt-1.5 rounded-xl border border-emerald-200/90 dark:border-teal-800 bg-emerald-50/80 dark:bg-teal-950/40 p-2 space-y-1">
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
            </div>

            <div className="flex items-center gap-1 shrink-0">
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
                onClick={onStopGps}
                title="Detener GPS"
                aria-label="Detener GPS"
                className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleSim && (
              <button
                type="button"
                onClick={onToggleSim}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  simPlaying
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-[#0B1F2E] hover:bg-[#00736B] dark:bg-teal-600 dark:hover:bg-teal-500 text-white'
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
                    {guidance.stage === 'arrived' ? 'Repetir recorrido' : 'Simular recorrido'}
                  </>
                )}
              </button>
            )}
            {canRecalculate && gpsSource === 'real' && (
              <button
                type="button"
                onClick={onRecalculate}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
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
              className="px-2.5 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#132635] text-[#0B1F2E] dark:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#E6EEEE] dark:hover:bg-[#1A3346]"
            >
              <Volume2 className="w-3 h-3" />
              Leer
            </button>
            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                voiceEnabled
                  ? 'bg-emerald-50 dark:bg-teal-950/60 border-[#00736B]/50 dark:border-teal-500 text-[#00736B] dark:text-teal-200'
                  : 'border-[#DCE6E6] dark:border-[#243B4B] text-slate-600 dark:text-slate-300'
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="w-3 h-3" />
              ) : (
                <VolumeX className="w-3 h-3" />
              )}
              {voiceEnabled ? 'Voz: Sí' : 'Voz: No'}
            </button>
            {onPickDestOnMap && (
              <button
                type="button"
                onClick={() => {
                  if (compact) setCollapsed(true);
                  onPickDestOnMap();
                }}
                className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-rose-100"
              >
                <MapPin className="w-3 h-3" />
                Cambiar destino
              </button>
            )}
            {onFocusStop && (
              <button
                type="button"
                onClick={() => onFocusStop(guidance.targetStopIdx)}
                className="px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-[#0B1F2E] dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[#F4F7F7] dark:hover:bg-[#132635]"
              >
                <LocateFixed className="w-3 h-3" />
                Ver parada
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // No active trip yet: show nearest boarding options + inline destination picker!
  const currentOriginName =
    originStopIdx !== null ? PLATABUS_NETWORK.stops[originStopIdx]?.name : null;
  const currentDestName =
    destStopIdx !== null ? PLATABUS_NETWORK.stops[destStopIdx]?.name : null;

  return (
    <div className="rounded-2xl border border-[#00736B]/40 dark:border-teal-500/60 bg-white/98 dark:bg-[#0D1B26]/98 shadow-md p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">
            <span className="w-2 h-2 rounded-full bg-blue-600 platabus-gps-pulse inline-block" />
            {sourceBadgeText(gpsSource, false)} · ¿Qué agarrar aquí?
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-300 mt-0.5">
            {currentOriginName
              ? `Partiendo de: ${currentOriginName}. Ahora elige tu destino para activar la guía.`
              : accuracyMeters !== null && accuracyMeters > 0 && gpsSource === 'real'
                ? `Precisión aprox. ±${Math.round(accuracyMeters)} m. Elige salida y destino.`
                : 'Elige tu punto de salida y a dónde vas para guiarte paso a paso.'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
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
            onClick={onStopGps}
            title="Detener GPS"
            aria-label="Detener GPS"
            className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        </div>
      </div>

      {/* Inline quick destination selector so user is never stuck picking a destination */}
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
