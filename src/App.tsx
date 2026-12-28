import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { MotionConfig, motion } from 'framer-motion';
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
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-transparent text-slate-900 dark:text-slate-50 flex flex-col">
      {/* Floating Playful Glass Top Navigation Bar */}
      <div className="sticky top-0 z-40 px-2 sm:px-4 pt-2.5 pb-1 pointer-events-none">
        <header className="pointer-events-auto w-full max-w-[1600px] mx-auto px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-[1.5rem] sm:rounded-[1.75rem] bg-white/90 dark:bg-slate-900/88 backdrop-blur-2xl border-2 border-slate-900/10 dark:border-slate-700/80 shadow-[0_14px_34px_-12px_rgba(15,23,42,0.18)] flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Zone 1: Brand Wordmark + Playful Icon + V3 Sticker */}
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            aria-label="PlataBús · Página Ciudadana"
            className="group min-w-0 shrink flex items-center gap-1.5 sm:gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 rounded-2xl py-0.5 px-0.5 sm:px-1 transition-transform duration-200 active:scale-[0.97]"
          >
            <h1 className="sr-only">PlataBús · Página Ciudadana</h1>
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#00B894] to-[#00CEC9] border-b-[3px] border-emerald-700 shadow-md shadow-emerald-500/30 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110">
              <Bus className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </span>
            <img
              src="/assets/aistudio/platabus_wordmark_clean.png"
              alt="PlataBús"
              className="h-[15px] sm:h-[21px] w-auto max-w-[104px] sm:max-w-none object-contain object-left block dark:hidden"
            />
            <img
              src="/assets/aistudio/platabus_wordmark_clean.png"
              alt="PlataBús"
              className="h-[15px] sm:h-[21px] w-auto max-w-[104px] sm:max-w-none object-contain object-left hidden dark:block invert brightness-200"
            />
            <span className="sticker-tilt px-1.5 sm:px-2 py-0.5 rounded-lg bg-[#FACC15] text-[#0F172A] border-[1.5px] border-[#0F172A] text-[9px] sm:text-[10px] font-extrabold leading-none shadow-[2px_2px_0px_#0F172A] shrink-0">
              V3
            </span>
          </button>

          {/* Zone 2: Animated Sliding Pill Navigation (Framer Motion layoutId) */}
          <nav
            aria-label="Navegación principal"
            className="hidden lg:flex items-center bg-slate-100/95 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700 p-1 rounded-full gap-0.5 shadow-inner"
          >
            {[
              { id: 'planner' as const, label: 'Planeador', icon: RouteIcon, color: 'text-emerald-600' },
              { id: 'colonias' as const, label: 'Colonias', icon: MapPin, color: 'text-pink-600' },
              { id: 'routes' as const, label: 'Avisos y Rutas', icon: Bell, color: 'text-orange-500' },
              { id: 'suggestions' as const, label: 'Sugerencias', icon: MessageSquarePlus, color: 'text-blue-600' },
              { id: 'tutorial' as const, label: 'Tutorial', icon: BookOpen, color: 'text-violet-600' },
              ...(isAdmin
                ? [{ id: 'admin' as const, label: 'Admin', icon: Compass, color: 'text-slate-600' }]
                : []),
            ].map(({ id, label, icon: Icon, color }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'routes') setRoutesPanelSection('avisos');
                    setActiveTab(id);
                  }}
                  className={`group relative px-3.5 py-2 rounded-full inline-flex items-center gap-1.5 text-[13px] font-display font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 ${
                    active
                      ? 'text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeTab"
                      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-[3px] border-emerald-700 shadow-md shadow-emerald-500/30"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110 ${
                      active ? 'text-white' : color
                    }`}
                  />
                  <span className="relative z-10">{label}</span>
                  {id === 'routes' && activeAnnouncements.length > 0 && (
                    <span className="relative z-10 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 text-white font-mono-num text-[10px] font-extrabold leading-none shadow-sm border border-white/80">
                      <span
                        aria-hidden="true"
                        className="animate-ping absolute inset-0 rounded-full bg-rose-500 opacity-55"
                      />
                      <span className="relative">{activeAnnouncements.length}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Colorful Tactile Utility Pill Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ y: 2, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              onClick={() => setAccessibilityOpen(true)}
              aria-label="Abrir opciones de accesibilidad y tamaño de texto"
              title="Ajustar letra grande y modo simple"
              className={`group h-8 w-8 sm:h-9 sm:w-auto sm:px-3 rounded-full border-2 border-b-[3px] text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                accessibilitySettings.textScale !== 'normal' || accessibilitySettings.simpleMode
                  ? 'bg-indigo-600 text-white border-indigo-800 shadow-md shadow-indigo-500/30'
                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 border-indigo-200 border-b-indigo-300 dark:border-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <Accessibility className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110" />
              <span className="hidden xl:inline">Accesibilidad</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ y: 2, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              onClick={handleToggleVoiceMode}
              aria-pressed={voiceMode}
              aria-label="Modo Voz para escuchar sin leer"
              title="Escuchar indicaciones y rutas en voz alta"
              className={`group h-8 w-8 sm:h-9 sm:w-auto sm:px-3 rounded-full border-2 border-b-[3px] text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                voiceMode
                  ? 'bg-fuchsia-600 text-white border-fuchsia-800 shadow-md shadow-fuchsia-500/30'
                  : 'bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-200 border-fuchsia-200 border-b-fuchsia-300 dark:border-fuchsia-700 hover:bg-fuchsia-100'
              }`}
            >
              {voiceMode ? (
                <Volume2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110" />
              )}
              <span className="hidden sm:inline">Voz</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ y: 2, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              onClick={() => setThemeMode((prev) => (prev === 'blanco' ? 'negro' : 'blanco'))}
              aria-pressed={themeMode === 'negro'}
              aria-label={`Cambiar contraste, modo actual ${themeMode === 'negro' ? 'Negro' : 'Blanco'}`}
              title="Cambiar entre modo Claro y Oscuro"
              className={`group h-8 w-8 sm:h-9 sm:w-auto sm:px-3 rounded-full border-2 border-b-[3px] text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                themeMode === 'negro'
                  ? 'bg-amber-400 text-[#0F172A] border-amber-600 shadow-md shadow-amber-500/25'
                  : 'bg-amber-50 text-amber-800 border-amber-200 border-b-amber-300 hover:bg-amber-100'
              }`}
            >
              <Contrast className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-45" />
              <span className="hidden xl:inline">{themeMode === 'negro' ? 'Oscuro' : 'Blanco'}</span>
            </motion.button>

            <motion.a
              href="https://www.google.com/maps/@22.765,-102.555,13z"
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ y: 2, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              aria-label="Abrir Google Maps"
              title="Abrir el mapa en Google Maps"
              className="group hidden sm:inline-flex h-9 px-3 rounded-full bg-gradient-to-r from-[#2563EB] to-sky-500 text-white border-2 border-blue-700 border-b-[3px] border-b-blue-800 text-xs font-display font-bold items-center gap-1.5 whitespace-nowrap shrink-0 shadow-md shadow-blue-500/25"
            >
              <ExternalLink className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110" />
              <span className="hidden md:inline">Google Maps</span>
            </motion.a>
          </div>
        </header>
      </div>

      {/* Mobile / Tablet Floating Capsule Navigation Bar */}
      <div className="lg:hidden no-scrollbar px-2.5 pt-1 pb-2 flex flex-nowrap overflow-x-auto justify-start sm:justify-center gap-1.5 z-30 snap-x">
        {[
          { id: 'planner' as const, label: 'Planeador' },
          { id: 'colonias' as const, label: 'Colonias' },
          { id: 'routes' as const, label: 'Avisos' },
          { id: 'suggestions' as const, label: 'Sugerencias' },
          { id: 'tutorial' as const, label: 'Tutorial' },
          ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin' }] : []),
        ].map(({ id, label }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'routes') setRoutesPanelSection('avisos');
                setActiveTab(id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`snap-start relative px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-display font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors border-2 ${
                active
                  ? 'text-white border-emerald-700 border-b-[3px] bg-gradient-to-r from-[#00B894] to-[#00CEC9] shadow-md shadow-emerald-500/25'
                  : 'text-slate-700 dark:text-slate-200 bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700'
              }`}
            >
              {label}
              {id === 'routes' && activeAnnouncements.length > 0 && (
                <span className="relative inline-flex items-center justify-center min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white font-mono-num text-[9px] font-extrabold leading-none">
                  <span
                    aria-hidden="true"
                    className="animate-ping absolute inset-0 rounded-full bg-rose-500 opacity-60"
                  />
                  <span className="relative">{activeAnnouncements.length}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Floating Route-Ready Notification Toast */}
      {routeNotification && activeTab === 'planner' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 lg:left-auto lg:right-5 lg:translate-x-0 lg:bottom-20 z-50 w-[min(94vw,430px)]"
        >
          <div className="platabus-toast-in bg-[#0F172A] text-white border-2 border-emerald-400/70 rounded-3xl px-4 py-3 shadow-[0_18px_40px_-10px_rgba(0,184,148,0.45)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#00B894] to-[#00CEC9] text-white flex items-center justify-center shrink-0 border-b-2 border-emerald-700">
                <Navigation className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-display font-extrabold leading-tight flex items-center gap-1.5">
                  <span>¡Ruta lista!</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-[#FACC15] text-[#0F172A] font-mono-num text-[10px] font-extrabold">
                    {routeNotification.totalMin} min
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 truncate mt-0.5">
                  {routeNotification.originName} → {routeNotification.destName}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={scrollToTripResult}
                className="btn-3d px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-[3px] border-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
                Ver
              </button>
              <button
                type="button"
                onClick={() => setRouteNotification(null)}
                aria-label="Cerrar notificación de ruta"
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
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
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0F172A] text-white text-xs font-display font-bold shadow-2xl flex items-center gap-2 border-2 border-[#00CEC9]"
        >
          <CheckCircle2 className="w-4 h-4 text-[#00CEC9] shrink-0" />
          <span>{reportToast}</span>
        </div>
      )}
      {/* Compact Collapsible Service Notice Strip (shown only when alerts exist, or in non-planner voice mode) */}
      {((activeTab === 'planner' && activeAnnouncements.length > 0) ||
        voiceMode ||
        speakingId !== null ||
        voiceNotice) && (
        <section
          aria-label="Avisos principales del servicio"
          className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 pt-2 pb-1 space-y-2 z-30"
        >
          {activeTab === 'planner' && activeAnnouncements.length > 0 && (
            <div
              className={`rounded-2xl border px-3.5 py-2 backdrop-blur-xl transition-colors shadow-sm ${
                hasCriticalAlert
                  ? 'bg-rose-50/90 dark:bg-rose-950/60 border-rose-200/80 dark:border-rose-700/70'
                  : 'bg-amber-50/90 dark:bg-amber-950/55 border-amber-200/80 dark:border-amber-700/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Bell
                    className={`w-4 h-4 shrink-0 ${
                      hasCriticalAlert
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                    <h2 className="text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {hasCriticalAlert ? 'Alerta en vivo' : 'Avisos del servicio'}
                    </h2>
                    <span className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-full">
                      · {activeAnnouncements.length} vigente{activeAnnouncements.length === 1 ? '' : 's'}
                      {!alertsExpanded && activeAnnouncements[0] ? ` — ${activeAnnouncements[0].title}` : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAlertsExpanded((prev) => !prev)}
                    aria-expanded={alertsExpanded}
                    className="px-2.5 py-1 rounded-full border border-slate-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900 hover:bg-slate-50 text-[11px] font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                  >
                    {alertsExpanded ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        Ocultar
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        Detalles
                      </>
                    )}
                  </button>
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
                    className="px-2.5 py-1 rounded-full border border-slate-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900 hover:bg-slate-50 text-[11px] font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                  >
                    {isReadingSpotlightAlerts ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    {isReadingSpotlightAlerts ? 'Detener' : 'Escuchar'}
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenAlertsTab}
                    className="px-2.5 py-1 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors hover:bg-slate-800"
                  >
                    Ver todos
                  </button>
                </div>
              </div>

              {alertsExpanded && (
                <div className="mt-2.5 pt-2.5 border-t border-black/5 dark:border-white/10 space-y-2.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(showAllSpotlightAlerts
                      ? activeAnnouncements
                      : activeAnnouncements.slice(0, 3)
                    ).map((a) => {
                      const isCrit = a.severity === 'critico';
                      const isDelay = a.severity === 'demora';
                      const badgeCls = isCrit
                        ? 'platabus-alert-blink bg-rose-600 text-white'
                        : isDelay
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-600 text-white';
                      const badgeText = isCrit ? 'CRÍTICO' : isDelay ? 'DEMORA' : 'INFO';
                      const shownRoutes = a.affectedRoutes.slice(0, 8);
                      const hiddenRoutesCount = Math.max(0, a.affectedRoutes.length - 8);

                      return (
                        <div
                          key={a.id}
                          className="bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 space-y-2 text-xs shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-1.5 min-w-0">
                              {isCrit ? (
                                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide mb-1 ${badgeCls}`}
                                >
                                  {badgeText}
                                </span>
                                <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug">
                                  {a.title}
                                </div>
                              </div>
                            </div>
                            {a.waitMinutes > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white font-mono-num text-[11px] font-semibold shrink-0 whitespace-nowrap">
                                ~{a.waitMinutes} min
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                            {a.message}
                          </p>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {a.colonia && (
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-0.5">
                                {a.colonia} ·
                              </span>
                            )}
                            {a.affectedRoutes.length >= ROUTE_CATALOG.length ? (
                              <button
                                type="button"
                                onClick={handleOpenAlertsTab}
                                className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Toda la red ({a.affectedRoutes.length})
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
                                      className="px-2 py-0.5 rounded-full text-[11px] font-bold text-white cursor-pointer hover:opacity-90"
                                      style={{ backgroundColor: meta?.color ?? '#059669' }}
                                    >
                                      {code}
                                    </button>
                                  );
                                })}
                                {hiddenRoutesCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={handleOpenAlertsTab}
                                    className="px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                                  >
                                    +{hiddenRoutesCount} más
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
                        className="text-xs font-semibold underline text-emerald-700 dark:text-emerald-400 cursor-pointer"
                      >
                        {showAllSpotlightAlerts
                          ? 'Mostrar solo los 3 principales'
                          : `Mostrar los ${activeAnnouncements.length} avisos`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Voice Mode Strip */}
          {(voiceMode || speakingId !== null || voiceNotice) && (
            <div
              role="region"
              aria-label="Controles de audio para personas con baja visión o sin lectura"
              className="surface-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white min-w-0">
                <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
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
                    className="inline-flex rounded-full bg-slate-100 dark:bg-slate-800 p-0.5 shrink-0"
                  >
                    {SPEECH_RATE_OPTIONS.map((opt) => {
                      const active = accessibilitySettings.speechRate === opt.value;
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleChangeSpeechRate(opt.value)}
                          className={`min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                            active
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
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
                    className="min-h-[34px] px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-900 dark:text-white font-semibold cursor-pointer inline-flex items-center gap-1"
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
                    className="min-h-[34px] px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    Escuchar viaje
                  </button>
                )}
                {speakingId && (
                  <button
                    type="button"
                    onClick={handleStopSpeaking}
                    className="min-h-[34px] px-3 py-1 rounded-full bg-slate-900 dark:bg-rose-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1"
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
                    className="min-h-[34px] px-2 py-1 rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Main Content Workspace */}
      <main
        className={`flex-1 w-full ${
          activeTab === 'planner'
            ? 'p-0'
            : activeTab === 'colonias'
              ? 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6'
              : 'max-w-5xl mx-auto px-4 sm:px-6 py-6'
        }`}
      >
        {/* Non-planner Views */}
        {activeTab !== 'planner' && (
          <section key={activeTab} className="platabus-panel-in space-y-5 min-w-0 w-full">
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

        {/* Framed Neo-Bento Planner Workspace Stage (Map protagonist min-h 78vh + Floating Left Card on Desktop) */}
        {activeTab === 'planner' && (
          <div key="planner" className="platabus-panel-in">
            <section
              id="transit-map-section"
              className="relative w-full max-w-[1640px] mx-auto px-2 sm:px-4 pt-2 pb-2 lg:min-h-[78vh] flex flex-col"
            >
              {/* Map Canvas (rounded-[2rem], border-2, deep shadow) */}
              <div className="relative w-full lg:flex-1 lg:min-h-[78vh]">
                <TransitMap
                  fullBleed
                  hasFloatingLeftPanel={!gpsLiveActive}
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
                    <div className="bg-white/94 dark:bg-slate-900/92 backdrop-blur-xl border-2 border-slate-900/12 dark:border-slate-700/80 rounded-3xl shadow-[0_14px_30px_-10px_rgba(15,23,42,0.22)] px-2.5 py-2 flex flex-nowrap overflow-x-auto lg:flex-wrap lg:overflow-visible items-center gap-1.5 max-w-full">
                      <button
                        type="button"
                        onClick={() => toggleCategory('alimentadora')}
                        aria-pressed={visibleCategories.alimentadora}
                        className={`btn-3d px-3 py-1.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 border-b-[3px] ${
                          visibleCategories.alimentadora
                            ? 'bg-gradient-to-r from-[#EC4899] to-rose-500 text-white border-pink-700 shadow-md shadow-pink-500/35 scale-[1.02]'
                            : 'bg-pink-50 dark:bg-slate-800 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-slate-700'
                        }`}
                      >
                        Alimentadoras y Aux. ({categoryCounts.alimentadora})
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleCategory('troncal')}
                        aria-pressed={visibleCategories.troncal}
                        className={`btn-3d px-3 py-1.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 border-b-[3px] ${
                          visibleCategories.troncal
                            ? 'bg-gradient-to-r from-emerald-500 to-green-600 text-white border-emerald-800 shadow-md shadow-emerald-500/35 scale-[1.02]'
                            : 'bg-emerald-50 dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-slate-700'
                        }`}
                      >
                        Troncales ({categoryCounts.troncal})
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleCategory('aeropuerto')}
                        aria-pressed={visibleCategories.aeropuerto}
                        className={`btn-3d px-3 py-1.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 border-b-[3px] ${
                          visibleCategories.aeropuerto
                            ? 'bg-[#0F172A] text-[#FACC15] border-black shadow-md shadow-slate-900/40 scale-[1.02]'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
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
                        className={`btn-3d px-3 py-1.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 border-b-[3px] ${
                          visibleSuburbanCodes.TRAN01
                            ? 'bg-gradient-to-r from-[#2563EB] to-sky-500 text-white border-blue-800 shadow-md shadow-blue-500/35 scale-[1.02]'
                            : 'bg-blue-50 dark:bg-slate-800 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-slate-700'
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
                        className={`btn-3d px-3 py-1.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 border-b-[3px] ${
                          visibleSuburbanCodes.TACO01
                            ? 'bg-gradient-to-r from-[#F97316] to-amber-500 text-white border-orange-700 shadow-md shadow-orange-500/35 scale-[1.02]'
                            : 'bg-orange-50 dark:bg-slate-800 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-slate-700'
                        }`}
                      >
                        TACO01
                      </button>

                      <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap px-1">
                        <input
                          type="checkbox"
                          checked={showExistingStops}
                          onChange={(e) => setShowExistingStops(e.target.checked)}
                          className="rounded border-slate-300 accent-[#00B894]"
                        />
                        Oficiales
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap px-1">
                        <input
                          type="checkbox"
                          checked={showProposedStops}
                          onChange={(e) => setShowProposedStops(e.target.checked)}
                          className="rounded border-slate-300 accent-[#EC4899]"
                        />
                        Alim.
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap px-1">
                        <input
                          type="checkbox"
                          checked={accessibleOnly}
                          onChange={(e) => setAccessibleOnly(e.target.checked)}
                          className="rounded border-slate-300 accent-[#2563EB]"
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
                          className="btn-3d px-3 py-1 rounded-full bg-[#0F172A] dark:bg-[#FACC15] text-white dark:text-[#0F172A] border-b-[3px] border-black dark:border-amber-600 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Compass className="w-3 h-3" />
                          Ver red
                        </button>
                      )}
                    </div>
                  }
                />

                {/* Floating Playful Bento Trip Planner Card (Desktop Left Overlay / Mobile Stacked Below) */}
                {!gpsLiveActive && (
                  <div className="px-1 py-4 lg:p-0 lg:absolute lg:top-4 lg:left-4 lg:bottom-16 lg:w-[396px] lg:z-30 lg:overflow-y-auto floating-scroll lg:rounded-[1.75rem]">
                    {plannerNotice && (
                      <div className="mb-3 bg-amber-100/95 dark:bg-amber-950/90 border-2 border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-100 rounded-2xl shadow-lg px-4 py-2.5 text-xs font-semibold backdrop-blur-md">
                        {plannerNotice}
                      </div>
                    )}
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
                  </div>
                )}
              </div>
            </section>

            {/* Below-the-fold Route Explorer Strip & Banners */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
              <BannerStrip banners={activeBanners} />

              <div
                aria-label="Selector rápido de rutas alimentadoras y troncales"
                className="surface-card rounded-[1.75rem] p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="group w-10 h-10 rounded-2xl bg-gradient-to-br from-[#00B894] to-[#00CEC9] border-b-[3px] border-emerald-700 shadow-md shadow-emerald-500/25 flex items-center justify-center shrink-0">
                      <Bus className="w-5 h-5 text-white" />
                    </span>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
                        Explora el recorrido de cada ruta
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Selecciona una línea para aislar su trazo exacto, sentido y horarios en el mapa.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 w-full sm:w-auto bg-slate-100/95 dark:bg-slate-800/90 p-1.5 sm:p-1 rounded-2xl sm:rounded-full border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        ['alimentadora', 'Alimentadoras (25)'],
                        ['troncal', 'Troncales (2)'],
                        ['aeropuerto', 'Aeropuerto (1)'],
                        ['suburbana', 'Suburbanas'],
                        ['auxiliares', 'Auxiliares (2)'],
                        ['all', `Todas (${ROUTE_CATALOG.length})`],
                      ] as const
                    ).map(([groupKey, label]) => {
                      const isActive = explorerGroup === groupKey;
                      return (
                        <button
                          key={groupKey}
                          type="button"
                          onClick={() => setExplorerGroup(groupKey)}
                          className={`relative px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-display font-bold cursor-pointer whitespace-nowrap text-center shrink-0 transition-colors ${
                            isActive
                              ? 'text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="explorerGroup"
                              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                              className="absolute inset-0 rounded-xl sm:rounded-full bg-[#0F172A] dark:bg-gradient-to-r dark:from-[#00B894] dark:to-[#00CEC9] border-b-[2px] border-black dark:border-emerald-700 shadow-sm"
                            />
                          )}
                          <span className="relative z-10">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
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
                        className={`btn-3d px-3 py-1.5 rounded-2xl border-2 border-b-[3px] text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'text-white shadow-md border-black/25'
                            : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-slate-200 border-b-slate-300 dark:border-slate-700 hover:border-slate-300'
                        }`}
                        style={
                          isSelected
                            ? { backgroundColor: route.color }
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
                            className={`text-[10px] font-medium ${
                              isSelected ? 'text-white/90' : 'text-slate-400'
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
                          <span className="hidden sm:inline font-normal text-[11px] opacity-95 max-w-[140px] truncate">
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
                      className="px-3 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 hover:opacity-90 transition-all"
                    >
                      Ver todas
                    </button>
                  )}
                </div>

                {previewRouteMeta && (
                  <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-900/80 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="px-2.5 py-0.5 rounded-full text-white text-[11px] font-bold shrink-0"
                          style={{ backgroundColor: previewRouteMeta.color }}
                        >
                          {previewRouteMeta.code}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white text-sm">
                          {liveCorridas[previewRouteMeta.code]?.routeName || previewRouteMeta.name}
                        </span>
                        <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                          · {previewRouteStopsCount} paradas · Cada{' '}
                          {liveCorridas[previewRouteMeta.code]?.frequencyMinutes ??
                            previewRouteMeta.defaultFrequencyMin}{' '}
                          min ({liveCorridas[previewRouteMeta.code]?.firstRun ?? previewRouteMeta.firstRun}–
                          {liveCorridas[previewRouteMeta.code]?.lastRun ?? previewRouteMeta.lastRun})
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <strong className="text-slate-900 dark:text-white">Recorrido:</strong> {previewRouteMeta.corridorSummary}
                      </p>
                      {previewRouteMeta.colonias.length > 0 && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          <strong className="text-slate-700 dark:text-slate-200">Colonias:</strong>{' '}
                          {previewRouteMeta.colonias.slice(0, 6).join(' · ')}
                          {previewRouteMeta.colonias.length > 6
                            ? ` (+${previewRouteMeta.colonias.length - 6} más)`
                            : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      {previewRouteTracesCount > 1 && (
                        <div className="inline-flex rounded-full bg-slate-200/70 dark:bg-slate-800 p-0.5 shrink-0">
                          {(['all', 1, 2] as const).map((v) => (
                            <button
                              key={String(v)}
                              type="button"
                              onClick={() => setSelectedVariant(v)}
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                                selectedVariant === v
                                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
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
                        className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 transition-colors"
                      >
                        {speakingId === `map-route-${previewRouteMeta.code}` ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
                        className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 text-white text-xs font-semibold cursor-pointer shadow-sm hover:opacity-95 transition-opacity"
                      >
                        Ver paradas
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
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
    </MotionConfig>
  );
}
