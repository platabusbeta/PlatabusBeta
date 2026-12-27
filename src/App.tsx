import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  Accessibility,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  Bell,
  BookOpen,
  Bus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Contrast,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Navigation,
  RotateCcw,
  Route as RouteIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityDrawer } from './components/AccessibilityDrawer';
import { BannerStrip } from './components/BannerStrip';
import { ColoniasPanel } from './components/ColoniasPanel';
import { DynamicHighlightsBar } from './components/DynamicHighlightsBar';
import { GuidedTripModal } from './components/GuidedTripModal';
import { GpsSourceMode, LiveGpsCard } from './components/LiveGpsCard';
import { ReportIncidentModal } from './components/ReportIncidentModal';
import { RoutesAndAlertsPanel } from './components/RoutesAndAlertsPanel';
import { SuggestionBoxPanel } from './components/SuggestionBoxPanel';
import { TransitMap } from './components/TransitMap';
import { TripPlannerPanel } from './components/TripPlannerPanel';
import { TutorialPanel } from './components/TutorialPanel';
import { PLATABUS_NETWORK, ROUTE_BY_CODE, ROUTE_CATALOG } from './data/platabusNetwork';
import {
  ADMIN_EMAIL,
  auth,
  clearDriveAccessToken,
  signInWithGoogleDrive,
} from './firebase/config';
import {
  fetchAnnouncementsSnapshot,
  recordAdminPanelView,
  recordPublicSiteView,
  refreshSiteViewsSnapshot,
  subscribeToAnnouncements,
  subscribeToBanners,
  subscribeToCorridas,
  subscribeToSiteViews,
  subscribeToSuggestions,
} from './firebase/transitService';
import {
  AccessibilitySettings,
  AnnouncementRecord,
  BannerRecord,
  CitizenReportCategory,
  CitizenReportRecord,
  CorridaRecord,
  MapFocusTarget,
  RouteCategory,
  RoutingPreference,
  SavedTrip,
  ScheduleMode,
  SiteViewStats,
  SpeechRateOption,
  SuggestionRecord,
  TripPlan,
  TripSegment,
} from './types/transit';
import {
  SPEECH_RATE_OPTIONS,
  loadAccessibilitySettings,
  parseDirectTripParams,
  saveAccessibilitySettings,
} from './utils/accessibility';
import {
  getPublicUrlWithoutAdmin,
  isAdminEntryUrl,
  isVerifiedAdminUser,
} from './utils/adminAccess';
import {
  createCitizenReport,
  loadCitizenReports,
  saveCitizenReports,
  voteCitizenReport,
} from './utils/citizenReports';
import {
  computeBearingDeg,
  evaluateLiveTripGuidance,
  evaluateNearbyBoarding,
  findNearbyOptionsTowardDest,
  GuidanceWaypoint,
  isGpsTimestampFresh,
  isInsideServiceArea,
  sampleTripGuidanceWaypoints,
  shouldAcceptGpsFix,
  shouldComputeDerivedHeading,
} from './utils/liveGps';
import {
  findNearestStops,
  formatDistance,
  getRouteCategoryCounts,
  getStopsForRoute,
  haversineMeters,
  planTrip,
} from './utils/routing';
import { filterCatalogRoutes, getShortRouteLabel, RouteFilterGroup } from './utils/routeSelection';
import { getCurrentHHMM } from './utils/schedule';
import {
  buildAnnouncementsSpeechText,
  buildRouteSpeechText,
  buildTripSpeechText,
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
} from './utils/speech';
import {
  buildOrthogonalWalkFallback,
  fetchStreetWalkingRoute,
  WalkingRouteResult,
} from './utils/walking';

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

  // Voice / Non-reader Accessibility Mode & Senior Preferences
  const [accessibilitySettings, setAccessibilitySettings] = useState<AccessibilitySettings>(
    () => loadAccessibilitySettings()
  );
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [guidedTripOpen, setGuidedTripOpen] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(VOICE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const speechSupported = useMemo(() => isSpeechSynthesisSupported(), []);
  const voiceModeRef = useRef(voiceMode);
  voiceModeRef.current = voiceMode;
  const accessibilityRef = useRef(accessibilitySettings);
  accessibilityRef.current = accessibilitySettings;
  const lastSpokenRef = useRef<{ text: string; id: string } | null>(null);

  // Map filters (Alimentadoras/Auxiliares Rosa, Troncales Verde, Aeropuerto Negro, TRAN01 Azul & TACO01 Naranja)
  const [visibleCategories, setVisibleCategories] = useState<Record<RouteCategory, boolean>>({
    alimentadora: true,
    troncal: true,
    aeropuerto: true,
    suburbana: true,
  });
  const [visibleSuburbanCodes, setVisibleSuburbanCodes] = useState<Record<string, boolean>>({
    TRAN01: true,
    TACO01: true,
  });
  const [showExistingStops, setShowExistingStops] = useState(true);
  const [showProposedStops, setShowProposedStops] = useState(true);
  const [accessibleOnly, setAccessibleOnly] = useState(false);

  // Selected route & trip state
  const [selectedRouteCode, setSelectedRouteCode] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<number | 'all'>('all');
  const [explorerGroup, setExplorerGroup] = useState<RouteFilterGroup>('alimentadora');
  const [showAllSpotlightAlerts, setShowAllSpotlightAlerts] = useState(false);
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [originStopIdx, setOriginStopIdx] = useState<number | null>(null);
  const [destStopIdx, setDestStopIdx] = useState<number | null>(null);
  const [preference, setPreference] = useState<RoutingPreference>('balanced');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('now');
  const [scheduleTime, setScheduleTime] = useState<string>(() => getCurrentHHMM());
  const [prioritizeAccessible, setPrioritizeAccessible] = useState(false);
  const [activePlan, setActivePlan] = useState<TripPlan | null>(null);
  const [resolvingWalkStreets, setResolvingWalkStreets] = useState(false);
  const [plannerNotice, setPlannerNotice] = useState<string | null>(null);
  const walkRequestSeqRef = useRef(0);
  const tripNotifySeqRef = useRef(0);
  const restoredFromUrlRef = useRef(false);
  const [routeNotification, setRouteNotification] = useState<{
    seq: number;
    originName: string;
    destName: string;
    totalMin: number;
    transfers: number;
  } | null>(null);

  // Location & map picking
  const [pickTarget, setPickTarget] = useState<'origin' | 'dest' | 'location' | 'report' | null>(null);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
    accuracy?: number;
    heading?: number | null;
    isLive?: boolean;
  } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [gpsLiveActive, setGpsLiveActive] = useState(false);
  const [gpsSource, setGpsSource] = useState<GpsSourceMode>('none');
  const [gpsSimPlaying, setGpsSimPlaying] = useState(false);
  const [gpsFollowUser, setGpsFollowUser] = useState(true);
  const [gpsMoving, setGpsMoving] = useState(false);
  const [tripStarted, setTripStarted] = useState(false);
  const [liveWalkRoute, setLiveWalkRoute] = useState<WalkingRouteResult | null>(null);
  const liveWalkAnchorRef = useRef<{ lat: number; lng: number; stopIdx: number } | null>(null);
  const liveWalkReqRef = useRef(0);
  const [gpsVoiceEnabled, setGpsVoiceEnabled] = useState(false);
  const gpsWatchIdRef = useRef<number | null>(null);
  const lastGpsSpeechKeyRef = useRef<string | null>(null);
  const lastRealPosRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const bestAccuracyRef = useRef<number | null>(null);
  const lastAcceptedTimeRef = useRef<number>(0);
  const gpsWatchStartTimeRef = useRef<number>(0);
  const gpsHasFixInSessionRef = useRef<boolean>(false);
  const pendingCoarseFixRef = useRef<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const coarseFallbackTimerRef = useRef<number | null>(null);
  const gpsSourceRef = useRef<GpsSourceMode>('none');
  gpsSourceRef.current = gpsSource;
  const gpsSimPlayingRef = useRef(false);
  gpsSimPlayingRef.current = gpsSimPlaying;
  const simWaypointsRef = useRef<GuidanceWaypoint[]>([]);
  const simStepIdxRef = useRef(0);
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);

  // Citizen incident reports (localStorage repository ready for future DB swap)
  const [citizenReports, setCitizenReports] = useState<CitizenReportRecord[]>(() =>
    loadCitizenReports()
  );
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportCoords, setReportCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [reportToast, setReportToast] = useState<string | null>(null);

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
  const [banners, setBanners] = useState<BannerRecord[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionRecord[]>([]);
  const [siteViewStats, setSiteViewStats] = useState<SiteViewStats | null>(null);
  const [siteViewError, setSiteViewError] = useState<string | null>(null);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);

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
    document.documentElement.setAttribute(
      'data-text-scale',
      accessibilitySettings.textScale
    );
    document.documentElement.setAttribute(
      'data-simple-mode',
      accessibilitySettings.simpleMode ? 'true' : 'false'
    );
    saveAccessibilitySettings(accessibilitySettings);
  }, [accessibilitySettings]);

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
    void recordPublicSiteView(isAdmin);

    const unsubCorridas = subscribeToCorridas(
      (data) => setLiveCorridas(data),
      () => {}
    );
    const unsubAlerts = subscribeToAnnouncements(
      isAdmin,
      (items) => {
        setAnnouncements(items);
        setAnnouncementsError(null);
      },
      (err) => {
        setAnnouncementsError(
          err instanceof Error ? err.message : 'Error al sincronizar avisos'
        );
      }
    );
    const unsubBanners = subscribeToBanners(
      isAdmin,
      (items) => setBanners(items),
      () => {}
    );
    const unsubSuggestions = isAdmin
      ? subscribeToSuggestions(
          (items) => setSuggestions(items),
          () => {}
        )
      : () => {};
    const unsubSiteViews = isAdmin
      ? subscribeToSiteViews(
          (stats) => {
            setSiteViewStats(stats);
            setSiteViewError(null);
          },
          (err) => {
            const msg = err instanceof Error ? err.message : 'Error de sincronización';
            setSiteViewError(msg);
          }
        )
      : () => {};

    return () => {
      unsubCorridas();
      unsubAlerts();
      unsubBanners();
      unsubSuggestions();
      unsubSiteViews();
    };
  }, [authReady, isAdmin]);

  useEffect(() => {
    if (authReady && isAdmin && activeTab === 'admin') {
      void recordAdminPanelView();
    }
  }, [authReady, isAdmin, activeTab]);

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

  useEffect(() => {
    saveCitizenReports(citizenReports);
  }, [citizenReports]);

  useEffect(() => {
    if (!reportToast) return;
    const timer = window.setTimeout(() => setReportToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [reportToast]);

  const activeAnnouncements = useMemo(
    () => announcements.filter((a) => a.active),
    [announcements]
  );

  const activeBanners = useMemo(
    () => banners.filter((b) => b.active),
    [banners]
  );

  const categoryCounts = useMemo(() => getRouteCategoryCounts(), []);

  const handleStopSpeaking = useCallback(() => {
    stopSpeaking();
    setSpeakingId(null);
  }, []);

  const handleSpeak = useCallback(
    (text: string, id: string, overrideRate?: SpeechRateOption) => {
      if (!isSpeechSynthesisSupported()) {
        setVoiceNotice(
          'Tu navegador no admite lectura por voz. Puedes usar la letra grande y la guía paso a paso visual.'
        );
        return;
      }
      setVoiceNotice(null);
      lastSpokenRef.current = { text, id };
      setSpeakingId(id);
      const rate = overrideRate ?? accessibilityRef.current.speechRate;
      speakText(
        text,
        {
          onStart: () => setSpeakingId(id),
          onEnd: () => setSpeakingId((cur) => (cur === id ? null : cur)),
          onError: () => setSpeakingId((cur) => (cur === id ? null : cur)),
        },
        rate
      );
    },
    []
  );

  const handleChangeSpeechRate = useCallback(
    (nextRate: SpeechRateOption) => {
      setAccessibilitySettings((prev) => ({ ...prev, speechRate: nextRate }));
      if (speakingId && lastSpokenRef.current) {
        handleSpeak(lastSpokenRef.current.text, lastSpokenRef.current.id, nextRate);
      }
    },
    [speakingId, handleSpeak]
  );

  const handleToggleVoiceMode = () => {
    if (!speechSupported) {
      setVoiceNotice(
        'Tu navegador no admite lectura por voz. Puedes usar el botón de Accesibilidad para agrandar la letra.'
      );
      return;
    }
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
      setActiveTab('planner');
      setFocusTarget({ coords, label, zoom, nonce: Date.now() });
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          document.getElementById('transit-map-section')?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 80);
      }
    },
    []
  );

  const handleCalculateTrip = (
    overrideOrig?: number,
    overrideDest?: number,
    overridePref?: RoutingPreference,
    overrideAccessible?: boolean
  ) => {
    const o = overrideOrig ?? originStopIdx;
    const d = overrideDest ?? destStopIdx;
    const pref = overridePref ?? preference;
    const useAccessible = overrideAccessible ?? prioritizeAccessible;
    setPlannerNotice(null);

    if (o === null || d === null) {
      setPlannerNotice('Selecciona origen y destino para calcular el recorrido.');
      return;
    }
    if (o === d) {
      setPlannerNotice('El origen y el destino corresponden a la misma parada.');
      return;
    }

    const result = planTrip(o, d, pref, liveCorridas, {
      prioritizeAccessible: useAccessible,
      excludeSuburban: true,
    });
    if (!result) {
      setPlannerNotice(
        'No se encontró una conexión urbana PlataBús entre esas paradas (las rutas suburbanas no se incluyen en el planificador). Intenta con una parada oficial cercana.'
      );
      setActivePlan(null);
      setGuidedTripOpen(false);
      return;
    }

    setSelectedRouteCode(null);
    setFocusTarget(null);
    setGuidedTripOpen(false);
    setActivePlan(result);

    const origStop = PLATABUS_NETWORK.stops[o];
    const destStop = PLATABUS_NETWORK.stops[d];
    const notifySeq = ++tripNotifySeqRef.current;
    setRouteNotification({
      seq: notifySeq,
      originName: origStop.name,
      destName: destStop.name,
      totalMin: result.totalEstimatedMin,
      transfers: result.transfers,
    });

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
      if (voiceModeRef.current || accessibilityRef.current.autoRead) {
        handleSpeak(buildTripSpeechText(result, PLATABUS_NETWORK.stops, liveCorridas), 'trip-plan');
      }
      return;
    }

    const walkSpeedMPerMin = result.walkSpeedMPerMin ?? (pref === 'least_walking' ? 50 : 75);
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
              estimatedWalkMin: Math.max(
                1,
                Math.round(walkGeo.distanceMeters / walkSpeedMPerMin)
              ),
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
        setRouteNotification((prev) =>
          prev && prev.seq === notifySeq
            ? { ...prev, totalMin: enrichedPlan.totalEstimatedMin }
            : prev
        );
        if (voiceModeRef.current || accessibilityRef.current.autoRead) {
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
        const { latitude, longitude, accuracy } = pos.coords;
        const acc = Number.isFinite(accuracy) && accuracy > 0 ? accuracy : undefined;
        if (!isInsideServiceArea(latitude, longitude)) {
          setGpsMessage(
            `El GPS marcó una ubicación fuera de Zacatecas–Guadalupe${acc ? ` (±${Math.round(acc)} m)` : ''}. Activa «Ubicación precisa» o usa "Marcar punto en mapa".`
          );
          return;
        }
        bestAccuracyRef.current = acc ?? null;
        lastAcceptedTimeRef.current = Date.now();
        lastRealPosRef.current = { lat: latitude, lng: longitude, time: Date.now() };
        setUserLocation({
          lat: latitude,
          lng: longitude,
          label: 'Tu ubicación GPS',
          accuracy: acc,
        });
        if (acc !== undefined && acc > 80) {
          setGpsMessage(
            `Señal aproximada (±${Math.round(acc)} m). Activa «Ubicación precisa» en tu teléfono o usa "Marcar punto en mapa".`
          );
        } else {
          setGpsMessage('Ubicación detectada. Elige una de las paradas más cercanas.');
        }
      },
      () => {
        setGpsBusy(false);
        setGpsMessage(
          'No se pudo obtener el GPS. Puedes usar "Marcar punto en mapa" para elegir tu ubicación.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const stopGpsWatch = useCallback(() => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    if (coarseFallbackTimerRef.current !== null) {
      window.clearTimeout(coarseFallbackTimerRef.current);
      coarseFallbackTimerRef.current = null;
    }
    pendingCoarseFixRef.current = null;
    bestAccuracyRef.current = null;
    lastAcceptedTimeRef.current = 0;
    gpsWatchStartTimeRef.current = 0;
    gpsHasFixInSessionRef.current = false;
    lastRealPosRef.current = null;
    setGpsBusy(false);
    setGpsSimPlaying(false);
    setGpsLiveActive(false);
    setTripStarted(false);
    setLiveWalkRoute(null);
    liveWalkAnchorRef.current = null;
    setGpsSource('none');
    lastGpsSpeechKeyRef.current = null;
    setUserLocation((prev) => (prev ? { ...prev, isLive: false } : null));
  }, []);

  useEffect(() => {
    return () => {
      if (coarseFallbackTimerRef.current !== null) {
        window.clearTimeout(coarseFallbackTimerRef.current);
        coarseFallbackTimerRef.current = null;
      }
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    };
  }, []);

  const startRealGpsWatch = useCallback((silentFallback: boolean) => {
    if (!navigator.geolocation || gpsWatchIdRef.current !== null) return;
    if (!silentFallback) setGpsBusy(true);
    gpsWatchStartTimeRef.current = Date.now();
    gpsHasFixInSessionRef.current = false;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, heading } = pos.coords;
        if (gpsSimPlayingRef.current) return;

        const now = Date.now();
        const warmupElapsedMs = now - (gpsWatchStartTimeRef.current || now);
        const incomingAccuracy = Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 0;

        // 1) Ignore stale cached fixes from mobile OS during initial satellite warm-up
        if (!isGpsTimestampFresh(pos.timestamp, now, 30000) && warmupElapsedMs < 10000) {
          setGpsMessage('Actualizando tu ubicación GPS... espera un momento.');
          return;
        }

        // 2) Reject out-of-area fixes (VPN, ISP, coarse cell tower outside Zacatecas–Guadalupe)
        //    so the app never clamps to a fake edge street or claims you are near a wrong stop.
        if (!isInsideServiceArea(latitude, longitude)) {
          setGpsBusy(false);
          setGpsMoving(false);
          setGpsMessage(
            `El GPS de tu teléfono marcó una ubicación fuera de Zacatecas–Guadalupe${incomingAccuracy > 0 ? ` (±${Math.round(incomingAccuracy)} m)` : ''}. Activa «Ubicación precisa» en Ajustes o toca tu calle en el mapa.`
          );
          return;
        }

        // 3) Hold back ultra-coarse cell-tower fixes (>350 m) during the 12s GPS warm-up
        //    so the blue dot doesn't jump to another street before satellites lock.
        if (
          !gpsHasFixInSessionRef.current &&
          incomingAccuracy > 350 &&
          warmupElapsedMs < 12000
        ) {
          const prevCoarse = pendingCoarseFixRef.current;
          if (!prevCoarse || incomingAccuracy < prevCoarse.accuracy) {
            pendingCoarseFixRef.current = {
              lat: latitude,
              lng: longitude,
              accuracy: incomingAccuracy,
            };
          }
          setGpsBusy(true);
          setGpsMessage(
            `Afinando señal GPS satelital (±${Math.round(incomingAccuracy)} m)... sal a cielo abierto o toca Ajustar punto.`
          );
          if (coarseFallbackTimerRef.current === null) {
            coarseFallbackTimerRef.current = window.setTimeout(() => {
              coarseFallbackTimerRef.current = null;
              if (gpsHasFixInSessionRef.current || gpsWatchIdRef.current === null) return;
              const bestCoarse = pendingCoarseFixRef.current;
              pendingCoarseFixRef.current = null;
              if (!bestCoarse) return;
              setGpsBusy(false);
              gpsHasFixInSessionRef.current = true;
              bestAccuracyRef.current = bestCoarse.accuracy;
              lastAcceptedTimeRef.current = Date.now();
              lastRealPosRef.current = {
                lat: bestCoarse.lat,
                lng: bestCoarse.lng,
                time: Date.now(),
              };
              setGpsSource('real');
              setUserLocation({
                lat: bestCoarse.lat,
                lng: bestCoarse.lng,
                label: 'Ubicación aproximada',
                accuracy: bestCoarse.accuracy,
                heading: null,
                isLive: true,
              });
              setGpsMessage(
                `Tu teléfono solo reportó ubicación aproximada (±${Math.round(bestCoarse.accuracy)} m). Activa «Ubicación precisa» o toca Ajustar punto.`
              );
            }, Math.max(1500, 12000 - warmupElapsedMs));
          }
          return;
        }

        if (coarseFallbackTimerRef.current !== null) {
          window.clearTimeout(coarseFallbackTimerRef.current);
          coarseFallbackTimerRef.current = null;
        }
        pendingCoarseFixRef.current = null;
        setGpsBusy(false);

        // 4) Filter out sudden coarse cell-tower/Wi-Fi jumps that degrade an accurate GPS lock
        const prev = lastRealPosRef.current;
        const moved = prev
          ? haversineMeters([prev.lat, prev.lng], [latitude, longitude])
          : 0;
        const elapsedSinceAcceptedMs =
          lastAcceptedTimeRef.current > 0 ? now - lastAcceptedTimeRef.current : 0;
        const filter = shouldAcceptGpsFix({
          incomingAccuracy,
          bestAccuracy: bestAccuracyRef.current,
          elapsedSinceAcceptedMs,
          movedMeters: moved,
        });
        if (!filter.accept) {
          return;
        }
        bestAccuracyRef.current = filter.nextBestAccuracy;
        lastAcceptedTimeRef.current = now;
        gpsHasFixInSessionRef.current = true;

        // 5) Only derive compass bearing & movement status when accuracy is tight enough
        //    that stationary jitter cannot rotate the arrow toward another street.
        const reliableHeading =
          heading !== null &&
          Number.isFinite(heading) &&
          (incomingAccuracy === 0 || incomingAccuracy <= 65);
        let derivedHeading: number | null = reliableHeading ? heading : null;
        if (prev) {
          const elapsedSec = (now - prev.time) / 1000;
          const realMove = shouldComputeDerivedHeading(moved, incomingAccuracy);
          if (derivedHeading === null && realMove) {
            derivedHeading = computeBearingDeg([prev.lat, prev.lng], [latitude, longitude]);
          }
          if (realMove && elapsedSec <= 30) {
            setGpsMoving(true);
            lastRealPosRef.current = { lat: latitude, lng: longitude, time: now };
          } else if (elapsedSec > 20) {
            setGpsMoving(false);
            lastRealPosRef.current = { lat: latitude, lng: longitude, time: now };
          }
        } else {
          lastRealPosRef.current = { lat: latitude, lng: longitude, time: now };
        }

        setGpsSource('real');
        setUserLocation({
          lat: latitude,
          lng: longitude,
          label: 'Tu ubicación en vivo',
          accuracy: incomingAccuracy > 0 ? incomingAccuracy : undefined,
          heading: derivedHeading,
          isLive: true,
        });
        if (incomingAccuracy > 250) {
          setGpsMessage(
            `Ubicación aproximada (±${Math.round(incomingAccuracy)} m). Activa «Ubicación precisa» en tu teléfono o toca Ajustar punto.`
          );
        } else if (incomingAccuracy > 80) {
          setGpsMessage(
            `Señal GPS aproximada (±${Math.round(incomingAccuracy)} m). Acércate a exterior o toca Ajustar punto.`
          );
        } else {
          setGpsMessage(null);
        }
      },
      (err) => {
        setGpsBusy(false);
        if (gpsWatchIdRef.current !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
          gpsWatchIdRef.current = null;
        }
        if (silentFallback) return;
        if (err.code === err.PERMISSION_DENIED) {
          setGpsMessage(
            'Tu navegador bloqueó el GPS. Activa el permiso con «Ubicación precisa» o toca "Marcar punto en mapa".'
          );
        } else {
          setGpsMessage(
            'Buscando señal GPS... puedes tocar "Marcar punto en mapa" para fijar dónde estás.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
    gpsWatchIdRef.current = watchId;
  }, []);

  const handleToggleLiveGps = useCallback(() => {
    if (gpsLiveActive) {
      stopGpsWatch();
      setGpsMoving(false);
      lastRealPosRef.current = null;
      setGpsMessage(null);
      return;
    }

    setGpsLiveActive(true);
    setGpsFollowUser(true);
    bestAccuracyRef.current = null;
    lastAcceptedTimeRef.current = 0;
    lastRealPosRef.current = null;
    lastGpsSpeechKeyRef.current = null;

    window.setTimeout(() => {
      document
        .getElementById('transit-map-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    if (!navigator.geolocation) {
      if (!userLocation) {
        setGpsSource('manual');
        setGpsMessage(
          'Tu navegador no admite GPS automático. Toca "Marcar punto en mapa" para señalar dónde estás.'
        );
      }
      return;
    }

    // Clear stale simulated preview so real GPS never shows a fake street/address
    const keepCurrentLoc =
      !!userLocation && (gpsSourceRef.current === 'real' || gpsSourceRef.current === 'manual');
    if (!keepCurrentLoc) {
      setUserLocation(null);
      setGpsSource('none');
      setGpsMessage('Buscando señal GPS precisa... espera unos segundos.');
    } else {
      setGpsMessage(null);
    }
    startRealGpsWatch(keepCurrentLoc);
  }, [gpsLiveActive, userLocation, stopGpsWatch, startRealGpsWatch]);

  const handleEndTrip = useCallback(() => {
    stopGpsWatch();
    handleStopSpeaking();
    setGpsMoving(false);
    setGpsMessage(null);
    setActivePlan(null);
    setGuidedTripOpen(false);
    setPickTarget(null);
    lastRealPosRef.current = null;
    simStepIdxRef.current = 0;
    simWaypointsRef.current = [];
  }, [stopGpsWatch, handleStopSpeaking]);

  const handleStartTripNavigation = useCallback(() => {
    if (!activePlan) return;
    setGpsLiveActive(true);
    setTripStarted(true);
    setGpsFollowUser(true);
    setGpsSimPlaying(false);
    bestAccuracyRef.current = null;
    lastAcceptedTimeRef.current = 0;
    lastRealPosRef.current = null;
    lastGpsSpeechKeyRef.current = null;

    // Keep only real or manually pinned location; discard simulated preview coordinates
    const hasTrustedLoc =
      !!userLocation && (gpsSourceRef.current === 'real' || gpsSourceRef.current === 'manual');
    if (hasTrustedLoc) {
      setUserLocation((prev) => (prev ? { ...prev, isLive: true } : prev));
      setGpsMessage(null);
      startRealGpsWatch(true);
    } else if (navigator.geolocation) {
      setUserLocation(null);
      setGpsSource('none');
      setGpsMessage(
        'Obteniendo tu ubicación GPS real para iniciar el recorrido desde donde estás...'
      );
      startRealGpsWatch(false);
    } else {
      const origStop = PLATABUS_NETWORK.stops[activePlan.originStopIdx];
      setGpsSource('preview');
      setUserLocation({
        lat: origStop.ll[0],
        lng: origStop.ll[1],
        label: `Inicio: ${origStop.name}`,
        isLive: true,
      });
    }

    window.setTimeout(() => {
      document
        .getElementById('transit-map-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, [activePlan, userLocation, startRealGpsWatch]);

  const handleToggleGpsSim = useCallback(() => {
    if (!activePlan) return;
    if (gpsSimPlaying) {
      setGpsSimPlaying(false);
      return;
    }

    const walkStartPath =
      gpsSourceRef.current !== 'preview' && liveWalkRoute && liveWalkRoute.path.length >= 2
        ? liveWalkRoute.path
        : null;
    const waypoints = sampleTripGuidanceWaypoints(activePlan, 260, walkStartPath);
    if (waypoints.length === 0) return;
    simWaypointsRef.current = waypoints;

    // Restart from beginning if at destination or not yet previewing
    const destStop = PLATABUS_NETWORK.stops[activePlan.destStopIdx];
    const atEnd =
      userLocation &&
      Math.hypot(
        userLocation.lat - destStop.ll[0],
        userLocation.lng - destStop.ll[1]
      ) < 0.0008;

    if (atEnd || simStepIdxRef.current >= waypoints.length - 1) {
      simStepIdxRef.current = 0;
      lastGpsSpeechKeyRef.current = null;
    } else if (gpsSourceRef.current === 'real') {
      simStepIdxRef.current = 0;
    }

    const first = waypoints[simStepIdxRef.current];
    setGpsLiveActive(true);
    setGpsSource('preview');
    setUserLocation({
      lat: first.lat,
      lng: first.lng,
      heading: first.heading,
      label: 'Recorrido simulado',
      isLive: true,
    });
    setGpsSimPlaying(true);
  }, [activePlan, gpsSimPlaying, userLocation, liveWalkRoute]);

  useEffect(() => {
    if (!gpsSimPlaying || !activePlan) return;
    const timer = window.setInterval(() => {
      const wps = simWaypointsRef.current;
      const nextIdx = simStepIdxRef.current + 1;
      if (nextIdx >= wps.length) {
        setGpsSimPlaying(false);
        return;
      }
      simStepIdxRef.current = nextIdx;
      const pt = wps[nextIdx];
      setUserLocation({
        lat: pt.lat,
        lng: pt.lng,
        heading: pt.heading,
        label: 'Recorrido simulado',
        isLive: true,
      });
    }, 420);
    return () => window.clearInterval(timer);
  }, [gpsSimPlaying, activePlan]);

  // Reset simulation waypoints whenever the trip plan changes
  useEffect(() => {
    simStepIdxRef.current = 0;
    simWaypointsRef.current = [];
    setGpsSimPlaying(false);
  }, [activePlan?.originStopIdx, activePlan?.destStopIdx]);

  const liveGuidance = useMemo(() => {
    if (!gpsLiveActive || !userLocation || !activePlan) return null;
    return evaluateLiveTripGuidance(
      activePlan,
      userLocation.lat,
      userLocation.lng,
      liveCorridas
    );
  }, [gpsLiveActive, userLocation, activePlan, liveCorridas]);

  const nearbyLiveStops = useMemo(() => {
    if (!gpsLiveActive || !userLocation || activePlan) return [];
    return evaluateNearbyBoarding(
      userLocation.lat,
      userLocation.lng,
      liveCorridas,
      3
    );
  }, [gpsLiveActive, userLocation, activePlan, liveCorridas]);

  const towardDestOptions = useMemo(() => {
    if (!gpsLiveActive || !userLocation || destStopIdx === null) return [];
    return findNearbyOptionsTowardDest(
      userLocation.lat,
      userLocation.lng,
      destStopIdx,
      liveCorridas,
      3
    );
  }, [gpsLiveActive, userLocation, destStopIdx, liveCorridas]);

  const liveWalkTargetStopIdx = useMemo<number | null>(() => {
    if (!gpsLiveActive || !userLocation || !activePlan) return null;
    if (
      liveGuidance &&
      (liveGuidance.stage === 'walk_to_stop' ||
        liveGuidance.stage === 'walk_transfer' ||
        liveGuidance.stage === 'walk_to_dest')
    ) {
      return liveGuidance.targetStopIdx;
    }
    const orig = PLATABUS_NETWORK.stops[activePlan.originStopIdx];
    if (orig && haversineMeters([userLocation.lat, userLocation.lng], orig.ll) > 25) {
      return activePlan.originStopIdx;
    }
    return null;
  }, [gpsLiveActive, userLocation, activePlan, liveGuidance]);

  useEffect(() => {
    if (!gpsLiveActive || !userLocation || liveWalkTargetStopIdx === null) {
      setLiveWalkRoute(null);
      liveWalkAnchorRef.current = null;
      return;
    }
    const targetStop = PLATABUS_NETWORK.stops[liveWalkTargetStopIdx];
    if (!targetStop) return;

    const anchor = liveWalkAnchorRef.current;
    const distFromAnchor = anchor
      ? haversineMeters([anchor.lat, anchor.lng], [userLocation.lat, userLocation.lng])
      : Infinity;
    if (anchor && anchor.stopIdx === liveWalkTargetStopIdx && distFromAnchor < 20) {
      return;
    }

    const fromPt: [number, number] = [userLocation.lat, userLocation.lng];
    liveWalkAnchorRef.current = {
      lat: userLocation.lat,
      lng: userLocation.lng,
      stopIdx: liveWalkTargetStopIdx,
    };

    // Immediately show street-aligned orthogonal fallback while OSRM responds (never diagonal!)
    setLiveWalkRoute(buildOrthogonalWalkFallback(fromPt, targetStop.ll, targetStop.name));

    const reqId = ++liveWalkReqRef.current;
    void fetchStreetWalkingRoute(fromPt, targetStop.ll, targetStop.name).then((res) => {
      if (liveWalkReqRef.current === reqId) {
        setLiveWalkRoute(res);
      }
    });
  }, [gpsLiveActive, userLocation?.lat, userLocation?.lng, liveWalkTargetStopIdx]);

  // Reset tripStarted when active plan changes to a different destination
  useEffect(() => {
    if (!activePlan) setTripStarted(false);
  }, [activePlan]);

  const handleSwitchToNearbyOption = (stopIdx: number) => {
    setOriginStopIdx(stopIdx);
    setPlannerNotice(null);
    lastGpsSpeechKeyRef.current = null;
    if (destStopIdx !== null && destStopIdx !== stopIdx) {
      handleCalculateTrip(stopIdx, destStopIdx);
    }
  };

  useEffect(() => {
    if (!gpsLiveActive || !gpsVoiceEnabled || !liveGuidance) return;
    const autoStages = new Set([
      'board_now',
      'approaching_alight',
      'alight_now',
      'arrived',
      'off_route',
    ]);
    if (!autoStages.has(liveGuidance.stage)) return;
    if (lastGpsSpeechKeyRef.current === liveGuidance.speechKey) return;
    lastGpsSpeechKeyRef.current = liveGuidance.speechKey;
    handleSpeak(liveGuidance.speechText, 'live-gps');
  }, [gpsLiveActive, gpsVoiceEnabled, liveGuidance, handleSpeak]);

  const handleRecalculateFromGps = () => {
    if (!userLocation || destStopIdx === null) return;
    const nearest = findNearestStops(userLocation.lat, userLocation.lng, 1)[0];
    if (!nearest) {
      setGpsMessage('No se encontró una parada cercana para recalcular.');
      return;
    }
    if (nearest.stopIdx === destStopIdx) {
      setGpsMessage('Ya estás muy cerca de tu parada de destino.');
      return;
    }
    setOriginStopIdx(nearest.stopIdx);
    setPlannerNotice(null);
    lastGpsSpeechKeyRef.current = null;
    handleCalculateTrip(nearest.stopIdx, destStopIdx);
  };

  const handleSpeakLiveGps = () => {
    if (liveGuidance) {
      const isWalking =
        liveGuidance.stage === 'walk_to_stop' ||
        liveGuidance.stage === 'walk_transfer' ||
        liveGuidance.stage === 'walk_to_dest';
      if (isWalking && liveWalkRoute && liveWalkRoute.steps.length > 0) {
        const first = liveWalkRoute.steps[0];
        const second = liveWalkRoute.steps[1];
        const spoken = second
          ? `${first.instruction}, ${formatDistance(first.distanceMeters)}. Luego ${second.instruction}.`
          : `${first.instruction}, ${formatDistance(first.distanceMeters)}.`;
        handleSpeak(spoken, 'live-gps');
        return;
      }
      handleSpeak(liveGuidance.speechText, 'live-gps');
    } else if (nearbyLiveStops[0]) {
      const top = nearbyLiveStops[0];
      const codes = top.routes.slice(0, 4).map((r) => r.code).join(', ');
      handleSpeak(
        `La parada más cercana es ${top.stopName}, a ${formatDistance(top.distanceMeters)}. Aquí pasan: ${codes}.`,
        'live-gps'
      );
    }
  };

  const handleSelectOriginSmart = (idx: number | null) => {
    setOriginStopIdx(idx);
    setPlannerNotice(null);
    if (idx !== null && destStopIdx !== null && idx !== destStopIdx && gpsLiveActive) {
      handleCalculateTrip(idx, destStopIdx);
    }
  };

  const handleSelectDestSmart = (idx: number | null) => {
    setDestStopIdx(idx);
    setPlannerNotice(null);
    if (idx === null) return;

    let effectiveOrigin = originStopIdx;
    if (effectiveOrigin === null && userLocation) {
      const nearest = findNearestStops(userLocation.lat, userLocation.lng, 1)[0];
      if (nearest && nearest.stopIdx !== idx) {
        effectiveOrigin = nearest.stopIdx;
        setOriginStopIdx(nearest.stopIdx);
      }
    }

    if (effectiveOrigin !== null && effectiveOrigin !== idx) {
      setActivePlan(null);
      setGpsSimPlaying(false);
      simStepIdxRef.current = 0;
      lastGpsSpeechKeyRef.current = null;
      handleCalculateTrip(effectiveOrigin, idx);
      if (gpsLiveActive && gpsSourceRef.current === 'none') {
        setGpsSource('preview');
      }
    }
  };

  const handleMapPickLocation = (lat: number, lng: number) => {
    setPickTarget(null);
    setGpsSimPlaying(false);
    bestAccuracyRef.current = null;
    lastAcceptedTimeRef.current = 0;
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    setUserLocation({ lat, lng, label: 'Tu punto fijado', isLive: true });
    setGpsSource('manual');
    setGpsLiveActive(true);
    setGpsFollowUser(true);
    liveWalkAnchorRef.current = null;
    const nearest = findNearestStops(lat, lng, 1)[0];
    if (destStopIdx !== null && activePlan && nearest && nearest.stopIdx !== destStopIdx) {
      setOriginStopIdx(nearest.stopIdx);
      setGpsMessage(null);
      handleCalculateTrip(nearest.stopIdx, destStopIdx);
      return;
    }
    setActivePlan(null);
    if (nearest) {
      setOriginStopIdx(nearest.stopIdx);
      setGpsMessage(
        `Salida fijada cerca de ${nearest.stop.name}. Ahora elige tu destino para activar la guía.`
      );
    } else {
      setGpsMessage('Punto marcado en el mapa. Elige tu destino para activar la guía.');
    }
  };

  const handleOpenReportModal = useCallback(
    (coords?: { lat: number; lng: number }) => {
      setReportCoords(
        coords ??
          (userLocation
            ? { lat: userLocation.lat, lng: userLocation.lng }
            : { lat: 22.768, lng: -102.573 })
      );
      setReportModalOpen(true);
    },
    [userLocation]
  );

  const handleMapPickReportLocation = useCallback((lat: number, lng: number) => {
    setPickTarget(null);
    setReportCoords({ lat, lng });
    setReportModalOpen(true);
  }, []);

  const handleSubmitCitizenReport = useCallback(
    (payload: {
      category: CitizenReportCategory;
      routeCode: string | null;
      note: string;
      lat: number;
      lng: number;
    }) => {
      const created = createCitizenReport(payload);
      setCitizenReports((prev) => [created, ...prev].slice(0, 50));
      setReportToast('Reporte publicado en el mapa');
      setFocusTarget({
        coords: [created.lat, created.lng],
        label: 'Tu reporte ciudadano',
        zoom: 16,
        nonce: Date.now(),
      });
    },
    []
  );

  const handleVoteReport = useCallback(
    (reportId: string, vote: 'active' | 'resolved') => {
      setCitizenReports((prev) => voteCitizenReport(prev, reportId, vote));
    },
    []
  );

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
    await signInWithGoogleDrive();
  };

  const handleSignOut = async () => {
    clearDriveAccessToken();
    await signOut(auth);
    handleExitAdminToPublic();
  };

  const toggleCategory = (cat: RouteCategory) => {
    setSelectedRouteCode(null);
    setVisibleCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleQuickPreviewRoute = useCallback(
    (code: string) => {
      setActivePlan(null);
      setFocusTarget(null);
      setSelectedVariant('all');
      if (selectedRouteCode === code) {
        setSelectedRouteCode(null);
        return;
      }
      setSelectedRouteCode(code);
      if (voiceModeRef.current || accessibilityRef.current.autoRead) {
        const meta = ROUTE_BY_CODE[code];
        if (meta) {
          handleSpeak(buildRouteSpeechText(meta, liveCorridas[code]), `map-route-${code}`);
        }
      }
    },
    [selectedRouteCode, liveCorridas, handleSpeak]
  );

  const explorerRoutes = useMemo(
    () => filterCatalogRoutes(ROUTE_CATALOG, '', explorerGroup),
    [explorerGroup]
  );

  const previewRouteMeta = selectedRouteCode ? ROUTE_BY_CODE[selectedRouteCode] : null;
  const previewRouteTracesCount = useMemo(() => {
    if (!selectedRouteCode) return 0;
    return PLATABUS_NETWORK.traces.filter((t) => t.code === selectedRouteCode).length;
  }, [selectedRouteCode]);
  const previewRouteStopsCount = useMemo(() => {
    if (!selectedRouteCode) return 0;
    return getStopsForRoute(
      selectedRouteCode,
      selectedVariant === 'all' ? undefined : selectedVariant
    ).length;
  }, [selectedRouteCode, selectedVariant]);

  const isReadingSpotlightAlerts = speakingId === 'spotlight-alerts';
  const hasCriticalAlert = activeAnnouncements.some((a) => a.severity === 'critico');

  const scrollToTripResult = useCallback(() => {
    const el = document.getElementById('trip-result-card');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const scrollToTransitMap = useCallback(() => {
    const el = document.getElementById('transit-map-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  // Automatically scroll down to the calculated route card once per new search & auto-dismiss toast
  useEffect(() => {
    if (!routeNotification) return;
    const scrollTimer = window.setTimeout(() => {
      scrollToTripResult();
    }, 90);
    const hideTimer = window.setTimeout(() => {
      setRouteNotification((prev) =>
        prev?.seq === routeNotification.seq ? null : prev
      );
    }, 7000);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(hideTimer);
    };
  }, [routeNotification?.seq, scrollToTripResult]);

  // Restore shared direct trip link query params once on mount
  useEffect(() => {
    if (restoredFromUrlRef.current || typeof window === 'undefined') return;
    restoredFromUrlRef.current = true;
    const parsed = parseDirectTripParams(window.location.search);
    if (!parsed) return;
    const origIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === parsed.originCode);
    const destIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === parsed.destCode);
    if (origIdx < 0 || destIdx < 0 || origIdx === destIdx) return;

    setActiveTab('planner');
    setOriginStopIdx(origIdx);
    setDestStopIdx(destIdx);
    setPreference(parsed.preference);
    setScheduleMode(parsed.scheduleMode);
    if (parsed.scheduleTime) {
      setScheduleTime(parsed.scheduleTime);
    }
    handleCalculateTrip(origIdx, destIdx, parsed.preference, prioritizeAccessible);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-[#F4F7F7] dark:bg-[#07121A] text-[#0B1F2E] dark:text-white flex flex-col">
      {/* 3-Zone Top Header Bar */}
      <header className="bg-white/95 dark:bg-[#0B1B26]/95 backdrop-blur-sm border-b border-[#E2EAEA] dark:border-[#1E3240] sticky top-0 z-40">
        <div className="max-w-[1480px] mx-auto px-2.5 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Clean Brand Wordmark + Página Ciudadana */}
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            aria-label="PlataBús · Página Ciudadana"
            className="min-w-0 shrink flex flex-col items-start justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00736B]/40 rounded-lg py-0.5"
          >
            <h1 className="sr-only">PlataBús · Página Ciudadana</h1>
            <div className="flex items-center gap-1.5">
              <img
                src="/assets/aistudio/platabus_wordmark_clean.png"
                alt="PlataBús"
                className="h-[18px] sm:h-[21px] w-auto object-contain object-left block dark:hidden"
              />
              <img
                src="/assets/aistudio/platabus_wordmark_clean.png"
                alt="PlataBús"
                className="h-[18px] sm:h-[21px] w-auto object-contain object-left hidden dark:block invert brightness-200"
              />
              <span className="px-1.5 py-0.5 rounded-md bg-[#00736B] dark:bg-teal-500/25 border border-[#00736B]/20 dark:border-teal-400/50 text-white dark:text-teal-200 text-[10px] font-extrabold leading-none tracking-wider shrink-0">
                V3
              </span>
            </div>
            <span className="text-[10px] sm:text-[11px] font-semibold leading-none tracking-wide text-[#00736B] dark:text-teal-300 mt-1 whitespace-nowrap">
              Página Ciudadana
            </span>
          </button>

          {/* Center: Clean Typographic Navigation */}
          <nav
            aria-label="Navegación principal"
            className="hidden lg:flex items-center gap-6 h-full"
          >
            {[
              ['planner', 'Planeador'] as const,
              ['colonias', 'Colonias'] as const,
              ['routes', 'Avisos y Rutas'] as const,
              ['suggestions', 'Sugerencias'] as const,
              ['tutorial', 'Tutorial'] as const,
              ...(isAdmin ? [['admin', 'Admin'] as const] : []),
            ].map(([id, label]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'routes') setRoutesPanelSection('avisos');
                    setActiveTab(id);
                  }}
                  className={`relative h-full inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00736B]/40 ${
                    active
                      ? 'font-semibold text-[#00736B] dark:text-teal-300'
                      : 'font-medium text-slate-500 dark:text-slate-400 hover:text-[#0B1F2E] dark:hover:text-white'
                  }`}
                >
                  {label}
                  {id === 'routes' && activeAnnouncements.length > 0 && (
                    <span className="text-[11px] font-mono-num text-amber-600 dark:text-amber-400 font-semibold">
                      ({activeAnnouncements.length})
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full transition-opacity ${
                      active
                        ? 'bg-[#00736B] dark:bg-teal-400 opacity-100'
                        : 'bg-slate-300 dark:bg-slate-600 opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Right: Accessibility Panel, Voice Mode, Contrast Blanco/Negro & Maps */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAccessibilityOpen(true)}
              aria-label="Abrir opciones de accesibilidad y tamaño de texto"
              title="Tamaño de letra, Modo Simple y velocidad de voz"
              className={`min-h-[38px] px-2 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                accessibilitySettings.textScale !== 'normal' || accessibilitySettings.simpleMode
                  ? 'bg-[#0B1F2E] dark:bg-teal-600 text-white border-[#0B1F2E] dark:border-teal-500'
                  : 'bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#1E3240] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
              }`}
            >
              <Accessibility className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline text-xs">Accesibilidad</span>
              <span className="sm:hidden text-[11px]">A+</span>
            </button>

            <button
              type="button"
              onClick={handleToggleVoiceMode}
              aria-pressed={voiceMode}
              aria-label="Modo Voz para escuchar sin leer"
              title="Activar o desactivar lectura por voz"
              className={`min-h-[38px] px-2 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                voiceMode
                  ? 'bg-[#00736B] text-white border-[#00736B] hover:bg-[#005F58]'
                  : 'bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#1E3240] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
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
              className={`min-h-[38px] px-2 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                themeMode === 'negro'
                  ? 'bg-[#10202D] text-teal-200 border-[#2A475A] hover:bg-[#172C3D]'
                  : 'bg-white text-[#0B1F2E] border-[#DCE6E6] hover:bg-[#F4F7F7]'
              }`}
            >
              <Contrast className="w-3.5 h-3.5" />
              <span className="hidden md:inline text-xs">
                {themeMode === 'negro' ? 'Negro' : 'Blanco'}
              </span>
            </button>

            <a
              href="https://www.google.com/maps/@22.765,-102.555,13z"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Abrir Google Maps"
              className="hidden sm:inline-flex min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white border border-[#00736B] text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Google Maps</span>
            </a>
          </div>
        </div>

        {/* Mobile / Tablet Tab Strip (single slim scrollable row on phones) */}
        <div className="lg:hidden border-t border-[#E2EAEA] dark:border-[#1E3240] px-2 py-1 flex flex-nowrap overflow-x-auto justify-start sm:justify-center gap-1.5 bg-white dark:bg-[#0B1B26]">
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
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap text-center cursor-pointer transition-colors ${
                activeTab === id
                  ? 'bg-[#00736B] text-white shadow-2xs'
                  : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-200 hover:bg-[#E6EEEE]'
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

      {/* Floating Route-Ready Notification Toast */}
      {routeNotification && activeTab === 'planner' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 lg:left-5 lg:translate-x-0 lg:bottom-5 z-50 w-[min(94vw,470px)]"
        >
          <div className="platabus-toast-in bg-[#00736B] text-white border border-teal-300/40 rounded-2xl px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/20 text-white flex items-center justify-center shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold leading-tight flex items-center gap-1.5">
                  <span>¡Ruta encontrada!</span>
                  <span className="font-mono-num text-teal-100">
                    · {routeNotification.totalMin} min
                  </span>
                </div>
                <div className="text-[11px] text-teal-50/90 truncate">
                  {routeNotification.originName} → {routeNotification.destName}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={scrollToTripResult}
                className="px-2.5 py-1.5 rounded-xl bg-white text-[#00736B] hover:bg-teal-50 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
                Ver ruta
              </button>
              <button
                type="button"
                onClick={scrollToTransitMap}
                className="px-2.5 py-1.5 rounded-xl border border-white/35 hover:bg-white/15 text-[11px] font-semibold whitespace-nowrap cursor-pointer hidden sm:inline-flex"
              >
                Mapa
              </button>
              <button
                type="button"
                onClick={() => setRouteNotification(null)}
                aria-label="Cerrar notificación de ruta"
                className="p-1 rounded-lg text-teal-100 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Inline Toast for Citizen Incident Report */}
      {reportToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-[#0B1F2E] dark:bg-teal-700 text-white text-xs font-semibold shadow-xl flex items-center gap-2 border border-white/15"
        >
          <CheckCircle2 className="w-4 h-4 text-teal-300 dark:text-white shrink-0" />
          <span>{reportToast}</span>
        </div>
      )}
      {/* Compact Single-Line Collapsible Service Announcements Bar (Planner only) */}
      {(activeTab === 'planner' || voiceMode || speakingId !== null) && (
        <section
          aria-label="Avisos principales del servicio"
          className="max-w-[1480px] w-full mx-auto px-3 sm:px-6 pt-2.5 space-y-2"
        >
          {activeTab === 'planner' && (
            <div
              className={`rounded-2xl border px-3.5 py-2 shadow-sm transition-colors ${
                activeAnnouncements.length > 0
                  ? hasCriticalAlert
                    ? 'bg-rose-50/95 dark:bg-rose-950/45 border-rose-200 dark:border-rose-700'
                    : 'bg-amber-50/95 dark:bg-amber-950/40 border-amber-200 dark:border-amber-700'
                  : 'bg-white dark:bg-[#0D1B26] border-[#E2EAEA] dark:border-[#1E3240]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {activeAnnouncements.length > 0 ? (
                <Bell
                  className={`w-4 h-4 shrink-0 ${
                    hasCriticalAlert
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
              )}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <h2 className="text-xs sm:text-[13px] font-semibold text-[#0B1F2E] dark:text-white sm:whitespace-nowrap">
                  {activeAnnouncements.length > 0
                    ? hasCriticalAlert
                      ? 'Alerta en vivo del servicio'
                      : 'Avisos en Vivo del Servicio'
                    : 'Servicio operando con normalidad'}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-300 truncate max-w-full">
                  {activeAnnouncements.length > 0
                    ? `· ${activeAnnouncements.length} aviso${activeAnnouncements.length === 1 ? '' : 's'} vigente${activeAnnouncements.length === 1 ? '' : 's'}${!alertsExpanded && activeAnnouncements[0] ? ` — ${activeAnnouncements[0].title}` : ''}`
                    : '· 30 rutas y 2 terminales · Gratuito ($0 MXN)'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto">
              {activeAnnouncements.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAlertsExpanded((prev) => !prev)}
                  aria-expanded={alertsExpanded}
                  className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white/90 dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-semibold text-[#00736B] dark:text-teal-300 cursor-pointer whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                >
                  {alertsExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      Ocultar
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      Ver detalles
                    </>
                  )}
                </button>
              )}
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
                className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white/90 dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-semibold text-[#0B1F2E] dark:text-white cursor-pointer whitespace-nowrap inline-flex items-center gap-1 transition-colors"
              >
                {isReadingSpotlightAlerts ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
                )}
                {isReadingSpotlightAlerts ? 'Detener' : 'Escuchar avisos'}
              </button>
              <button
                type="button"
                onClick={handleOpenAlertsTab}
                className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white/90 dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-semibold text-[#0B1F2E] dark:text-white cursor-pointer whitespace-nowrap transition-colors"
              >
                {activeAnnouncements.length > 0 ? 'Ver todos los avisos' : 'Historial de avisos'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('suggestions')}
                className="hidden sm:inline-flex px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white/90 dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-semibold text-[#0B1F2E] dark:text-white cursor-pointer whitespace-nowrap items-center gap-1 transition-colors"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
                Sugerir cambio
              </button>
            </div>
          </div>

          {activeAnnouncements.length > 0 && alertsExpanded && (
            <div className="mt-2.5 pt-2.5 border-t border-black/5 dark:border-white/10 space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(showAllSpotlightAlerts
                  ? activeAnnouncements
                  : activeAnnouncements.slice(0, 3)
                ).map((a) => {
                  const isCrit = a.severity === 'critico';
                  const isDelay = a.severity === 'demora';
                  const cardCls = isCrit
                    ? 'bg-white dark:bg-rose-950/75 border border-rose-300 dark:border-rose-600 shadow-2xs'
                    : isDelay
                      ? 'bg-white dark:bg-amber-950/70 border border-amber-300 dark:border-amber-600 shadow-2xs'
                      : 'bg-white dark:bg-sky-950/70 border border-sky-200 dark:border-sky-600 shadow-2xs';
                  const badgeCls = isCrit
                    ? 'platabus-alert-blink bg-rose-600 text-white'
                    : isDelay
                      ? 'bg-amber-500 text-white'
                      : 'bg-[#00736B] text-white';
                  const badgeText = isCrit ? 'CRÍTICO' : isDelay ? 'DEMORA' : 'INFO';
                  const shownRoutes = a.affectedRoutes.slice(0, 8);
                  const hiddenRoutesCount = Math.max(0, a.affectedRoutes.length - 8);

                  return (
                    <div
                      key={a.id}
                      className={`${cardCls} rounded-2xl p-3 space-y-2 text-xs`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          {isCrit ? (
                            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide mb-1 ${badgeCls}`}
                            >
                              {badgeText}
                            </span>
                            <div className="text-[13px] font-bold text-[#0B1F2E] dark:text-white leading-snug">
                              {a.title}
                            </div>
                          </div>
                        </div>
                        {a.waitMinutes > 0 && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#00736B] text-white font-mono-num text-[11px] font-semibold shrink-0 whitespace-nowrap">
                            ~{a.waitMinutes} min
                          </span>
                        )}
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-snug line-clamp-2">
                        {a.message}
                      </p>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {a.colonia && (
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mr-0.5">
                            {a.colonia} ·
                          </span>
                        )}
                        {a.affectedRoutes.length >= ROUTE_CATALOG.length ? (
                          <button
                            type="button"
                            onClick={handleOpenAlertsTab}
                            className="px-2 py-0.5 rounded-lg bg-[#00736B] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Toda la red ({a.affectedRoutes.length} rutas)
                          </button>
                        ) : (
                          <>
                            {shownRoutes.map((code) => {
                              const meta = ROUTE_BY_CODE[code];
                              return (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => handleSelectRouteFromOtherTab(code)}
                                  className="px-2 py-0.5 rounded-lg text-[11px] font-bold text-white border border-black/10 cursor-pointer shadow-2xs hover:opacity-90"
                                  style={{ backgroundColor: meta?.color ?? '#00736B' }}
                                >
                                  {code}
                                </button>
                              );
                            })}
                            {hiddenRoutesCount > 0 && (
                              <button
                                type="button"
                                onClick={handleOpenAlertsTab}
                                className="px-2 py-0.5 rounded-lg border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white text-[11px] font-semibold cursor-pointer"
                              >
                                +{hiddenRoutesCount} rutas más
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeAnnouncements.length > 3 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAllSpotlightAlerts((prev) => !prev)}
                    className="text-xs font-semibold underline text-[#00736B] dark:text-teal-300 cursor-pointer"
                  >
                    {showAllSpotlightAlerts
                      ? 'Mostrar solo los 3 principales'
                      : `Mostrar los ${activeAnnouncements.length} avisos activos aquí`}
                  </button>
                </div>
              )}
            </div>
          )}
            </div>
          )}

        {/* Dedicated Accessible Voice Control Strip when Voice Mode is active, audio is playing, or unsupported notice shown */}
        {(voiceMode || speakingId !== null || voiceNotice) && (
          <div
            role="region"
            aria-label="Controles de audio para personas con baja visión o sin lectura"
            className="rounded-2xl border border-[#00736B]/40 dark:border-teal-500/60 bg-white dark:bg-[#0D1B26] shadow-sm px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-[#0B1F2E] dark:text-white min-w-0">
              <Volume2 className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
              <span>
                {voiceNotice
                  ? voiceNotice
                  : speakingId
                    ? 'Reproduciendo indicaciones por voz...'
                    : 'Modo Voz activo: toca "Escuchar" o calcula un viaje para oírlo paso a paso.'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {speechSupported && (
                <div
                  role="group"
                  aria-label="Velocidad de lectura por voz"
                  className="inline-flex rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] overflow-hidden shrink-0"
                >
                  {SPEECH_RATE_OPTIONS.map((opt) => {
                    const active = accessibilitySettings.speechRate === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChangeSpeechRate(opt.value)}
                        className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#00736B] text-white'
                            : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-200 hover:bg-[#E6EEEE]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {lastSpokenRef.current && speechSupported && (
                <button
                  type="button"
                  onClick={() => {
                    if (lastSpokenRef.current) {
                      handleSpeak(lastSpokenRef.current.text, lastSpokenRef.current.id);
                    }
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] hover:bg-[#E6EEEE] text-[#0B1F2E] dark:text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Repetir
                </button>
              )}
              {activePlan && speechSupported && (
                <button
                  type="button"
                  onClick={() =>
                    handleSpeak(
                      buildTripSpeechText(activePlan, PLATABUS_NETWORK.stops, liveCorridas),
                      'trip-plan'
                    )
                  }
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white font-semibold cursor-pointer"
                >
                  Escuchar viaje
                </button>
              )}
              {speakingId && (
                <button
                  type="button"
                  onClick={handleStopSpeaking}
                  className="min-h-[36px] px-3 py-1 rounded-xl bg-[#0B1F2E] dark:bg-rose-600 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  Detener
                </button>
              )}
              {voiceNotice && (
                <button
                  type="button"
                  onClick={() => setVoiceNotice(null)}
                  aria-label="Cerrar aviso de voz"
                  className="min-h-[36px] px-2 py-1 rounded-xl text-slate-500 hover:text-[#0B1F2E] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
        </section>
      )}

      {/* Google Drive-hosted Banners (Planner only) */}
      {activeTab === 'planner' && <BannerStrip banners={activeBanners} />}

      {/* Main Content Workspace */}
      <main
        className={`flex-1 w-full mx-auto px-2 sm:px-6 ${
          activeTab === 'planner'
            ? gpsLiveActive
              ? 'max-w-[1480px] py-2 sm:py-3.5 grid grid-cols-1 gap-3 items-start'
              : 'max-w-[1480px] py-2 sm:py-3.5 grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-3 sm:gap-5 items-start'
            : 'max-w-4xl py-3 sm:py-4'
        }`}
      >
        {/* Left Workspace Column (hidden while GPS mode is active on Planner) */}
        {!(activeTab === 'planner' && gpsLiveActive) && (
        <section
          key={activeTab}
          className={`platabus-panel-in space-y-3 min-w-0 ${
            activeTab === 'planner' ? 'order-2 lg:order-1' : 'w-full'
          }`}
        >
          {plannerNotice && activeTab === 'planner' && (
            <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-2xl shadow-sm px-3.5 py-2.5 text-xs">
              {plannerNotice}
            </div>
          )}

          {activeTab === 'planner' && (
            <TripPlannerPanel
              originStopIdx={originStopIdx}
              destStopIdx={destStopIdx}
              preference={preference}
              scheduleMode={scheduleMode}
              scheduleTime={scheduleTime}
              prioritizeAccessible={prioritizeAccessible}
              simpleMode={accessibilitySettings.simpleMode}
              activePlan={activePlan}
              resolvingWalkStreets={resolvingWalkStreets}
              liveCorridas={liveCorridas}
              activeAnnouncements={activeAnnouncements}
              favoriteStopCodes={favoriteStopCodes}
              recentTrips={recentTrips}
              gpsBusy={gpsBusy}
              gpsMessage={gpsMessage}
              userLocation={userLocation}
              gpsLiveActive={gpsLiveActive}
              gpsSource={gpsSource}
              gpsSimPlaying={gpsSimPlaying}
              gpsMoving={gpsMoving}
              tripStarted={tripStarted}
              gpsVoiceEnabled={gpsVoiceEnabled}
              liveGuidance={liveGuidance}
              liveWalkSteps={liveWalkRoute?.steps ?? []}
              liveWalkSource={liveWalkRoute?.streetSource ?? null}
              nearbyLiveStops={nearbyLiveStops}
              towardDestOptions={towardDestOptions}
              onSwitchToNearbyOption={handleSwitchToNearbyOption}
              onSelectOrigin={handleSelectOriginSmart}
              onSelectDest={handleSelectDestSmart}
              onSwapOriginDest={handleSwapOriginDest}
              onChangePreference={(pref) => {
                setPreference(pref);
                if (originStopIdx !== null && destStopIdx !== null && activePlan) {
                  handleCalculateTrip(originStopIdx, destStopIdx, pref, prioritizeAccessible);
                }
              }}
              onChangeScheduleMode={(mode) => {
                setScheduleMode(mode);
                if (mode !== 'now' && !scheduleTime) {
                  setScheduleTime(getCurrentHHMM());
                }
              }}
              onChangeScheduleTime={setScheduleTime}
              onChangePrioritizeAccessible={(next) => {
                setPrioritizeAccessible(next);
                if (originStopIdx !== null && destStopIdx !== null && activePlan) {
                  handleCalculateTrip(originStopIdx, destStopIdx, preference, next);
                }
              }}
              onCalculateTrip={() => handleCalculateTrip()}
              onOpenGuidedTrip={() => setGuidedTripOpen(true)}
              onStartPick={(t) => setPickTarget(t)}
              onRequestGps={handleRequestGps}
              onToggleLiveGps={handleToggleLiveGps}
              onStartTripNavigation={handleStartTripNavigation}
              onToggleGpsSim={handleToggleGpsSim}
              onToggleGpsVoice={() => setGpsVoiceEnabled((v) => !v)}
              onRecalculateFromGps={handleRecalculateFromGps}
              onFocusStop={(idx) => {
                const st = PLATABUS_NETWORK.stops[idx];
                if (st) focusMapOn(st.ll, st.name, 15, false);
              }}
              onToggleFavoriteStop={handleToggleFavoriteStop}
              onReplaySavedTrip={handleReplaySavedTrip}
              onSpeakText={handleSpeak}
              onStopSpeaking={handleStopSpeaking}
              speakingId={speakingId}
              highlightSeq={routeNotification?.seq ?? 0}
              onViewMap={scrollToTransitMap}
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
              citizenReports={citizenReports}
              selectedRouteCode={selectedRouteCode}
              selectedVariant={selectedVariant}
              initialSection={routesPanelSection}
              onSelectRoute={(code) => {
                setActivePlan(null);
                setFocusTarget(null);
                setSelectedRouteCode(code);
                if (code) {
                  setActiveTab('planner');
                  window.setTimeout(() => scrollToTransitMap(), 80);
                }
              }}
              onSelectVariant={setSelectedVariant}
              onFocusStop={(idx) => {
                const st = PLATABUS_NETWORK.stops[idx];
                if (st) focusMapOn(st.ll, st.name, 15, false);
              }}
              onFocusCoords={(coords, label) => focusMapOn(coords, label, 16, false)}
              onOpenReportModal={() => handleOpenReportModal()}
              onVoteReport={handleVoteReport}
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
              onExploreCategory={(group, routeCode) => {
                setExplorerGroup(group);
                setActivePlan(null);
                setFocusTarget(null);
                setSelectedVariant('all');
                setSelectedRouteCode(routeCode ?? null);
                setActiveTab('planner');
                window.setTimeout(() => scrollToTransitMap(), 80);
              }}
              onSpeakText={handleSpeak}
              onStopSpeaking={handleStopSpeaking}
              speakingId={speakingId}
            />
          )}

          {activeTab === 'admin' && (
            <Suspense
              fallback={
                <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-6 text-center text-xs text-slate-600 dark:text-slate-300">
                  Cargando módulo privado...
                </div>
              }
            >
              <AdminPanel
                user={user}
                isAdmin={isAdmin}
                liveCorridas={liveCorridas}
                announcements={announcements}
                banners={banners}
                suggestions={suggestions}
                siteViewStats={siteViewStats}
                siteViewError={siteViewError}
                announcementsError={announcementsError}
                onRefreshSiteViews={async () => {
                  try {
                    const fresh = await refreshSiteViewsSnapshot();
                    setSiteViewStats(fresh);
                    setSiteViewError(null);
                  } catch (err) {
                    setSiteViewError(
                      err instanceof Error ? err.message : 'Error al actualizar'
                    );
                  }
                }}
                onRefreshAnnouncements={async () => {
                  try {
                    const fresh = await fetchAnnouncementsSnapshot(isAdmin);
                    setAnnouncements(fresh);
                    setAnnouncementsError(null);
                  } catch (err) {
                    setAnnouncementsError(
                      err instanceof Error ? err.message : 'Error al actualizar avisos'
                    );
                  }
                }}
                onSignInGoogle={handleSignInGoogle}
                onConnectGoogleDrive={handleSignInGoogle}
                onSignOut={handleSignOut}
                onBackToPublic={handleExitAdminToPublic}
              />
            </Suspense>
          )}
        </section>
        )}

        {/* Right Map & Layer Control Column (Planner only) */}
        {activeTab === 'planner' && (
        <section
          id="transit-map-section"
          className="scroll-mt-40 lg:scroll-mt-20 space-y-3 order-1 lg:order-2 lg:sticky lg:top-[72px] min-w-0"
        >
          <TransitMap
            visibleCategories={visibleCategories}
            visibleSuburbanCodes={visibleSuburbanCodes}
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
            gpsLiveActive={gpsLiveActive}
            gpsBusy={gpsBusy}
            gpsFollowUser={gpsFollowUser}
            gpsMessage={gpsMessage}
            liveWalkPath={liveWalkRoute?.path ?? null}
            onUserDragMap={() => setGpsFollowUser(false)}
            onRecenterGps={() => setGpsFollowUser(true)}
            onToggleLiveGps={handleToggleLiveGps}
            liveGpsOverlay={
              gpsLiveActive ? (
                <LiveGpsCard
                  compact
                  guidance={liveGuidance}
                  activePlan={activePlan}
                  walkSteps={liveWalkRoute?.steps ?? []}
                  walkSource={liveWalkRoute?.streetSource ?? null}
                  nearbyStops={nearbyLiveStops}
                  towardDestOptions={towardDestOptions}
                  destStopName={
                    destStopIdx !== null
                      ? PLATABUS_NETWORK.stops[destStopIdx]?.name ?? null
                      : null
                  }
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
                  onStartTrip={handleStartTripNavigation}
                  onToggleVoice={() => setGpsVoiceEnabled((v) => !v)}
                  onSpeakNow={handleSpeakLiveGps}
                  onRecalculate={handleRecalculateFromGps}
                  onToggleSim={handleToggleGpsSim}
                  onStopGps={handleToggleLiveGps}
                  onEndTrip={handleEndTrip}
                  onSelectOriginStop={handleSelectOriginSmart}
                  onSelectDestStop={handleSelectDestSmart}
                  onSwitchToOption={handleSwitchToNearbyOption}
                  onPickDestOnMap={() => setPickTarget('dest')}
                  onAdjustMyLocation={() => setPickTarget('location')}
                  onFocusStop={(idx) => {
                    const st = PLATABUS_NETWORK.stops[idx];
                    if (st) focusMapOn(st.ll, st.name, 16, false);
                  }}
                />
              ) : null
            }
            focusTarget={focusTarget}
            themeMode={themeMode}
            liveCorridas={liveCorridas}
            citizenReports={citizenReports}
            onSelectOrigin={handleSelectOriginSmart}
            onSelectDest={handleSelectDestSmart}
            onSelectRoute={(code) => {
              setActivePlan(null);
              setFocusTarget(null);
              setSelectedVariant('all');
              setSelectedRouteCode(code);
            }}
            onSelectVariant={(variant) => setSelectedVariant(variant)}
            onClearRoute={() => {
              setSelectedRouteCode(null);
              setSelectedVariant('all');
            }}
            onMapPickLocation={handleMapPickLocation}
            onMapPickReportLocation={handleMapPickReportLocation}
            onOpenReportModal={handleOpenReportModal}
            onVoteReport={handleVoteReport}
            onCancelPick={() => setPickTarget(null)}
            onToggleFavoriteStop={handleToggleFavoriteStop}
            favoriteStopCodes={favoriteStopCodes}
            floatingControls={
              <div className="bg-white/95 dark:bg-[#0D1B26]/95 backdrop-blur-md border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-md px-2.5 py-1.5 flex flex-nowrap overflow-x-auto lg:flex-wrap lg:overflow-visible items-center gap-x-2.5 gap-y-1.5 max-w-full">
                <div className="flex flex-nowrap lg:flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleCategory('alimentadora')}
                    aria-pressed={visibleCategories.alimentadora}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      visibleCategories.alimentadora
                        ? 'bg-gradient-to-r from-[#0D9488] via-[#9333EA] to-[#DB2777] text-white border-transparent shadow-xs'
                        : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-300 border-[#DCE6E6] dark:border-[#1E3240]'
                    }`}
                  >
                    Alimentadoras y Aux. ({categoryCounts.alimentadora})
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleCategory('troncal')}
                    aria-pressed={visibleCategories.troncal}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      visibleCategories.troncal
                        ? 'bg-[#16A34A] text-white border-[#16A34A]'
                        : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-300 border-[#DCE6E6] dark:border-[#1E3240]'
                    }`}
                  >
                    Troncales ({categoryCounts.troncal})
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleCategory('aeropuerto')}
                    aria-pressed={visibleCategories.aeropuerto}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      visibleCategories.aeropuerto
                        ? 'bg-[#111827] text-white border-[#111827] dark:border-slate-300'
                        : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-300 border-[#DCE6E6] dark:border-[#1E3240]'
                    }`}
                  >
                    Aeropuerto ({categoryCounts.aeropuerto})
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRouteCode(null);
                      setVisibleSuburbanCodes((prev) => ({
                        ...prev,
                        TRAN01: !prev.TRAN01,
                      }));
                    }}
                    aria-pressed={visibleSuburbanCodes.TRAN01}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      visibleSuburbanCodes.TRAN01
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-300 border-[#DCE6E6] dark:border-[#1E3240]'
                    }`}
                  >
                    TRAN01
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRouteCode(null);
                      setVisibleSuburbanCodes((prev) => ({
                        ...prev,
                        TACO01: !prev.TACO01,
                      }));
                    }}
                    aria-pressed={visibleSuburbanCodes.TACO01}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                      visibleSuburbanCodes.TACO01
                        ? 'bg-[#EA580C] text-white border-[#EA580C]'
                        : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-300 border-[#DCE6E6] dark:border-[#1E3240]'
                    }`}
                  >
                    TACO01
                  </button>
                </div>

                <div className="w-px h-4 bg-[#E2EAEA] dark:bg-[#1E3240] shrink-0" />

                <div className="flex flex-nowrap lg:flex-wrap items-center gap-2.5 shrink-0 text-[11px] font-medium text-[#0B1F2E] dark:text-slate-200">
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showExistingStops}
                      onChange={(e) => setShowExistingStops(e.target.checked)}
                      className="rounded border-[#DCE6E6] accent-[#00736B]"
                    />
                    Paradas oficiales
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showProposedStops}
                      onChange={(e) => setShowProposedStops(e.target.checked)}
                      className="rounded border-[#DCE6E6] accent-[#9333EA]"
                    />
                    Paradas alimentadoras (color)
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={accessibleOnly}
                      onChange={(e) => setAccessibleOnly(e.target.checked)}
                      className="rounded border-[#DCE6E6] accent-[#00736B]"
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
                      className="px-2 py-0.5 rounded-lg bg-[#00736B] hover:bg-[#005F58] text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Compass className="w-3 h-3" />
                      Ver toda la red
                    </button>
                  )}
                </div>
              </div>
            }
          />

          {/* Clickable Feeder & Trunk Route Selector Strip (clean card below map so map stays high) */}
          <div
            aria-label="Selector rápido de rutas alimentadoras y troncales"
            className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                <Bus className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
                <span>Ver recorrido exacto de cada ruta en el mapa:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['alimentadora', 'Alimentadoras (25)'],
                    ['troncal', 'Troncales (2)'],
                    ['aeropuerto', 'Aeropuerto (1)'],
                    ['suburbana', 'TRAN01 · TACO01'],
                    ['auxiliares', 'Auxiliares (2)'],
                    ['all', `Todas (${ROUTE_CATALOG.length})`],
                  ] as const
                ).map(([groupKey, label]) => (
                  <button
                    key={groupKey}
                    type="button"
                    onClick={() => setExplorerGroup(groupKey)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                      explorerGroup === groupKey
                        ? 'bg-[#00736B] text-white shadow-2xs'
                        : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-200 hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {explorerRoutes.map((route) => {
                const isSelected = selectedRouteCode === route.code;
                const liveStatus = liveCorridas[route.code]?.status ?? 'normal';
                const shortLabel = getShortRouteLabel(route);
                return (
                  <button
                    key={route.code}
                    type="button"
                    onClick={() => handleQuickPreviewRoute(route.code)}
                    aria-pressed={isSelected}
                    title={`${route.code} · ${route.name}`}
                    className={`px-2.5 py-1 rounded-xl border text-xs font-semibold cursor-pointer transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'text-white shadow-sm ring-2 ring-offset-1 ring-[#00736B] dark:ring-teal-400 dark:ring-offset-[#0D1B26]'
                        : 'bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-100 border-[#DCE6E6] dark:border-[#1E3240] hover:border-[#00736B]/50 dark:hover:border-teal-400/60'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: route.color, borderColor: route.color }
                        : undefined
                    }
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-white' : ''}`}
                      style={!isSelected ? { backgroundColor: route.color } : undefined}
                    />
                    <span>{route.code}</span>
                    {route.htmlGroup === 'Auxiliares' && (
                      <span
                        className={`text-[10px] font-semibold ${
                          isSelected ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Aux
                      </span>
                    )}
                    {liveStatus !== 'normal' && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                        title={`Estado: ${liveStatus}`}
                      />
                    )}
                    {isSelected && (
                      <span className="hidden sm:inline font-medium text-[11px] opacity-95 max-w-[140px] truncate">
                        · {shortLabel}
                      </span>
                    )}
                  </button>
                );
              })}

              {selectedRouteCode && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRouteCode(null);
                    setSelectedVariant('all');
                  }}
                  className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D]"
                >
                  Ver todas
                </button>
              )}
            </div>

            {previewRouteMeta && (
              <div className="rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F8FAFA] dark:bg-[#10202D] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="px-2 py-0.5 rounded-lg text-white border border-black/10 text-[11px] font-bold shrink-0"
                      style={{ backgroundColor: previewRouteMeta.color }}
                    >
                      {previewRouteMeta.code}
                    </span>
                    <span className="font-bold text-[#0B1F2E] dark:text-white">
                      {liveCorridas[previewRouteMeta.code]?.routeName || previewRouteMeta.name}
                    </span>
                    <span className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                      · {previewRouteStopsCount} paradas · Cada{' '}
                      {liveCorridas[previewRouteMeta.code]?.frequencyMinutes ??
                        previewRouteMeta.defaultFrequencyMin}{' '}
                      min ({liveCorridas[previewRouteMeta.code]?.firstRun ?? previewRouteMeta.firstRun}–
                      {liveCorridas[previewRouteMeta.code]?.lastRun ?? previewRouteMeta.lastRun})
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                    <b>Recorrido:</b> {previewRouteMeta.corridorSummary}
                  </p>
                  {previewRouteMeta.colonias.length > 0 && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                      <b>Colonias y zonas:</b>{' '}
                      {previewRouteMeta.colonias.slice(0, 6).join(' · ')}
                      {previewRouteMeta.colonias.length > 6
                        ? ` (+${previewRouteMeta.colonias.length - 6} más)`
                        : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0 max-w-full">
                  {previewRouteTracesCount > 1 && (
                    <div className="inline-flex rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] overflow-hidden shrink-0">
                      {(['all', 1, 2] as const).map((v) => (
                        <button
                          key={String(v)}
                          type="button"
                          onClick={() => setSelectedVariant(v)}
                          className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            selectedVariant === v
                              ? 'bg-[#00736B] text-white'
                              : 'bg-white dark:bg-[#0D1B26] text-[#0B1F2E] dark:text-slate-200 hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
                          }`}
                        >
                          {v === 'all' ? 'Ambos' : v === 1 ? 'Ida' : 'Vuelta'}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const sid = `map-route-${previewRouteMeta.code}`;
                      if (speakingId === sid) {
                        handleStopSpeaking();
                      } else {
                        handleSpeak(
                          buildRouteSpeechText(
                            previewRouteMeta,
                            liveCorridas[previewRouteMeta.code]
                          ),
                          sid
                        );
                      }
                    }}
                    className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#0D1B26] text-[#0B1F2E] dark:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {speakingId === `map-route-${previewRouteMeta.code}` ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
                    )}
                    {speakingId === `map-route-${previewRouteMeta.code}`
                      ? 'Detener'
                      : 'Escuchar'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRoutesPanelSection('rutas');
                      setActiveTab('routes');
                    }}
                    className="px-2.5 py-1 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Ver paradas
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
        )}
      </main>

      {/* 9:16 Vertical Posters & Videos Section (Planner only) */}
      {activeTab === 'planner' && (
      <DynamicHighlightsBar
        totalRoutes={ROUTE_CATALOG.length}
        totalStops={PLATABUS_NETWORK.stops.length}
        mediaItems={activeBanners}
        isAdmin={isAdmin}
        onQuickTrip={(originCode, destCode) => {
          const origIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === originCode);
          const destIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === destCode);
          if (origIdx < 0 || destIdx < 0) return;
          setActiveTab('planner');
          setOriginStopIdx(origIdx);
          setDestStopIdx(destIdx);
          setSelectedRouteCode(null);
          setFocusTarget(null);
          handleCalculateTrip(origIdx, destIdx);
          window.setTimeout(() => scrollToTransitMap(), 80);
        }}
        onExploreAllRoutes={() => {
          setRoutesPanelSection('rutas');
          setActiveTab('routes');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenColonias={() => {
          setActiveTab('colonias');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenTutorial={() => {
          setActiveTab('tutorial');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAdminMedia={() => {
          setActiveTab('admin');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      )}

      <AccessibilityDrawer
        open={accessibilityOpen}
        settings={accessibilitySettings}
        speechSupported={speechSupported}
        onClose={() => setAccessibilityOpen(false)}
        onChangeSettings={setAccessibilitySettings}
        onTestVoice={(rate) =>
          handleSpeak(
            'Así se escuchan las indicaciones de PlataBús. El servicio es gratuito.',
            'accessibility-test',
            rate
          )
        }
      />

      <GuidedTripModal
        open={guidedTripOpen}
        plan={activePlan}
        liveCorridas={liveCorridas}
        speakingId={speakingId}
        onSpeakText={handleSpeak}
        onStopSpeaking={handleStopSpeaking}
        onClose={() => setGuidedTripOpen(false)}
      />

      <ReportIncidentModal
        open={reportModalOpen}
        initialCoords={reportCoords}
        defaultRouteCode={selectedRouteCode}
        onClose={() => setReportModalOpen(false)}
        onPickOnMap={() => {
          setReportModalOpen(false);
          setActiveTab('planner');
          setPickTarget('report');
          window.setTimeout(() => scrollToTransitMap(), 80);
        }}
        onSubmit={handleSubmitCitizenReport}
      />
    </div>
  );
}
