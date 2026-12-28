import L from 'leaflet';
import {
  Crosshair,
  ExternalLink,
  Layers,
  Maximize2,
  Megaphone,
  Minimize2,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALIMENTADORA_SWATCHES,
  getRouteColor,
  PLATABUS_NETWORK,
  ROUTE_BY_CODE,
} from '../data/platabusNetwork';
import {
  CitizenReportRecord,
  CorridaRecord,
  MapFocusTarget,
  RouteCategory,
  Stop,
  TripPlan,
  TripRideSegment,
  TripWalkSegment,
} from '../types/transit';
import { getRouteColorName } from '../utils/accessibility';
import { fetchNearbyBusinesses } from '../utils/businessPois';
import {
  CITIZEN_REPORT_CATEGORIES,
  formatReportAge,
  formatReportClock,
  isReportExpired,
} from '../utils/citizenReports';
import { isInsideServiceArea } from '../utils/liveGps';
import {
  sampleDirectionalArrows,
  selectKeyNumberedStopsForRoute,
  selectKeyNumberedStopsForTrip,
} from '../utils/mapOverlay';
import {
  buildGoogleMapsStopUrl,
  findNearestStops,
  formatDistance,
  getStopsForRoute,
} from '../utils/routing';
import { getRouteServiceStatus } from '../utils/schedule';

type BasemapId = 'street' | 'osm' | 'osm_hot' | 'satellite';
type PickTarget = 'origin' | 'dest' | 'location' | 'report' | null;

const NETWORK_BOUNDS: L.LatLngBoundsExpression = [
  [22.694, -102.666],
  [22.794, -102.47],
];

// Pan/zoom boundary covering Zacatecas–Guadalupe, Morelos, Parque Industrial Calera, Aeropuerto (ZCL), and Trancoso
const SERVICE_AREA_MAX_BOUNDS: L.LatLngBoundsExpression = [
  [22.67, -102.74],
  [22.96, -102.32],
];

interface TransitMapProps {
  visibleCategories: Record<RouteCategory, boolean>;
  visibleSuburbanCodes?: Record<string, boolean>;
  showExistingStops: boolean;
  showProposedStops: boolean;
  accessibleOnly: boolean;
  selectedRouteCode: string | null;
  selectedVariant: number | 'all';
  originStopIdx: number | null;
  destStopIdx: number | null;
  activePlan: TripPlan | null;
  pickTarget: PickTarget;
  userLocation: {
    lat: number;
    lng: number;
    label: string;
    accuracy?: number;
    heading?: number | null;
    isLive?: boolean;
  } | null;
  gpsLiveActive?: boolean;
  gpsBusy?: boolean;
  gpsFollowUser?: boolean;
  gpsMessage?: string | null;
  liveWalkPath?: [number, number][] | null;
  onUserDragMap?: () => void;
  onRecenterGps?: () => void;
  onToggleLiveGps?: () => void;
  liveGpsOverlay?: ReactNode;
  focusTarget: MapFocusTarget | null;
  themeMode?: 'blanco' | 'negro';
  liveCorridas: Record<string, CorridaRecord>;
  citizenReports: CitizenReportRecord[];
  onSelectOrigin: (stopIdx: number) => void;
  onSelectDest: (stopIdx: number) => void;
  onSelectRoute?: (code: string) => void;
  onSelectVariant?: (variant: number | 'all') => void;
  onClearRoute?: () => void;
  onMapPickLocation: (lat: number, lng: number) => void;
  onMapPickReportLocation: (lat: number, lng: number) => void;
  onOpenReportModal: (coords?: { lat: number; lng: number }) => void;
  onVoteReport: (reportId: string, vote: 'active' | 'resolved') => void;
  onCancelPick: () => void;
  onToggleFavoriteStop: (stopIdx: number) => void;
  favoriteStopCodes: string[];
  floatingControls?: ReactNode;
  fullBleed?: boolean;
  hasFloatingLeftPanel?: boolean;
}

const BASEMAPS: Record<
  BasemapId,
  {
    label: string;
    url: string;
    attribution: string;
    maxNativeZoom: number;
    overlayUrl?: string;
  }
> = {
  osm: {
    label: 'Calles',
    url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap France',
    maxNativeZoom: 19,
  },
  street: {
    label: 'Moderno',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxNativeZoom: 19,
  },
  osm_hot: {
    label: 'Detallado',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap HOT',
    maxNativeZoom: 19,
  },
  satellite: {
    label: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxNativeZoom: 19,
  },
};

function getRouteScheduleInfo(
  code: string,
  liveCorridas: Record<string, CorridaRecord>
) {
  const meta = ROUTE_BY_CODE[code];
  const live = liveCorridas[code];
  const freq = live?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
  const firstRun = live?.firstRun ?? meta?.firstRun ?? '06:00';
  const lastRun = live?.lastRun ?? meta?.lastRun ?? '22:00';
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const svc = getRouteServiceStatus(firstRun, lastRun, nowMin);
  return {
    code,
    name: live?.routeName || meta?.name || code,
    category: meta?.category ?? 'alimentadora',
    color: meta?.color ?? '#00736B',
    freq,
    firstRun,
    lastRun,
    inService: svc.inService,
    statusLabel: svc.statusLabel,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildScheduleBlockHtml(
  routeCodes: string[],
  liveCorridas: Record<string, CorridaRecord>
): string {
  if (routeCodes.length === 0) return '';
  const shown = routeCodes.slice(0, 4);
  const rows = shown
    .map((code) => {
      const info = getRouteScheduleInfo(code, liveCorridas);
      const badgeCls = info.inService
        ? 'background:#ECFDF5;color:#047857;border:1px solid #A7F3D0;'
        : 'background:#FEF2F2;color:#B91C1C;border:1px solid #FECACA;';
      const dotColor = info.inService ? '#10B981' : '#EF4444';
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-top:1px solid rgba(148,163,184,0.2);">
          <div style="min-width:0;">
            <span style="display:inline-block;padding:1px 5px;border-radius:4px;background:${info.color};color:#fff;font-size:10px;font-weight:700;margin-right:4px;">${escapeHtml(info.code)}</span>
            <span style="font-size:11px;font-weight:600;">Cada ${info.freq} min</span>
            <div style="font-size:10px;opacity:0.78;">${info.firstRun} – ${info.lastRun}</div>
          </div>
          <span style="display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:9999px;font-size:10px;font-weight:700;white-space:nowrap;${badgeCls}">
            <span style="width:6px;height:6px;border-radius:9999px;background:${dotColor};display:inline-block;"></span>
            ${info.statusLabel}
          </span>
        </div>
      `;
    })
    .join('');

  const extra =
    routeCodes.length > 4
      ? `<div style="font-size:10px;opacity:0.75;padding-top:3px;">+${routeCodes.length - 4} ruta(s) adicional(es)</div>`
      : '';

  return `<div style="margin-top:6px;padding-top:4px;">${rows}${extra}</div>`;
}

function getPrimaryStopVisual(stop: Stop): {
  color: string;
  routeCode: string | null;
  colorLabel: string;
  kind: 'terminal' | 'suburban' | 'airport' | 'official' | 'alimentadora';
} {
  if (stop.isTerminal) {
    return { color: '#0B1F2E', routeCode: null, colorLabel: 'Terminal oficial', kind: 'terminal' };
  }
  if (stop.code.startsWith('SU-TAC-')) {
    return { color: '#EA580C', routeCode: 'TACO01', colorLabel: 'Naranja suburbano', kind: 'suburban' };
  }
  if (stop.code.startsWith('SU-TR-')) {
    return { color: '#2563EB', routeCode: 'TRAN01', colorLabel: 'Azul suburbano', kind: 'suburban' };
  }
  if (stop.code.startsWith('SU-')) {
    return { color: '#111827', routeCode: 'SU01', colorLabel: 'Negro aeropuerto', kind: 'airport' };
  }
  for (const ti of stop.traces) {
    const tr = PLATABUS_NETWORK.traces[ti];
    if (tr && tr.category === 'alimentadora') {
      return {
        color: getRouteColor(tr.code, tr.category),
        routeCode: tr.code,
        colorLabel: getRouteColorName(tr.code, tr.category),
        kind: stop.official ? 'official' : 'alimentadora',
      };
    }
  }
  return {
    color: '#0F172A',
    routeCode: null,
    colorLabel: 'Oficial',
    kind: stop.official ? 'official' : 'alimentadora',
  };
}

function getCorridorBadgePoint(
  line: [number, number][],
  fraction: number
): [number, number] | null {
  if (line.length === 0) return null;
  const idx = Math.max(0, Math.min(line.length - 1, Math.round((line.length - 1) * fraction)));
  return line[idx] ?? null;
}

function createCorridorBadgeIcon(
  code: string,
  color: string,
  category: RouteCategory
): L.DivIcon {
  const isIntercity = category === 'suburbana';
  const isAirport = category === 'aeropuerto';
  const borderStyle = isIntercity ? '2px dashed #FFFFFF' : '2px solid #FFFFFF';
  const tagText = isAirport ? `✈ ${code}` : code;
  return L.divIcon({
    className: 'platabus-corridor-badge',
    html: `
      <div class="platabus-corridor-badge-inner" style="display:inline-flex;align-items:center;justify-content:center;padding:2px 7px;border-radius:9999px;background:${color};color:#FFFFFF;border:${borderStyle};box-shadow:0 2px 8px rgba(11,31,46,0.34);font-family:'Plus Jakarta Sans','DM Sans',system-ui,sans-serif;font-size:10px;font-weight:800;letter-spacing:0.02em;white-space:nowrap;cursor:pointer;line-height:1.25;">
        ${escapeHtml(tagText)}
      </div>
    `,
    iconSize: [52, 20],
    iconAnchor: [26, 10],
  });
}

function buildStopPopupElement(
  stopIdx: number,
  isFav: boolean,
  liveCorridas: Record<string, CorridaRecord>,
  callbacks: {
    onSelectOrigin: (idx: number) => void;
    onSelectDest: (idx: number) => void;
    onToggleFavoriteStop: (idx: number) => void;
  }
): HTMLElement {
  const stop = PLATABUS_NETWORK.stops[stopIdx];
  const uniqueRouteCodes = Array.from(
    new Set(stop.traces.map((ti) => PLATABUS_NETWORK.traces[ti]?.code).filter(Boolean))
  ) as string[];

  const popupNode = document.createElement('div');
  popupNode.className = 'min-w-[240px] space-y-2 text-slate-900 dark:text-white';

  const visual = getPrimaryStopVisual(stop);
  const typeText = stop.isTerminal
    ? 'Terminal Oficial PlataBús'
    : stop.code.startsWith('SU-TAC-')
      ? 'Parada Suburbana TACO01 Tacoaleche (naranja)'
      : stop.code.startsWith('SU-TR-')
        ? 'Parada Suburbana TRAN01 Trancoso (azul)'
        : stop.code.startsWith('SU-')
          ? 'Parada Ruta Aeropuerto (negro)'
          : stop.official
            ? 'Parada oficial'
            : visual.routeCode
              ? `Parada alimentadora ${visual.routeCode} (${visual.colorLabel})`
              : 'Parada alimentadora';

  const scheduleHtml = buildScheduleBlockHtml(uniqueRouteCodes, liveCorridas);

  popupNode.innerHTML = `
    <div>
      <div class="text-[11px] font-semibold uppercase tracking-wide ${
        stop.isTerminal ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-zinc-400'
      }">${escapeHtml(stop.code)} · ${escapeHtml(typeText)}</div>
      <div class="text-sm font-bold text-slate-900 dark:text-white leading-snug mt-0.5">${escapeHtml(stop.name)}</div>
      ${
        stop.terminalAddress
          ? `<div class="text-xs text-slate-600 dark:text-zinc-300 mt-0.5">${escapeHtml(stop.terminalAddress)}</div>`
          : ''
      }
      ${
        stop.coloniaHint && !stop.isTerminal
          ? `<div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Zona: ${escapeHtml(stop.coloniaHint.split(' · ').slice(0, 2).join(', '))}</div>`
          : ''
      }
      ${scheduleHtml}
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

function buildRoutePopupElement(
  code: string,
  variant: number,
  liveCorridas: Record<string, CorridaRecord>,
  onFocusRoute?: (routeCode: string) => void
): HTMLElement {
  const info = getRouteScheduleInfo(code, liveCorridas);
  const colorName = getRouteColorName(code, info.category);
  const badgeCls = info.inService
    ? 'background:#ECFDF5;color:#047857;border:1px solid #A7F3D0;'
    : 'background:#FEF2F2;color:#B91C1C;border:1px solid #FECACA;';
  const dotColor = info.inService ? '#10B981' : '#EF4444';

  const node = document.createElement('div');
  node.className = 'min-w-[230px] space-y-2 text-slate-900 dark:text-white';
  node.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
      <span style="display:inline-block;padding:2px 7px;border-radius:6px;background:${info.color};color:#fff;font-size:11px;font-weight:800;">
        ${escapeHtml(colorName)} · ${escapeHtml(info.code)}
      </span>
      <span style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:9999px;font-size:10px;font-weight:700;white-space:nowrap;${badgeCls}">
        <span style="width:6px;height:6px;border-radius:9999px;background:${dotColor};display:inline-block;"></span>
        ${info.statusLabel}
      </span>
    </div>
    <div class="text-sm font-bold leading-snug">${escapeHtml(info.name)}</div>
    <div class="text-xs opacity-80">Trazado ${variant} · Servicio gratuito ($0)</div>
    <div style="border-top:1px solid rgba(148,163,184,0.25);padding-top:6px;font-size:12px;line-height:1.45;">
      <div><b>Frecuencia estimada:</b> Cada ${info.freq} min</div>
      <div><b>Horario de servicio:</b> ${info.firstRun} – ${info.lastRun}</div>
    </div>
  `;

  if (onFocusRoute) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Enfocar solo esta ruta';
    btn.className =
      'w-full px-3 py-1.5 rounded-lg bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-semibold cursor-pointer';
    btn.onclick = () => onFocusRoute(code);
    node.append(btn);
  }
  return node;
}

function buildReportPopupElement(
  report: CitizenReportRecord,
  expired: boolean,
  onVote: (id: string, vote: 'active' | 'resolved') => void
): HTMLElement {
  const cat = CITIZEN_REPORT_CATEGORIES[report.category];
  const node = document.createElement('div');
  node.className = 'min-w-[220px] space-y-2 text-slate-900 dark:text-white';
  node.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
      <span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:9999px;background:${cat.color};color:#fff;font-size:11px;font-weight:700;">
        ${escapeHtml(cat.label)}
      </span>
      <span style="font-size:10px;font-weight:600;opacity:0.75;">
        ${formatReportClock(report.createdAt)} · ${escapeHtml(formatReportAge(report.createdAt))}
      </span>
    </div>
    ${
      report.routeCode
        ? `<div style="font-size:11px;font-weight:700;">Ruta: ${escapeHtml(report.routeCode)}</div>`
        : ''
    }
    ${
      report.note
        ? `<div style="font-size:12px;line-height:1.35;">${escapeHtml(report.note)}</div>`
        : `<div style="font-size:11px;opacity:0.75;">${escapeHtml(cat.description)}</div>`
    }
    ${
      expired
        ? `<div style="font-size:10px;font-weight:700;color:#B45309;background:#FFFBEB;border:1px solid #FDE68A;border-radius:6px;padding:2px 6px;">Reporte antiguo o posiblemente resuelto</div>`
        : ''
    }
  `;

  const row = document.createElement('div');
  row.className = 'flex gap-1.5 pt-1';

  const btnActive = document.createElement('button');
  btnActive.type = 'button';
  btnActive.textContent = `Sigue activo (${report.activeVotes})`;
  btnActive.className =
    report.userVote === 'active'
      ? 'flex-1 px-2 py-1 rounded-lg bg-[#00736B] text-white text-[11px] font-bold cursor-pointer'
      : 'flex-1 px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] font-semibold cursor-pointer hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]';
  btnActive.onclick = () => onVote(report.id, 'active');

  const btnResolved = document.createElement('button');
  btnResolved.type = 'button';
  btnResolved.textContent = `Resuelto (${report.resolvedVotes})`;
  btnResolved.className =
    report.userVote === 'resolved'
      ? 'flex-1 px-2 py-1 rounded-lg bg-slate-700 text-white text-[11px] font-bold cursor-pointer'
      : 'flex-1 px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] font-semibold cursor-pointer hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]';
  btnResolved.onclick = () => onVote(report.id, 'resolved');

  row.append(btnActive, btnResolved);
  node.append(row);
  return node;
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
  const badgeTag = role === 'origin' ? 'SALIDA' : role === 'dest' ? 'LLEGADA' : '';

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

function createReportDivIcon(
  report: CitizenReportRecord,
  expired: boolean
): L.DivIcon {
  const cat = CITIZEN_REPORT_CATEGORIES[report.category];
  const opacity = expired ? 0.52 : 1;
  const pulseClass = !expired ? 'platabus-incident-pulse' : '';
  return L.divIcon({
    className: 'platabus-citizen-report-icon',
    html: `
      <div style="position:relative;width:30px;height:30px;opacity:${opacity};cursor:pointer;">
        <div class="${pulseClass}" style="width:30px;height:30px;border-radius:9999px;background:${cat.color};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">${cat.svgPath}</svg>
        </div>
        <div style="position:absolute;bottom:-14px;left:50%;transform:translateX(-50%);padding:0 4px;border-radius:4px;background:rgba(11,31,46,0.92);color:#fff;font-size:9px;font-weight:700;white-space:nowrap;border:1px solid rgba(255,255,255,0.65);">
          ${formatReportClock(report.createdAt)}
        </div>
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export function TransitMap({
  visibleCategories,
  visibleSuburbanCodes,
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
  gpsLiveActive = false,
  gpsBusy = false,
  gpsFollowUser = true,
  gpsMessage = null,
  liveWalkPath = null,
  onUserDragMap,
  onRecenterGps,
  onToggleLiveGps,
  liveGpsOverlay,
  focusTarget,
  themeMode = 'blanco',
  liveCorridas,
  citizenReports,
  onSelectOrigin,
  onSelectDest,
  onSelectRoute,
  onSelectVariant,
  onClearRoute,
  onMapPickLocation,
  onMapPickReportLocation,
  onOpenReportModal,
  onVoteReport,
  onCancelPick,
  onToggleFavoriteStop,
  favoriteStopCodes,
  floatingControls,
  fullBleed = false,
  hasFloatingLeftPanel = false,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const svgRendererRef = useRef<L.SVG | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayTileLayerRef = useRef<L.TileLayer | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const terminalsLayerRef = useRef<L.LayerGroup | null>(null);
  const tripLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const focusLayerRef = useRef<L.LayerGroup | null>(null);
  const businessesLayerRef = useRef<L.LayerGroup | null>(null);
  const reportsLayerRef = useRef<L.LayerGroup | null>(null);
  const poiAbortRef = useRef<AbortController | null>(null);
  const poiTimerRef = useRef<number | null>(null);
  const liveCenteredRef = useRef(false);

  const [basemap, setBasemap] = useState<BasemapId>('osm');
  const [currentZoom, setCurrentZoom] = useState<number>(12);
  const [isExpanded, setIsExpanded] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [hoveredRouteCode, setHoveredRouteCode] = useState<string | null>(null);

  const callbacksRef = useRef({
    pickTarget,
    onSelectOrigin,
    onSelectDest,
    onSelectRoute,
    onMapPickLocation,
    onMapPickReportLocation,
    onCancelPick,
    onToggleFavoriteStop,
    onVoteReport,
    onUserDragMap,
    liveCorridas,
  });
  callbacksRef.current = {
    pickTarget,
    onSelectOrigin,
    onSelectDest,
    onSelectRoute,
    onMapPickLocation,
    onMapPickReportLocation,
    onCancelPick,
    onToggleFavoriteStop,
    onVoteReport,
    onUserDragMap,
    liveCorridas,
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.758, -102.56],
      zoom: 12,
      minZoom: 10,
      maxZoom: 20,
      maxBounds: SERVICE_AREA_MAX_BOUNDS,
      maxBoundsViscosity: 1.0,
      bounceAtZoomLimits: false,
      worldCopyJump: false,
      zoomControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);
    map.fitBounds(NETWORK_BOUNDS, { padding: [22, 22], maxZoom: 12 });
    const clampServiceMinZoom = () => {
      const fitted = map.getBoundsZoom(NETWORK_BOUNDS, false);
      const nextMinZoom = Math.max(10, Math.min(12, fitted));
      map.setMinZoom(nextMinZoom);
    };
    clampServiceMinZoom();
    setCurrentZoom(map.getZoom());

    const cfg = BASEMAPS.osm;
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxNativeZoom: cfg.maxNativeZoom,
      maxZoom: 20,
    }).addTo(map);

    svgRendererRef.current = L.svg({ padding: 0.5 }).addTo(map);
    routesLayerRef.current = L.layerGroup().addTo(map);
    businessesLayerRef.current = L.layerGroup().addTo(map);
    stopsLayerRef.current = L.layerGroup().addTo(map);
    tripLayerRef.current = L.layerGroup().addTo(map);
    terminalsLayerRef.current = L.layerGroup().addTo(map);
    reportsLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    focusLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

    map.on('dragstart', () => {
      callbacksRef.current.onUserDragMap?.();
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const target = callbacksRef.current.pickTarget;
      if (target === 'location') {
        callbacksRef.current.onMapPickLocation(e.latlng.lat, e.latlng.lng);
      } else if (target === 'report') {
        callbacksRef.current.onMapPickReportLocation(e.latlng.lat, e.latlng.lng);
      } else if (target === 'origin' || target === 'dest') {
        const nearest = findNearestStops(e.latlng.lat, e.latlng.lng, 1)[0];
        if (nearest) {
          if (target === 'origin') {
            callbacksRef.current.onSelectOrigin(nearest.stopIdx);
          } else {
            callbacksRef.current.onSelectDest(nearest.stopIdx);
          }
          callbacksRef.current.onCancelPick();
        }
      }
    });

    const settleTimer = window.setTimeout(() => {
      map.invalidateSize({ pan: false, animate: false });
      clampServiceMinZoom();
    }, 150);

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false, animate: false });
      clampServiceMinZoom();
    });
    observer.observe(containerRef.current);

    return () => {
      window.clearTimeout(settleTimer);
      observer.disconnect();
      poiAbortRef.current?.abort();
      if (poiTimerRef.current) window.clearTimeout(poiTimerRef.current);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap tiles (+ satellite place labels overlay so streets/POIs remain legible)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (overlayTileLayerRef.current) {
      map.removeLayer(overlayTileLayerRef.current);
      overlayTileLayerRef.current = null;
    }

    const cfg = BASEMAPS[basemap];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxNativeZoom: cfg.maxNativeZoom,
      maxZoom: 20,
    }).addTo(map);
    tileLayerRef.current.bringToBack();

    if (cfg.overlayUrl) {
      overlayTileLayerRef.current = L.tileLayer(cfg.overlayUrl, {
        maxNativeZoom: cfg.maxNativeZoom,
        maxZoom: 20,
        opacity: 0.92,
      }).addTo(map);
      overlayTileLayerRef.current.bringToBack();
      tileLayerRef.current.bringToBack();
    }
  }, [basemap]);

  // Persistent real OpenStreetMap local businesses overlay (never disappears across basemaps!)
  useEffect(() => {
    const map = mapRef.current;
    const layer = businessesLayerRef.current;
    if (!map || !layer) return;

    const loadPois = () => {
      if (map.getZoom() < 15) {
        layer.clearLayers();
        return;
      }
      const b = map.getBounds();
      poiAbortRef.current?.abort();
      const controller = new AbortController();
      poiAbortRef.current = controller;

      void fetchNearbyBusinesses(
        {
          south: b.getSouth(),
          west: b.getWest(),
          north: b.getNorth(),
          east: b.getEast(),
        },
        controller.signal
      ).then((pois) => {
        if (controller.signal.aborted) return;
        layer.clearLayers();
        const showLabels = map.getZoom() >= 16;
        pois.forEach((poi) => {
          const marker = L.circleMarker([poi.lat, poi.lng], {
            radius: 4.5,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: '#0284C7',
            fillOpacity: 0.92,
          });
          marker.bindPopup(
            `<div class="space-y-1 text-slate-900 dark:text-white">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#0284C7;">${escapeHtml(poi.label)}</div>
              <div style="font-size:13px;font-weight:700;line-height:1.25;">${escapeHtml(poi.name)}</div>
              <div style="font-size:10px;opacity:0.7;">Referencia real de OpenStreetMap</div>
            </div>`
          );
          if (showLabels) {
            marker.bindTooltip(poi.name, {
              permanent: true,
              direction: 'right',
              offset: [6, 0],
              className: 'platabus-poi-label',
            });
          } else {
            marker.bindTooltip(`${poi.name} (${poi.label})`);
          }
          marker.addTo(layer);
        });
      });
    };

    const scheduleLoad = () => {
      if (poiTimerRef.current) window.clearTimeout(poiTimerRef.current);
      poiTimerRef.current = window.setTimeout(loadPois, 320);
    };

    scheduleLoad();
    map.on('moveend', scheduleLoad);
    map.on('zoomend', scheduleLoad);
    return () => {
      map.off('moveend', scheduleLoad);
      map.off('zoomend', scheduleLoad);
      if (poiTimerRef.current) window.clearTimeout(poiTimerRef.current);
    };
  }, []);

  // Update cursor when picking a point
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = pickTarget ? 'crosshair' : '';
  }, [pickTarget]);

  // Render focused Colonia / Zone / Report target cleanly
  useEffect(() => {
    const map = mapRef.current;
    const layer = focusLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!focusTarget) return;

    const targetZoom = focusTarget.zoom ?? 15;
    map.flyTo(focusTarget.coords, targetZoom, { duration: 0.6 });

    L.circle(focusTarget.coords, {
      radius: 260,
      color: themeMode === 'negro' ? '#FFFFFF' : '#0F172A',
      weight: 2.5,
      dashArray: '6 5',
      fillColor: '#16A34A',
      fillOpacity: 0.16,
    }).addTo(layer);

    const pin = L.circleMarker(focusTarget.coords, {
      radius: 8,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#16A34A',
      fillOpacity: 1,
    }).addTo(layer);

    if (focusTarget.label) {
      pin.bindPopup(
        `<div class="text-xs font-bold text-slate-900 dark:text-white">Zona: ${escapeHtml(focusTarget.label)}</div>`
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

    if (!userLocation || !userLocation.isLive) {
      liveCenteredRef.current = false;
    }

    if (!userLocation) return;

    const coords: [number, number] = [userLocation.lat, userLocation.lng];

    if (
      userLocation.isLive &&
      typeof userLocation.accuracy === 'number' &&
      Number.isFinite(userLocation.accuracy) &&
      userLocation.accuracy > 0
    ) {
      const isCoarse = userLocation.accuracy > 150;
      L.circle(coords, {
        radius: Math.max(12, Math.min(1200, userLocation.accuracy)),
        color: isCoarse ? '#D97706' : '#2563EB',
        weight: isCoarse ? 2 : 1.5,
        dashArray: isCoarse ? '6 5' : undefined,
        opacity: isCoarse ? 0.75 : 0.45,
        fillColor: isCoarse ? '#F59E0B' : '#3B82F6',
        fillOpacity: isCoarse ? 0.12 : 0.14,
        interactive: false,
      }).addTo(layer);
    }

    if (userLocation.isLive && liveWalkPath && liveWalkPath.length >= 2) {
      L.polyline(liveWalkPath, {
        color: '#FFFFFF',
        weight: 7,
        opacity: 0.94,
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      }).addTo(layer);
      L.polyline(liveWalkPath, {
        color: '#2563EB',
        weight: 4.2,
        opacity: 0.98,
        dashArray: '8 7',
        lineJoin: 'round',
        lineCap: 'round',
        interactive: false,
      })
        .bindTooltip('Ruta a pie por calles desde tu ubicación')
        .addTo(layer);
    }

    if (userLocation.isLive) {
      const acc =
        typeof userLocation.accuracy === 'number' && Number.isFinite(userLocation.accuracy)
          ? userLocation.accuracy
          : 0;
      const hasHeading =
        typeof userLocation.heading === 'number' &&
        Number.isFinite(userLocation.heading) &&
        (acc === 0 || acc <= 120);
      const coneHtml = hasHeading
        ? `<div style="position:absolute;inset:0;transform:rotate(${Math.round(userLocation.heading as number)}deg);pointer-events:none;">
             <div style="position:absolute;top:-12px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:16px solid rgba(37,99,235,0.42);"></div>
           </div>`
        : '';

      const liveIcon = L.divIcon({
        className: 'platabus-live-gps-icon',
        html: `
          <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
            ${coneHtml}
            <span class="platabus-gps-pulse" style="position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(37,99,235,0.34);"></span>
            <span style="position:relative;width:15px;height:15px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 1px 6px rgba(15,23,42,0.45);"></span>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      L.marker(coords, { icon: liveIcon, zIndexOffset: 1100 })
        .bindTooltip(userLocation.label)
        .addTo(layer);

      if (isInsideServiceArea(coords[0], coords[1])) {
        if (!liveCenteredRef.current) {
          liveCenteredRef.current = true;
          const targetZoom = acc > 200 ? 14 : acc > 60 ? 15 : 16;
          map.flyTo(coords, Math.max(map.getZoom(), targetZoom), { duration: 0.7 });
        } else if (gpsFollowUser) {
          const distFromCenter = map.getCenter().distanceTo(L.latLng(coords));
          if (distFromCenter > 15) {
            map.panTo(coords, { animate: true, duration: 0.45 });
          }
        }
      }
      return;
    }

    L.circleMarker(coords, {
      radius: 9,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#2563EB',
      fillOpacity: 1,
    })
      .bindTooltip(userLocation.label)
      .addTo(layer);

    if (isInsideServiceArea(coords[0], coords[1])) {
      map.flyTo(coords, 15, { duration: 0.6 });
    }
  }, [userLocation, liveWalkPath, gpsFollowUser]);

  // Render Waze-style citizen reports as visible markers on the map
  useEffect(() => {
    const layer = reportsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const nowMs = Date.now();
    citizenReports.forEach((report) => {
      const expired = isReportExpired(report, nowMs);
      const cat = CITIZEN_REPORT_CATEGORIES[report.category];
      const marker = L.marker([report.lat, report.lng], {
        icon: createReportDivIcon(report, expired),
        zIndexOffset: expired ? 810 : 980,
      });
      marker.bindTooltip(
        `${cat.label}${report.routeCode ? ` (${report.routeCode})` : ''} · ${formatReportClock(report.createdAt)}${expired ? ' · Expirado' : ''}`
      );
      marker.bindPopup(
        buildReportPopupElement(report, expired, (id, vote) =>
          callbacksRef.current.onVoteReport(id, vote)
        )
      );
      marker.addTo(layer);
    });
  }, [citizenReports]);

  const favoriteSet = useMemo(() => new Set(favoriteStopCodes), [favoriteStopCodes]);

  // Render network routes (all 30 routes / 55 traces preserved, now dynamic on hover & clickable!)
  useEffect(() => {
    const map = mapRef.current;
    const layer = routesLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const svgRenderer = svgRendererRef.current ?? undefined;
    const focusTraceBounds: L.LatLngBoundsExpression[] = [];

    const badgePlaced = new Set<string>();
    const badgeConfig: Record<string, { fraction: number }> = {
      TR1: { fraction: 0.44 },
      TR2: { fraction: 0.62 },
      SU01: { fraction: 0.56 },
      TRAN01: { fraction: 0.46 },
      TACO01: { fraction: 0.4 },
    };

    // Draw alimentadoras first, then suburbanas, aeropuerto, and troncales on top for crisp visual hierarchy
    const drawOrder: Record<RouteCategory, number> = {
      alimentadora: 0,
      suburbana: 1,
      aeropuerto: 2,
      troncal: 3,
    };
    const orderedTraces = [...PLATABUS_NETWORK.traces].sort(
      (a, b) => drawOrder[a.category] - drawOrder[b.category]
    );

    orderedTraces.forEach((trace) => {
      const isFocused = selectedRouteCode === trace.code;
      const matchesVariant =
        selectedVariant === 'all' || trace.variant === selectedVariant;

      const routeColor = getRouteColor(trace.code, trace.category);

      const isTraceVisible =
        trace.category === 'suburbana' && visibleSuburbanCodes
          ? visibleSuburbanCodes[trace.code] !== false
          : visibleCategories[trace.category];

      if (selectedRouteCode && !isFocused) {
        if (!activePlan && isTraceVisible) {
          L.polyline(trace.line, {
            color: routeColor,
            weight: 2,
            opacity: 0.14,
            interactive: false,
          }).addTo(layer);
        }
        return;
      }

      if (activePlan && !selectedRouteCode) {
        if (isTraceVisible) {
          L.polyline(trace.line, {
            color: routeColor,
            weight: 2,
            opacity: 0.12,
            interactive: false,
          }).addTo(layer);
        }
        return;
      }

      if (!selectedRouteCode && !isTraceVisible) return;
      if (isFocused && !matchesVariant) return;

      const baseColor = routeColor;

      if (isFocused) {
        L.polyline(trace.line, {
          renderer: svgRenderer,
          color: '#FFFFFF',
          weight: 10.5,
          opacity: 0.94,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(layer);

        const line = L.polyline(trace.line, {
          renderer: svgRenderer,
          color: baseColor,
          weight: 6.5,
          opacity: 0.98,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(layer);

        L.polyline(trace.line, {
          renderer: svgRenderer,
          color: trace.category === 'aeropuerto' ? '#FACC15' : '#FFFFFF',
          weight: 2.8,
          dashArray: trace.category === 'suburbana' ? '8 10' : '10 14',
          opacity: 0.92,
          className: 'platabus-route-flow',
          interactive: false,
        }).addTo(layer);

        line.bindTooltip(
          `${trace.code} · ${trace.name} (Trazado ${trace.variant})`,
          { sticky: true }
        );
        line.bindPopup(() =>
          buildRoutePopupElement(
            trace.code,
            trace.variant,
            callbacksRef.current.liveCorridas
          )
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
        const isTrunk = trace.category === 'troncal';
        const isAirport = trace.category === 'aeropuerto';
        const isSuburban = trace.category === 'suburbana';

        // Crisp white outer casing so multicolor alimentadoras & corridors separate cleanly at intersections
        L.polyline(trace.line, {
          color: '#FFFFFF',
          weight: isTrunk ? 8.5 : isSuburban ? 8 : isAirport ? 7.5 : 5.4,
          opacity: isTrunk || isSuburban || isAirport ? 0.92 : 0.72,
          lineJoin: 'round',
          lineCap: 'round',
          interactive: false,
        }).addTo(layer);

        const defaultWeight = isTrunk ? 5.2 : isSuburban ? 4.8 : isAirport ? 4.4 : 3.2;
        const defaultOpacity = isTrunk || isSuburban || isAirport ? 0.97 : 0.9;

        const line = L.polyline(trace.line, {
          color: baseColor,
          weight: defaultWeight,
          opacity: defaultOpacity,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(layer);

        // Distinct inner pattern for Troncal (live flow), Suburban (intercity rail/highway dash), and Airport (gold dash)
        if (isTrunk) {
          L.polyline(trace.line, {
            renderer: svgRenderer,
            color: '#FFFFFF',
            weight: 1.9,
            dashArray: '8 20',
            opacity: 0.72,
            className: 'platabus-trunk-flow',
            interactive: false,
          }).addTo(layer);
        } else if (isSuburban) {
          L.polyline(trace.line, {
            color: '#FFFFFF',
            weight: 1.8,
            dashArray: '6 10',
            opacity: 0.92,
            lineCap: 'butt',
            interactive: false,
          }).addTo(layer);
        } else if (isAirport) {
          L.polyline(trace.line, {
            color: '#FACC15',
            weight: 1.9,
            dashArray: '7 11',
            opacity: 0.95,
            lineCap: 'butt',
            interactive: false,
          }).addTo(layer);
        }

        line.on('mouseover', () => {
          line.setStyle({ weight: defaultWeight + 2.8, opacity: 1 });
          line.bringToFront();
          setHoveredRouteCode(trace.code);
        });
        line.on('mouseout', () => {
          line.setStyle({ weight: defaultWeight, opacity: defaultOpacity });
          setHoveredRouteCode((prev) => (prev === trace.code ? null : prev));
        });
        line.bindPopup(() =>
          buildRoutePopupElement(
            trace.code,
            trace.variant,
            callbacksRef.current.liveCorridas,
            callbacksRef.current.onSelectRoute
          )
        );

        // Place one crisp clickable corridor badge for major Trunk, Airport, and Suburban corridors
        if (
          !selectedRouteCode &&
          !activePlan &&
          badgeConfig[trace.code] &&
          !badgePlaced.has(trace.code) &&
          trace.variant === 1
        ) {
          const pt = getCorridorBadgePoint(trace.line, badgeConfig[trace.code].fraction);
          if (pt) {
            badgePlaced.add(trace.code);
            const badge = L.marker(pt, {
              icon: createCorridorBadgeIcon(trace.code, baseColor, trace.category),
              zIndexOffset: 760,
            });
            badge.on('click', () => {
              callbacksRef.current.onSelectRoute?.(trace.code);
            });
            badge.bindTooltip(`${trace.code} · ${trace.name} — clic para enfocar`);
            badge.addTo(layer);
          }
        }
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
        marker.bindPopup(() =>
          buildStopPopupElement(
            m.stopIdx,
            favoriteSet.has(m.stop.code),
            callbacksRef.current.liveCorridas,
            callbacksRef.current
          )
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
  }, [
    visibleCategories,
    visibleSuburbanCodes,
    selectedRouteCode,
    selectedVariant,
    activePlan,
    favoriteSet,
    liveCorridas,
  ]);

  useEffect(() => {
    const layer = stopsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (
      activePlan &&
      !selectedRouteCode &&
      pickTarget !== 'origin' &&
      pickTarget !== 'dest'
    )
      return;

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
      if (stop.isTerminal) return;
      if (accessibleOnly && !stop.accessible) return;

      const belongsToSelected = selectedTraceIdxs
        ? stop.traces.some((ti) => selectedTraceIdxs.has(ti))
        : true;

      if (selectedRouteCode && !belongsToSelected) return;

      if (!selectedRouteCode) {
        if (stop.official && !showExistingStops) return;
        if (!stop.official && !showProposedStops) return;

        const hasVisibleTrace =
          stop.traces.length > 0 &&
          stop.traces.some((ti) => {
            const tr = PLATABUS_NETWORK.traces[ti];
            if (!tr) return false;
            return tr.category === 'suburbana' && visibleSuburbanCodes
              ? visibleSuburbanCodes[tr.code] !== false
              : visibleCategories[tr.category];
          });
        if (!hasVisibleTrace && !pickTarget) return;
      }

      const isOrigin = originStopIdx === stopIdx;
      const isDest = destStopIdx === stopIdx;
      const visual = getPrimaryStopVisual(stop);
      const isSuOrAirport = visual.kind === 'suburban' || visual.kind === 'airport';

      const fillColor = isOrigin
        ? '#16A34A'
        : isDest
          ? '#DC2626'
          : visual.color;

      const marker = L.circleMarker(stop.ll, {
        radius: isOrigin || isDest ? 8.5 : isSuOrAirport ? 6.5 : stop.official ? 5.6 : 4.4,
        color: '#FFFFFF',
        weight: stop.official || isOrigin || isDest || isSuOrAirport ? 2.2 : 1.5,
        fillColor,
        fillOpacity: 0.96,
      });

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
      marker.bindPopup(() =>
        buildStopPopupElement(
          stopIdx,
          favoriteSet.has(stop.code),
          callbacksRef.current.liveCorridas,
          callbacksRef.current
        )
      );
      marker.addTo(layer);
    });
  }, [
    showExistingStops,
    showProposedStops,
    accessibleOnly,
    visibleCategories,
    visibleSuburbanCodes,
    selectedRouteCode,
    selectedVariant,
    originStopIdx,
    destStopIdx,
    activePlan,
    pickTarget,
    favoriteSet,
    liveCorridas,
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
      const bgColor = isOrigin ? '#00736B' : isDest ? '#E11D48' : '#0B1F2E';

      const icon = L.divIcon({
        className: 'platabus-terminal-marker',
        html: `
          <div style="position:relative;width:28px;height:28px;cursor:pointer;">
            <div style="width:28px;height:28px;border-radius:8px;background:${bgColor};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;font-weight:800;font-size:13px;letter-spacing:-0.02em;">
              T
            </div>
            <div style="position:absolute;top:30px;left:50%;transform:translateX(-50%);padding:1px 6px;border-radius:4px;background:rgba(15,23,42,0.94);color:#ffffff;border:1px solid rgba(255,255,255,0.85);font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.3);">
              ${escapeHtml(stop.terminalShortName ?? stop.name)}
            </div>
          </div>
        `,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker(stop.ll, { icon, zIndexOffset: 900 });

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
      marker.bindPopup(() =>
        buildStopPopupElement(
          stopIdx,
          favoriteSet.has(stop.code),
          callbacksRef.current.liveCorridas,
          callbacksRef.current
        )
      );
      marker.addTo(layer);
    });
  }, [originStopIdx, destStopIdx, favoriteSet, liveCorridas]);

  // Render active planned trip dynamically
  useEffect(() => {
    const map = mapRef.current;
    const layer = tripLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (!activePlan) return;

    const svgRenderer = svgRendererRef.current ?? undefined;
    const boundsPts: [number, number][] = [];

    activePlan.segments.forEach((seg) => {
      if (seg.type !== 'ride') return;
      const rSeg = seg as TripRideSegment;
      boundsPts.push(...rSeg.line);

      L.polyline(rSeg.line, {
        renderer: svgRenderer,
        color: '#FFFFFF',
        weight: 10.5,
        opacity: 0.94,
        interactive: false,
      }).addTo(layer);

      L.polyline(rSeg.line, {
        renderer: svgRenderer,
        color: rSeg.color,
        weight: 7,
        opacity: 0.98,
      })
        .bindTooltip(`${rSeg.routeCode} · ${rSeg.routeName}`)
        .bindPopup(() =>
          buildRoutePopupElement(
            rSeg.routeCode,
            rSeg.variant,
            callbacksRef.current.liveCorridas
          )
        )
        .addTo(layer);

      L.polyline(rSeg.line, {
        renderer: svgRenderer,
        color: '#FFFFFF',
        weight: 3,
        dashArray: '10 14',
        opacity: 0.9,
        className: 'platabus-route-flow',
        interactive: false,
      }).addTo(layer);

      sampleDirectionalArrows(rSeg.line, 340, 12, 85).forEach((arr) => {
        L.marker([arr.lat, arr.lng], {
          icon: createArrowDivIcon(arr.bearingDeg, rSeg.color),
          interactive: false,
          zIndexOffset: 750,
        }).addTo(layer);
      });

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
      marker.bindPopup(() =>
        buildStopPopupElement(
          m.stopIdx,
          favoriteSet.has(m.stop.code),
          callbacksRef.current.liveCorridas,
          callbacksRef.current
        )
      );
      marker.addTo(layer);
    });

    if (boundsPts.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [42, 42], animate: true });
    }
  }, [activePlan, favoriteSet, liveCorridas]);

  const handleResetView = () => {
    mapRef.current?.flyToBounds(NETWORK_BOUNDS, {
      padding: [22, 22],
      maxZoom: 12,
      duration: 0.6,
    });
  };

  const handleOpenQuickReport = () => {
    const center = mapRef.current?.getCenter();
    onOpenReportModal(
      userLocation
        ? { lat: userLocation.lat, lng: userLocation.lng }
        : center
          ? { lat: center.lat, lng: center.lng }
          : undefined
    );
  };

  const mapCenterStopUrl = useMemo(() => {
    const ll: [number, number] = focusTarget?.coords ?? [22.765, -102.555];
    return `https://www.google.com/maps/@${ll[0]},${ll[1]},13z`;
  }, [focusTarget]);

  const hoveredRouteInfo = useMemo(() => {
    if (!hoveredRouteCode || selectedRouteCode || activePlan) return null;
    const info = getRouteScheduleInfo(hoveredRouteCode, liveCorridas);
    return {
      ...info,
      colorName: getRouteColorName(info.code, info.category),
      categoryText:
        info.category === 'troncal'
          ? 'Troncal'
          : info.category === 'aeropuerto'
            ? 'Aeropuerto'
            : info.category === 'suburbana'
              ? 'Suburbana'
              : 'Alimentadora',
    };
  }, [hoveredRouteCode, selectedRouteCode, activePlan, liveCorridas]);

  const focusedRouteInfo = useMemo(() => {
    if (!selectedRouteCode || activePlan) return null;
    const meta = ROUTE_BY_CODE[selectedRouteCode];
    if (!meta) return null;
    const info = getRouteScheduleInfo(selectedRouteCode, liveCorridas);
    const variants = Array.from(
      new Set(
        PLATABUS_NETWORK.traces
          .filter((t) => t.code === selectedRouteCode)
          .map((t) => t.variant)
      )
    ).sort((a, b) => a - b);
    return {
      ...info,
      colorName: getRouteColorName(info.code, info.category),
      variants,
      categoryText:
        info.category === 'troncal'
          ? 'Troncal'
          : info.category === 'aeropuerto'
            ? 'Aeropuerto'
            : info.category === 'suburbana'
              ? 'Suburbana'
              : 'Alimentadora',
    };
  }, [selectedRouteCode, activePlan, liveCorridas]);

  return (
    <div
      className={`relative bg-slate-200 dark:bg-slate-950 overflow-hidden flex flex-col ${
        basemap === 'satellite' ? 'map-basemap-satellite' : 'map-basemap-streets'
      } ${
        isExpanded
          ? 'fixed inset-0 sm:inset-3 z-50 rounded-none sm:rounded-[2rem] shadow-2xl border-2 border-slate-900/15 dark:border-slate-700'
          : fullBleed
            ? 'rounded-[1.5rem] lg:rounded-[2rem] border-2 border-slate-900/15 dark:border-slate-700/90 shadow-[0_24px_50px_-18px_rgba(15,23,42,0.28)] dark:shadow-[0_24px_55px_-16px_rgba(0,0,0,0.72)] min-h-[420px] sm:min-h-[540px] lg:h-[78vh] lg:min-h-[680px]'
            : 'rounded-[1.5rem] border-2 border-slate-900/15 dark:border-slate-700 shadow-xl min-h-[420px] sm:min-h-[540px] lg:h-[calc(100vh-146px)] lg:min-h-[480px]'
      }`}
    >
      {/* Mobile/Tablet compact top toolbar (on desktop these float directly over the map) */}
      <div className="lg:hidden no-scrollbar flex flex-nowrap overflow-x-auto items-center justify-between gap-2 px-2 py-1.5 bg-white/94 dark:bg-slate-950/94 backdrop-blur-xl border-b-2 border-slate-900/10 dark:border-slate-800 z-20">
        <div className="flex items-center gap-1 min-w-0 shrink-0">
          <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#00B894] to-[#00CEC9] text-white inline-flex items-center justify-center shrink-0 mr-0.5 shadow-sm">
            <Layers className="w-3.5 h-3.5" />
          </span>
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setBasemap(id)}
              className={`btn-3d px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                basemap === id
                  ? 'bg-gradient-to-r from-[#00B894] to-[#00CEC9] text-white border-b-2 border-emerald-800 shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {BASEMAPS[id].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {floatingControls && (
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className={`btn-3d px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer border-2 ${
                mobileFiltersOpen
                  ? 'bg-[#0F172A] text-white border-[#0F172A] border-b-[3px] dark:bg-[#00B894] dark:border-emerald-700'
                  : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-slate-900/15 dark:border-slate-700 border-b-[3px] border-b-slate-300 dark:border-b-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              Filtros
            </button>
          )}
          {pickTarget && (
            <button
              type="button"
              onClick={onCancelPick}
              className="btn-3d px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FACC15] text-[#0F172A] border-2 border-[#0F172A] border-b-[3px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5 inline mr-1" />
              Cancelar
            </button>
          )}
          <button
            type="button"
            onClick={handleResetView}
            title="Centrar mapa en Zacatecas–Guadalupe"
            aria-label="Centrar mapa en Zacatecas–Guadalupe"
            className="btn-3d p-1.5 rounded-full border-2 border-slate-900/15 border-b-[3px] border-b-slate-300 dark:border-slate-700 dark:border-b-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-white hover:bg-emerald-50 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            aria-label={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            className="btn-3d p-1.5 rounded-full border-2 border-slate-900/15 border-b-[3px] border-b-slate-300 dark:border-slate-700 dark:border-b-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-white hover:bg-sky-50 cursor-pointer shrink-0"
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Pick instruction ribbon */}
      {pickTarget && (
        <div className="bg-gradient-to-r from-emerald-600 to-teal-500 text-white text-xs font-medium px-4 py-2 flex items-center justify-between z-20">
          <span>
            {pickTarget === 'origin'
              ? 'Toca cualquier punto o parada del mapa para fijar tu Origen.'
              : pickTarget === 'dest'
                ? 'Toca cualquier punto o parada del mapa para fijar tu Destino.'
                : pickTarget === 'report'
                  ? 'Toca el punto exacto del mapa donde ocurre el incidente.'
                  : 'Toca cualquier calle o punto del mapa para ver qué rutas agarrar ahí.'}
          </span>
          <button
            type="button"
            onClick={onCancelPick}
            className="underline font-semibold cursor-pointer ml-3 shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Focused Zone Ribbon */}
      {focusTarget?.label && !activePlan && !selectedRouteCode && (
        <div className="bg-emerald-50/95 dark:bg-slate-900/95 border-b border-emerald-200/80 dark:border-slate-700 text-slate-900 dark:text-white text-xs px-4 py-1.5 flex items-center justify-between z-20">
          <span className="truncate font-medium">
            Zona enfocada: <strong>{focusTarget.label}</strong>
          </span>
          <button
            type="button"
            onClick={handleResetView}
            className="text-emerald-700 dark:text-emerald-400 underline font-semibold cursor-pointer ml-2 shrink-0"
          >
            Ver red completa
          </button>
        </div>
      )}

      {/* Collapsible filter strip on phones/tablets */}
      {floatingControls && mobileFiltersOpen && (
        <div className="lg:hidden px-2.5 py-2 bg-white/95 dark:bg-slate-950/95 border-b border-slate-200/80 dark:border-slate-800 z-20">
          {floatingControls}
        </div>
      )}

      {/* Clear GPS warm-up / low-accuracy / out-of-area status strip */}
      {gpsLiveActive && gpsMessage && !pickTarget && (
        <div
          role="status"
          aria-live="polite"
          className="px-3.5 py-1.5 text-[11px] font-medium bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100 z-20"
        >
          {gpsMessage}
        </div>
      )}

      {/* On phones (< sm) dock GPS banner cleanly ABOVE the map so it never covers the route */}
      {gpsLiveActive && liveGpsOverlay && !pickTarget && (
        <div className="sm:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-1.5 z-20">
          {liveGpsOverlay}
        </div>
      )}

      {/* Map Canvas Container */}
      <div className="relative flex-1 min-h-[420px] sm:min-h-[460px] lg:min-h-0">
        {/* Desktop Floating Top Route Filter Pill Bar (shifts clear of 396px left floating planner card) */}
        {floatingControls && (
          <div
            className={`hidden lg:flex absolute top-4 z-20 pointer-events-none justify-start transition-all duration-200 ${
              hasFloatingLeftPanel
                ? 'left-[428px] right-[276px]'
                : 'left-4 right-[276px]'
            }`}
          >
            <div className="pointer-events-auto max-w-full min-w-0">
              {floatingControls}
            </div>
          </div>
        )}

        {/* Desktop Floating Top-Right Basemap & Map Utility Pill */}
        <div className="hidden lg:flex absolute top-4 right-16 z-20 items-center gap-1 bg-white/94 dark:bg-slate-900/92 backdrop-blur-xl border-2 border-slate-900/12 dark:border-slate-700 rounded-full shadow-xl shadow-slate-900/12 p-1">
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setBasemap(id)}
              className={`btn-3d px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                basemap === id
                  ? 'bg-gradient-to-r from-[#00B894] to-[#00CEC9] text-white border-b-2 border-emerald-800 shadow-sm shadow-emerald-500/30'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {BASEMAPS[id].label}
            </button>
          ))}
          <div className="w-0.5 h-4 bg-slate-200 dark:bg-slate-700 mx-0.5 rounded-full" />
          <a
            href={mapCenterStopUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir en Google Maps"
            aria-label="Abrir en Google Maps"
            className="group p-1.5 rounded-full text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 transition-transform group-hover:scale-110 group-hover:-rotate-6" />
          </a>
          <button
            type="button"
            onClick={handleResetView}
            title="Centrar mapa en Zacatecas–Guadalupe"
            aria-label="Centrar mapa en Zacatecas–Guadalupe"
            className="group p-1.5 rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 transition-transform group-hover:-rotate-45" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            aria-label={isExpanded ? 'Contraer mapa' : 'Ampliar mapa'}
            className="group p-1.5 rounded-full text-fuchsia-600 dark:text-pink-400 hover:bg-fuchsia-50 dark:hover:bg-fuchsia-950/60 cursor-pointer transition-colors"
          >
            {isExpanded ? (
              <Minimize2 className="w-3.5 h-3.5 transition-transform group-hover:scale-110" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 transition-transform group-hover:scale-110" />
            )}
          </button>
        </div>

        {/* Tablet/desktop floating GPS guidance card (bottom-left) */}
        {gpsLiveActive && liveGpsOverlay && !pickTarget && (
          <div className="hidden sm:block sm:absolute sm:bottom-4 sm:left-4 sm:w-[360px] max-w-[380px] z-20 pointer-events-auto">
            {liveGpsOverlay}
          </div>
        )}

        {/* Dynamic route hover HUD */}
        {hoveredRouteInfo && !gpsLiveActive && (
          <div
            className={`hidden sm:flex absolute bottom-4 z-20 pointer-events-none platabus-panel-in items-center gap-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-2 border-slate-900/12 dark:border-slate-700 rounded-2xl px-3.5 py-2.5 shadow-xl shadow-slate-900/15 max-w-[340px] ${
              hasFloatingLeftPanel ? 'left-3 lg:left-[428px]' : 'left-3'
            }`}
          >
            <span
              className="px-2.5 py-1 rounded-full text-white text-[11px] font-display font-extrabold shrink-0 border-b-2 border-black/25 shadow-sm"
              style={{ backgroundColor: hoveredRouteInfo.color }}
            >
              {hoveredRouteInfo.code}
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {hoveredRouteInfo.name}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {hoveredRouteInfo.categoryText} · {hoveredRouteInfo.colorName} · Cada{' '}
                {hoveredRouteInfo.freq} min
              </div>
            </div>
          </div>
        )}

        {/* Compact floating card for focused route */}
        {focusedRouteInfo && !gpsLiveActive && !pickTarget && (
          <div
            className={`absolute bottom-3 z-20 platabus-panel-in bg-white/96 dark:bg-slate-900/95 backdrop-blur-xl border-2 border-slate-900/14 dark:border-slate-700 rounded-2xl shadow-2xl shadow-slate-900/15 px-3 py-2.5 sm:px-3.5 sm:py-3 max-w-[calc(100%-132px)] sm:max-w-[340px] space-y-2 ${
              hasFloatingLeftPanel ? 'left-2 sm:left-3 lg:left-[428px]' : 'left-2 sm:left-3'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="px-2.5 py-1 rounded-full text-white text-[11px] font-bold shrink-0"
                  style={{ backgroundColor: focusedRouteInfo.color }}
                >
                  {focusedRouteInfo.code}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {focusedRouteInfo.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {focusedRouteInfo.categoryText} · {focusedRouteInfo.colorName}
                  </div>
                </div>
              </div>
              {onClearRoute && (
                <button
                  type="button"
                  onClick={onClearRoute}
                  aria-label="Cerrar ruta enfocada"
                  title="Ver todas las rutas"
                  className="p-1 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono-num">
              <span>Cada {focusedRouteInfo.freq} min</span>
              <span>
                {focusedRouteInfo.firstRun} – {focusedRouteInfo.lastRun}
              </span>
            </div>
            {focusedRouteInfo.variants.length > 1 && onSelectVariant && (
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-full">
                <button
                  type="button"
                  onClick={() => onSelectVariant('all')}
                  className={`flex-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    selectedVariant === 'all'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Todas
                </button>
                {focusedRouteInfo.variants.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onSelectVariant(v)}
                    className={`flex-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                      selectedVariant === v
                        ? 'text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                    style={
                      selectedVariant === v ? { backgroundColor: focusedRouteInfo.color } : undefined
                    }
                  >
                    Trazado {v}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Discrete zoom hint (hidden on narrow phones so it never collides with GPS/Reportar buttons) */}
        {currentZoom < 15 && !(gpsLiveActive && liveGpsOverlay) && !focusedRouteInfo && !hoveredRouteInfo && (
          <div
            className={`hidden sm:block absolute bottom-3 z-20 pointer-events-none bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border-2 border-slate-900/12 dark:border-slate-700 rounded-full px-3 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 shadow-md truncate ${
              hasFloatingLeftPanel ? 'left-3 lg:left-[428px]' : 'left-3'
            }`}
          >
            Acerca el mapa para ver negocios
          </div>
        )}

        {/* Bottom-right floating 3D action pills: Re-center, GPS en vivo (Electric Blue), Reportar incidente (Coral/Orange) */}
        <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-20 flex flex-col items-end gap-2.5">
          {gpsLiveActive && userLocation && (
            <button
              type="button"
              onClick={() => {
                onRecenterGps?.();
                mapRef.current?.flyTo(
                  [userLocation.lat, userLocation.lng],
                  Math.max(mapRef.current.getZoom(), 16),
                  { duration: 0.5 }
                );
              }}
              aria-label="Seguir mi ubicación GPS"
              title={gpsFollowUser ? 'Siguiendo tu ubicación' : 'Centrar y seguir mi ubicación'}
              className={`btn-3d w-11 h-11 rounded-full shadow-xl border-b-4 inline-flex items-center justify-center cursor-pointer ${
                gpsFollowUser
                  ? 'bg-gradient-to-b from-blue-500 to-[#2563EB] text-white border-blue-800 shadow-blue-600/35'
                  : 'bg-white/95 hover:bg-blue-50 dark:bg-slate-900/95 text-[#2563EB] dark:text-sky-300 border-2 border-slate-900/15 border-b-slate-300 dark:border-slate-700 dark:border-b-slate-900'
              }`}
            >
              <Crosshair className="w-4.5 h-4.5" />
            </button>
          )}

          {onToggleLiveGps && (
            <button
              type="button"
              onClick={onToggleLiveGps}
              aria-pressed={gpsLiveActive}
              aria-label={
                gpsLiveActive
                  ? 'Detener navegación GPS en vivo'
                  : 'Activar navegación GPS en vivo'
              }
              className={`btn-3d group h-12 px-4 sm:px-5 rounded-full text-xs font-extrabold tracking-tight border-b-4 inline-flex items-center gap-2.5 cursor-pointer shadow-xl ${
                gpsLiveActive
                  ? 'bg-gradient-to-r from-[#00B894] to-[#00CEC9] text-white border-emerald-800 shadow-emerald-600/35'
                  : 'bg-gradient-to-r from-[#2563EB] to-sky-500 text-white border-blue-800 shadow-blue-600/40'
              }`}
            >
              <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-85" />
                <span className="animate-ping absolute -inset-1 inline-flex rounded-full bg-sky-200 opacity-45" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-[#FACC15] border border-[#0F172A]/20" />
              </span>
              <span className="hidden sm:inline">
                {gpsBusy && !userLocation?.isLive
                  ? 'Buscando GPS...'
                  : gpsLiveActive
                  ? 'GPS activo'
                  : 'GPS en vivo'}
              </span>
              <span className="sm:hidden">
                {gpsBusy && !userLocation?.isLive
                  ? 'GPS...'
                  : gpsLiveActive
                  ? 'En vivo'
                  : 'GPS'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenQuickReport}
            aria-label="Reportar incidente ciudadano en el mapa"
            className="btn-3d group h-11 px-4 sm:px-5 rounded-full bg-gradient-to-r from-[#F97316] to-rose-500 text-white text-xs font-extrabold tracking-tight shadow-xl shadow-orange-600/35 border-b-4 border-orange-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full bg-white/20 inline-flex items-center justify-center shrink-0 transition-transform group-hover:rotate-12 group-hover:scale-110">
              <Megaphone className="w-3.5 h-3.5 text-white shrink-0" />
            </span>
            <span className="hidden sm:inline">Reportar incidente</span>
            <span className="sm:hidden">Reportar</span>
          </button>
        </div>

        {/* Leaflet Canvas */}
        <div ref={containerRef} className="absolute inset-0 w-full h-full z-10" />
      </div>

      {/* Bottom Legend Bar — always flex-wrap so NO text (including Terminales) is ever clipped */}
      <div className="bg-white/95 dark:bg-slate-950/94 backdrop-blur-xl border-t-2 border-slate-900/10 dark:border-slate-800 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-[11px] sm:text-xs z-20">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <span className="inline-flex items-center gap-0.5" aria-hidden="true">
              {ALIMENTADORA_SWATCHES.map((hex) => (
                <span
                  key={hex}
                  className="w-2 h-2 rounded-full border border-white/80"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            Alimentadoras (Multicolor)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
            <span className="w-4 h-1.5 rounded-full bg-[#16A34A] inline-block shrink-0" />
            Troncal (Verde)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
            <span
              className="w-5 h-1.5 rounded-full inline-block shrink-0"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, #111827 0 6px, #FACC15 6px 10px)',
              }}
            />
            Aeropuerto (Negro)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
            <span
              aria-hidden="true"
              className="w-5 border-t-[3px] border-dashed border-[#2563EB] inline-block shrink-0"
            />
            TRAN01 · Trancoso
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
            <span
              aria-hidden="true"
              className="w-5 border-t-[3px] border-dashed border-[#EA580C] inline-block shrink-0"
            />
            TACO01 · Tacoaleche
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
            <span className="w-4 h-4 rounded-md bg-slate-900 dark:bg-emerald-500 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
              T
            </span>
            Terminales
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-600 border border-white inline-block shrink-0" />
            POIs
          </span>
          {activePlan && activePlan.segments.some((s) => s.type === 'walk') && (
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
              <span
                aria-hidden="true"
                className="w-5 border-t-[3px] border-dashed border-amber-600 inline-block shrink-0"
              />
              Caminata
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Toca o pasa el cursor por cualquier ruta para horarios
        </span>
      </div>
    </div>
  );
}
