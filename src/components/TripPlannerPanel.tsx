import {
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  Check,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  History,
  Leaf,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search,
  Star,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork';
import {
  AnnouncementRecord,
  ColoniaEntry,
  CorridaRecord,
  RoutingPreference,
  SavedTrip,
  Stop,
  TripPlan,
} from '../types/transit';
import {
  calculateTripFare,
  categoryLabel,
  estimatePeakCrowdLabel,
  getNextBusWaitEstimate,
} from '../utils/fares';
import {
  buildGoogleMapsTripUrl,
  buildShareableTripSummary,
  findNearestStops,
  formatDistance,
  getNearestStopForColonia,
  searchColonias,
  searchStops,
} from '../utils/routing';

interface TripPlannerPanelProps {
  originStopIdx: number | null;
  destStopIdx: number | null;
  preference: RoutingPreference;
  activePlan: TripPlan | null;
  liveCorridas: Record<string, CorridaRecord>;
  activeAnnouncements: AnnouncementRecord[];
  favoriteStopCodes: string[];
  recentTrips: SavedTrip[];
  gpsBusy: boolean;
  gpsMessage: string | null;
  userLocation: { lat: number; lng: number; label: string } | null;
  onSelectOrigin: (stopIdx: number | null) => void;
  onSelectDest: (stopIdx: number | null) => void;
  onSwapOriginDest: () => void;
  onChangePreference: (pref: RoutingPreference) => void;
  onCalculateTrip: () => void;
  onStartPick: (target: 'origin' | 'dest' | 'location') => void;
  onRequestGps: () => void;
  onFocusStop: (stopIdx: number) => void;
  onToggleFavoriteStop: (stopIdx: number) => void;
  onReplaySavedTrip: (trip: SavedTrip) => void;
}

const QUICK_LANDMARKS: Array<{ label: string; stopCode: string }> = [
  { label: 'Terminal Hospital General', stopCode: 'TERM-HG' },
  { label: 'Terminal Guadalupe Siglo XXI', stopCode: 'TERM-GPE' },
  { label: 'Plaza Bicentenario', stopCode: 'EX-24' },
  { label: 'La Feria / UAZ', stopCode: 'EX-27' },
  { label: 'Ciudad Admva.', stopCode: 'PP-0956' },
  { label: 'Sauceda de la Borda', stopCode: 'EX-13' },
];

export function TripPlannerPanel({
  originStopIdx,
  destStopIdx,
  preference,
  activePlan,
  liveCorridas,
  activeAnnouncements,
  favoriteStopCodes,
  recentTrips,
  gpsBusy,
  gpsMessage,
  userLocation,
  onSelectOrigin,
  onSelectDest,
  onSwapOriginDest,
  onChangePreference,
  onCalculateTrip,
  onStartPick,
  onRequestGps,
  onFocusStop,
  onToggleFavoriteStop,
  onReplaySavedTrip,
}: TripPlannerPanelProps) {
  const [originQuery, setOriginQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [openDropdown, setOpenDropdown] = useState<'origin' | 'dest' | null>(null);
  const [copied, setCopied] = useState(false);

  const originStop: Stop | null =
    originStopIdx !== null ? PLATABUS_NETWORK.stops[originStopIdx] : null;
  const destStop: Stop | null =
    destStopIdx !== null ? PLATABUS_NETWORK.stops[destStopIdx] : null;

  const originColoniaMatches = useMemo(() => {
    if (!originQuery.trim()) return [];
    return searchColonias(originQuery).slice(0, 5);
  }, [originQuery]);

  const destColoniaMatches = useMemo(() => {
    if (!destQuery.trim()) return [];
    return searchColonias(destQuery).slice(0, 5);
  }, [destQuery]);

  const originMatches = useMemo(() => searchStops(originQuery, 10), [originQuery]);
  const destMatches = useMemo(() => searchStops(destQuery, 10), [destQuery]);

  const nearestStops = useMemo(() => {
    if (!userLocation) return [];
    return findNearestStops(userLocation.lat, userLocation.lng, 4);
  }, [userLocation]);

  const favoriteStops = useMemo(() => {
    return favoriteStopCodes
      .map((code) => {
        const idx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === code);
        return idx >= 0 ? { idx, stop: PLATABUS_NETWORK.stops[idx] } : null;
      })
      .filter((x): x is { idx: number; stop: Stop } => x !== null);
  }, [favoriteStopCodes]);

  const fareInfo = useMemo(() => {
    if (!activePlan) return null;
    return calculateTripFare(activePlan);
  }, [activePlan]);

  const crowdInfo = useMemo(() => {
    return estimatePeakCrowdLabel(new Date().getHours());
  }, []);

  const tripRouteAlerts = useMemo(() => {
    if (!activePlan) return [];
    const usedCodes = new Set(
      activePlan.segments
        .filter((s) => s.type === 'ride')
        .map((s) => (s.type === 'ride' ? s.routeCode : ''))
    );
    return activeAnnouncements.filter((a) =>
      a.affectedRoutes.some((rc) => usedCodes.has(rc))
    );
  }, [activePlan, activeAnnouncements]);

  const handleCopyTrip = async () => {
    if (!activePlan) return;
    const text = buildShareableTripSummary(activePlan);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const applyQuickLandmark = (stopCode: string, target: 'origin' | 'dest') => {
    const idx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === stopCode);
    if (idx === -1) return;
    if (target === 'origin') {
      onSelectOrigin(idx);
      setOriginQuery('');
    } else {
      onSelectDest(idx);
      setDestQuery('');
    }
    onFocusStop(idx);
  };

  const handlePickColoniaMatch = (col: ColoniaEntry, target: 'origin' | 'dest') => {
    const nearest = getNearestStopForColonia(col);
    if (!nearest) return;
    if (target === 'origin') {
      onSelectOrigin(nearest.stopIdx);
      setOriginQuery('');
    } else {
      onSelectDest(nearest.stopIdx);
      setDestQuery('');
    }
    setOpenDropdown(null);
    onFocusStop(nearest.stopIdx);
  };

  return (
    <div className="space-y-4">
      {/* Trip Builder Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 leading-tight">
              Planeador de Viajes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Busca por colonia, terminal, ruta o parada · Servicio gratuito ($0).
            </p>
          </div>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
              crowdInfo.level === 'alta'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : crowdInfo.level === 'media'
                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {crowdInfo.label}
          </span>
        </div>

        {/* Origin Field */}
        <div className="relative">
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="origin-input"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
              Origen
            </label>
            <button
              type="button"
              onClick={() => onStartPick('origin')}
              className="text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
            >
              Elegir en mapa
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              id="origin-input"
              type="text"
              value={
                openDropdown === 'origin'
                  ? originQuery
                  : originStop
                    ? `${originStop.name} (${originStop.code})`
                    : originQuery
              }
              onFocus={() => {
                setOpenDropdown('origin');
                setOriginQuery('');
              }}
              onChange={(e) => {
                setOriginQuery(e.target.value);
                setOpenDropdown('origin');
              }}
              placeholder="Busca colonia, terminal o parada (ej. Colinas, Hospital General...)"
              className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 bg-white"
            />
            {originStop && (
              <button
                type="button"
                onClick={() => {
                  onSelectOrigin(null);
                  setOriginQuery('');
                }}
                aria-label="Limpiar origen"
                className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
          {openDropdown === 'origin' && (
            <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
              {originColoniaMatches.map((col) => (
                <button
                  key={`col-o-${col.id}`}
                  type="button"
                  onClick={() => handlePickColoniaMatch(col, 'origin')}
                  className="w-full text-left px-3 py-2 hover:bg-emerald-50/60 bg-slate-50/70 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {col.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Colonia ({col.municipality}) · Rutas: {col.routes.join(', ')}
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                    Colonia
                  </span>
                </button>
              ))}
              {originMatches.map((m) => (
                <button
                  key={m.stopIdx}
                  type="button"
                  onClick={() => {
                    onSelectOrigin(m.stopIdx);
                    setOriginQuery('');
                    setOpenDropdown(null);
                    onFocusStop(m.stopIdx);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {m.stop.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {m.stop.code} ·{' '}
                      {m.stop.traces
                        .map((ti) => PLATABUS_NETWORK.traces[ti]?.code)
                        .filter((v, i, a) => v && a.indexOf(v) === i)
                        .join(', ')}
                      {m.stop.coloniaHint
                        ? ` · ${m.stop.coloniaHint.split(' · ')[0]}`
                        : ''}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold shrink-0 ${
                      m.stop.isTerminal
                        ? 'text-emerald-700'
                        : m.stop.official
                          ? 'text-slate-600'
                          : 'text-[#DB2777]'
                    }`}
                  >
                    {m.stop.isTerminal
                      ? 'Terminal T'
                      : m.stop.official
                        ? 'Oficial'
                        : 'Parada rosa'}
                  </span>
                </button>
              ))}
              {originColoniaMatches.length === 0 && originMatches.length === 0 && (
                <div className="px-3 py-2.5 text-xs text-slate-500">
                  Sin coincidencias. Intenta con otra colonia, ruta o usa el mapa.
                </div>
              )}
              <button
                type="button"
                onClick={() => setOpenDropdown(null)}
                className="w-full px-3 py-1.5 text-xs font-medium text-slate-500 bg-slate-50 hover:bg-slate-100 cursor-pointer"
              >
                Cerrar lista
              </button>
            </div>
          )}
        </div>

        {/* Swap button */}
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={onSwapOriginDest}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            Invertir origen y destino
          </button>
        </div>

        {/* Destination Field */}
        <div className="relative">
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="dest-input"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block" />
              Destino
            </label>
            <button
              type="button"
              onClick={() => onStartPick('dest')}
              className="text-[11px] font-medium text-rose-700 hover:underline cursor-pointer"
            >
              Elegir en mapa
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              id="dest-input"
              type="text"
              value={
                openDropdown === 'dest'
                  ? destQuery
                  : destStop
                    ? `${destStop.name} (${destStop.code})`
                    : destQuery
              }
              onFocus={() => {
                setOpenDropdown('dest');
                setDestQuery('');
              }}
              onChange={(e) => {
                setDestQuery(e.target.value);
                setOpenDropdown('dest');
              }}
              placeholder="¿A qué colonia, terminal o parada vas? (ej. Gavilanes, Siglo XXI...)"
              className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 bg-white"
            />
            {destStop && (
              <button
                type="button"
                onClick={() => {
                  onSelectDest(null);
                  setDestQuery('');
                }}
                aria-label="Limpiar destino"
                className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
          {openDropdown === 'dest' && (
            <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
              {destColoniaMatches.map((col) => (
                <button
                  key={`col-d-${col.id}`}
                  type="button"
                  onClick={() => handlePickColoniaMatch(col, 'dest')}
                  className="w-full text-left px-3 py-2 hover:bg-rose-50/60 bg-slate-50/70 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {col.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Colonia ({col.municipality}) · Rutas: {col.routes.join(', ')}
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-rose-700 shrink-0">
                    Colonia
                  </span>
                </button>
              ))}
              {destMatches.map((m) => (
                <button
                  key={m.stopIdx}
                  type="button"
                  onClick={() => {
                    onSelectDest(m.stopIdx);
                    setDestQuery('');
                    setOpenDropdown(null);
                    onFocusStop(m.stopIdx);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {m.stop.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {m.stop.code} ·{' '}
                      {m.stop.traces
                        .map((ti) => PLATABUS_NETWORK.traces[ti]?.code)
                        .filter((v, i, a) => v && a.indexOf(v) === i)
                        .join(', ')}
                      {m.stop.coloniaHint
                        ? ` · ${m.stop.coloniaHint.split(' · ')[0]}`
                        : ''}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold shrink-0 ${
                      m.stop.isTerminal
                        ? 'text-emerald-700'
                        : m.stop.official
                          ? 'text-slate-600'
                          : 'text-[#DB2777]'
                    }`}
                  >
                    {m.stop.isTerminal
                      ? 'Terminal T'
                      : m.stop.official
                        ? 'Oficial'
                        : 'Parada rosa'}
                  </span>
                </button>
              ))}
              {destColoniaMatches.length === 0 && destMatches.length === 0 && (
                <div className="px-3 py-2.5 text-xs text-slate-500">
                  Sin coincidencias. Intenta con otra colonia, ruta o usa el mapa.
                </div>
              )}
              <button
                type="button"
                onClick={() => setOpenDropdown(null)}
                className="w-full px-3 py-1.5 text-xs font-medium text-slate-500 bg-slate-50 hover:bg-slate-100 cursor-pointer"
              >
                Cerrar lista
              </button>
            </div>
          )}
        </div>

        {/* Routing Preference & Free Service Notice */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 items-end">
          <div>
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">
              Preferencia de ruta
            </span>
            <select
              value={preference}
              onChange={(e) => onChangePreference(e.target.value as RoutingPreference)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="balanced">Equilibrado (recomendado)</option>
              <option value="fewest_transfers">Menos transbordos</option>
              <option value="fastest">Más rápido (prioriza Troncal)</option>
            </select>
          </div>
          <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg px-2.5 py-1.5">
            <div className="text-[10px] font-semibold text-emerald-800 uppercase tracking-wide">
              Costo del servicio
            </div>
            <div className="text-xs font-bold text-emerald-900">
              Gratis ($0.00 MXN)
            </div>
          </div>
        </div>

        {/* Primary Calculate CTA */}
        <button
          type="button"
          onClick={onCalculateTrip}
          disabled={originStopIdx === null || destStopIdx === null || originStopIdx === destStopIdx}
          className="w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <RouteIcon className="w-4 h-4" />
          Calcular mejor ruta
        </button>

        {/* GPS & Map Point Locator */}
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={onRequestGps}
            disabled={gpsBusy}
            className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5 text-blue-600" />
            {gpsBusy ? 'Buscando GPS...' : 'Mi ubicación GPS'}
          </button>
          <button
            type="button"
            onClick={() => onStartPick('location')}
            className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-slate-700" />
            Marcar punto en mapa
          </button>
        </div>

        {gpsMessage && (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {gpsMessage}
          </p>
        )}

        {/* Nearest stops when location is known */}
        {nearestStops.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
              Paradas más cercanas a tu ubicación
            </div>
            <div className="space-y-1">
              {nearestStops.map((item) => (
                <div
                  key={item.stopIdx}
                  className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {item.stop.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      {formatDistance(item.distanceMeters)} · {item.stop.code}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOrigin(item.stopIdx);
                        onFocusStop(item.stopIdx);
                      }}
                      className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium cursor-pointer"
                    >
                      Origen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDest(item.stopIdx);
                        onFocusStop(item.stopIdx);
                      }}
                      className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
                    >
                      Destino
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Emblematic Destinations & Terminals */}
        <div className="pt-1 border-t border-slate-100">
          <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
            Terminales y destinos rápidos (clic = destino, Shift+clic = origen):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_LANDMARKS.map((lm) => (
              <button
                key={lm.stopCode}
                type="button"
                onClick={(e) =>
                  applyQuickLandmark(lm.stopCode, e.shiftKey ? 'origin' : 'dest')
                }
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-800 cursor-pointer whitespace-nowrap"
              >
                {lm.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trip Plan Result */}
      {activePlan && fareInfo && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {activePlan.transfers === 0
                  ? 'Viaje directo sin transbordos'
                  : `Viaje con ${activePlan.transfers} transbordo${activePlan.transfers > 1 ? 's' : ''}`}
              </h3>
              <p className="text-xs text-slate-500">
                {PLATABUS_NETWORK.stops[activePlan.originStopIdx].name} →{' '}
                {PLATABUS_NETWORK.stops[activePlan.destStopIdx].name}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyTrip}
                className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
              <a
                href={buildGoogleMapsTripUrl(
                  PLATABUS_NETWORK.stops[activePlan.originStopIdx].ll,
                  PLATABUS_NETWORK.stops[activePlan.destStopIdx].ll
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Google Maps
              </a>
            </div>
          </div>

          {tripRouteAlerts.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1">
              {tripRouteAlerts.map((alert) => (
                <div key={alert.id} className="text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">{alert.title}:</span> {alert.message}{' '}
                    {alert.waitMinutes > 0 && (
                      <span className="font-semibold">
                        (Demora / paso estimado: {alert.waitMinutes} min)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div className="border border-slate-200 rounded-lg p-2.5">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Tiempo total
              </div>
              <div className="text-base font-bold text-slate-900 font-mono-num whitespace-nowrap">
                {activePlan.totalEstimatedMin} min
              </div>
              <div className="text-[10px] text-slate-500">
                Bus {activePlan.estimatedRideMin}m · Esp {activePlan.estimatedWaitMin}m · Pie{' '}
                {activePlan.estimatedWalkMin}m
              </div>
            </div>
            <div className="border border-slate-200 rounded-lg p-2.5">
              <div className="text-[11px] text-slate-500">Distancia en bus</div>
              <div className="text-base font-bold text-slate-900 font-mono-num whitespace-nowrap">
                {formatDistance(activePlan.totalBusMeters)}
              </div>
              <div className="text-[10px] text-slate-500">
                Caminata: {formatDistance(activePlan.totalWalkMeters)}
              </div>
            </div>
            <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-2.5">
              <div className="text-[11px] text-slate-600">Costo del viaje</div>
              <div className="text-base font-bold text-emerald-700 font-mono-num whitespace-nowrap">
                Gratis ($0)
              </div>
              <div className="text-[10px] text-emerald-700 font-medium">
                Ahorras ~${fareInfo.savingsMxn} vs taxi
              </div>
            </div>
            <div className="border border-slate-200 rounded-lg p-2.5">
              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                <Leaf className="w-3 h-3 text-emerald-600" /> CO₂ evitado
              </div>
              <div className="text-base font-bold text-emerald-700 font-mono-num whitespace-nowrap">
                {fareInfo.co2SavedGrams >= 1000
                  ? `${(fareInfo.co2SavedGrams / 1000).toFixed(2)} kg`
                  : `${fareInfo.co2SavedGrams} g`}
              </div>
              <div className="text-[10px] text-slate-500">vs viaje en auto</div>
            </div>
          </div>

          <div className="space-y-2.5">
            {activePlan.segments.map((seg, idx) => {
              if (seg.type === 'walk') {
                const fromS = PLATABUS_NETWORK.stops[seg.fromStopIdx];
                const toS = PLATABUS_NETWORK.stops[seg.toStopIdx];
                return (
                  <div
                    key={`walk-${idx}`}
                    className="border border-dashed border-amber-300 bg-amber-50/50 rounded-lg p-3 text-xs space-y-1"
                  >
                    <div className="font-semibold text-amber-900 flex items-center justify-between">
                      <span>{seg.label}</span>
                      <span className="font-mono-num">
                        {formatDistance(seg.distanceMeters)} · ~{seg.estimatedWalkMin} min
                      </span>
                    </div>
                    <div className="text-slate-700">
                      {fromS.name} → {toS.name}
                    </div>
                  </div>
                );
              }

              const fromS = PLATABUS_NETWORK.stops[seg.fromStopIdx];
              const toS = PLATABUS_NETWORK.stops[seg.toStopIdx];
              const corrida = liveCorridas[seg.routeCode];
              const meta = ROUTE_BY_CODE[seg.routeCode];
              const freq = corrida?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
              const nextWait = getNextBusWaitEstimate(freq);
              const displayRouteName = corrida?.routeName || seg.routeName;

              return (
                <div
                  key={`ride-${idx}`}
                  className="border border-slate-200 rounded-lg p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="px-2 py-0.5 rounded text-white text-xs font-bold whitespace-nowrap shrink-0"
                        style={{ backgroundColor: seg.color }}
                      >
                        {seg.routeCode}
                      </span>
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {displayRouteName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {categoryLabel(seg.category)} · Trazado {seg.variant} · Cada {freq}{' '}
                          min (próximo en ~{nextWait} min)
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-slate-800 font-mono-num">
                      ~{seg.estimatedRideMin} min · {formatDistance(seg.distanceMeters)}
                    </span>
                  </div>

                  <div className="text-xs text-slate-700 space-y-0.5 pl-1">
                    <div>
                      <span className="font-semibold text-slate-900">Aborda en:</span>{' '}
                      {fromS.name} ({fromS.code})
                    </div>
                    <div>
                      <span className="font-semibold text-slate-900">Baja en:</span>{' '}
                      {toS.name} ({toS.code})
                    </div>
                  </div>

                  {seg.intermediateStopIndices.length > 0 && (
                    <details className="text-xs text-slate-600">
                      <summary className="cursor-pointer font-medium text-slate-700 hover:text-slate-900">
                        Ver {seg.intermediateStopIndices.length} paradas intermedias
                      </summary>
                      <ol className="list-decimal list-inside mt-1.5 space-y-0.5 max-h-40 overflow-y-auto pl-1">
                        {seg.intermediateStopIndices.map((sIdx) => (
                          <li key={sIdx}>{PLATABUS_NETWORK.stops[sIdx].name}</li>
                        ))}
                      </ol>
                    </details>
                  )}
                </div>
              );
            })}
          </div>

          <div className="text-[11px] text-slate-500 space-y-0.5 pt-1 border-t border-slate-100">
            {fareInfo.notes.map((n, i) => (
              <div key={i}>• {n}</div>
            ))}
          </div>
        </div>
      )}

      {/* Favorites & Recent Trips */}
      {(favoriteStops.length > 0 || recentTrips.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          {favoriteStops.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 text-amber-500" />
                Paradas favoritas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {favoriteStops.map(({ idx, stop }) => (
                  <div
                    key={stop.code}
                    className="inline-flex items-center gap-1 border border-slate-200 rounded-md px-2 py-1 text-xs bg-slate-50"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOrigin(idx);
                        onFocusStop(idx);
                      }}
                      className="font-medium text-slate-800 hover:underline cursor-pointer"
                    >
                      {stop.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavoriteStop(idx)}
                      aria-label="Quitar favorita"
                      className="text-slate-400 hover:text-rose-600 cursor-pointer ml-1"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {recentTrips.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-600" />
                Últimos viajes calculados
              </div>
              <div className="space-y-1">
                {recentTrips.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onReplaySavedTrip(t)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800">
                      <Bookmark className="w-3 h-3 inline mr-1 text-slate-400" />
                      {t.originName} → {t.destName}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono-num shrink-0">
                      {t.totalMin} min
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {originStopIdx !== null && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-600 flex items-center justify-between gap-2">
          <span className="truncate">
            <MapPin className="w-3.5 h-3.5 inline mr-1 text-emerald-600" />
            Origen fijado: <b>{originStop?.name}</b>
          </span>
          <button
            type="button"
            onClick={() => onToggleFavoriteStop(originStopIdx)}
            className="text-xs font-medium text-slate-800 underline shrink-0 cursor-pointer"
          >
            {favoriteStopCodes.includes(originStop?.code ?? '')
              ? 'Quitar de favoritas'
              : 'Guardar parada'}
          </button>
        </div>
      )}
    </div>
  );
}
