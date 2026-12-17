import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Eye,
  Info,
  MapPin,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  PLATABUS_NETWORK,
  ROUTE_BY_CODE,
  ROUTE_CATALOG,
} from '../data/platabusNetwork';
import {
  AnnouncementRecord,
  AnnouncementSeverity,
  CorridaRecord,
  CorridaStatus,
  RouteCategory,
} from '../types/transit';
import { categoryLabel, getNextBusWaitEstimate } from '../utils/fares';
import { getStopsForRoute, normalizeText } from '../utils/routing';
import { buildAnnouncementsSpeechText, buildRouteSpeechText } from '../utils/speech';

interface RoutesAndAlertsPanelProps {
  liveCorridas: Record<string, CorridaRecord>;
  announcements: AnnouncementRecord[];
  selectedRouteCode: string | null;
  selectedVariant: number | 'all';
  initialSection?: 'rutas' | 'avisos';
  onSelectRoute: (code: string | null) => void;
  onSelectVariant: (variant: number | 'all') => void;
  onFocusStop: (stopIdx: number) => void;
  onSpeakText: (text: string, id: string) => void;
  onStopSpeaking: () => void;
  speakingId: string | null;
}

const STATUS_BADGE: Record<
  CorridaStatus,
  { label: string; cls: string }
> = {
  normal: {
    label: 'Normal',
    cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700',
  },
  demora: {
    label: 'Con demora',
    cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-700',
  },
  desvio: {
    label: 'Desvío activo',
    cls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-200 border-orange-200 dark:border-orange-700',
  },
  suspendida: {
    label: 'Suspendida',
    cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-700',
  },
};

type RouteFilterKey = RouteCategory | 'auxiliares' | 'todas';

export function RoutesAndAlertsPanel({
  liveCorridas,
  announcements,
  selectedRouteCode,
  selectedVariant,
  initialSection = 'avisos',
  onSelectRoute,
  onSelectVariant,
  onFocusStop,
  onSpeakText,
  onStopSpeaking,
  speakingId,
}: RoutesAndAlertsPanelProps) {
  const [section, setSection] = useState<'rutas' | 'avisos'>(initialSection);
  const [catFilter, setCatFilter] = useState<RouteFilterKey>('todas');
  const [routeQuery, setRouteQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<AnnouncementSeverity | 'todas'>('todas');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const filteredRoutes = useMemo(() => {
    const q = normalizeText(routeQuery);
    return ROUTE_CATALOG.filter((r) => {
      if (catFilter === 'auxiliares' && r.htmlGroup !== 'Auxiliares') return false;
      if (
        catFilter !== 'todas' &&
        catFilter !== 'auxiliares' &&
        r.category !== catFilter
      ) {
        return false;
      }
      if (!q) return true;
      const liveName = liveCorridas[r.code]?.routeName || r.name;
      return (
        normalizeText(r.code).includes(q) ||
        normalizeText(liveName).includes(q) ||
        normalizeText(r.corridorSummary).includes(q) ||
        r.colonias.some((c) => normalizeText(c).includes(q))
      );
    });
  }, [catFilter, routeQuery, liveCorridas]);

  const filteredAnnouncements = useMemo(() => {
    if (severityFilter === 'todas') return announcements;
    return announcements.filter((a) => a.severity === severityFilter);
  }, [announcements, severityFilter]);

  const activeRouteMeta = selectedRouteCode ? ROUTE_BY_CODE[selectedRouteCode] : null;
  const activeRouteStops = useMemo(() => {
    if (!selectedRouteCode) return [];
    const variantArg = selectedVariant === 'all' ? undefined : selectedVariant;
    return getStopsForRoute(selectedRouteCode, variantArg);
  }, [selectedRouteCode, selectedVariant]);

  const activeRouteTracesCount = useMemo(() => {
    if (!selectedRouteCode) return 1;
    return PLATABUS_NETWORK.traces.filter((t) => t.code === selectedRouteCode).length;
  }, [selectedRouteCode]);

  const isReadingAlerts = speakingId === 'alerts-list';

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-1.5 flex gap-1.5">
        <button
          type="button"
          onClick={() => setSection('avisos')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            section === 'avisos'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
              : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900'
          }`}
        >
          Avisos en Vivo ({announcements.length})
        </button>
        <button
          type="button"
          onClick={() => setSection('rutas')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            section === 'rutas'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
              : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900'
          }`}
        >
          Rutas y Frecuencias ({ROUTE_CATALOG.length})
        </button>
      </div>

      {section === 'avisos' ? (
        <div className="space-y-3">
          <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Avisos en Vivo y Tiempos de Paso
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-300">
                  Reportes publicados por operación sobre obras, bloqueos, lluvia o retrasos momentáneos.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  isReadingAlerts
                    ? onStopSpeaking()
                    : onSpeakText(
                        buildAnnouncementsSpeechText(filteredAnnouncements),
                        'alerts-list'
                      )
                }
                aria-label={isReadingAlerts ? 'Detener audio de avisos' : 'Escuchar lista de avisos'}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isReadingAlerts
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-black border-slate-900 dark:border-white'
                    : 'bg-slate-100 dark:bg-zinc-900 text-slate-900 dark:text-white border-slate-300 dark:border-zinc-600 hover:bg-slate-200 dark:hover:bg-zinc-800'
                }`}
              >
                {isReadingAlerts ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {isReadingAlerts ? 'Detener' : 'Escuchar avisos'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['todas', 'Todos'],
                  ['critico', 'Crítico'],
                  ['demora', 'Demora'],
                  ['info', 'Informativo'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSeverityFilter(key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    severityFilter === key
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                      : 'bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-6 text-center space-y-1.5">
              <Info className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Sin incidencias reportadas en este momento
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-300">
                Las {ROUTE_CATALOG.length} rutas Troncales, Alimentadoras, Auxiliares y Aeropuerto operan con sus frecuencias habituales y servicio gratuito.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAnnouncements.map((a) => {
                const isCrit = a.severity === 'critico';
                const isDelay = a.severity === 'demora';
                const icon = isCrit ? (
                  <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
                ) : isDelay ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
                );
                const cardCls = isCrit
                  ? 'bg-rose-50 dark:bg-rose-950/75 border-2 border-rose-500 dark:border-rose-400'
                  : isDelay
                    ? 'bg-amber-50 dark:bg-amber-950/70 border-2 border-amber-500 dark:border-amber-400'
                    : 'bg-sky-50 dark:bg-sky-950/70 border-2 border-sky-500 dark:border-sky-400';
                const sevTagCls = isCrit
                  ? 'platabus-alert-blink bg-rose-600 text-white'
                  : isDelay
                    ? 'bg-amber-600 text-white'
                    : 'bg-sky-600 text-white';
                const sevLabel = isCrit ? 'CRÍTICO' : isDelay ? 'DEMORA' : 'INFO';
                return (
                  <div
                    key={a.id}
                    className={`${cardCls} rounded-xl p-3.5 space-y-2`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        {icon}
                        <div>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-extrabold tracking-wide mb-1 ${sevTagCls}`}
                          >
                            {sevLabel}
                          </span>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {a.title}
                          </div>
                          {a.colonia && (
                            <div className="text-[11px] font-medium text-slate-700 dark:text-zinc-200">
                              Zona / Colonia: {a.colonia}
                            </div>
                          )}
                        </div>
                      </div>
                      {a.waitMinutes > 0 && (
                        <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-white text-white dark:text-black text-[11px] font-extrabold font-mono-num whitespace-nowrap shrink-0">
                          Pasan cada ~{a.waitMinutes} min
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-medium text-slate-800 dark:text-zinc-100 leading-relaxed">
                      {a.message}
                    </p>

                    {a.affectedRoutes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Rutas:</span>
                        {a.affectedRoutes.map((code) => {
                          const meta = ROUTE_BY_CODE[code];
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => onSelectRoute(code)}
                              className="px-2 py-0.5 rounded text-[11px] font-extrabold text-white border border-black/15 dark:border-zinc-400/70 cursor-pointer hover:opacity-90"
                              style={{ backgroundColor: meta?.color ?? '#0F172A' }}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Catálogo y Anuncio de Rutas
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-300">
                Consulta las {ROUTE_CATALOG.length} rutas del sistema, su orden de paradas, horario de corridas y audio descriptivo.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={routeQuery}
                onChange={(e) => setRouteQuery(e.target.value)}
                placeholder="Buscar ruta por código, nombre o colonia (ej. TR1, AL07, SU01, Aeropuerto)..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-zinc-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white bg-white dark:bg-black text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCatFilter('todas')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  catFilter === 'todas'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                    : 'bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800'
                }`}
              >
                Todas ({ROUTE_CATALOG.length})
              </button>
              {(['troncal', 'alimentadora', 'aeropuerto'] as RouteCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                    catFilter === cat
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                      : 'bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block border border-black/20 dark:border-zinc-400/70"
                    style={{
                      backgroundColor:
                        cat === 'alimentadora'
                          ? '#DB2777'
                          : cat === 'troncal'
                            ? '#16A34A'
                            : '#111827',
                    }}
                  />
                  {CATEGORY_LABELS[cat].title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCatFilter('auxiliares')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  catFilter === 'auxiliares'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                    : 'bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full inline-block bg-[#DB2777]" />
                Auxiliares (AL01–AL02)
              </button>
            </div>
          </div>

          {activeRouteMeta && (
            <div className="bg-white dark:bg-zinc-950 border-2 border-slate-900 dark:border-white rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                    Ruta enfocada en el mapa · {categoryLabel(activeRouteMeta.category)}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeRouteMeta.code} ·{' '}
                    {liveCorridas[activeRouteMeta.code]?.routeName || activeRouteMeta.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectRoute(null);
                    onSelectVariant('all');
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-600 text-xs font-medium text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  Mostrar red completa
                </button>
              </div>

              {activeRouteTracesCount > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300">Sentido:</span>
                  {(['all', 1, 2] as const).map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => onSelectVariant(v)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        selectedVariant === v
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                          : 'bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {v === 'all'
                        ? 'Ambos trazados'
                        : v === 1
                          ? 'Trazado 1 (Ida)'
                          : 'Trazado 2 (Vuelta)'}
                    </button>
                  ))}
                </div>
              )}

              <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-zinc-700 rounded-lg divide-y divide-slate-100 dark:divide-zinc-800">
                {activeRouteStops.map(({ stopIdx, stop }, i) => (
                  <button
                    key={`${stop.code}-${i}`}
                    type="button"
                    onClick={() => onFocusStop(stopIdx)}
                    className="w-full text-left px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-zinc-900 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-zinc-100">
                      <span className="font-mono-num text-slate-400 dark:text-zinc-400 mr-2">{i + 1}.</span>
                      {stop.name}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-400 shrink-0 font-mono-num">
                      {stop.code}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {filteredRoutes.map((r) => {
              const live = liveCorridas[r.code];
              const freq = live?.frequencyMinutes ?? r.defaultFrequencyMin;
              const firstRun = live?.firstRun ?? r.firstRun;
              const lastRun = live?.lastRun ?? r.lastRun;
              const status = live?.status ?? 'normal';
              const statusMeta = STATUS_BADGE[status];
              const nextWait = getNextBusWaitEstimate(freq);
              const isSelected = selectedRouteCode === r.code;
              const displayName = live?.routeName || r.name;
              const speechId = `route-${r.code}`;
              const isSpeakingRoute = speakingId === speechId;

              return (
                <div
                  key={r.code}
                  className={`bg-white dark:bg-zinc-950 border rounded-xl p-3.5 space-y-2 transition-colors ${
                    isSelected
                      ? 'border-slate-900 dark:border-white ring-1 ring-slate-900 dark:ring-white'
                      : 'border-slate-200 dark:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="px-2 py-1 rounded-md text-white border border-black/15 dark:border-zinc-400/70 text-xs font-bold shrink-0"
                        style={{ backgroundColor: r.color }}
                      >
                        {r.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {displayName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {categoryLabel(r.category)}
                          {r.htmlGroup === 'Auxiliares' ? ' (Auxiliar)' : ''}
                          {' · '}Servicio gratuito
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${statusMeta.cls}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-zinc-300">{r.corridorSummary}</p>

                  {live?.note && (
                    <div className="text-xs bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-zinc-200">
                      <b>Nota operativa:</b> {live.note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-zinc-800 text-xs">
                    <div className="flex flex-wrap items-center gap-3 text-slate-700 dark:text-zinc-200 font-mono-num">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
                        Cada {freq} min (próximo ~{nextWait}m)
                      </span>
                      <span className="text-slate-500 dark:text-zinc-400">
                        {firstRun} – {lastRun}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          isSpeakingRoute
                            ? onStopSpeaking()
                            : onSpeakText(buildRouteSpeechText(r, live), speechId)
                        }
                        aria-label={
                          isSpeakingRoute
                            ? `Detener audio de ruta ${r.code}`
                            : `Escuchar ruta ${r.code}`
                        }
                        className={`px-2 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                          isSpeakingRoute
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-black border-slate-900 dark:border-white'
                            : 'border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {isSpeakingRoute ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        {isSpeakingRoute ? 'Detener' : 'Escuchar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRoute(isSelected ? null : r.code);
                          onSelectVariant('all');
                        }}
                        className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-white text-white dark:text-black hover:bg-slate-800 dark:hover:bg-zinc-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isSelected ? 'Ocultar foco' : 'Ver en mapa'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredRoutes.length === 0 && (
              <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-6 text-center text-sm text-slate-500 dark:text-zinc-300">
                <MapPin className="w-5 h-5 mx-auto mb-1 text-slate-400 dark:text-zinc-400" />
                No hay rutas que coincidan con tu búsqueda.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
