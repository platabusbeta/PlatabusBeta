import { motion } from 'framer-motion';
import {
  Accessibility,
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  Bus,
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
  Sparkles,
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
import { GpsSourceMode } from './LiveGpsCard';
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

const QUICK_LANDMARKS: Array<{ label: string; stopCode: string; chipCls: string }> = [
  {
    label: 'Hospital General / Term. Zacatecas',
    stopCode: 'TERM-HG',
    chipCls:
      'bg-emerald-50 hover:bg-[#00B894] text-emerald-900 hover:text-white border-emerald-200 border-b-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
  },
  {
    label: 'Terminal Guadalupe Siglo XXI',
    stopCode: 'TERM-GPE',
    chipCls:
      'bg-pink-50 hover:bg-[#EC4899] text-pink-900 hover:text-white border-pink-200 border-b-pink-400 dark:bg-pink-950/50 dark:text-pink-200 dark:border-pink-700',
  },
  {
    label: 'Plaza Bicentenario',
    stopCode: 'EX-24',
    chipCls:
      'bg-sky-50 hover:bg-[#2563EB] text-sky-900 hover:text-white border-sky-200 border-b-sky-400 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-700',
  },
  {
    label: 'Ciudad Admva.',
    stopCode: 'PR-0297',
    chipCls:
      'bg-violet-50 hover:bg-violet-600 text-violet-900 hover:text-white border-violet-200 border-b-violet-400 dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-700',
  },
  {
    label: 'Parque Industrial',
    stopCode: 'SU-PIN',
    chipCls:
      'bg-orange-50 hover:bg-[#F97316] text-orange-900 hover:text-white border-orange-200 border-b-orange-400 dark:bg-orange-950/50 dark:text-orange-200 dark:border-orange-700',
  },
  {
    label: 'Aeropuerto (ZCL)',
    stopCode: 'SU-AERO',
    chipCls:
      'bg-amber-50 hover:bg-[#0F172A] text-amber-950 hover:text-[#FACC15] border-amber-300 border-b-amber-500 dark:bg-slate-800 dark:text-amber-200 dark:border-slate-600',
  },
  {
    label: 'La Feria / UAZ',
    stopCode: 'EX-27',
    chipCls:
      'bg-teal-50 hover:bg-teal-600 text-teal-900 hover:text-white border-teal-200 border-b-teal-400 dark:bg-teal-950/50 dark:text-teal-200 dark:border-teal-700',
  },
  {
    label: 'Sauceda de la Borda',
    stopCode: 'EX-13',
    chipCls:
      'bg-fuchsia-50 hover:bg-fuchsia-600 text-fuchsia-900 hover:text-white border-fuchsia-200 border-b-fuchsia-400 dark:bg-fuchsia-950/50 dark:text-fuchsia-200 dark:border-fuchsia-700',
  },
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
  const [swapTurns, setSwapTurns] = useState(0);
  const [celebrateRing, setCelebrateRing] = useState(false);

  useEffect(() => {
    if (!highlightSeq) return;
    setFlashHighlight(true);
    const t = window.setTimeout(() => setFlashHighlight(false), 2400);
    return () => window.clearTimeout(t);
  }, [highlightSeq]);

  const handleSwapClick = () => {
    setSwapTurns((t) => t + 180);
    onSwapOriginDest();
  };

  const handleCalculateClick = () => {
    setCelebrateRing(false);
    window.requestAnimationFrame(() => {
      setCelebrateRing(true);
    });
    window.setTimeout(() => setCelebrateRing(false), 620);
    onCalculateTrip();
  };

  const isReadingTrip = speakingId === 'trip-plan';

  return (
    <div className="space-y-3.5">
      {/* Playful Floating Bento Trip Builder Card */}
      <div className="surface-card rounded-[1.75rem] overflow-hidden">
        {/* Vibrant Gradient Mini-Header */}
        <div className="relative bg-gradient-to-br from-[#00B894] via-teal-500 to-sky-500 hero-geo-pattern px-4 sm:px-5 py-3.5 sm:py-4 text-white overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full bg-[#FACC15]/25 blur-2xl"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="group w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-white/20 backdrop-blur-md border-2 border-white/35 flex items-center justify-center shrink-0 shadow-md">
                <Bus className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-white transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/90">
                    PlataBús V3
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-display font-extrabold tracking-tight text-white leading-tight">
                  Planeador de Viajes
                </h2>
              </div>
            </div>
            <span className="sticker-tilt inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-xl bg-[#FACC15] text-[#0F172A] border-2 border-[#0F172A] shadow-[2px_2px_0px_#0F172A] text-[10px] font-extrabold whitespace-nowrap shrink-0">
              Gratis ($0.00 MXN)
            </span>
          </div>

          <div className="relative mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-white/95">
              Colonia, terminal o parada
            </p>
            {!simpleMode && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 border ${
                  crowdInfo.level === 'alta'
                    ? 'bg-rose-500/90 text-white border-white/30'
                    : crowdInfo.level === 'media'
                      ? 'bg-[#0F172A]/35 text-amber-100 border-white/25 backdrop-blur-md'
                      : 'bg-white/20 text-white border-white/30 backdrop-blur-md'
                }`}
              >
                <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FACC15] opacity-85" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#FACC15]" />
                </span>
                {crowdInfo.label}
              </span>
            )}
          </div>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-5 space-y-4">
        {/* Metro-Style Origin & Destination Connector Card */}
        <div className="relative rounded-2xl border-2 border-slate-900/12 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-800/60 shadow-inner">
          {/* Vertical dashed metro line linking Origin green dot and Destination magenta pin */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[18px] top-[34px] bottom-[34px] w-0 border-l-2 border-dashed border-slate-300 dark:border-slate-600 z-0"
          />

          {/* Origin Row */}
          <div className="relative px-3.5 pt-3 pb-2.5 pr-13 pl-9">
            <span
              aria-hidden="true"
              className="absolute left-3 top-[17px] w-3.5 h-3.5 rounded-full bg-[#00B894] border-2 border-white dark:border-slate-900 shadow-sm ring-4 ring-emerald-500/20 z-10"
            />
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
              <label
                htmlFor="origin-input"
                className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"
              >
                Origen
              </label>
              <div className="flex items-center gap-2.5">
                {voiceInputAvailable && (
                  <button
                    type="button"
                    onClick={() => handleStartMicFor('origin')}
                    aria-label="Dictar origen por voz"
                    className={`text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      micField === 'origin'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400'
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    {micField === 'origin' ? 'Escuchando...' : 'Dictar'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartPick('origin')}
                  className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Mapa
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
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
                placeholder="¿Desde dónde sales?"
                className="w-full pl-8 pr-7 py-2 text-sm border border-transparent rounded-xl focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-emerald-500/20 dark:focus:bg-slate-900 dark:focus:border-slate-600 bg-white/80 dark:bg-slate-900/70 text-slate-900 dark:text-white placeholder:text-slate-400 transition-all"
              />
              {originStop && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectOrigin(null);
                    setOriginQuery('');
                  }}
                  aria-label="Limpiar origen"
                  className="absolute right-2.5 top-2.5 text-xs text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {openDropdown === 'origin' && (
              <div className="absolute left-2 right-2 z-40 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {originColoniaMatches.map((col) => (
                  <button
                    key={`col-o-${col.id}`}
                    type="button"
                    onClick={() => handlePickColoniaMatch(col, 'origin')}
                    className="w-full text-left px-3 py-2.5 hover:bg-emerald-50/70 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {col.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {col.municipality} · {col.routes.join(', ')}
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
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
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {m.stop.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {m.stop.code} ·{' '}
                        {m.stop.traces
                          .map((ti) => PLATABUS_NETWORK.traces[ti]?.code)
                          .filter((v, i, a) => v && a.indexOf(v) === i)
                          .join(', ')}
                        {m.stop.coloniaHint ? ` · ${m.stop.coloniaHint.split(' · ')[0]}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold shrink-0 ${
                        m.stop.isTerminal
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : m.stop.official
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-pink-600 dark:text-pink-400'
                      }`}
                    >
                      {m.stop.isTerminal ? 'Terminal' : m.stop.official ? 'Oficial' : 'Alim.'}
                    </span>
                  </button>
                ))}
                {originColoniaMatches.length === 0 && originMatches.length === 0 && (
                  <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                    Sin coincidencias. Prueba con otra colonia o elige en el mapa.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setOpenDropdown(null)}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cerrar lista
                </button>
              </div>
            )}
          </div>

          <div className="border-t-2 border-dashed border-slate-200 dark:border-slate-700 ml-9 mr-12" />

          {/* Floating Spring-Rotated 3D Swap Button */}
          <motion.button
            type="button"
            onClick={handleSwapClick}
            animate={{ rotate: swapTurns }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20 }}
            title="Invertir origen y destino"
            aria-label="Invertir origen y destino"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full border-2 border-[#0F172A]/15 border-b-[3px] border-b-emerald-700 bg-gradient-to-b from-[#00B894] to-teal-500 text-white shadow-md shadow-emerald-600/25 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowUpDown className="w-4 h-4" />
          </motion.button>

          {/* Destination Row */}
          <div className="relative px-3.5 pt-2.5 pb-3 pr-13 pl-9">
            <span
              aria-hidden="true"
              className="absolute left-[10px] top-[15px] w-4 h-4 rounded-full bg-[#EC4899] border-2 border-white dark:border-slate-900 shadow-sm ring-4 ring-pink-500/20 inline-flex items-center justify-center z-10"
            >
              <MapPin className="w-2.5 h-2.5 text-white" />
            </span>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
              <label
                htmlFor="dest-input"
                className="text-[11px] font-extrabold text-[#EC4899] dark:text-pink-400 flex items-center gap-1.5"
              >
                Destino
              </label>
              <div className="flex items-center gap-2.5">
                {voiceInputAvailable && (
                  <button
                    type="button"
                    onClick={() => handleStartMicFor('dest')}
                    aria-label="Dictar destino por voz"
                    className={`text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      micField === 'dest'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400'
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    {micField === 'dest' ? 'Escuchando...' : 'Dictar'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartPick('dest')}
                  className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Mapa
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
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
                placeholder="¿A dónde vas?"
                className="w-full pl-8 pr-7 py-2 text-sm border border-transparent rounded-xl focus:outline-none focus:bg-white focus:border-slate-300 focus:ring-2 focus:ring-emerald-500/20 dark:focus:bg-slate-900 dark:focus:border-slate-600 bg-white/80 dark:bg-slate-900/70 text-slate-900 dark:text-white placeholder:text-slate-400 transition-all"
              />
              {destStop && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectDest(null);
                    setDestQuery('');
                  }}
                  aria-label="Limpiar destino"
                  className="absolute right-2.5 top-2.5 text-xs text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {openDropdown === 'dest' && (
              <div className="absolute left-2 right-2 z-40 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {destColoniaMatches.map((col) => (
                  <button
                    key={`col-d-${col.id}`}
                    type="button"
                    onClick={() => handlePickColoniaMatch(col, 'dest')}
                    className="w-full text-left px-3 py-2.5 hover:bg-rose-50/70 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {col.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {col.municipality} · {col.routes.join(', ')}
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 shrink-0">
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
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {m.stop.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {m.stop.code} ·{' '}
                        {m.stop.traces
                          .map((ti) => PLATABUS_NETWORK.traces[ti]?.code)
                          .filter((v, i, a) => v && a.indexOf(v) === i)
                          .join(', ')}
                        {m.stop.coloniaHint ? ` · ${m.stop.coloniaHint.split(' · ')[0]}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold shrink-0 ${
                        m.stop.isTerminal
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : m.stop.official
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-pink-600 dark:text-pink-400'
                      }`}
                    >
                      {m.stop.isTerminal ? 'Terminal' : m.stop.official ? 'Oficial' : 'Alim.'}
                    </span>
                  </button>
                ))}
                {destColoniaMatches.length === 0 && destMatches.length === 0 && (
                  <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                    Sin coincidencias. Prueba con otra colonia o elige en el mapa.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setOpenDropdown(null)}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cerrar lista
                </button>
              </div>
            )}
          </div>
        </div>

        {micMessage && (
          <p className="text-xs text-amber-700 dark:text-amber-300">{micMessage}</p>
        )}

        {/* Routing Preference & Schedule */}
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="routing-preference-select"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              Preferencia de ruta
            </label>
            <select
              id="routing-preference-select"
              value={preference}
              onChange={(e) => onChangePreference(e.target.value as RoutingPreference)}
              className={`w-full px-3 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800/80 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 ${
                simpleMode ? 'min-h-[46px] text-sm border-2' : 'h-10'
              }`}
            >
              <option value="balanced">Equilibrado (recomendado)</option>
              <option value="least_walking">Menos caminata (paso tranquilo)</option>
              <option value="fewest_transfers">Menos transbordos</option>
              <option value="fastest">Más rápido (Troncal)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <Clock className="w-3.5 h-3.5 text-[#2563EB] dark:text-sky-400 shrink-0" />
              Horario
            </div>
            <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800/90 p-1 rounded-full border-2 border-slate-900/10 dark:border-slate-700">
              {(
                [
                  ['now', 'Ahora'],
                  ['depart_at', 'Salir a...'],
                  ['arrive_by', 'Llegar...'],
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
                    className={`relative h-8 px-1.5 sm:px-2 rounded-full text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap truncate cursor-pointer transition-colors ${
                      active
                        ? 'text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="scheduleMode"
                        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                        className="absolute inset-0 rounded-full bg-gradient-to-r from-[#2563EB] to-sky-500 border-b-2 border-blue-800 shadow-sm shadow-blue-500/30"
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
            {scheduleMode !== 'now' && (
              <div className="flex items-center justify-between gap-2 pt-1 px-1">
                <label
                  htmlFor="trip-schedule-time"
                  className="text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  {scheduleMode === 'depart_at' ? 'Hora de salida:' : 'Llegar antes de:'}
                </label>
                <input
                  id="trip-schedule-time"
                  type="time"
                  value={scheduleTime || getCurrentHHMM()}
                  onChange={(e) => onChangeScheduleTime(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold font-mono-num text-slate-900 dark:text-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            )}
          </div>

          <label
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl border-2 cursor-pointer select-none transition-all ${
              prioritizeAccessible
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-indigo-100 shadow-sm'
                : 'bg-slate-50/90 dark:bg-slate-800/50 border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300'
            }`}
          >
            <input
              type="checkbox"
              checked={prioritizeAccessible}
              onChange={(e) => onChangePrioritizeAccessible(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-indigo-600 shrink-0"
            />
            <span className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 inline-flex items-center justify-center shrink-0">
              <Accessibility className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-semibold leading-snug">
              Priorizar paraderos con rampa y terminales
            </span>
          </label>
        </div>

        {/* Giant 3D Tactile Calculate CTA (Emerald -> Turquoise + Shimmer + Celebratory Ring) */}
        <button
          type="button"
          onClick={handleCalculateClick}
          disabled={originStopIdx === null || destStopIdx === null || originStopIdx === destStopIdx}
          className={`btn-3d shimmer-cta w-full px-5 rounded-2xl bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-4 border-emerald-800 text-white font-display font-extrabold tracking-tight shadow-[0_12px_26px_-8px_rgba(0,184,148,0.65)] disabled:bg-none disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:border-slate-300 dark:disabled:border-slate-700 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer ${
            simpleMode ? 'min-h-[56px] text-lg' : 'h-13 text-[15px]'
          } ${celebrateRing ? 'platabus-celebrate-ring' : ''}`}
        >
          <Sparkles className="w-4.5 h-4.5 shrink-0" />
          Calcular mejor ruta
          <RouteIcon className="w-4 h-4 shrink-0" />
        </button>

        {/* Secondary Electric Blue GPS & Outlined Magenta Pick Point Row */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleLiveGps ?? onRequestGps}
            aria-pressed={gpsLiveActive}
            className={`btn-3d h-11 px-2 sm:px-3 rounded-2xl text-[11px] sm:text-xs font-extrabold whitespace-nowrap border-b-4 inline-flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shadow-lg ${
              gpsLiveActive
                ? 'bg-gradient-to-r from-[#00B894] to-[#00CEC9] text-white border-emerald-800 shadow-emerald-500/30'
                : 'bg-gradient-to-r from-[#2563EB] to-sky-500 text-white border-blue-800 shadow-blue-500/30'
            }`}
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-85" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FACC15]" />
            </span>
            {gpsBusy && !userLocation?.isLive
              ? 'Buscando...'
              : gpsLiveActive
              ? 'Detener GPS'
              : 'GPS en vivo'}
          </button>
          <button
            type="button"
            onClick={() => onStartPick('location')}
            className="btn-3d group h-11 px-2 sm:px-3 rounded-2xl border-2 border-pink-300 border-b-4 border-b-pink-500 dark:border-pink-700 dark:border-b-pink-600 bg-pink-50/70 hover:bg-[#EC4899] dark:bg-pink-950/40 dark:hover:bg-[#EC4899] text-[11px] sm:text-xs font-extrabold whitespace-nowrap text-pink-900 hover:text-white dark:text-pink-200 dark:hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:rotate-45" />
            Marcar punto
          </button>
        </div>

        {gpsMessage && (
          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2">
            {gpsMessage}
          </p>
        )}

        {gpsLiveActive && (
          <div className="flex items-center justify-between gap-2 text-xs bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 rounded-xl px-3 py-2">
            <span className="font-semibold truncate">Guía GPS activa en el mapa</span>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('transit-map-section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="shrink-0 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-500 cursor-pointer"
            >
              Ver mapa
            </button>
          </div>
        )}

        {/* Nearest stops */}
        {!gpsLiveActive && nearestStops.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Paradas más cercanas
            </div>
            <div className="space-y-1.5">
              {nearestStops.map((item) => (
                <div
                  key={item.stopIdx}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 rounded-xl px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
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
                      className="px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Origen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDest(item.stopIdx);
                        onFocusStop(item.stopIdx);
                      }}
                      className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Destino
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Destinations — Colorful Spring Motion Chips */}
        <div className="pt-2.5 border-t-2 border-dashed border-slate-200/80 dark:border-slate-800">
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2">
            Destinos rápidos · Shift+clic = origen
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_LANDMARKS.map((lm) => (
              <motion.button
                key={lm.stopCode}
                type="button"
                whileHover={{ y: -3, scale: 1.03 }}
                whileTap={{ y: 2, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                onClick={(e) =>
                  applyQuickLandmark(lm.stopCode, e.shiftKey ? 'origin' : 'dest')
                }
                className={`px-2.5 py-1 rounded-full border border-b-[3px] font-bold cursor-pointer transition-colors shadow-2xs ${lm.chipCls} ${
                  simpleMode ? 'min-h-[38px] text-xs' : 'text-[11px]'
                }`}
              >
                {lm.label}
              </motion.button>
            ))}
          </div>
        </div>
        </div>
      </div>

      {/* Trip Plan Result Card */}
      {activePlan && fareInfo && (
        <div
          id="trip-result-card"
          className={`rounded-3xl bg-white/94 dark:bg-slate-900/94 backdrop-blur-xl shadow-2xl shadow-slate-900/10 scroll-mt-24 p-5 space-y-3.5 transition-all duration-300 ${
            flashHighlight
              ? 'border-2 border-emerald-500 ring-4 ring-emerald-500/20'
              : 'border border-white/60 dark:border-slate-700/70'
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
                className={`btn-3d w-full min-h-[50px] px-4 py-2.5 rounded-2xl text-white text-sm font-display font-extrabold border-b-4 inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer ${
                  tripStarted
                    ? 'bg-gradient-to-r from-rose-500 to-orange-500 border-rose-800 shadow-rose-500/30'
                    : 'bg-gradient-to-r from-[#2563EB] to-sky-500 border-blue-800 shadow-blue-500/30'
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
              className="btn-3d w-full min-h-[44px] px-4 py-2 rounded-2xl bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-b-4 border-slate-700 dark:border-slate-300 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              Ver guía paso a paso grande
            </button>

            <div className="flex flex-wrap items-center gap-1.5 w-full">
              {onViewMap && (
                <button
                  type="button"
                  onClick={onViewMap}
                  className="lg:hidden min-h-[40px] px-3 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                className={`min-h-[40px] px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  isReadingTrip
                    ? 'bg-slate-900 text-white border-transparent'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700'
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
                className="min-h-[40px] px-3 py-1.5 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                Enviar por WhatsApp
              </a>
              <button
                type="button"
                onClick={handleCopyTrip}
                className="min-h-[40px] px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
                className="min-h-[40px] px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-sm shadow-emerald-500/20 transition-all"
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
        <div className="surface-card rounded-[1.5rem] p-4 space-y-3">
          {favoriteStops.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-md bg-[#FACC15]/30 text-amber-600 inline-flex items-center justify-center">
                  <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                </span>
                Paradas favoritas
              </div>
              <div className="flex flex-wrap gap-1.5">
                {favoriteStops.map(({ idx, stop }) => (
                  <div
                    key={stop.code}
                    className="inline-flex items-center gap-1 border-2 border-amber-200 dark:border-amber-700/60 rounded-full px-2.5 py-1 text-xs bg-amber-50/70 dark:bg-amber-950/30"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectOrigin(idx);
                        onFocusStop(idx);
                      }}
                      className="font-bold text-slate-900 dark:text-white hover:underline cursor-pointer"
                    >
                      {stop.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavoriteStop(idx)}
                      aria-label="Quitar favorita"
                      className="text-slate-400 hover:text-rose-500 cursor-pointer ml-1 font-bold"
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
              <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">
                  <History className="w-3 h-3" />
                </span>
                Últimos viajes
              </div>
              <div className="space-y-1.5">
                {recentTrips.slice(0, 4).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onReplaySavedTrip(t)}
                    className="btn-3d w-full text-left px-3 py-2 rounded-xl border-2 border-slate-200/90 border-b-[3px] border-b-slate-300 dark:border-slate-700 dark:border-b-slate-900 bg-white dark:bg-slate-800/70 hover:border-emerald-400 text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate font-bold text-slate-800 dark:text-slate-100">
                      <Bookmark className="w-3 h-3 inline mr-1.5 text-[#00B894]" />
                      {t.originName} → {t.destName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-[10px] font-extrabold text-emerald-800 dark:text-emerald-300 font-mono-num shrink-0">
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
        <div className="surface-card rounded-2xl px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="truncate font-medium">
            <MapPin className="w-3.5 h-3.5 inline mr-1 text-[#00B894]" />
            Origen: <strong className="text-slate-900 dark:text-white">{originStop?.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => onToggleFavoriteStop(originStopIdx)}
            className="text-xs font-extrabold text-[#00B894] dark:text-teal-300 hover:underline shrink-0 cursor-pointer"
          >
            {favoriteStopCodes.includes(originStop?.code ?? '') ? 'Quitar' : 'Guardar'}
          </button>
        </div>
      )}
      {/* Citizen Support Card */}
      <div className="surface-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-slate-900 dark:text-white">
            ¿Necesitas ayuda?
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Atención ciudadana PlataBús
          </p>
        </div>
        <a
          href={SUPPORT_PHONE_HREF}
          className="btn-3d h-9 px-3.5 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-b-[3px] border-slate-700 dark:border-slate-300 text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Phone className="w-3.5 h-3.5 shrink-0" />
          {SUPPORT_PHONE_DISPLAY}
        </a>
      </div>
    </div>
  );
}
