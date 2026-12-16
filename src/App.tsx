import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BookOpen,
  Bus,
  CheckCircle2,
  Compass,
  Contrast,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Route as RouteIcon,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColoniasPanel } from './components/ColoniasPanel';
import { RoutesAndAlertsPanel } from './components/RoutesAndAlertsPanel';
import { SuggestionBoxPanel } from './components/SuggestionBoxPanel';
import { TransitMap } from './components/TransitMap';
import { TripPlannerPanel } from './components/TripPlannerPanel';
import { TutorialPanel } from './components/TutorialPanel';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from './data/platabusNetwork';
import { ADMIN_EMAIL, auth, googleProvider } from './firebase/config';
import {
  subscribeToAnnouncements,
  subscribeToCorridas,
  subscribeToSuggestions,
} from './firebase/transitService';
import {
  AnnouncementRecord,
  CorridaRecord,
  MapFocusTarget,
  RouteCategory,
  RoutingPreference,
  SavedTrip,
  SuggestionRecord,
  TripPlan,
  TripSegment,
} from './types/transit';
import {
  getPublicUrlWithoutAdmin,
  isAdminEntryUrl,
  isVerifiedAdminUser,
} from './utils/adminAccess';
import { getRouteCategoryCounts, planTrip } from './utils/routing';
import {
  buildAnnouncementsSpeechText,
  buildTripSpeechText,
  speakText,
  stopSpeaking,
} from './utils/speech';
import { fetchStreetWalkingRoute } from './utils/walking';

const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((mod) => ({ default: mod.AdminPanel }))
);

type AppTab = 'planner' | 'colonias' | 'routes' | 'suggestions' | 'tutorial' | 'admin';
type ThemeMode = 'blanco' | 'negro';

const FAV_STORAGE_KEY = 'platabus_favorite_stops_v1';
const HISTORY_STORAGE_KEY = 'platabus_recent_trips_v1';
const THEME_STORAGE_KEY = 'platabus_theme_mode_v1';
const VOICE_STORAGE_KEY = 'platabus_voice_mode_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    typeof window !== 'undefined' && isAdminEntryUrl(window.location) ? 'admin' : 'planner'
  );
  const [routesPanelSection, setRoutesPanelSection] = useState<'avisos' | 'rutas'>('avisos');

  // Contrast Theme Mode: 'blanco' (light) | 'negro' (black high contrast)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'negro' ? 'negro' : 'blanco';
    } catch {
      return 'blanco';
    }
  });

  // Voice / Non-reader Accessibility Mode
  const [voiceMode, setVoiceMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(VOICE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const voiceModeRef = useRef(voiceMode);
  voiceModeRef.current = voiceMode;

  // Map filters (2 official route categories: Alimentadoras/Auxiliares Rosa & Troncales Verde)
  const [visibleCategories, setVisibleCategories] = useState<Record<RouteCategory, boolean>>({
    alimentadora: true,
    troncal: true,
  });
  const [showExistingStops, setShowExistingStops] = useState(true);
  const [showProposedStops, setShowProposedStops] = useState(true);
  const [accessibleOnly, setAccessibleOnly] = useState(false);

  // Selected route & trip state
  const [selectedRouteCode, setSelectedRouteCode] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<number | 'all'>('all');
  const [originStopIdx, setOriginStopIdx] = useState<number | null>(null);
  const [destStopIdx, setDestStopIdx] = useState<number | null>(null);
  const [preference, setPreference] = useState<RoutingPreference>('balanced');
  const [activePlan, setActivePlan] = useState<TripPlan | null>(null);
  const [resolvingWalkStreets, setResolvingWalkStreets] = useState(false);
  const [plannerNotice, setPlannerNotice] = useState<string | null>(null);
  const walkRequestSeqRef = useRef(0);

  // Location & map picking
  const [pickTarget, setPickTarget] = useState<'origin' | 'dest' | 'location' | null>(null);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);

  // Saved favorites & trip history
  const [favoriteStopCodes, setFavoriteStopCodes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [recentTrips, setRecentTrips] = useState<SavedTrip[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedTrip[]) : [];
    } catch {
      return [];
    }
  });

  // Firebase Auth & Live Data
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [liveCorridas, setLiveCorridas] = useState<Record<string, CorridaRecord>>({});
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionRecord[]>([]);

  const isAdmin = isVerifiedAdminUser(user, ADMIN_EMAIL);

  // Apply Blanco / Negro theme class on <html> and persist
  useEffect(() => {
    document.documentElement.classList.toggle('dark', themeMode === 'negro');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // Ignore storage errors
    }
  }, [themeMode]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, String(voiceMode));
    } catch {
      // Ignore storage errors
    }
  }, [voiceMode]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    const syncAdminFromUrl = () => {
      if (isAdminEntryUrl(window.location)) {
        setActiveTab('admin');
      }
    };
    window.addEventListener('hashchange', syncAdminFromUrl);
    window.addEventListener('popstate', syncAdminFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncAdminFromUrl);
      window.removeEventListener('popstate', syncAdminFromUrl);
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const unsubCorridas = subscribeToCorridas(
      (data) => setLiveCorridas(data),
      () => {}
    );
    const unsubAlerts = subscribeToAnnouncements(
      isAdmin,
      (items) => setAnnouncements(items),
      () => {}
    );
    const unsubSuggestions = isAdmin
      ? subscribeToSuggestions(
          (items) => setSuggestions(items),
          () => {}
        )
      : () => {};

    return () => {
      unsubCorridas();
      unsubAlerts();
      unsubSuggestions();
    };
  }, [authReady, isAdmin]);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(favoriteStopCodes));
    } catch {
      // Ignore storage quota issues
    }
  }, [favoriteStopCodes]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(recentTrips));
    } catch {
      // Ignore storage quota issues
    }
  }, [recentTrips]);

  const activeAnnouncements = useMemo(
    () => announcements.filter((a) => a.active),
    [announcements]
  );

  const categoryCounts = useMemo(() => getRouteCategoryCounts(), []);

  const handleStopSpeaking = useCallback(() => {
    stopSpeaking();
    setSpeakingId(null);
  }, []);

  const handleSpeak = useCallback((text: string, id: string) => {
    setSpeakingId(id);
    speakText(text, {
      onStart: () => setSpeakingId(id),
      onEnd: () => setSpeakingId((cur) => (cur === id ? null : cur)),
      onError: () => setSpeakingId((cur) => (cur === id ? null : cur)),
    });
  }, []);

  const handleToggleVoiceMode = () => {
    setVoiceMode((prev) => {
      const next = !prev;
      if (next) {
        handleSpeak(
          'Modo de voz activado. Toca los botones con icono de bocina para escuchar avisos, colonias, rutas o los pasos de tu viaje.',
          'voice-welcome'
        );
      } else {
        handleStopSpeaking();
      }
      return next;
    });
  };

  const focusMapOn = useCallback(
    (coords: [number, number], label?: string, zoom = 15, clearRouteView = false) => {
      if (clearRouteView) {
        setSelectedRouteCode(null);
        setActivePlan(null);
      }
      setFocusTarget({ coords, label, zoom, nonce: Date.now() });
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        document.getElementById('transit-map-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }
    },
    []
  );

  const handleCalculateTrip = (
    overrideOrig?: number,
    overrideDest?: number,
    overridePref?: RoutingPreference
  ) => {
    const o = overrideOrig ?? originStopIdx;
    const d = overrideDest ?? destStopIdx;
    const pref = overridePref ?? preference;
    setPlannerNotice(null);

    if (o === null || d === null) {
      setPlannerNotice('Selecciona origen y destino para calcular el recorrido.');
      return;
    }
    if (o === d) {
      setPlannerNotice('El origen y el destino corresponden a la misma parada.');
      return;
    }

    const result = planTrip(o, d, pref, liveCorridas);
    if (!result) {
      setPlannerNotice(
        'No se encontró una conexión disponible entre esas paradas. Intenta con una parada oficial cercana.'
      );
      setActivePlan(null);
      return;
    }

    setSelectedRouteCode(null);
    setFocusTarget(null);
    setActivePlan(result);

    const origStop = PLATABUS_NETWORK.stops[o];
    const destStop = PLATABUS_NETWORK.stops[d];
    const entry: SavedTrip = {
      id: `${origStop.code}_${destStop.code}_${Date.now()}`,
      originCode: origStop.code,
      originName: origStop.name,
      destCode: destStop.code,
      destName: destStop.name,
      transfers: result.transfers,
      totalMin: result.totalEstimatedMin,
      savedAt: new Date().toISOString(),
    };
    setRecentTrips((prev) =>
      [
        entry,
        ...prev.filter(
          (t) => !(t.originCode === entry.originCode && t.destCode === entry.destCode)
        ),
      ].slice(0, 6)
    );

    const reqId = ++walkRequestSeqRef.current;
    const hasWalkSegments = result.segments.some((s) => s.type === 'walk');

    if (!hasWalkSegments) {
      setResolvingWalkStreets(false);
      if (voiceModeRef.current) {
        handleSpeak(buildTripSpeechText(result, PLATABUS_NETWORK.stops, liveCorridas), 'trip-plan');
      }
      return;
    }

    setResolvingWalkStreets(true);
    void (async () => {
      try {
        const enrichedSegments: TripSegment[] = await Promise.all(
          result.segments.map(async (seg) => {
            if (seg.type !== 'walk') return seg;
            const fromS = PLATABUS_NETWORK.stops[seg.fromStopIdx];
            const toS = PLATABUS_NETWORK.stops[seg.toStopIdx];
            const walkGeo = await fetchStreetWalkingRoute(fromS.ll, toS.ll, toS.name);
            return {
              ...seg,
              distanceMeters: walkGeo.distanceMeters,
              estimatedWalkMin: walkGeo.estimatedWalkMin,
              path: walkGeo.path,
              steps: walkGeo.steps,
              streetSource: walkGeo.streetSource,
            };
          })
        );

        if (walkRequestSeqRef.current !== reqId) return;

        const walkSegs = enrichedSegments.filter((s) => s.type === 'walk');
        const totalWalkMeters = walkSegs.reduce((sum, w) => sum + w.distanceMeters, 0);
        const estimatedWalkMin = walkSegs.reduce((sum, w) => sum + w.estimatedWalkMin, 0);
        const enrichedPlan: TripPlan = {
          ...result,
          segments: enrichedSegments,
          totalWalkMeters,
          estimatedWalkMin,
          totalEstimatedMin: result.estimatedRideMin + result.estimatedWaitMin + estimatedWalkMin,
        };

        setActivePlan(enrichedPlan);
        if (voiceModeRef.current) {
          handleSpeak(
            buildTripSpeechText(enrichedPlan, PLATABUS_NETWORK.stops, liveCorridas),
            'trip-plan'
          );
        }
      } finally {
        if (walkRequestSeqRef.current === reqId) {
          setResolvingWalkStreets(false);
        }
      }
    })();
  };

  const handleSwapOriginDest = () => {
    setOriginStopIdx(destStopIdx);
    setDestStopIdx(originStopIdx);
    if (originStopIdx !== null && destStopIdx !== null) {
      handleCalculateTrip(destStopIdx, originStopIdx);
    }
  };

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setGpsMessage('Tu navegador no admite geolocalización. Usa "Marcar punto en mapa".');
      return;
    }
    setGpsBusy(true);
    setGpsMessage('Obteniendo ubicación GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const { latitude, longitude } = pos.coords;
        setUserLocation({
          lat: latitude,
          lng: longitude,
          label: 'Tu ubicación GPS',
        });
        setGpsMessage('Ubicación detectada. Elige una de las paradas más cercanas.');
      },
      () => {
        setGpsBusy(false);
        setGpsMessage(
          'No se pudo obtener el GPS. Puedes usar "Marcar punto en mapa" para elegir tu ubicación.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleMapPickLocation = (lat: number, lng: number) => {
    setPickTarget(null);
    setUserLocation({ lat, lng, label: 'Punto marcado en mapa' });
    setGpsMessage('Punto marcado en el mapa. Revisa tus paradas más cercanas abajo.');
  };

  const handleToggleFavoriteStop = (stopIdx: number) => {
    const code = PLATABUS_NETWORK.stops[stopIdx]?.code;
    if (!code) return;
    setFavoriteStopCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [code, ...prev].slice(0, 12)
    );
  };

  const handleReplaySavedTrip = (saved: SavedTrip) => {
    const oIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === saved.originCode);
    const dIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === saved.destCode);
    if (oIdx >= 0 && dIdx >= 0) {
      setOriginStopIdx(oIdx);
      setDestStopIdx(dIdx);
      handleCalculateTrip(oIdx, dIdx);
    }
  };

  const handleSelectRouteFromOtherTab = (code: string | null) => {
    setActivePlan(null);
    setFocusTarget(null);
    setSelectedRouteCode(code);
    setSelectedVariant('all');
    if (code) {
      setRoutesPanelSection('rutas');
      setActiveTab('routes');
    }
  };

  const handleOpenAlertsTab = () => {
    setRoutesPanelSection('avisos');
    setActiveTab('routes');
  };

  const handleExitAdminToPublic = () => {
    const cleanUrl = getPublicUrlWithoutAdmin(window.location);
    window.history.replaceState(null, '', cleanUrl);
    setActiveTab('planner');
  };

  const handleSignInGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    handleExitAdminToPublic();
  };

  const toggleCategory = (cat: RouteCategory) => {
    setSelectedRouteCode(null);
    setVisibleCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const isReadingSpotlightAlerts = speakingId === 'spotlight-alerts';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-black text-slate-900 dark:text-white flex flex-col">
      {/* 3-Zone Top Header Bar */}
      <header className="bg-white dark:bg-black border-b border-slate-200 dark:border-zinc-700 sticky top-0 z-40">
        <div className="max-w-[1480px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          {/* Left: Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black flex items-center justify-center font-bold text-sm">
              PB
            </div>
            <div className="leading-tight">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight whitespace-nowrap">
                PlataBús Line
              </h1>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 whitespace-nowrap hidden sm:block">
                Zacatecas · Guadalupe · Servicio Gratuito
              </div>
            </div>
          </div>

          {/* Center: Navigation */}
          <nav
            aria-label="Navegación principal"
            className="hidden lg:flex items-center gap-1 bg-slate-200/75 dark:bg-zinc-900 p-1 rounded-lg border border-transparent dark:border-zinc-800"
          >
            {[
              ['planner', 'Planeador', RouteIcon] as const,
              ['colonias', 'Colonias', MapPin] as const,
              ['routes', 'Avisos y Rutas', Bus] as const,
              ['suggestions', 'Sugerencias', MessageSquarePlus] as const,
              ['tutorial', 'Tutorial', BookOpen] as const,
              ...(isAdmin ? [['admin', 'Admin', ShieldCheck] as const] : []),
            ].map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'routes') setRoutesPanelSection('avisos');
                    setActiveTab(id);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
                    active
                      ? 'bg-white dark:bg-white text-slate-900 dark:text-black shadow-xs'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                  {id === 'routes' && activeAnnouncements.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-amber-500 text-white text-[10px] font-bold font-mono-num">
                      {activeAnnouncements.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Accessibility Voice Mode, Contrast Blanco/Negro & Maps */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleVoiceMode}
              aria-pressed={voiceMode}
              aria-label="Modo Voz para escuchar sin leer"
              title="Activar o desactivar lectura por voz"
              className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                voiceMode
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-black border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-zinc-900 text-slate-800 dark:text-white border-slate-300 dark:border-zinc-600 hover:bg-slate-50 dark:hover:bg-zinc-800'
              }`}
            >
              {voiceMode ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="text-[11px] sm:text-xs">{voiceMode ? 'Voz: Sí' : 'Voz'}</span>
            </button>

            <button
              type="button"
              onClick={() => setThemeMode((prev) => (prev === 'blanco' ? 'negro' : 'blanco'))}
              aria-pressed={themeMode === 'negro'}
              aria-label={`Cambiar contraste, modo actual ${themeMode === 'negro' ? 'Negro' : 'Blanco'}`}
              title="Alternar contraste Blanco / Negro"
              className={`px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                themeMode === 'negro'
                  ? 'bg-white text-black border-white hover:bg-zinc-200'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Contrast className="w-3.5 h-3.5" />
              <span className="text-[11px] sm:text-xs">
                {themeMode === 'negro' ? 'Negro' : 'Blanco'}
              </span>
            </button>

            <a
              href="https://www.google.com/maps/@22.765,-102.555,13z"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Abrir Google Maps"
              className="px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-zinc-900 text-white border border-slate-900 dark:border-zinc-600 hover:bg-slate-800 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Google Maps</span>
            </a>
          </div>
        </div>

        {/* Mobile / Tablet Tab Strip */}
        <div className="lg:hidden border-t border-slate-100 dark:border-zinc-800 px-2 py-1.5 flex flex-wrap justify-center gap-1 bg-white dark:bg-black">
          {[
            ['planner', 'Planeador'] as const,
            ['colonias', 'Colonias'] as const,
            ['routes', 'Avisos/Rutas'] as const,
            ['suggestions', 'Sugerencias'] as const,
            ['tutorial', 'Tutorial'] as const,
            ...(isAdmin ? [['admin', 'Admin'] as const] : []),
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'routes') setRoutesPanelSection('avisos');
                setActiveTab(id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap text-center cursor-pointer ${
                activeTab === id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-black'
                  : 'bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200'
              }`}
            >
              {label}
              {id === 'routes' && activeAnnouncements.length > 0
                ? ` (${activeAnnouncements.length})`
                : ''}
            </button>
          ))}
        </div>
      </header>

      {/* Primary Live Service Announcements Spotlight (Always Primary Above Workspace) */}
      <section
        aria-label="Avisos principales del servicio"
        className="max-w-[1480px] w-full mx-auto px-3 sm:px-5 pt-3 sm:pt-4 space-y-2"
      >
        <div
          className={`rounded-xl border p-3 sm:p-4 ${
            activeAnnouncements.length > 0
              ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-700'
              : 'bg-white dark:bg-zinc-950 border-slate-200 dark:border-zinc-700'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              {activeAnnouncements.length > 0 ? (
                <Bell className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Avisos en Vivo del Servicio
              </h2>
              <span className="text-xs text-slate-600 dark:text-zinc-300 basis-full sm:basis-auto">
                {activeAnnouncements.length > 0
                  ? `${activeAnnouncements.length} aviso${activeAnnouncements.length === 1 ? '' : 's'} vigente${activeAnnouncements.length === 1 ? '' : 's'} en circulación`
                  : 'Las 22 rutas y 2 terminales operan con normalidad y servicio gratuito ($0)'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  isReadingSpotlightAlerts
                    ? handleStopSpeaking()
                    : handleSpeak(
                        buildAnnouncementsSpeechText(activeAnnouncements),
                        'spotlight-alerts'
                      )
                }
                aria-label={
                  isReadingSpotlightAlerts
                    ? 'Detener lectura de avisos del servicio'
                    : 'Escuchar avisos del servicio'
                }
                className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              >
                {isReadingSpotlightAlerts ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {isReadingSpotlightAlerts ? 'Detener' : 'Escuchar avisos'}
              </button>
              <button
                type="button"
                onClick={handleOpenAlertsTab}
                className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer whitespace-nowrap"
              >
                {activeAnnouncements.length > 0 ? 'Ver todos los avisos' : 'Historial de avisos'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('suggestions')}
                className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Sugerir cambio
              </button>
            </div>
          </div>

          {activeAnnouncements.length > 0 && (
            <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {activeAnnouncements.slice(0, 3).map((a) => (
                <div
                  key={a.id}
                  className="bg-white dark:bg-zinc-950 border border-amber-200/90 dark:border-amber-700 rounded-lg p-2.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      {a.severity === 'critico' ? (
                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div className="font-bold text-slate-900 dark:text-white leading-snug">
                        {a.title}
                      </div>
                    </div>
                    {a.waitMinutes > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 font-mono-num text-[10px] font-bold shrink-0 whitespace-nowrap">
                        ~{a.waitMinutes} min
                      </span>
                    )}
                  </div>
                  <p className="text-slate-700 dark:text-zinc-200 leading-snug line-clamp-2">{a.message}</p>
                  <div className="flex flex-wrap items-center gap-1">
                    {a.colonia && (
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400 mr-1">
                        {a.colonia} ·
                      </span>
                    )}
                    {a.affectedRoutes.map((code) => {
                      const meta = ROUTE_BY_CODE[code];
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => handleSelectRouteFromOtherTab(code)}
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white cursor-pointer"
                          style={{ backgroundColor: meta?.color ?? '#0F172A' }}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dedicated Accessible Voice Control Strip when Voice Mode is active or audio is playing */}
        {(voiceMode || speakingId !== null) && (
          <div
            role="region"
            aria-label="Controles de audio para personas sin lectura"
            className="rounded-xl border border-slate-900 dark:border-white bg-white dark:bg-zinc-950 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>
                {speakingId
                  ? 'Reproduciendo indicaciones por voz...'
                  : 'Modo Voz activo: toca cualquier botón "Escuchar" o calcula un viaje para oírlo paso a paso.'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {activePlan && (
                <button
                  type="button"
                  onClick={() =>
                    handleSpeak(
                      buildTripSpeechText(activePlan, PLATABUS_NETWORK.stops, liveCorridas),
                      'trip-plan'
                    )
                  }
                  className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-white text-white dark:text-black font-semibold cursor-pointer"
                >
                  Escuchar viaje actual
                </button>
              )}
              {speakingId && (
                <button
                  type="button"
                  onClick={handleStopSpeaking}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-zinc-600 bg-slate-100 dark:bg-zinc-900 text-slate-900 dark:text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  Detener audio
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-[1480px] w-full mx-auto p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-4 items-start">
        {/* Left Workspace Column */}
        <section className="space-y-3 order-2 lg:order-1">
          {plannerNotice && activeTab === 'planner' && (
            <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-xl px-3.5 py-2.5 text-xs">
              {plannerNotice}
            </div>
          )}

          {activeTab === 'planner' && (
            <TripPlannerPanel
              originStopIdx={originStopIdx}
              destStopIdx={destStopIdx}
              preference={preference}
              activePlan={activePlan}
              resolvingWalkStreets={resolvingWalkStreets}
              liveCorridas={liveCorridas}
              activeAnnouncements={activeAnnouncements}
              favoriteStopCodes={favoriteStopCodes}
              recentTrips={recentTrips}
              gpsBusy={gpsBusy}
              gpsMessage={gpsMessage}
              userLocation={userLocation}
              onSelectOrigin={(idx) => {
                setOriginStopIdx(idx);
                setPlannerNotice(null);
              }}
              onSelectDest={(idx) => {
                setDestStopIdx(idx);
                setPlannerNotice(null);
              }}
              onSwapOriginDest={handleSwapOriginDest}
              onChangePreference={(pref) => {
                setPreference(pref);
                if (originStopIdx !== null && destStopIdx !== null && activePlan) {
                  handleCalculateTrip(originStopIdx, destStopIdx, pref);
                }
              }}
              onCalculateTrip={() => handleCalculateTrip()}
              onStartPick={(t) => setPickTarget(t)}
              onRequestGps={handleRequestGps}
              onFocusStop={(idx) => {
                const st = PLATABUS_NETWORK.stops[idx];
                if (st) focusMapOn(st.ll, st.name, 15, false);
              }}
              onToggleFavoriteStop={handleToggleFavoriteStop}
              onReplaySavedTrip={handleReplaySavedTrip}
              onSpeakText={handleSpeak}
              onStopSpeaking={handleStopSpeaking}
              speakingId={speakingId}
            />
          )}

          {activeTab === 'colonias' && (
            <ColoniasPanel
              liveCorridas={liveCorridas}
              onSelectRoute={(code) => handleSelectRouteFromOtherTab(code)}
              onFocusZone={(ll, label) => focusMapOn(ll, label, 15, true)}
              onSetOriginFromColonia={(idx) => {
                setOriginStopIdx(idx);
                setActiveTab('planner');
                if (destStopIdx !== null && destStopIdx !== idx) {
                  handleCalculateTrip(idx, destStopIdx);
                }
              }}
              onSetDestFromColonia={(idx) => {
                setDestStopIdx(idx);
                setActiveTab('planner');
                if (originStopIdx !== null && originStopIdx !== idx) {
                  handleCalculateTrip(originStopIdx, idx);
                }
              }}
              onSpeakText={handleSpeak}
              onStopSpeaking={handleStopSpeaking}
              speakingId={speakingId}
            />
          )}

          {activeTab === 'routes' && (
            <RoutesAndAlertsPanel
              liveCorridas={liveCorridas}
              announcements={announcements}
              selectedRouteCode={selectedRouteCode}
              selectedVariant={selectedVariant}
              initialSection={routesPanelSection}
              onSelectRoute={(code) => {
                setActivePlan(null);
                setFocusTarget(null);
                setSelectedRouteCode(code);
              }}
              onSelectVariant={setSelectedVariant}
              onFocusStop={(idx) => {
                const st = PLATABUS_NETWORK.stops[idx];
                if (st) focusMapOn(st.ll, st.name, 15, false);
              }}
              onSpeakText={handleSpeak}
              onStopSpeaking={handleStopSpeaking}
              speakingId={speakingId}
            />
          )}

          {activeTab === 'suggestions' && <SuggestionBoxPanel />}

          {activeTab === 'tutorial' && (
            <TutorialPanel
              onGoToPlanner={() => setActiveTab('planner')}
              onGoToColonias={() => setActiveTab('colonias')}
              onSpeakText={handleSpeak}
              onStopSpeaking={handleStopSpeaking}
              speakingId={speakingId}
            />
          )}

          {activeTab === 'admin' && (
            <Suspense
              fallback={
                <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-6 text-center text-xs text-slate-600 dark:text-zinc-300">
                  Cargando módulo privado...
                </div>
              }
            >
              <AdminPanel
                user={user}
                isAdmin={isAdmin}
                liveCorridas={liveCorridas}
                announcements={announcements}
                suggestions={suggestions}
                onSignInGoogle={handleSignInGoogle}
                onSignOut={handleSignOut}
                onBackToPublic={handleExitAdminToPublic}
              />
            </Suspense>
          )}
        </section>

        {/* Right Map & Layer Control Column */}
        <section
          id="transit-map-section"
          className="space-y-3 order-1 lg:order-2 lg:sticky lg:top-[72px]"
        >
          {/* 2-System Layer Filter Bar */}
          <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleCategory('alimentadora')}
                aria-pressed={visibleCategories.alimentadora}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                  visibleCategories.alimentadora
                    ? 'bg-[#DB2777] text-white border-[#DB2777]'
                    : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-300 dark:border-zinc-600'
                }`}
              >
                Alimentadoras y Aux. ({categoryCounts.alimentadora})
              </button>

              <button
                type="button"
                onClick={() => toggleCategory('troncal')}
                aria-pressed={visibleCategories.troncal}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                  visibleCategories.troncal
                    ? 'bg-[#16A34A] text-white border-[#16A34A]'
                    : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-300 dark:border-zinc-600'
                }`}
              >
                Troncales ({categoryCounts.troncal})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-zinc-200">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showExistingStops}
                  onChange={(e) => setShowExistingStops(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600"
                />
                Paradas oficiales
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showProposedStops}
                  onChange={(e) => setShowProposedStops(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600"
                />
                Paradas alimentadoras (rosa)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={accessibleOnly}
                  onChange={(e) => setAccessibleOnly(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600"
                />
                Accesibles
              </label>
              {(selectedRouteCode || activePlan || focusTarget) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRouteCode(null);
                    setActivePlan(null);
                    setFocusTarget(null);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Compass className="w-3 h-3" />
                  Ver toda la red
                </button>
              )}
            </div>
          </div>

          <TransitMap
            visibleCategories={visibleCategories}
            showExistingStops={showExistingStops}
            showProposedStops={showProposedStops}
            accessibleOnly={accessibleOnly}
            selectedRouteCode={selectedRouteCode}
            selectedVariant={selectedVariant}
            originStopIdx={originStopIdx}
            destStopIdx={destStopIdx}
            activePlan={activePlan}
            pickTarget={pickTarget}
            userLocation={userLocation}
            focusTarget={focusTarget}
            themeMode={themeMode}
            onSelectOrigin={(idx) => setOriginStopIdx(idx)}
            onSelectDest={(idx) => setDestStopIdx(idx)}
            onMapPickLocation={handleMapPickLocation}
            onCancelPick={() => setPickTarget(null)}
            onToggleFavoriteStop={handleToggleFavoriteStop}
            favoriteStopCodes={favoriteStopCodes}
          />
        </section>
      </main>
    </div>
  );
}
