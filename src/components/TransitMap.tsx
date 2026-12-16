import L from 'leaflet';
import {
  Crosshair,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_COLORS,
  PLATABUS_NETWORK,
} from '../data/platabusNetwork';
import {
  RouteCategory,
  TripPlan,
  TripRideSegment,
  TripWalkSegment,
} from '../types/transit';
import { buildGoogleMapsStopUrl, formatDistance } from '../utils/routing';

type BasemapId = 'osm' | 'esri_street' | 'satellite';
type PickTarget = 'origin' | 'dest' | 'location' | null;

const NETWORK_BOUNDS: L.LatLngBoundsExpression = [
  [22.695, -102.656],
  [22.794, -102.470],
];

// Hard pan/zoom boundary around Zacatecas–Guadalupe so the map never drifts to other states
const SERVICE_AREA_MAX_BOUNDS: L.LatLngBoundsExpression = [
  [22.675, -102.685],
  [22.815, -102.440],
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
  focusCoords: [number, number] | null;
  onSelectOrigin: (stopIdx: number) => void;
  onSelectDest: (stopIdx: number) => void;
  onMapPickLocation: (lat: number, lng: number) => void;
  onCancelPick: () => void;
  onToggleFavoriteStop: (stopIdx: number) => void;
  favoriteStopCodes: string[];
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
  popupNode.className = 'min-w-[220px] space-y-2 text-slate-900';

  const typeText = stop.isTerminal
    ? 'Terminal Oficial PlataBús'
    : stop.official
      ? 'Parada oficial'
      : 'Parada alimentadora (rosa)';

  popupNode.innerHTML = `
    <div>
      <div class="text-[11px] font-semibold uppercase tracking-wide ${
        stop.isTerminal ? 'text-emerald-700' : 'text-slate-500'
      }">${stop.code} · ${typeText}</div>
      <div class="text-sm font-bold text-slate-900 leading-snug mt-0.5">${stop.name}</div>
      ${
        stop.terminalAddress
          ? `<div class="text-xs text-slate-600 mt-0.5">${stop.terminalAddress}</div>`
          : ''
      }
      ${
        stop.coloniaHint && !stop.isTerminal
          ? `<div class="text-[11px] text-slate-500 mt-0.5">Zona: ${stop.coloniaHint.split(' · ').slice(0, 2).join(', ')}</div>`
          : ''
      }
      ${routeTags ? `<div class="text-xs text-slate-700 font-medium mt-1">Rutas: ${routeTags}</div>` : ''}
    </div>
  `;

  const actions = document.createElement('div');
  actions.className = 'flex flex-wrap gap-1.5 pt-1';

  const btnOrig = document.createElement('button');
  btnOrig.type = 'button';
  btnOrig.textContent = 'Origen';
  btnOrig.className =
    'px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-medium cursor-pointer hover:bg-emerald-700';
  btnOrig.onclick = () => callbacks.onSelectOrigin(stopIdx);

  const btnDest = document.createElement('button');
  btnDest.type = 'button';
  btnDest.textContent = 'Destino';
  btnDest.className =
    'px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-medium cursor-pointer hover:bg-rose-700';
  btnDest.onclick = () => callbacks.onSelectDest(stopIdx);

  const btnFav = document.createElement('button');
  btnFav.type = 'button';
  btnFav.textContent = isFav ? '★ Guardada' : '☆ Guardar';
  btnFav.className =
    'px-2.5 py-1 rounded border border-slate-300 text-slate-800 text-xs font-medium cursor-pointer hover:bg-slate-100';
  btnFav.onclick = () => callbacks.onToggleFavoriteStop(stopIdx);

  const gmapsLink = document.createElement('a');
  gmapsLink.href = buildGoogleMapsStopUrl(stop.ll);
  gmapsLink.target = '_blank';
  gmapsLink.rel = 'noopener noreferrer';
  gmapsLink.textContent = 'Google Maps';
  gmapsLink.className =
    'px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-100 inline-block';

  actions.append(btnOrig, btnDest, btnFav, gmapsLink);
  popupNode.append(actions);
  return popupNode;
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
  focusCoords,
  onSelectOrigin,
  onSelectDest,
  onMapPickLocation,
  onCancelPick,
  onToggleFavoriteStop,
  favoriteStopCodes,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const terminalsLayerRef = useRef<L.LayerGroup | null>(null);
  const tripLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);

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
      minZoom: 11,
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
      const nextMinZoom = Math.max(11, Math.min(12, fitted));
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
    routesLayerRef.current = L.layerGroup().addTo(map);
    stopsLayerRef.current = L.layerGroup().addTo(map);
    tripLayerRef.current = L.layerGroup().addTo(map);
    terminalsLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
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
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [basemap]);

  // Update cursor when picking a point
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = pickTarget ? 'crosshair' : '';
  }, [pickTarget]);

  // Handle focus coordinates (e.g. from Colonia search or Stop selection)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCoords) return;
    map.setView(focusCoords, 14, { animate: true });
  }, [focusCoords]);

  // Render network routes
  useEffect(() => {
    const map = mapRef.current;
    const layer = routesLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const focusTraceBounds: L.LatLngBoundsExpression[] = [];

    PLATABUS_NETWORK.traces.forEach((trace) => {
      const isFocused = selectedRouteCode === trace.code;
      const matchesVariant =
        selectedVariant === 'all' || trace.variant === selectedVariant;

      if (selectedRouteCode && !isFocused) {
        if (!activePlan && visibleCategories[trace.category]) {
          L.polyline(trace.line, {
            color: CATEGORY_COLORS[trace.category],
            weight: 2,
            opacity: 0.16,
          }).addTo(layer);
        }
        return;
      }

      if (activePlan && !selectedRouteCode) {
        if (visibleCategories[trace.category]) {
          L.polyline(trace.line, {
            color: CATEGORY_COLORS[trace.category],
            weight: 2,
            opacity: 0.14,
          }).addTo(layer);
        }
        return;
      }

      if (!selectedRouteCode && !visibleCategories[trace.category]) return;
      if (isFocused && !matchesVariant) return;

      const baseColor = CATEGORY_COLORS[trace.category];
      const baseWeight = isFocused
        ? 6
        : trace.category === 'troncal'
          ? 4.5
          : 3;

      const line = L.polyline(trace.line, {
        color: baseColor,
        weight: baseWeight,
        opacity: isFocused ? 0.98 : 0.8,
      }).addTo(layer);

      line.bindTooltip(
        `${trace.code} · ${trace.name} (Trazado ${trace.variant})`,
        { sticky: true }
      );

      if (isFocused) {
        focusTraceBounds.push(trace.line);
      }
    });

    if (selectedRouteCode && focusTraceBounds.length > 0 && !activePlan) {
      const allPts = focusTraceBounds.flat();
      map.fitBounds(L.latLngBounds(allPts as [number, number][]), {
        padding: [36, 36],
        animate: true,
      });
    }
  }, [visibleCategories, selectedRouteCode, selectedVariant, activePlan]);

  // Render stops (official + pink Alimentadora stop dots)
  const favoriteSet = useMemo(() => new Set(favoriteStopCodes), [favoriteStopCodes]);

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

      const fillColor = isOrigin
        ? '#16A34A'
        : isDest
          ? '#DC2626'
          : stop.official
            ? '#0F172A'
            : '#DB2777';

      const marker = L.circleMarker(stop.ll, {
        radius: isOrigin || isDest ? 8 : stop.official ? 5.5 : 4,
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

  // Always render Official Terminals with distinct Terminal (T) Symbols
  useEffect(() => {
    const layer = terminalsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    PLATABUS_NETWORK.stops.forEach((stop, stopIdx) => {
      if (!stop.isTerminal) return;

      const isOrigin = originStopIdx === stopIdx;
      const isDest = destStopIdx === stopIdx;
      const bgColor = isOrigin
        ? '#15803D'
        : isDest
          ? '#B91C1C'
          : '#0F172A';

      const icon = L.divIcon({
        className: 'platabus-terminal-marker',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
            <div style="width:28px;height:28px;border-radius:8px;background:${bgColor};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;font-weight:800;font-size:13px;letter-spacing:-0.02em;">
              T
            </div>
            <div style="margin-top:2px;padding:1px 6px;border-radius:4px;background:rgba(15,23,42,0.92);color:#ffffff;border:1px solid rgba(255,255,255,0.85);font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.3);">
              ${stop.terminalShortName ?? stop.name}
            </div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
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

  // Render active planned trip
  useEffect(() => {
    const map = mapRef.current;
    const layer = tripLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (!activePlan) return;

    const boundsPts: [number, number][] = [];

    activePlan.segments.forEach((seg) => {
      if (seg.type === 'walk') {
        const wSeg = seg as TripWalkSegment;
        const a = PLATABUS_NETWORK.stops[wSeg.fromStopIdx].ll;
        const b = PLATABUS_NETWORK.stops[wSeg.toStopIdx].ll;
        boundsPts.push(a, b);
        L.polyline([a, b], {
          color: '#B45309',
          dashArray: '6 6',
          weight: 4,
          opacity: 0.95,
        })
          .bindTooltip(`${wSeg.label} (${formatDistance(wSeg.distanceMeters)})`)
          .addTo(layer);
      } else {
        const rSeg = seg as TripRideSegment;
        boundsPts.push(...rSeg.line);

        L.polyline(rSeg.line, {
          color: '#FFFFFF',
          weight: 9,
          opacity: 0.92,
        }).addTo(layer);

        L.polyline(rSeg.line, {
          color: rSeg.color,
          weight: 6,
          opacity: 1,
        })
          .bindTooltip(`${rSeg.routeCode} · ${rSeg.routeName}`)
          .addTo(layer);

        rSeg.intermediateStopIndices.forEach((sIdx) => {
          const st = PLATABUS_NETWORK.stops[sIdx];
          L.circleMarker(st.ll, {
            radius: 4,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: rSeg.color,
            fillOpacity: 1,
          })
            .bindTooltip(st.name)
            .addTo(layer);
        });
      }
    });

    const origStop = PLATABUS_NETWORK.stops[activePlan.originStopIdx];
    const destStop = PLATABUS_NETWORK.stops[activePlan.destStopIdx];

    L.circleMarker(origStop.ll, {
      radius: 9,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#16A34A',
      fillOpacity: 1,
    })
      .bindTooltip(`Origen: ${origStop.name}`)
      .addTo(layer);

    L.circleMarker(destStop.ll, {
      radius: 9,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#DC2626',
      fillOpacity: 1,
    })
      .bindTooltip(`Destino: ${destStop.name}`)
      .addTo(layer);

    if (boundsPts.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [36, 36], animate: true });
    }
  }, [activePlan]);

  // Render user GPS location & focused colonia ring
  useEffect(() => {
    const layer = userLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    if (focusCoords) {
      L.circleMarker(focusCoords, {
        radius: 15,
        color: '#0F172A',
        weight: 2,
        dashArray: '4 4',
        fillColor: '#16A34A',
        fillOpacity: 0.14,
      }).addTo(layer);
    }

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
  }, [userLocation, focusCoords]);

  const handleResetView = () => {
    mapRef.current?.fitBounds(NETWORK_BOUNDS, {
      padding: [22, 22],
      maxZoom: 12,
      animate: true,
    });
  };

  const mapCenterStopUrl = useMemo(() => {
    const ll: [number, number] = focusCoords ?? [22.765, -102.555];
    return `https://www.google.com/maps/@${ll[0]},${ll[1]},13z`;
  }, [focusCoords]);

  return (
    <div
      className={`relative bg-slate-100 border border-slate-200 rounded-xl overflow-hidden flex flex-col ${
        isExpanded
          ? 'fixed inset-3 z-50 shadow-2xl'
          : 'h-[480px] lg:h-[calc(100vh-148px)] min-h-[440px]'
      }`}
    >
      {/* Map top overlay controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white/95 border-b border-slate-200 z-20">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <Layers className="w-4 h-4 text-slate-500 shrink-0" />
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setBasemap(id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                basemap === id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {BASEMAPS[id].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {pickTarget && (
            <button
              type="button"
              onClick={onCancelPick}
              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 inline mr-1" />
              Cancelar selección
            </button>
          )}
          <a
            href={mapCenterStopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Google Maps
          </a>
          <button
            type="button"
            onClick={handleResetView}
            title="Centrar mapa en Zacatecas–Guadalupe"
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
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
        <div className="bg-slate-900 text-white text-xs px-3 py-1.5 flex items-center justify-between z-20">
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
            className="underline font-medium cursor-pointer ml-2 shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Leaflet Canvas */}
      <div ref={containerRef} className="w-full flex-1 z-10" />

      {/* Bottom Legend Bar */}
      <div className="bg-white/95 border-t border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs z-20">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 whitespace-nowrap">
            <span className="w-4 h-1 rounded-full bg-[#DB2777] inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#DB2777] border border-white ring-1 ring-[#DB2777] inline-block" />
            Alimentadora / Auxiliar y paradas (Rosa)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 whitespace-nowrap">
            <span className="w-4 h-1.5 rounded-full bg-[#16A34A] inline-block" />
            Troncal (Verde)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 whitespace-nowrap">
            <span className="w-4 h-4 rounded bg-slate-900 text-white text-[10px] font-extrabold inline-flex items-center justify-center">
              T
            </span>
            Terminales oficiales
          </span>
        </div>
        <span className="text-[11px] text-slate-500 whitespace-nowrap">
          Toca cualquier parada, terminal o trazo para ver detalles
        </span>
      </div>
    </div>
  );
}
