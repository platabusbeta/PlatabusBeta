import L from 'leaflet';
import {
  Crosshair,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRouteColor,
  PLATABUS_NETWORK,
  ROUTE_BY_CODE,
} from '../data/platabusNetwork';
import {
  MapFocusTarget,
  RouteCategory,
  TripPlan,
  TripRideSegment,
  TripWalkSegment,
} from '../types/transit';
import {
  sampleDirectionalArrows,
  selectKeyNumberedStopsForRoute,
  selectKeyNumberedStopsForTrip,
} from '../utils/mapOverlay';
import { buildGoogleMapsStopUrl, formatDistance, getStopsForRoute } from '../utils/routing';

type BasemapId = 'osm' | 'esri_street' | 'satellite';
type PickTarget = 'origin' | 'dest' | 'location' | null;

const NETWORK_BOUNDS: L.LatLngBoundsExpression = [
  [22.694, -102.666],
  [22.794, -102.470],
];

// Pan/zoom boundary covering Zacatecas–Guadalupe, Morelos, Parque Industrial Calera, Aeropuerto (ZCL), and Trancoso
const SERVICE_AREA_MAX_BOUNDS: L.LatLngBoundsExpression = [
  [22.670, -102.740],
  [22.960, -102.320],
];

interface TransitMapProps {
  visibleCategories: Record<RouteCategory, boolean>;
  showExistingStops: boolean;
  showProposedStops: boolean;
  accessibleOnly: boolean;
  selectedRouteCode: string | null;
  selectedVariant: number | 'all';
  originStopIdx: number | null;
  destStopIdx: number | null;
  activePlan: TripPlan | null;
  pickTarget: PickTarget;
  userLocation: { lat: number; lng: number; label: string } | null;
  focusTarget: MapFocusTarget | null;
  themeMode?: 'blanco' | 'negro';
  onSelectOrigin: (stopIdx: number) => void;
  onSelectDest: (stopIdx: number) => void;
  onMapPickLocation: (lat: number, lng: number) => void;
  onCancelPick: () => void;
  onToggleFavoriteStop: (stopIdx: number) => void;
  favoriteStopCodes: string[];
  floatingControls?: ReactNode;
}

const BASEMAPS: Record<
  BasemapId,
  { label: string; url: string; attribution: string }
> = {
  osm: {
    label: 'Mapa Calles',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  esri_street: {
    label: 'Mapa Vial Esri',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
  satellite: {
    label: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
};

function buildStopPopupElement(
  stopIdx: number,
  isFav: boolean,
  callbacks: {
    onSelectOrigin: (idx: number) => void;
    onSelectDest: (idx: number) => void;
    onToggleFavoriteStop: (idx: number) => void;
  }
): HTMLElement {
  const stop = PLATABUS_NETWORK.stops[stopIdx];
  const routeTags = Array.from(
    new Set(stop.traces.map((ti) => PLATABUS_NETWORK.traces[ti]?.code).filter(Boolean))
  ).join(', ');

  const popupNode = document.createElement('div');
  popupNode.className = 'min-w-[220px] space-y-2 text-slate-900 dark:text-white';

  const typeText = stop.isTerminal
    ? 'Terminal Oficial PlataBús'
    : stop.code.startsWith('SU-TAC-')
      ? 'Parada Suburbana Tacoaleche (morado)'
      : stop.code.startsWith('SU-TR-')
        ? 'Parada Suburbana Trancoso (azul)'
        : stop.code.startsWith('SU-')
          ? 'Parada Ruta Aeropuerto (negro)'
          : stop.official
            ? 'Parada oficial'
            : 'Parada alimentadora (rosa)';

  popupNode.innerHTML = `
    <div>
      <div class="text-[11px] font-semibold uppercase tracking-wide ${
        stop.isTerminal ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-zinc-400'
      }">${stop.code} · ${typeText}</div>
      <div class="text-sm font-bold text-slate-900 dark:text-white leading-snug mt-0.5">${stop.name}</div>
      ${
        stop.terminalAddress
          ? `<div class="text-xs text-slate-600 dark:text-zinc-300 mt-0.5">${stop.terminalAddress}</div>`
          : ''
      }
      ${
        stop.coloniaHint && !stop.isTerminal
          ? `<div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Zona: ${stop.coloniaHint.split(' · ').slice(0, 2).join(', ')}</div>`
          : ''
      }
      ${routeTags ? `<div class="text-xs text-slate-700 dark:text-zinc-200 font-medium mt-1">Rutas: ${routeTags}</div>` : ''}
    </div>
  `;

  const actions = document.createElement('div');
  actions.className = 'flex flex-wrap gap-1.5 pt-1';

  const btnOrig = document.createElement('button');
  btnOrig.type = 'button';
  btnOrig.textContent = 'Origen';
  btnOrig.className =
    'px-2.5 py-1 rounded-lg bg-[#00736B] text-white text-xs font-medium cursor-pointer hover:bg-[#005F58]';
  btnOrig.onclick = () => callbacks.onSelectOrigin(stopIdx);

  const btnDest = document.createElement('button');
  btnDest.type = 'button';
  btnDest.textContent = 'Destino';
  btnDest.className =
    'px-2.5 py-1 rounded-lg bg-rose-500 text-white text-xs font-medium cursor-pointer hover:bg-rose-600';
  btnDest.onclick = () => callbacks.onSelectDest(stopIdx);

  const btnFav = document.createElement('button');
  btnFav.type = 'button';
  btnFav.textContent = isFav ? '★ Guardada' : '☆ Guardar';
  btnFav.className =
    'px-2.5 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#1E3240] text-[#0B1F2E] dark:text-white text-xs font-medium cursor-pointer hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]';
  btnFav.onclick = () => callbacks.onToggleFavoriteStop(stopIdx);

  const gmapsLink = document.createElement('a');
  gmapsLink.href = buildGoogleMapsStopUrl(stop.ll);
  gmapsLink.target = '_blank';
  gmapsLink.rel = 'noopener noreferrer';
  gmapsLink.textContent = 'Google Maps';
  gmapsLink.className =
    'px-2.5 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#1E3240] text-[#0B1F2E] dark:text-white text-xs font-medium hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] inline-block';

  actions.append(btnOrig, btnDest, btnFav, gmapsLink);
  popupNode.append(actions);
  return popupNode;
}

function createArrowDivIcon(bearingDeg: number, accentColor: string): L.DivIcon {
  return L.divIcon({
    className: 'platabus-direction-arrow',
    html: `
      <div style="width:20px;height:20px;display:flex;align-items:center;justify-content:center;transform:rotate(${bearingDeg}deg);pointer-events:none;">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,0.45));">
          <path d="M8 1.5L13.5 13.5L8 10.6L2.5 13.5Z" fill="#FFFFFF" stroke="${accentColor}" stroke-width="1.6" stroke-linejoin="round" />
        </svg>
      </div>
    `,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function createNumberedStopIcon(
  num: number,
  color: string,
  role: 'origin' | 'transfer' | 'waypoint' | 'dest'
): L.DivIcon {
  const size = role === 'origin' || role === 'dest' ? 26 : role === 'transfer' ? 24 : 20;
  const fontSize = role === 'origin' || role === 'dest' ? 12 : 11;
  const badgeTag =
    role === 'origin' ? 'SALIDA' : role === 'dest' ? 'LLEGADA' : '';

  return L.divIcon({
    className: 'platabus-numbered-stop',
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;cursor:pointer;">
        <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#FFFFFF;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(11,31,46,0.38);display:flex;align-items:center;justify-content:center;font-family:'DM Sans','Plus Jakarta Sans',system-ui,sans-serif;font-weight:800;font-size:${fontSize}px;line-height:1;">
          ${num}
        </div>
        ${
          badgeTag
            ? `<div style="position:absolute;top:-16px;left:50%;transform:translateX(-50%);padding:1px 5px;border-radius:4px;background:${color};color:#FFFFFF;border:1px solid #FFFFFF;font-size:9px;font-weight:800;letter-spacing:0.03em;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.35);">${badgeTag}</div>`
            : ''
        }
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function TransitMap({
  visibleCategories,
  showExistingStops,
  showProposedStops,
  accessibleOnly,
  selectedRouteCode,
  selectedVariant,
  originStopIdx,
  destStopIdx,
  activePlan,
  pickTarget,
  userLocation,
  focusTarget,
  themeMode = 'blanco',
  onSelectOrigin,
  onSelectDest,
  onMapPickLocation,
  onCancelPick,
  onToggleFavoriteStop,
  favoriteStopCodes,
  floatingControls,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const svgRendererRef = useRef<L.SVG | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const terminalsLayerRef = useRef<L.LayerGroup | null>(null);
  const tripLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const focusLayerRef = useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = useState<BasemapId>('osm');
  const [isExpanded, setIsExpanded] = useState(false);

  const callbacksRef = useRef({
    pickTarget,
    onSelectOrigin,
    onSelectDest,
    onMapPickLocation,
    onCancelPick,
    onToggleFavoriteStop,
  });
  callbacksRef.current = {
    pickTarget,
    onSelectOrigin,
    onSelectDest,
    onMapPickLocation,
    onCancelPick,
    onToggleFavoriteStop,
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.758, -102.56],
      zoom: 12,
      minZoom: 10,
      maxZoom: 18,
      maxBounds: SERVICE_AREA_MAX_BOUNDS,
      maxBoundsViscosity: 1.0,
      bounceAtZoomLimits: false,
      worldCopyJump: false,
      zoomControl: true,
      preferCanvas: true,
    });
    map.fitBounds(NETWORK_BOUNDS, { padding: [22, 22], maxZoom: 12 });
    const clampServiceMinZoom = () => {
      const fitted = map.getBoundsZoom(NETWORK_BOUNDS, false);
      const nextMinZoom = Math.max(10, Math.min(12, fitted));
      map.setMinZoom(nextMinZoom);
      if (map.getZoom() < nextMinZoom) {
        map.setZoom(nextMinZoom, { animate: false });
      }
    };
    clampServiceMinZoom();

    const initialTile = L.tileLayer(BASEMAPS.osm.url, {
      attribution: BASEMAPS.osm.attribution,
      maxZoom: 18,
    }).addTo(map);

    tileLayerRef.current = initialTile;
    svgRendererRef.current = L.svg({ padding: 0.5 }).addTo(map);
    routesLayerRef.current = L.layerGroup().addTo(map);
    stopsLayerRef.current = L.layerGroup().addTo(map);
    tripLayerRef.current = L.layerGroup().addTo(map);
    terminalsLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    focusLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (callbacksRef.current.pickTarget === 'location') {
        callbacksRef.current.onMapPickLocation(e.latlng.lat, e.latlng.lng);
      }
    });

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false, animate: false });
      clampServiceMinZoom();
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = BASEMAPS[basemap];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 18,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [basemap]);

  // Update cursor when picking a point
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = pickTarget ? 'crosshair' : '';
  }, [pickTarget]);

  // Render focused Colonia / Zone target cleanly without GPS interference
  useEffect(() => {
    const map = mapRef.current;
    const layer = focusLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!focusTarget) return;

    const targetZoom = focusTarget.zoom ?? 15;
    map.setView(focusTarget.coords, targetZoom, { animate: true });

    // Large zone highlight circle
    L.circle(focusTarget.coords, {
      radius: 260,
      color: themeMode === 'negro' ? '#FFFFFF' : '#0F172A',
      weight: 2.5,
      dashArray: '6 5',
      fillColor: '#16A34A',
      fillOpacity: 0.16,
    }).addTo(layer);

    // Clear central marker + permanent tooltip/popup label
    const pin = L.circleMarker(focusTarget.coords, {
      radius: 8,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#16A34A',
      fillOpacity: 1,
    }).addTo(layer);

    if (focusTarget.label) {
      pin.bindPopup(
        `<div class="text-xs font-bold text-slate-900 dark:text-white">Zona: ${focusTarget.label}</div>`
      );
      pin.bindTooltip(focusTarget.label, {
        permanent: true,
        direction: 'top',
        offset: [0, -10],
      });
    }
  }, [focusTarget, themeMode]);

  // Render user GPS location independently from focusTarget
  useEffect(() => {
    const layer = userLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    if (!userLocation) return;

    L.circleMarker([userLocation.lat, userLocation.lng], {
      radius: 9,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#2563EB',
      fillOpacity: 1,
    })
      .bindTooltip(userLocation.label)
      .addTo(layer);

    map.setView([userLocation.lat, userLocation.lng], 14, { animate: true });
  }, [userLocation]);

  const favoriteSet = useMemo(() => new Set(favoriteStopCodes), [favoriteStopCodes]);

  // Render network routes (background on fast canvas, focused route on animated SVG layer)
  useEffect(() => {
    const map = mapRef.current;
    const layer = routesLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const svgRenderer = svgRendererRef.current ?? undefined;
    const focusTraceBounds: L.LatLngBoundsExpression[] = [];

    PLATABUS_NETWORK.traces.forEach((trace) => {
      const isFocused = selectedRouteCode === trace.code;
      const matchesVariant =
        selectedVariant === 'all' || trace.variant === selectedVariant;

      const routeColor = getRouteColor(trace.code, trace.category);

      if (selectedRouteCode && !isFocused) {
        if (!activePlan && visibleCategories[trace.category]) {
          L.polyline(trace.line, {
            color: routeColor,
            weight: 2,
            opacity: 0.14,
          }).addTo(layer);
        }
        return;
      }

      if (activePlan && !selectedRouteCode) {
        if (visibleCategories[trace.category]) {
          L.polyline(trace.line, {
            color: routeColor,
            weight: 2,
            opacity: 0.12,
          }).addTo(layer);
        }
        return;
      }

      if (!selectedRouteCode && !visibleCategories[trace.category]) return;
      if (isFocused && !matchesVariant) return;

      const baseColor = routeColor;

      if (isFocused) {
        // Outer white halo
        L.polyline(trace.line, {
          renderer: svgRenderer,
          color: '#FFFFFF',
          weight: 10,
          opacity: 0.92,
        }).addTo(layer);

        // Main vivid route line
        const line = L.polyline(trace.line, {
          renderer: svgRenderer,
          color: baseColor,
          weight: 6.5,
          opacity: 0.98,
        }).addTo(layer);

        // Animated flow overlay
        L.polyline(trace.line, {
          renderer: svgRenderer,
          color: '#FFFFFF',
          weight: 2.8,
          dashArray: '10 14',
          opacity: 0.88,
          className: 'platabus-route-flow',
          interactive: false,
        }).addTo(layer);

        line.bindTooltip(
          `${trace.code} · ${trace.name} (Trazado ${trace.variant})`,
          { sticky: true }
        );

        const arrows = sampleDirectionalArrows(trace.line, 480, 10);
        arrows.forEach((arr) => {
          L.marker([arr.lat, arr.lng], {
            icon: createArrowDivIcon(arr.bearingDeg, baseColor),
            interactive: false,
            zIndexOffset: 700,
          }).addTo(layer);
        });

        focusTraceBounds.push(trace.line);
      } else {
        if (trace.category === 'aeropuerto' || trace.category === 'suburbana') {
          L.polyline(trace.line, {
            color: '#FFFFFF',
            weight: 6.5,
            opacity: 0.85,
            interactive: false,
          }).addTo(layer);
        }
        const line = L.polyline(trace.line, {
          color: baseColor,
          weight:
            trace.category === 'troncal'
              ? 4.5
              : trace.category === 'aeropuerto' || trace.category === 'suburbana'
                ? 4
                : 3,
          opacity:
            trace.category === 'aeropuerto' || trace.category === 'suburbana'
              ? 0.94
              : 0.82,
        }).addTo(layer);

        line.bindTooltip(
          `${trace.code} · ${trace.name} (Trazado ${trace.variant})`,
          { sticky: true }
        );
      }
    });

    if (selectedRouteCode && !activePlan) {
      const routeMeta = ROUTE_BY_CODE[selectedRouteCode];
      const variantArg = selectedVariant === 'all' ? 1 : selectedVariant;
      const routeStops = getStopsForRoute(selectedRouteCode, variantArg);
      const numberedStops = selectKeyNumberedStopsForRoute(
        routeStops,
        routeMeta?.color ?? '#0F172A',
        8
      );
      numberedStops.forEach((m) => {
        if (m.stop.isTerminal && (m.role === 'origin' || m.role === 'dest')) {
          return;
        }
        const marker = L.marker(m.stop.ll, {
          icon: createNumberedStopIcon(m.number, m.color, m.role),
          zIndexOffset: 840,
        });
        marker.bindTooltip(`${m.number}. ${m.stop.name} (${m.stop.code})`);
        marker.bindPopup(
          buildStopPopupElement(m.stopIdx, favoriteSet.has(m.stop.code), callbacksRef.current)
        );
        marker.addTo(layer);
      });
    }

    if (selectedRouteCode && focusTraceBounds.length > 0 && !activePlan) {
      const allPts = focusTraceBounds.flat();
      map.fitBounds(L.latLngBounds(allPts as [number, number][]), {
        padding: [36, 36],
        animate: true,
      });
    }
  }, [visibleCategories, selectedRouteCode, selectedVariant, activePlan, favoriteSet]);

  useEffect(() => {
    const layer = stopsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (activePlan && !selectedRouteCode) return;

    const selectedTraceIdxs = selectedRouteCode
      ? new Set(
          PLATABUS_NETWORK.traces
            .map((t, idx) => ({ t, idx }))
            .filter(
              (x) =>
                x.t.code === selectedRouteCode &&
                (selectedVariant === 'all' || x.t.variant === selectedVariant)
            )
            .map((x) => x.idx)
        )
      : null;

    PLATABUS_NETWORK.stops.forEach((stop, stopIdx) => {
      if (stop.isTerminal) return; // Rendered separately with custom Terminal T symbol
      if (accessibleOnly && !stop.accessible) return;

      const belongsToSelected = selectedTraceIdxs
        ? stop.traces.some((ti) => selectedTraceIdxs.has(ti))
        : true;

      if (selectedRouteCode && !belongsToSelected) return;

      if (!selectedRouteCode) {
        if (stop.official && !showExistingStops) return;
        if (!stop.official && !showProposedStops) return;

        const hasVisibleTrace =
          stop.traces.length === 0 ||
          stop.traces.some((ti) => {
            const tr = PLATABUS_NETWORK.traces[ti];
            return tr && visibleCategories[tr.category];
          });
        if (!hasVisibleTrace && !pickTarget) return;
      }

      const isOrigin = originStopIdx === stopIdx;
      const isDest = destStopIdx === stopIdx;

      const isSuStop = stop.code.startsWith('SU-');
      const fillColor = isOrigin
        ? '#16A34A'
        : isDest
          ? '#DC2626'
          : isSuStop
            ? '#111827'
            : stop.official
              ? '#0F172A'
              : '#DB2777';

      const marker = L.circleMarker(stop.ll, {
        radius: isOrigin || isDest ? 8 : isSuStop ? 6.5 : stop.official ? 5.5 : 4,
        color: '#FFFFFF',
        weight: stop.official || isOrigin || isDest ? 2 : 1.4,
        fillColor,
        fillOpacity: stop.official || isOrigin || isDest ? 0.96 : 0.92,
      });

      const popupNode = buildStopPopupElement(stopIdx, favoriteSet.has(stop.code), callbacksRef.current);

      marker.on('click', () => {
        if (callbacksRef.current.pickTarget === 'origin') {
          callbacksRef.current.onSelectOrigin(stopIdx);
          callbacksRef.current.onCancelPick();
          return;
        }
        if (callbacksRef.current.pickTarget === 'dest') {
          callbacksRef.current.onSelectDest(stopIdx);
          callbacksRef.current.onCancelPick();
          return;
        }
      });

      marker.bindTooltip(`${stop.name} (${stop.code})`);
      marker.bindPopup(popupNode);
      marker.addTo(layer);
    });
  }, [
    showExistingStops,
    showProposedStops,
    accessibleOnly,
    visibleCategories,
    selectedRouteCode,
    selectedVariant,
    originStopIdx,
    destStopIdx,
    activePlan,
    pickTarget,
    favoriteSet,
  ]);

  // Always render Official Terminals with centered Terminal (T) Symbols
  useEffect(() => {
    const layer = terminalsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    PLATABUS_NETWORK.stops.forEach((stop, stopIdx) => {
      if (!stop.isTerminal) return;

      const isOrigin = originStopIdx === stopIdx;
      const isDest = destStopIdx === stopIdx;
      const bgColor = isOrigin
        ? '#00736B'
        : isDest
          ? '#E11D48'
          : '#0B1F2E';

      const icon = L.divIcon({
        className: 'platabus-terminal-marker',
        html: `
          <div style="position:relative;width:28px;height:28px;cursor:pointer;">
            <div style="width:28px;height:28px;border-radius:8px;background:${bgColor};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;font-weight:800;font-size:13px;letter-spacing:-0.02em;">
              T
            </div>
            <div style="position:absolute;top:30px;left:50%;transform:translateX(-50%);padding:1px 6px;border-radius:4px;background:rgba(15,23,42,0.94);color:#ffffff;border:1px solid rgba(255,255,255,0.85);font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.3);">
              ${stop.terminalShortName ?? stop.name}
            </div>
          </div>
        `,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker(stop.ll, { icon, zIndexOffset: 900 });
      const popupNode = buildStopPopupElement(stopIdx, favoriteSet.has(stop.code), callbacksRef.current);

      marker.on('click', () => {
        if (callbacksRef.current.pickTarget === 'origin') {
          callbacksRef.current.onSelectOrigin(stopIdx);
          callbacksRef.current.onCancelPick();
          return;
        }
        if (callbacksRef.current.pickTarget === 'dest') {
          callbacksRef.current.onSelectDest(stopIdx);
          callbacksRef.current.onCancelPick();
          return;
        }
      });

      marker.bindTooltip(`${stop.name} · ${stop.terminalAddress ?? ''}`);
      marker.bindPopup(popupNode);
      marker.addTo(layer);
    });
  }, [originStopIdx, destStopIdx, favoriteSet]);

  // Render active planned trip dynamically with animated flow, directional arrows, and numbered stops
  useEffect(() => {
    const map = mapRef.current;
    const layer = tripLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (!activePlan) return;

    const svgRenderer = svgRendererRef.current ?? undefined;
    const boundsPts: [number, number][] = [];

    // 1. Render all bus ride segments first (solid color + animated flow + directional arrows stopped before ends)
    activePlan.segments.forEach((seg) => {
      if (seg.type !== 'ride') return;
      const rSeg = seg as TripRideSegment;
      boundsPts.push(...rSeg.line);

      // Crisp outer halo for contrast across all map tiles
      L.polyline(rSeg.line, {
        renderer: svgRenderer,
        color: '#FFFFFF',
        weight: 10.5,
        opacity: 0.94,
      }).addTo(layer);

      // Solid category color track (Verde Troncal / Rosa Alimentadora / Negro Aeropuerto)
      L.polyline(rSeg.line, {
        renderer: svgRenderer,
        color: rSeg.color,
        weight: 7,
        opacity: 0.98,
      })
        .bindTooltip(`${rSeg.routeCode} · ${rSeg.routeName}`)
        .addTo(layer);

      // Animated moving flow dashes indicating bus direction of travel
      L.polyline(rSeg.line, {
        renderer: svgRenderer,
        color: '#FFFFFF',
        weight: 3,
        dashArray: '10 14',
        opacity: 0.9,
        className: 'platabus-route-flow',
        interactive: false,
      }).addTo(layer);

      // Directional chevrons rotated along exact bus heading, stopping cleanly before transfer/walk endpoints
      sampleDirectionalArrows(rSeg.line, 340, 12, 85).forEach((arr) => {
        L.marker([arr.lat, arr.lng], {
          icon: createArrowDivIcon(arr.bearingDeg, rSeg.color),
          interactive: false,
          zIndexOffset: 750,
        }).addTo(layer);
      });

      // Subtle dots for intermediate ride stops (highlight Parque Industrial SU-PIN)
      rSeg.intermediateStopIndices.forEach((sIdx) => {
        const st = PLATABUS_NETWORK.stops[sIdx];
        const isParkStop = st.code === 'SU-PIN';
        L.circleMarker(st.ll, {
          radius: isParkStop ? 6 : 3.8,
          color: '#FFFFFF',
          weight: isParkStop ? 2 : 1.5,
          fillColor: rSeg.color,
          fillOpacity: 1,
        })
          .bindTooltip(isParkStop ? `Parada clave: ${st.name}` : st.name)
          .addTo(layer);
      });
    });

    // 2. Render walking segments on top as static dashed lines WITHOUT directional arrows
    activePlan.segments.forEach((seg) => {
      if (seg.type !== 'walk') return;
      const wSeg = seg as TripWalkSegment;
      const a = PLATABUS_NETWORK.stops[wSeg.fromStopIdx].ll;
      const b = PLATABUS_NETWORK.stops[wSeg.toStopIdx].ll;
      const walkPath = wSeg.path && wSeg.path.length >= 2 ? wSeg.path : [a, b];
      boundsPts.push(...walkPath);

      L.polyline(walkPath, {
        renderer: svgRenderer,
        color: '#FFFFFF',
        weight: 7.5,
        opacity: 0.96,
        lineCap: 'butt',
        lineJoin: 'round',
        interactive: false,
      }).addTo(layer);

      L.polyline(walkPath, {
        renderer: svgRenderer,
        color: '#D97706',
        dashArray: '8 7',
        weight: 4.2,
        opacity: 1,
        lineCap: 'butt',
        lineJoin: 'round',
      })
        .bindTooltip(`Caminata (a pie): ${wSeg.label} (${formatDistance(wSeg.distanceMeters)})`)
        .addTo(layer);
    });

    // Render sequential numbered key stops (1 = Origen, 2..N-1 = Transbordos/Guía, N = Destino)
    const numberedStops = selectKeyNumberedStopsForTrip(activePlan, PLATABUS_NETWORK.stops);
    numberedStops.forEach((m) => {
      const roleLabel =
        m.role === 'origin'
          ? 'Inicio'
          : m.role === 'dest'
            ? 'Destino'
            : m.routeCode
              ? `Parada ${m.routeCode}`
              : 'Transbordo';
      const marker = L.marker(m.stop.ll, {
        icon: createNumberedStopIcon(m.number, m.color, m.role),
        zIndexOffset: m.role === 'origin' || m.role === 'dest' ? 960 : 940,
      });
      if (m.stop.isTerminal && m.role === 'transfer') {
        marker.setIcon(
          L.divIcon({
            className: 'platabus-numbered-stop',
            html: `
              <div style="width:24px;height:24px;border-radius:9999px;background:${m.color};color:#FFFFFF;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(11,31,46,0.38);display:flex;align-items:center;justify-content:center;font-family:'DM Sans','Plus Jakarta Sans',system-ui,sans-serif;font-weight:800;font-size:11px;line-height:1;">
                ${m.number}
              </div>
            `,
            iconSize: [24, 24],
            iconAnchor: [-8, 28],
          })
        );
      }
      marker.bindTooltip(`${m.number}. ${roleLabel}: ${m.stop.name} (${m.stop.code})`);
      marker.bindPopup(
        buildStopPopupElement(m.stopIdx, favoriteSet.has(m.stop.code), callbacksRef.current)
      );
      marker.addTo(layer);
    });

    if (boundsPts.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [42, 42], animate: true });
    }
  }, [activePlan, favoriteSet]);

  const handleResetView = () => {
    mapRef.current?.fitBounds(NETWORK_BOUNDS, {
      padding: [22, 22],
      maxZoom: 12,
      animate: true,
    });
  };

  const mapCenterStopUrl = useMemo(() => {
    const ll: [number, number] = focusTarget?.coords ?? [22.765, -102.555];
    return `https://www.google.com/maps/@${ll[0]},${ll[1]},13z`;
  }, [focusTarget]);

  return (
    <div
      className={`relative bg-[#E6EEEE] dark:bg-[#0B1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm overflow-hidden flex flex-col ${
        basemap === 'satellite' ? 'map-basemap-satellite' : 'map-basemap-streets'
      } ${
        isExpanded
          ? 'fixed inset-3 z-50 shadow-2xl'
          : 'h-[500px] lg:h-[calc(100vh-146px)] min-h-[460px]'
      }`}
    >
      {/* Map top overlay controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white/95 dark:bg-[#0D1B26]/95 backdrop-blur-sm border-b border-[#E2EAEA] dark:border-[#1E3240] z-20">
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 max-w-full">
          <Layers className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setBasemap(id)}
              className={`px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                basemap === id
                  ? 'bg-[#00736B] text-white shadow-xs'
                  : 'bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-slate-200 hover:bg-[#E6EEEE] dark:hover:bg-[#172C3D]'
              }`}
            >
              {BASEMAPS[id].label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 max-w-full">
          {pickTarget && (
            <button
              type="button"
              onClick={onCancelPick}
              className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 inline mr-1" />
              Cancelar selección
            </button>
          )}
          <a
            href={mapCenterStopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1 rounded-xl text-xs font-medium bg-white dark:bg-[#10202D] border border-[#DCE6E6] dark:border-[#1E3240] text-[#0B1F2E] dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-2xs transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#00736B] dark:text-teal-400" />
            Google Maps
          </a>
          <button
            type="button"
            onClick={handleResetView}
            title="Centrar mapa en Zacatecas–Guadalupe"
            aria-label="Centrar mapa en Zacatecas–Guadalupe"
            className="p-1.5 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer shadow-2xs transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            aria-label={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            className="p-1.5 rounded-xl border border-[#DCE6E6] dark:border-[#1E3240] bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer shadow-2xs transition-colors"
          >
            {isExpanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Pick instruction ribbon */}
      {pickTarget && (
        <div className="bg-[#00736B] text-white text-xs px-3.5 py-2 flex items-center justify-between z-20">
          <span>
            {pickTarget === 'origin'
              ? 'Haz clic en una parada o terminal del mapa para fijarla como Origen.'
              : pickTarget === 'dest'
                ? 'Haz clic en una parada o terminal del mapa para fijarla como Destino.'
                : 'Haz clic en cualquier calle o punto del mapa para buscar paradas cercanas.'}
          </span>
          <button
            type="button"
            onClick={onCancelPick}
            className="underline font-semibold cursor-pointer ml-2 shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Focused Zone Ribbon */}
      {focusTarget?.label && !activePlan && !selectedRouteCode && (
        <div className="bg-emerald-50 dark:bg-[#10202D] border-b border-emerald-200/80 dark:border-[#1E3240] text-[#0B1F2E] dark:text-white text-xs px-3.5 py-1.5 flex items-center justify-between z-20">
          <span className="truncate font-medium">
            Zona enfocada: <b>{focusTarget.label}</b>
          </span>
          <button
            type="button"
            onClick={handleResetView}
            className="text-[#00736B] dark:text-teal-400 underline font-semibold cursor-pointer ml-2 shrink-0"
          >
            Ver red completa
          </button>
        </div>
      )}

      {/* Map canvas with optional floating layer controls */}
      <div className="relative flex-1 flex flex-col min-h-0">
        {floatingControls && (
          <div className="absolute top-3 left-12 right-2 sm:left-14 sm:right-3 z-20 pointer-events-none flex justify-start">
            <div className="pointer-events-auto max-w-full min-w-0">
              {floatingControls}
            </div>
          </div>
        )}
        {/* Leaflet Canvas (keep className static so React never strips Leaflet classes) */}
        <div ref={containerRef} className="w-full flex-1 z-10" />
      </div>

      {/* Bottom Legend Bar */}
      <div className="bg-white/95 dark:bg-[#0D1B26]/95 backdrop-blur-sm border-t border-[#E2EAEA] dark:border-[#1E3240] px-3.5 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs z-20">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
            <span className="w-4 h-1 rounded-full bg-[#DB2777] inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#DB2777] border border-white ring-1 ring-[#DB2777] inline-block" />
            Alimentadora / Auxiliar (Rosa)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
            <span className="w-4 h-1.5 rounded-full bg-[#16A34A] inline-block" />
            Troncal (Verde)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
            <span className="w-4 h-1.5 rounded-full bg-[#111827] border border-white ring-1 ring-slate-400 inline-block" />
            Aeropuerto (Negro)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
            <span className="w-4 h-1.5 rounded-full bg-[#2563EB] inline-block" />
            Trancoso (Azul)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
            <span className="w-4 h-1.5 rounded-full bg-[#7C3AED] inline-block" />
            Tacoaleche (Morado)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
            <span className="w-4 h-4 rounded-md bg-[#0B1F2E] dark:bg-teal-500 text-white text-[10px] font-extrabold inline-flex items-center justify-center">
              T
            </span>
            Terminales oficiales
          </span>
          {activePlan && activePlan.segments.some((s) => s.type === 'walk') && (
            <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="w-5 border-t-[3px] border-dashed border-amber-600 inline-block"
              />
              Caminata (líneas, sin flechas)
            </span>
          )}
          {(activePlan || selectedRouteCode) && (
            <span className="inline-flex items-center gap-1.5 font-medium text-[#0B1F2E] dark:text-slate-100 whitespace-nowrap">
              <span className="w-4 h-4 rounded-full bg-[#00736B] text-white text-[10px] font-extrabold font-mono-num inline-flex items-center justify-center">
                1
              </span>
              Orden de paradas y sentido (camión)
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
          Toca cualquier parada, terminal o trazo para ver detalles
        </span>
      </div>
    </div>
  );
}
