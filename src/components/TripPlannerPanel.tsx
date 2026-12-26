import {
  Accessibility,
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  Check,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  Footprints,
  History,
  Leaf,
  Link2,
  ListChecks,
  MapPin,
  MessageCircle,
  Mic,
  Navigation,
  Phone,
  Route as RouteIcon,
  Search,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork';
import {
  AnnouncementRecord,
  ColoniaEntry,
  CorridaRecord,
  RoutingPreference,
  SavedTrip,
  ScheduleMode,
  Stop,
  TripPlan,
  WalkStreetStep,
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
import {
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_HREF,
  buildDirectTripShareUrl,
  buildWhatsAppTripUrl,
  getRouteColorName,
  getStopAccessibilityLabel,
} from '../utils/accessibility';
import { computeTripSchedule, getCurrentHHMM } from '../utils/schedule';
import {
  buildTripSpeechText,
  isVoiceInputSupported,
  listenForSpanishQuery,
} from '../utils/speech';
import { GpsSourceMode, LiveGpsCard } from './LiveGpsCard';
import {
  LiveTripGuidance,
  NearbyBoardingStop,
  NearbyDestOption,
} from '../utils/liveGps';

interface TripPlannerPanelProps {
  originStopIdx: number | null;
  destStopIdx: number | null;
  preference: RoutingPreference;
  scheduleMode: ScheduleMode;
  scheduleTime: string;
  prioritizeAccessible: boolean;
  simpleMode: boolean;
  activePlan: TripPlan | null;
  resolvingWalkStreets?: boolean;
  liveCorridas: Record<string, CorridaRecord>;
  activeAnnouncements: AnnouncementRecord[];
  favoriteStopCodes: string[];
  recentTrips: SavedTrip[];
  gpsBusy: boolean;
  gpsMessage: string | null;
  userLocation: {
    lat: number;
    lng: number;
    label: string;
    accuracy?: number;
    heading?: number | null;
    isLive?: boolean;
  } | null;
  gpsLiveActive?: boolean;
  gpsSource?: GpsSourceMode;
  gpsSimPlaying?: boolean;
  gpsMoving?: boolean;
  tripStarted?: boolean;
  gpsVoiceEnabled?: boolean;
  liveGuidance?: LiveTripGuidance | null;
  liveWalkSteps?: WalkStreetStep[];
  liveWalkSource?: 'osm' | 'grid' | null;
  nearbyLiveStops?: NearbyBoardingStop[];
  towardDestOptions?: NearbyDestOption[];
  onSwitchToNearbyOption?: (stopIdx: number) => void;
  onSelectOrigin: (stopIdx: number | null) => void;
  onSelectDest: (stopIdx: number | null) => void;
  onSwapOriginDest: () => void;
  onChangePreference: (pref: RoutingPreference) => void;
  onChangeScheduleMode: (mode: ScheduleMode) => void;
  onChangeScheduleTime: (hhmm: string) => void;
  onChangePrioritizeAccessible: (next: boolean) => void;
  onCalculateTrip: () => void;
  onOpenGuidedTrip: () => void;
  onStartPick: (target: 'origin' | 'dest' | 'location') => void;
  onRequestGps: () => void;
  onToggleLiveGps?: () => void;
  onStartTripNavigation?: () => void;
  onToggleGpsSim?: () => void;
  onToggleGpsVoice?: () => void;
  onRecalculateFromGps?: () => void;
  onFocusStop: (stopIdx: number) => void;
  onToggleFavoriteStop: (stopIdx: number) => void;
  onReplaySavedTrip: (trip: SavedTrip) => void;
  onSpeakText: (text: string, id: string) => void;
  onStopSpeaking: () => void;
  speakingId: string | null;
  highlightSeq?: number;
  onViewMap?: () => void;
}

const QUICK_LANDMARKS: Array<{ label: string; stopCode: string }> = [
  { label: 'Hospital General / Term. Zacatecas', stopCode: 'TERM-HG' },
  { label: 'Terminal Guadalupe Siglo XXI', stopCode: 'TERM-GPE' },
  { label: 'Plaza Bicentenario', stopCode: 'EX-24' },
  { label: 'Ciudad Admva.', stopCode: 'PR-0297' },
  { label: 'Parque Industrial', stopCode: 'SU-PIN' },
  { label: 'Aeropuerto (ZCL)', stopCode: 'SU-AERO' },
  { label: 'La Feria / UAZ', stopCode: 'EX-27' },
  { label: 'Sauceda de la Borda', stopCode: 'EX-13' },
];

export function TripPlannerPanel({
  originStopIdx,
  destStopIdx,
  preference,
  scheduleMode,
  scheduleTime,
  prioritizeAccessible,
  simpleMode,
  activePlan,
  resolvingWalkStreets = false,
  liveCorridas,
  activeAnnouncements,
  favoriteStopCodes,
  recentTrips,
  gpsBusy,
  gpsMessage,
  userLocation,
  gpsLiveActive = false,
  gpsSource = 'none',
  gpsSimPlaying = false,
  gpsMoving = false,
  tripStarted = false,
  gpsVoiceEnabled = false,
  liveGuidance = null,
  liveWalkSteps = [],
  liveWalkSource = null,
  nearbyLiveStops = [],
  towardDestOptions = [],
  onSwitchToNearbyOption,
  onSelectOrigin,
  onSelectDest,
  onSwapOriginDest,
  onChangePreference,
  onChangeScheduleMode,
  onChangeScheduleTime,
  onChangePrioritizeAccessible,
  onCalculateTrip,
  onOpenGuidedTrip,
  onStartPick,
  onRequestGps,
  onToggleLiveGps,
  onStartTripNavigation,
  onToggleGpsSim,
  onToggleGpsVoice,
  onRecalculateFromGps,
  onFocusStop,
  onToggleFavoriteStop,
  onReplaySavedTrip,
  onSpeakText,
  onStopSpeaking,
  speakingId,
  highlightSeq = 0,
  onViewMap,
}: TripPlannerPanelProps) {
  const [originQuery, setOriginQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [openDropdown, setOpenDropdown] = useState<'origin' | 'dest' | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [micField, setMicField] = useState<'origin' | 'dest' | null>(null);
  const [micMessage, setMicMessage] = useState<string | null>(null);
  const stopMicRef = useRef<(() => void) | null>(null);

  const voiceInputAvailable = useMemo(() => isVoiceInputSupported(), []);

  useEffect(() => {
    return () => {
      stopMicRef.current?.();
    };
  }, []);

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

  const scheduleInfo = useMemo(() => {
    if (!activePlan) return null;
    return computeTripSchedule(activePlan, scheduleMode, scheduleTime, liveCorridas);
  }, [activePlan, scheduleMode, scheduleTime, liveCorridas]);

  const directShareUrl = useMemo(() => {
    if (!activePlan || typeof window === 'undefined') return '';
    const origCode = PLATABUS_NETWORK.stops[activePlan.originStopIdx]?.code;
    const destCode = PLATABUS_NETWORK.stops[activePlan.destStopIdx]?.code;
    if (!origCode || !destCode) return '';
    return buildDirectTripShareUrl(
      window.location.href,
      origCode,
      destCode,
      preference,
      scheduleMode,
      scheduleTime
    );
  }, [activePlan, preference, scheduleMode, scheduleTime]);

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

  const handleCopyDirectLink = async () => {
    if (!directShareUrl) return;
    try {
      await navigator.clipboard.writeText(directShareUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2200);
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

  const handleStartMicFor = (field: 'origin' | 'dest') => {
    if (micField === field) {
      stopMicRef.current?.();
      setMicField(null);
      return;
    }
    stopMicRef.current?.();
    setMicMessage(null);
    setMicField(field);
    setOpenDropdown(field);
    stopMicRef.current = listenForSpanishQuery(
      (spoken) => {
        if (field === 'origin') {
          setOriginQuery(spoken);
        } else {
          setDestQuery(spoken);
        }
        setOpenDropdown(field);
      },
      () => setMicField(null),
      (msg) => setMicMessage(msg)
    );
  };

  const [flashHighlight, setFlashHighlight] = useState(false);

  useEffect(() => {
    if (!highlightSeq) return;
    setFlashHighlight(true);
    const t = window.setTimeout(() => setFlashHighlight(false), 2400);
    return () => window.clearTimeout(t);
  }, [highlightSeq]);

  const isReadingTrip = speakingId === 'trip-plan';

  return (
    <div className="space-y-4">
      {/* Trip Builder Card */}
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#0B1F2E] dark:text-white leading-tight">
              Planeador de Viajes
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
              Busca por colonia, terminal, ruta o parada · Servicio gratuito ($0).
            </p>
          </div>
          {!simpleMode && (
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${
                crowdInfo.level === 'alta'
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-700'
                  : crowdInfo.level === 'media'
                    ? 'bg-[#F4F7F7] dark:bg-[#132635] text-[#0B1F2E] dark:text-slate-200 border-[#DCE6E6] dark:border-[#243B4B]'
                    : 'bg-emerald-50 dark:bg-emerald-950/60 text-[#00736B] dark:text-teal-300 border-emerald-200 dark:border-teal-800'
              }`}
            >
              {crowdInfo.label}
            </span>
          )}
        </div>

        {/* Unified Origin & Destination Card */}
        <div className="relative rounded-2xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#0D1B26] shadow-sm">
          {/* Origin Row */}
          <div className="relative px-3.5 pt-3 pb-2.5 pr-14">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
              <label
                htmlFor="origin-input"
                className="text-xs font-semibold text-[#0B1F2E] dark:text-slate-100 flex items-center gap-2"
              >
                <span className="w-3 h-3 rounded-full bg-emerald-600 ring-4 ring-emerald-50 dark:ring-emerald-950/60 inline-block shrink-0" />
                Origen
              </label>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {voiceInputAvailable && (
                  <button
                    type="button"
                    onClick={() => handleStartMicFor('origin')}
                    aria-label="Dictar origen por voz"
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      micField === 'origin'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[#0B1F2E]/75 dark:text-slate-200 hover:text-[#00736B] hover:underline'
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    {micField === 'origin' ? 'Escuchando...' : 'Dictar'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartPick('origin')}
                  className="text-[11px] font-semibold text-[#00736B] dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Elegir en mapa
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-2.5 top-2.5" />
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
                placeholder="Busca colonia, terminal o parada (ej. Colinas, Terminal Zacatecas...)"
                className="w-full pl-8 pr-7 py-2 text-sm border border-transparent rounded-xl focus:outline-none focus:bg-[#F4F7F7] focus:ring-2 focus:ring-[#00736B]/25 dark:focus:bg-[#132635] dark:focus:ring-teal-400/30 bg-[#F8FAFA] dark:bg-[#0B1722] text-[#0B1F2E] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors"
              />
              {originStop && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectOrigin(null);
                    setOriginQuery('');
                  }}
                  aria-label="Limpiar origen"
                  className="absolute right-2.5 top-2.5 text-xs text-slate-400 dark:text-slate-400 hover:text-[#0B1F2E] dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {openDropdown === 'origin' && (
              <div className="absolute left-3 right-3 z-30 mt-1.5 bg-white dark:bg-[#0D1B26] border border-[#DCE6E6] dark:border-[#243B4B] rounded-2xl shadow-lg max-h-64 overflow-y-auto divide-y divide-[#EDF2F2] dark:divide-[#1E3240]">
                {originColoniaMatches.map((col) => (
                  <button
                    key={`col-o-${col.id}`}
                    type="button"
                    onClick={() => handlePickColoniaMatch(col, 'origin')}
                    className="w-full text-left px-3 py-2 hover:bg-emerald-50/70 dark:hover:bg-[#132635] bg-[#F4F7F7]/80 dark:bg-[#10202D] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B1F2E] dark:text-white truncate">
                        {col.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-300 truncate">
                        Colonia ({col.municipality}) · Rutas: {col.routes.join(', ')}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-[#00736B] dark:text-teal-400 shrink-0">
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
                    className="w-full text-left px-3 py-2 hover:bg-[#F4F7F7] dark:hover:bg-[#132635] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0B1F2E] dark:text-white truncate">
                        {m.stop.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
                          ? 'text-[#00736B] dark:text-teal-400'
                          : m.stop.official
                            ? 'text-slate-600 dark:text-slate-300'
                            : 'text-[#DB2777] dark:text-pink-400'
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
                  <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-300">
                    Sin coincidencias. Intenta con otra colonia, ruta o usa el mapa.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setOpenDropdown(null)}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-300 bg-[#F4F7F7] dark:bg-[#10202D] hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D] cursor-pointer"
                >
                  Cerrar lista
                </button>
              </div>
            )}
          </div>

          {/* Hairline Divider */}
          <div className="border-t border-[#E6EEEE] dark:border-[#1E3240] mx-3.5 mr-14" />

          {/* Floating Circular Swap Button on Right */}
          <button
            type="button"
            onClick={onSwapOriginDest}
            title="Invertir origen y destino"
            aria-label="Invertir origen y destino"
            className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#132635] shadow-sm hover:border-[#00736B] hover:text-[#00736B] dark:hover:border-teal-400 dark:hover:text-teal-300 text-[#0B1F2E] dark:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>

          {/* Destination Row */}
          <div className="relative px-3.5 pt-2.5 pb-3 pr-14">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
              <label
                htmlFor="dest-input"
                className="text-xs font-semibold text-[#0B1F2E] dark:text-slate-100 flex items-center gap-1.5"
              >
                <MapPin className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                Destino
              </label>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {voiceInputAvailable && (
                  <button
                    type="button"
                    onClick={() => handleStartMicFor('dest')}
                    aria-label="Dictar destino por voz"
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      micField === 'dest'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[#0B1F2E]/75 dark:text-slate-200 hover:text-[#00736B] hover:underline'
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    {micField === 'dest' ? 'Escuchando...' : 'Dictar'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartPick('dest')}
                  className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Elegir en mapa
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-2.5 top-2.5" />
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
                className="w-full pl-8 pr-7 py-2 text-sm border border-transparent rounded-xl focus:outline-none focus:bg-[#F4F7F7] focus:ring-2 focus:ring-[#00736B]/25 dark:focus:bg-[#132635] dark:focus:ring-teal-400/30 bg-[#F8FAFA] dark:bg-[#0B1722] text-[#0B1F2E] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors"
              />
              {destStop && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectDest(null);
                    setDestQuery('');
                  }}
                  aria-label="Limpiar destino"
                  className="absolute right-2.5 top-2.5 text-xs text-slate-400 dark:text-slate-400 hover:text-[#0B1F2E] dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {openDropdown === 'dest' && (
              <div className="absolute left-3 right-3 z-30 mt-1.5 bg-white dark:bg-[#0D1B26] border border-[#DCE6E6] dark:border-[#243B4B] rounded-2xl shadow-lg max-h-64 overflow-y-auto divide-y divide-[#EDF2F2] dark:divide-[#1E3240]">
                {destColoniaMatches.map((col) => (
                  <button
                    key={`col-d-${col.id}`}
                    type="button"
                    onClick={() => handlePickColoniaMatch(col, 'dest')}
                    className="w-full text-left px-3 py-2 hover:bg-rose-50/70 dark:hover:bg-[#132635] bg-[#F4F7F7]/80 dark:bg-[#10202D] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0B1F2E] dark:text-white truncate">
                        {col.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-300 truncate">
                        Colonia ({col.municipality}) · Rutas: {col.routes.join(', ')}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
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
                    className="w-full text-left px-3 py-2 hover:bg-[#F4F7F7] dark:hover:bg-[#132635] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0B1F2E] dark:text-white truncate">
                        {m.stop.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
                          ? 'text-[#00736B] dark:text-teal-400'
                          : m.stop.official
                            ? 'text-slate-600 dark:text-slate-300'
                            : 'text-[#DB2777] dark:text-pink-400'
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
                  <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-300">
                    Sin coincidencias. Intenta con otra colonia, ruta o usa el mapa.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setOpenDropdown(null)}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-300 bg-[#F4F7F7] dark:bg-[#10202D] hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D] cursor-pointer"
                >
                  Cerrar lista
                </button>
              </div>
            )}
          </div>
        </div>

        {micMessage && (
          <p className="text-xs text-amber-800 dark:text-amber-300">{micMessage}</p>
        )}

        {/* Routing Preference & Free Service Notice */}
        <div className="space-y-2 pt-0.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <div>
              <label
                htmlFor="routing-preference-select"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Preferencia de ruta
              </label>
              <select
                id="routing-preference-select"
                value={preference}
                onChange={(e) => onChangePreference(e.target.value as RoutingPreference)}
                className={`w-full px-3 text-xs border border-[#DCE6E6] dark:border-[#1E3240] rounded-xl bg-white dark:bg-[#0B1722] text-[#0B1F2E] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00736B]/25 ${
                  simpleMode ? 'min-h-[48px] text-sm font-medium border-2' : 'py-2'
                }`}
              >
                <option value="balanced">Equilibrado (ideal)</option>
                <option value="least_walking">Menos caminata (paso tranquilo)</option>
                <option value="fewest_transfers">Menos transbordos</option>
                <option value="fastest">Más rápido (Troncal)</option>
              </select>
            </div>
            <div className="border border-emerald-200/80 dark:border-teal-800/70 bg-emerald-50/70 dark:bg-teal-950/40 rounded-xl px-3 py-2">
              <div className="text-[10px] font-semibold text-[#00736B] dark:text-teal-300 uppercase tracking-wide">
                Costo del servicio
              </div>
              <div className="text-xs font-bold text-[#0B1F2E] dark:text-teal-100">
                Gratis ($0.00 MXN)
              </div>
            </div>
          </div>

          {/* Departure / Arrival Schedule Picker */}
          <div className="rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0B1F2E] dark:text-slate-200">
              <Clock className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400 shrink-0" />
              Horario de viaje
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['now', 'Salir ahora'],
                  ['depart_at', 'Salir a las...'],
                  ['arrive_by', 'Llegar antes de...'],
                ] as const
              ).map(([modeKey, label]) => {
                const active = scheduleMode === modeKey;
                return (
                  <button
                    key={modeKey}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onChangeScheduleMode(modeKey);
                      if (modeKey !== 'now' && !scheduleTime) {
                        onChangeScheduleTime(getCurrentHHMM());
                      }
                    }}
                    className={`min-h-[38px] px-1.5 py-1 rounded-lg text-[11px] font-semibold leading-tight text-center cursor-pointer transition-colors border ${
                      active
                        ? 'bg-[#00736B] text-white border-[#00736B]'
                        : 'bg-white dark:bg-[#0D1B26] text-[#0B1F2E] dark:text-slate-200 border-[#DCE6E6] dark:border-[#243B4B] hover:border-[#00736B]/50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {scheduleMode !== 'now' && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label
                  htmlFor="trip-schedule-time"
                  className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  {scheduleMode === 'depart_at' ? 'Hora de salida:' : 'Llegar antes de:'}
                </label>
                <input
                  id="trip-schedule-time"
                  type="time"
                  value={scheduleTime || getCurrentHHMM()}
                  onChange={(e) => onChangeScheduleTime(e.target.value)}
                  className="min-h-[40px] px-2.5 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#0B1722] text-xs font-bold font-mono-num text-[#0B1F2E] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00736B]/30"
                />
              </div>
            )}
          </div>

          <label
            className={`flex items-center gap-2.5 px-3 rounded-xl border cursor-pointer select-none transition-colors min-h-[44px] ${
              prioritizeAccessible
                ? 'bg-emerald-50 dark:bg-teal-950/40 border-[#00736B] dark:border-teal-400 text-[#0B1F2E] dark:text-teal-100'
                : 'bg-[#F8FAFA] dark:bg-[#10202D] border-[#DCE6E6] dark:border-[#1E3240] text-[#0B1F2E] dark:text-slate-200 hover:border-[#00736B]/50'
            }`}
          >
            <input
              type="checkbox"
              checked={prioritizeAccessible}
              onChange={(e) => onChangePrioritizeAccessible(e.target.checked)}
              className="w-4 h-4 rounded border-[#DCE6E6] accent-[#00736B] shrink-0"
            />
            <Accessibility className="w-4 h-4 text-[#00736B] dark:text-teal-300 shrink-0" />
            <span className="text-xs font-semibold leading-snug">
              Priorizar paraderos con rampa y terminales oficiales
            </span>
          </label>
        </div>

        {/* Primary Calculate CTA */}
        <button
          type="button"
          onClick={onCalculateTrip}
          disabled={originStopIdx === null || destStopIdx === null || originStopIdx === destStopIdx}
          className={`w-full px-4 rounded-xl bg-[#00736B] hover:bg-[#005F58] dark:bg-[#00736B] dark:hover:bg-[#008C82] text-white font-semibold shadow-sm disabled:bg-[#DCE6E6] dark:disabled:bg-[#1E3240] disabled:text-slate-500 dark:disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            simpleMode ? 'min-h-[52px] text-base font-bold' : 'min-h-[46px] py-2.5 text-sm'
          }`}
        >
          <RouteIcon className="w-4 h-4" />
          Calcular mejor ruta
        </button>

        {/* GPS & Map Point Locator */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EDF2F2] dark:border-[#1E3240]">
          <button
            type="button"
            onClick={onToggleLiveGps ?? onRequestGps}
            aria-pressed={gpsLiveActive}
            className={`flex-1 min-w-[135px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              gpsLiveActive
                ? 'bg-blue-600 hover:bg-blue-700 border-blue-600 text-white shadow-sm'
                : 'border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[#0B1F2E] dark:text-white'
            }`}
          >
            {gpsLiveActive ? (
              <span className="w-2 h-2 rounded-full bg-white platabus-gps-pulse shrink-0" />
            ) : (
              <Navigation className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
            {gpsBusy && !userLocation?.isLive
              ? 'Buscando GPS...'
              : gpsLiveActive
              ? 'Detener GPS en vivo'
              : 'GPS en vivo'}
          </button>
          <button
            type="button"
            onClick={() => onStartPick('location')}
            className="flex-1 min-w-[125px] px-3 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-xs font-medium text-[#0B1F2E] dark:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Crosshair className="w-3.5 h-3.5 text-[#0B1F2E]/70 dark:text-slate-300 shrink-0" />
            Marcar punto en mapa
          </button>
        </div>

        {gpsMessage && (
          <p className="text-xs text-slate-600 dark:text-slate-200 bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl px-3 py-2">
            {gpsMessage}
          </p>
        )}

        {/* Live GPS navigation card */}
        {gpsLiveActive && (
          <LiveGpsCard
            guidance={liveGuidance}
            activePlan={activePlan}
            walkSteps={liveWalkSteps}
            walkSource={liveWalkSource}
            nearbyStops={nearbyLiveStops}
            towardDestOptions={towardDestOptions}
            destStopName={destStop?.name ?? null}
            isMoving={gpsMoving}
            tripStarted={tripStarted}
            accuracyMeters={
              typeof userLocation?.accuracy === 'number'
                ? userLocation.accuracy
                : null
            }
            gpsSource={gpsSource}
            simPlaying={gpsSimPlaying}
            voiceEnabled={gpsVoiceEnabled}
            canRecalculate={destStopIdx !== null && !!userLocation}
            originStopIdx={originStopIdx}
            destStopIdx={destStopIdx}
            onStartTrip={onStartTripNavigation}
            onToggleVoice={() => onToggleGpsVoice?.()}
            onSpeakNow={() => {
              if (liveGuidance) {
                onSpeakText(liveGuidance.speechText, 'live-gps');
              } else if (nearbyLiveStops[0]) {
                const top = nearbyLiveStops[0];
                const codes = top.routes.slice(0, 4).map((r) => r.code).join(', ');
                onSpeakText(
                  `La parada más cercana es ${top.stopName}, a ${formatDistance(top.distanceMeters)}. Aquí pasan: ${codes}.`,
                  'live-gps'
                );
              }
            }}
            onRecalculate={() => onRecalculateFromGps?.()}
            onToggleSim={onToggleGpsSim}
            onStopGps={() => onToggleLiveGps?.()}
            onSelectOriginStop={(idx) => {
              onSelectOrigin(idx);
              onFocusStop(idx);
            }}
            onSelectDestStop={(idx) => {
              onSelectDest(idx);
              onFocusStop(idx);
            }}
            onSwitchToOption={onSwitchToNearbyOption}
            onPickDestOnMap={() => onStartPick('dest')}
            onAdjustMyLocation={() => onStartPick('location')}
            onFocusStop={onFocusStop}
          />
        )}

        {/* Nearest stops when location is known (manual pin or one-shot GPS) */}
        {!gpsLiveActive && nearestStops.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-300 uppercase tracking-wide">
              Paradas más cercanas a tu ubicación
            </div>
            <div className="space-y-1.5">
              {nearestStops.map((item) => (
                <div
                  key={item.stopIdx}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0B1F2E] dark:text-white truncate">
                      {item.stop.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      {formatDistance(item.distanceMeters)} · {item.stop.code}
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOrigin(item.stopIdx);
                        onFocusStop(item.stopIdx);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#00736B] hover:bg-[#005F58] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Origen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDest(item.stopIdx);
                        onFocusStop(item.stopIdx);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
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
        <div className="pt-2 border-t border-[#EDF2F2] dark:border-[#1E3240]">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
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
                className={`px-3 py-1.5 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D] hover:border-[#00736B]/40 font-medium text-[#0B1F2E] dark:text-white cursor-pointer max-w-full text-left transition-colors ${
                  simpleMode ? 'min-h-[44px] text-xs font-semibold' : 'text-[11px] sm:whitespace-nowrap'
                }`}
              >
                {lm.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trip Plan Result */}
      {activePlan && fareInfo && (
        <div
          id="trip-result-card"
          className={`scroll-mt-40 lg:scroll-mt-20 bg-white dark:bg-[#0D1B26] rounded-2xl p-4 space-y-3.5 transition-all duration-300 ${
            flashHighlight
              ? 'border-2 border-[#00736B] dark:border-teal-400 ring-4 ring-[#00736B]/15 shadow-md'
              : 'border border-[#E2EAEA] dark:border-[#1E3240] shadow-sm'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#0B1F2E] dark:text-white">
                {activePlan.transfers === 0
                  ? 'Viaje directo sin transbordos'
                  : `Viaje con ${activePlan.transfers} transbordo${activePlan.transfers > 1 ? 's' : ''}`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                {PLATABUS_NETWORK.stops[activePlan.originStopIdx].name} →{' '}
                {PLATABUS_NETWORK.stops[activePlan.destStopIdx].name}
              </p>
              {!simpleMode && (
                <p className="text-[11px] font-medium text-[#00736B] dark:text-teal-400 mt-0.5">
                  {activePlan.segments.some((s) => s.type === 'walk')
                    ? 'Camión con flechas de sentido · Caminata en líneas punteadas (sin flechas) · Paradas numeradas'
                    : 'Trazado animado en el mapa con flechas de sentido y paradas numeradas (1, 2, 3…)'}
                </p>
              )}
            </div>

            {/* Primary Giant Turn-by-Turn Start Trip CTA */}
            {onStartTripNavigation && (
              <button
                type="button"
                onClick={tripStarted ? onToggleLiveGps : onStartTripNavigation}
                className={`w-full min-h-[48px] px-4 py-2.5 rounded-2xl text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors ${
                  tripStarted
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {tripStarted ? (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full bg-white platabus-gps-pulse shrink-0" />
                    Terminar viaje
                  </>
                ) : (
                  <>
                    <Navigation className="w-4 h-4 fill-white shrink-0" />
                    Iniciar viaje
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenGuidedTrip}
              className="w-full min-h-[44px] px-4 py-2 rounded-2xl bg-[#0B1F2E] hover:bg-[#143046] dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              Ver guía paso a paso grande
            </button>

            <div className="flex flex-wrap items-center gap-1.5 w-full">
              {onViewMap && (
                <button
                  type="button"
                  onClick={onViewMap}
                  className="lg:hidden min-h-[44px] px-3 py-1.5 rounded-xl border border-[#00736B]/40 dark:border-teal-500 bg-emerald-50 dark:bg-teal-950/60 text-[#00736B] dark:text-teal-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Ver mapa
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  isReadingTrip
                    ? onStopSpeaking()
                    : onSpeakText(
                        buildTripSpeechText(activePlan, PLATABUS_NETWORK.stops, liveCorridas),
                        'trip-plan'
                      )
                }
                aria-label={isReadingTrip ? 'Detener audio del viaje' : 'Escuchar ruta calculada'}
                className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  isReadingTrip
                    ? 'bg-[#00736B] text-white border-[#00736B]'
                    : 'border-[#DCE6E6] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D]'
                }`}
              >
                {isReadingTrip ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {isReadingTrip ? 'Detener' : 'Escuchar ruta'}
              </button>
              <a
                href={buildWhatsAppTripUrl(activePlan, PLATABUS_NETWORK.stops, liveCorridas)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                Enviar por WhatsApp
              </a>
              <button
                type="button"
                onClick={handleCopyTrip}
                className="min-h-[44px] px-3 py-1.5 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-xs font-medium text-[#0B1F2E] dark:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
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
                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-sm transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Google Maps
              </a>
            </div>
          </div>

          {scheduleInfo && (
            <div className="rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#10202D] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-mono-num">
                <Clock className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
                <span>
                  <span className="text-slate-500 dark:text-slate-400 font-sans font-medium">Salida:</span>{' '}
                  <b className="text-[#0B1F2E] dark:text-white text-sm">{scheduleInfo.departureLabel}</b>
                </span>
                <span className="text-slate-400">→</span>
                <span>
                  <span className="text-slate-500 dark:text-slate-400 font-sans font-medium">Llegada:</span>{' '}
                  <b className="text-[#00736B] dark:text-teal-300 text-sm">{scheduleInfo.arrivalLabel}</b>
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {scheduleMode === 'now'
                  ? 'Saliendo ahora'
                  : scheduleMode === 'depart_at'
                    ? 'Salida programada'
                    : 'Llegada objetivo'}
              </span>
            </div>
          )}

          {scheduleInfo?.dayShiftNotice && (
            <div className="text-xs text-sky-900 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-700 rounded-xl px-3 py-2">
              {scheduleInfo.dayShiftNotice}
            </div>
          )}

          {scheduleInfo?.isOutOfService && (
            <div className="text-xs text-rose-900 dark:text-rose-100 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 rounded-xl p-3 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0" />
                Horario fuera de servicio en una o más rutas
              </div>
              <ul className="space-y-1 pl-5 list-disc">
                {scheduleInfo.outOfServiceRoutes.map((r) => (
                  <li key={r.routeCode}>
                    <b>{r.routeCode}</b> ({r.routeName}):{' '}
                    {r.reason === 'antes'
                      ? `primera corrida a las ${r.firstRun}`
                      : `última corrida a las ${r.lastRun}`}{' '}
                    <span className="opacity-80">
                      (horario {r.firstRun} – {r.lastRun}).
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activePlan.usedNonAccessibleFallback && (
            <div className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-700 rounded-xl px-3 py-2 flex items-start gap-2">
              <Accessibility className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
              <span>
                No hay parada con rampa muy cerca de uno de tus puntos; te mostramos la
                opción más corta disponible.
              </span>
            </div>
          )}

          {resolvingWalkStreets && (
            <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-700 rounded-xl px-3 py-2">
              Buscando calles exactas para los tramos a pie...
            </div>
          )}

          {tripRouteAlerts.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700 rounded-xl p-3 space-y-1">
              {tripRouteAlerts.map((alert) => (
                <div key={alert.id} className="text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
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
            <div className="border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] rounded-xl p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#00736B] dark:text-teal-400" /> Tiempo total
              </div>
              <div className="text-base font-bold text-[#0B1F2E] dark:text-white font-mono-num whitespace-nowrap">
                {activePlan.totalEstimatedMin} min
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Bus {activePlan.estimatedRideMin}m · Esp {activePlan.estimatedWaitMin}m · Pie{' '}
                {activePlan.estimatedWalkMin}m
              </div>
            </div>
            <div className="border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] rounded-xl p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Distancia en bus</div>
              <div className="text-base font-bold text-[#0B1F2E] dark:text-white font-mono-num whitespace-nowrap">
                {formatDistance(activePlan.totalBusMeters)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Caminata: {formatDistance(activePlan.totalWalkMeters)}
              </div>
            </div>
            {!simpleMode && (
              <>
                <div className="border border-emerald-200/80 dark:border-teal-800 bg-emerald-50/55 dark:bg-teal-950/40 rounded-xl p-2.5">
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">Costo del viaje</div>
                  <div className="text-base font-bold text-[#00736B] dark:text-teal-300 font-mono-num whitespace-nowrap">
                    Gratis ($0)
                  </div>
                  <div className="text-[10px] text-[#00736B] dark:text-teal-300 font-medium">
                    Ahorras ~${fareInfo.savingsMxn} vs taxi
                  </div>
                </div>
                <div className="border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] rounded-xl p-2.5">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Leaf className="w-3 h-3 text-[#00736B] dark:text-teal-400" /> CO₂ evitado
                  </div>
                  <div className="text-base font-bold text-[#00736B] dark:text-teal-300 font-mono-num whitespace-nowrap">
                    {fareInfo.co2SavedGrams >= 1000
                      ? `${(fareInfo.co2SavedGrams / 1000).toFixed(2)} kg`
                      : `${fareInfo.co2SavedGrams} g`}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">vs viaje en auto</div>
                </div>
              </>
            )}
          </div>

          <div className="space-y-2.5">
            {activePlan.segments.map((seg, idx) => {
              if (seg.type === 'walk') {
                const fromS = PLATABUS_NETWORK.stops[seg.fromStopIdx];
                const toS = PLATABUS_NETWORK.stops[seg.toStopIdx];
                const walkSpeechId = `walk-${idx}`;
                const isSpeakingWalk = speakingId === walkSpeechId;
                const walkSpeechText =
                  seg.steps && seg.steps.length > 0
                    ? `${seg.label}, de ${fromS.name} hacia ${toS.name}. ` +
                      seg.steps
                        .map((st) =>
                          st.distanceMeters > 0
                            ? `${st.instruction}, ${Math.round(st.distanceMeters)} metros.`
                            : `${st.instruction}.`
                        )
                        .join(' ')
                    : `${seg.label}: camina ${Math.round(seg.distanceMeters)} metros desde ${fromS.name} hasta ${toS.name}.`;

                return (
                  <div
                    key={`walk-${idx}`}
                    className="border border-dashed border-amber-300 dark:border-amber-600 bg-amber-50/60 dark:bg-amber-950/30 rounded-xl p-3 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5">
                        <Footprints className="w-3.5 h-3.5 shrink-0" />
                        <span>{seg.label}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num font-semibold text-amber-950 dark:text-amber-200">
                          {formatDistance(seg.distanceMeters)} · ~{seg.estimatedWalkMin} min
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            isSpeakingWalk
                              ? onStopSpeaking()
                              : onSpeakText(walkSpeechText, walkSpeechId)
                          }
                          aria-label={
                            isSpeakingWalk
                              ? 'Detener indicaciones de caminata'
                              : `Escuchar calles para caminar paso ${idx + 1}`
                          }
                          className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-600 bg-white dark:bg-[#10202D] text-amber-950 dark:text-amber-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-amber-100 dark:hover:bg-[#172C3D]"
                        >
                          {isSpeakingWalk ? (
                            <VolumeX className="w-3 h-3" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                          {isSpeakingWalk ? 'Detener' : 'Escuchar'}
                        </button>
                      </div>
                    </div>

                    <div className="text-[#0B1F2E] dark:text-slate-200 font-medium">
                      {fromS.name} → {toS.name}
                    </div>

                    {seg.steps && seg.steps.length > 0 && (
                      <ol className="space-y-1 pl-1 border-t border-amber-200/80 dark:border-amber-800/70 pt-2">
                        {seg.steps.map((st, sIdx) => (
                          <li
                            key={`${idx}-st-${sIdx}`}
                            className="flex items-start justify-between gap-2 text-[11px] text-[#0B1F2E] dark:text-slate-200"
                          >
                            <span>
                              <span className="font-mono-num font-bold text-amber-800 dark:text-amber-300 mr-1">
                                {sIdx + 1}.
                              </span>
                              {st.instruction}
                            </span>
                            {st.distanceMeters > 0 && (
                              <span className="font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                                {formatDistance(st.distanceMeters)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}

                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {seg.streetSource === 'osm'
                        ? 'Recorrido peatonal por calles reales (OpenStreetMap)'
                        : 'Trazo peatonal alineado por aceras/cuadras'}
                    </div>
                  </div>
                );
              }

              const fromS = PLATABUS_NETWORK.stops[seg.fromStopIdx];
              const toS = PLATABUS_NETWORK.stops[seg.toStopIdx];
              const fromAccess = getStopAccessibilityLabel(fromS);
              const toAccess = getStopAccessibilityLabel(toS);
              const colorName = getRouteColorName(seg.routeCode, seg.category);
              const corrida = liveCorridas[seg.routeCode];
              const meta = ROUTE_BY_CODE[seg.routeCode];
              const freq = corrida?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
              const nextWait = getNextBusWaitEstimate(freq);
              const displayRouteName = corrida?.routeName || seg.routeName;

              return (
                <div
                  key={`ride-${idx}`}
                  className="border border-[#E2EAEA] dark:border-[#1E3240] bg-white dark:bg-[#10202D] rounded-xl p-3 space-y-2 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="px-2.5 py-1 rounded-lg text-white border border-black/10 dark:border-slate-400/50 text-xs font-bold whitespace-nowrap shrink-0"
                        style={{ backgroundColor: seg.color }}
                      >
                        {colorName} · {seg.routeCode}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0B1F2E] dark:text-white leading-snug">
                          {displayRouteName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {categoryLabel(seg.category)} · Cada {freq} min (próximo en ~{nextWait}{' '}
                          min)
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#0B1F2E] dark:text-slate-200 font-mono-num">
                      ~{seg.estimatedRideMin} min · {formatDistance(seg.distanceMeters)}
                    </span>
                  </div>

                  <div className="text-xs text-slate-700 dark:text-slate-200 space-y-1 pl-1">
                    <div>
                      <span className="font-semibold text-[#0B1F2E] dark:text-white">Aborda en:</span>{' '}
                      {fromS.name} ({fromS.code})
                      {fromAccess && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#00736B] dark:text-teal-300">
                          <Accessibility className="w-3 h-3 shrink-0" />
                          {fromS.isTerminal ? 'Terminal oficial' : 'Con rampa'}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-[#0B1F2E] dark:text-white">Baja en:</span>{' '}
                      {toS.name} ({toS.code})
                      {toAccess && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#00736B] dark:text-teal-300">
                          <Accessibility className="w-3 h-3 shrink-0" />
                          {toS.isTerminal ? 'Terminal oficial' : 'Con rampa'}
                        </span>
                      )}
                    </div>
                  </div>

                  {seg.intermediateStopIndices.length > 0 && (
                    <details className="text-xs text-slate-600 dark:text-slate-300">
                      <summary className="cursor-pointer font-medium text-[#00736B] dark:text-teal-400 hover:underline">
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

          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5 pt-2 border-t border-[#EDF2F2] dark:border-[#1E3240]">
            {fareInfo.notes.map((n, i) => (
              <div key={i}>• {n}</div>
            ))}
          </div>

          {/* Compact Share Row at Bottom of Trip Result */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#EDF2F2] dark:border-[#1E3240]">
            <a
              href={buildWhatsAppTripUrl(activePlan, PLATABUS_NETWORK.stops, liveCorridas, {
                departureLabel: scheduleInfo?.departureLabel,
                arrivalLabel: scheduleInfo?.arrivalLabel,
                shareUrl: directShareUrl,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              Compartir por WhatsApp
            </a>
            <button
              type="button"
              onClick={handleCopyDirectLink}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#10202D] hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D] text-[#0B1F2E] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {linkCopied ? (
                <Check className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
              ) : (
                <Link2 className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
              )}
              {linkCopied ? '¡Enlace copiado!' : 'Copiar enlace'}
            </button>
          </div>
        </div>
      )}

      {/* Favorites & Recent Trips */}
      {(favoriteStops.length > 0 || recentTrips.length > 0) && (
        <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
          {favoriteStops.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 text-amber-500" />
                Paradas favoritas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {favoriteStops.map(({ idx, stop }) => (
                  <div
                    key={stop.code}
                    className="inline-flex items-center gap-1 border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl px-2.5 py-1 text-xs bg-[#F4F7F7] dark:bg-[#10202D]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOrigin(idx);
                        onFocusStop(idx);
                      }}
                      className="font-medium text-[#0B1F2E] dark:text-white hover:underline cursor-pointer"
                    >
                      {stop.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavoriteStop(idx)}
                      aria-label="Quitar favorita"
                      className="text-slate-400 hover:text-rose-500 cursor-pointer ml-1"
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
              <div className="text-xs font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
                Últimos viajes calculados
              </div>
              <div className="space-y-1.5">
                {recentTrips.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onReplaySavedTrip(t)}
                    className="w-full text-left px-3 py-2 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] hover:bg-[#EDF3F3] dark:hover:bg-[#172C3D] text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span className="truncate font-medium text-[#0B1F2E] dark:text-white">
                      <Bookmark className="w-3 h-3 inline mr-1.5 text-[#00736B] dark:text-teal-400" />
                      {t.originName} → {t.destName}
                    </span>
                    <span className="text-[11px] font-semibold text-[#00736B] dark:text-teal-300 font-mono-num shrink-0">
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
        <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="truncate">
            <MapPin className="w-3.5 h-3.5 inline mr-1 text-[#00736B] dark:text-teal-400" />
            Origen fijado: <b className="text-[#0B1F2E] dark:text-white">{originStop?.name}</b>
          </span>
          <button
            type="button"
            onClick={() => onToggleFavoriteStop(originStopIdx)}
            className="text-xs font-semibold text-[#00736B] dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
          >
            {favoriteStopCodes.includes(originStop?.code ?? '')
              ? 'Quitar de favoritas'
              : 'Guardar parada'}
          </button>
        </div>
      )}
      {/* Quick Help & Citizen Support Card */}
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#0B1F2E] dark:text-white">
            ¿Necesitas ayuda o dejaste un objeto?
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
            Atención ciudadana PlataBús · Movilidad Zacatecas (servicio gratuito).
          </p>
        </div>
        <a
          href={SUPPORT_PHONE_HREF}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#00736B]/40 dark:border-teal-400 bg-emerald-50 dark:bg-teal-950/50 hover:bg-emerald-100 dark:hover:bg-teal-900/60 text-[#00736B] dark:text-teal-200 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Phone className="w-4 h-4 shrink-0" />
          Llamar {SUPPORT_PHONE_DISPLAY}
        </a>
      </div>
    </div>
  );
}
